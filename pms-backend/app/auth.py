import base64
import binascii
import hashlib
import hmac
import ipaddress
import logging
import os
import secrets
import smtplib
import ssl
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from typing import cast
from urllib.parse import quote, urlsplit

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import delete, func, select, update
from sqlalchemy.engine import CursorResult
from sqlalchemy.orm import Session

from .database import get_db
from .models import AdminEmail, AuthUser, Email, EmailLoginChallenge, EmailLoginLink, Person
from .schemas import EmailLoginRequest, PasswordLoginRequest, PasswordSetupLinkRequest, PasswordSetupRequest


logger = logging.getLogger(__name__)
router = APIRouter()

LOGIN_CODE_TTL = timedelta(minutes=10)
LOGIN_RESEND_INTERVAL = timedelta(seconds=60)
LOGIN_MAX_ATTEMPTS = 5
EMAIL_LINK_TTL = timedelta(minutes=10)
SESSION_TTL = timedelta(hours=12)
SESSION_COOKIE = "church_center_session"
PASSWORD_HASH_ITERATIONS = 600_000


@dataclass(frozen=True)
class SMTPSettings:
    host: str
    port: int
    sender: str
    username: str | None
    password: str | None
    use_ssl: bool
    starttls: bool


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _as_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _auth_secret() -> bytes:
    secret = os.getenv("PMS_AUTH_SECRET", "")
    if len(secret.encode("utf-8")) < 32:
        raise HTTPException(status_code=503, detail="Email sign-in is not configured.")
    return secret.encode("utf-8")


def _smtp_settings() -> SMTPSettings:
    host = os.getenv("PMS_SMTP_HOST", "").strip()
    sender = os.getenv("PMS_EMAIL_FROM", "").strip()
    username = os.getenv("PMS_SMTP_USER", "").strip() or None
    password = os.getenv("PMS_SMTP_PASSWORD") or None
    use_ssl = os.getenv("PMS_SMTP_USE_SSL", "false").strip().lower() in {"1", "true", "yes", "on"}
    starttls = os.getenv("PMS_SMTP_STARTTLS", "true").strip().lower() in {"1", "true", "yes", "on"}
    try:
        port = int(os.getenv("PMS_SMTP_PORT", "465" if use_ssl else "587"))
    except ValueError as exc:
        raise HTTPException(status_code=503, detail="Email sign-in is not configured.") from exc

    if not host or not sender or bool(username) != bool(password) or not 1 <= port <= 65535:
        raise HTTPException(status_code=503, detail="Email sign-in is not configured.")
    return SMTPSettings(host, port, sender, username, password, use_ssl, starttls and not use_ssl)


def _email_delivery_mode() -> str:
    mode = os.getenv("PMS_AUTH_EMAIL_MODE", "smtp").strip().lower()
    if mode not in {"smtp", "console"}:
        raise HTTPException(status_code=503, detail="Email sign-in is not configured.")
    return mode


def _hash_code(email: str, challenge_id: int, code: str, secret: bytes) -> str:
    value = f"{email}:{challenge_id}:{code}".encode("utf-8")
    return hmac.new(secret, value, hashlib.sha256).hexdigest()


def _hash_email_token(token: str, secret: bytes) -> str:
    return hmac.new(secret, token.encode("ascii"), hashlib.sha256).hexdigest()


def _auth_public_url() -> str:
    base_url = os.getenv("PMS_AUTH_PUBLIC_URL", "http://127.0.0.1:5173").strip().rstrip("/")
    parsed = urlsplit(base_url)
    if (
        parsed.scheme not in {"http", "https"}
        or not parsed.netloc
        or parsed.path
        or parsed.query
        or parsed.fragment
        or parsed.username
        or parsed.password
    ):
        raise HTTPException(status_code=503, detail="Email sign-in is not configured.")
    return base_url


def _hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    password_hash = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt,
        PASSWORD_HASH_ITERATIONS,
    )
    return f"pbkdf2_sha256${PASSWORD_HASH_ITERATIONS}${_encode_urlsafe(salt)}${_encode_urlsafe(password_hash)}"


def _verify_password(password: str, stored_hash: str) -> bool:
    try:
        algorithm, iteration_text, salt_text, hash_text = stored_hash.split("$")
        iterations = int(iteration_text)
        salt = base64.urlsafe_b64decode(salt_text + "=" * (-len(salt_text) % 4))
        expected_hash = base64.urlsafe_b64decode(hash_text + "=" * (-len(hash_text) % 4))
    except (ValueError, binascii.Error):
        return False
    if algorithm != "pbkdf2_sha256" or not 100_000 <= iterations <= 1_000_000 or len(salt) != 16:
        return False
    actual_hash = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
    return hmac.compare_digest(actual_hash, expected_hash)


def _encode_urlsafe(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).decode("ascii").rstrip("=")


_DUMMY_PASSWORD_HASH = _hash_password(secrets.token_urlsafe(32))


def create_session_token(user_id: int, secret: bytes, now: datetime | None = None) -> str:
    issued_at = now or _utcnow()
    payload = f"{user_id}:{int((issued_at + SESSION_TTL).timestamp())}".encode("ascii")
    encoded_payload = _encode_urlsafe(payload)
    signature = hmac.new(secret, encoded_payload.encode("ascii"), hashlib.sha256).digest()
    return f"{encoded_payload}.{_encode_urlsafe(signature)}"


def read_session_token(token: str, secret: bytes, now: datetime | None = None) -> int | None:
    try:
        encoded_payload, encoded_signature = token.split(".", 1)
        payload_bytes = base64.urlsafe_b64decode(encoded_payload + "=" * (-len(encoded_payload) % 4))
        signature = base64.urlsafe_b64decode(encoded_signature + "=" * (-len(encoded_signature) % 4))
        expected = hmac.new(secret, encoded_payload.encode("ascii"), hashlib.sha256).digest()
        if not hmac.compare_digest(signature, expected):
            return None
        user_id, expires_at = payload_bytes.decode("ascii").split(":", 1)
        parsed_user_id = int(user_id)
        if parsed_user_id < 1 or int(expires_at) <= int((now or _utcnow()).timestamp()):
            return None
        return parsed_user_id
    except (ValueError, UnicodeDecodeError, binascii.Error):
        return None


def admin_email_allowlist(db: Session | None = None) -> set[str]:
    emails = {
        email.strip().lower()
        for email in os.getenv("PMS_ADMIN_EMAILS", "").split(",")
        if email.strip()
    }
    if db is not None:
        emails.update(email.lower() for email in db.scalars(select(AdminEmail.email)))
    return emails


def _is_loopback_host(host: str | None) -> bool:
    if not host:
        return False
    normalized = host.strip().strip("[]").lower()
    if normalized == "localhost":
        return True
    try:
        return ipaddress.ip_address(normalized).is_loopback
    except ValueError:
        return False


def _local_any_credentials_allowed(request: Request) -> bool:
    enabled = os.getenv("PMS_AUTH_ALLOW_ANY_CREDENTIALS_LOCAL", "").strip().lower()
    if enabled not in {"1", "true", "yes", "on"}:
        return False
    client = request.client
    public_url = urlsplit(os.getenv("PMS_AUTH_PUBLIC_URL", "http://127.0.0.1:5173").strip())
    return (
        client is not None
        and _is_loopback_host(client.host)
        and _is_loopback_host(request.url.hostname)
        and public_url.scheme in {"http", "https"}
        and _is_loopback_host(public_url.hostname)
    )


def auth_user_summary(
    user: AuthUser,
    request: Request | None = None,
    db: Session | None = None,
) -> dict[str, str | int | None]:
    is_local_admin = request is not None and _local_any_credentials_allowed(request)
    return {
        "email": user.email,
        "person_id": user.person_id,
        "role": "admin" if is_local_admin or user.email.lower() in admin_email_allowlist(db) else "member",
    }


def _person_id_for_email(db: Session, email: str) -> int | None:
    person_ids = db.scalars(
        select(Person.id)
        .join(Email, Email.person_id == Person.id)
        .where(
            func.lower(Email.address) == email,
            Email.blocked.is_(False),
            Person.deleted_at.is_(None),
        )
        .distinct()
        .limit(2)
    ).all()
    return person_ids[0] if len(person_ids) == 1 else None


def _auth_user_has_access(user: AuthUser, db: Session) -> bool:
    if user.password_hash is None:
        return False
    if user.person_id is None:
        return user.email.lower() in admin_email_allowlist(db)
    person = db.get(Person, user.person_id)
    if person is None or person.deleted_at is not None:
        return False
    linked_email = db.scalar(
        select(Email.id).where(
            Email.person_id == user.person_id,
            func.lower(Email.address) == user.email.lower(),
            Email.verified.is_(True),
            Email.blocked.is_(False),
        ).limit(1)
    )
    return linked_email is not None


def _auth_user_from_request(request: Request, db: Session) -> AuthUser | None:
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        return None
    try:
        secret = _auth_secret()
    except HTTPException:
        return None
    user_id = read_session_token(token, secret)
    user = db.get(AuthUser, user_id) if user_id is not None else None
    if user is not None and _local_any_credentials_allowed(request):
        return user
    return user if user is not None and _auth_user_has_access(user, db) else None


def get_current_auth_user(
    request: Request,
    db: Session = Depends(get_db),
) -> AuthUser:
    user = _auth_user_from_request(request, db)
    if user is None:
        raise HTTPException(status_code=401, detail="Sign in with a linked People account.")
    return user


def require_admin(
    request: Request,
    user: AuthUser = Depends(get_current_auth_user),
    db: Session = Depends(get_db),
) -> None:
    if user.email.lower() not in admin_email_allowlist(db) and not _local_any_credentials_allowed(request):
        raise HTTPException(status_code=403, detail="Staff access is not enabled for this account.")


def _cookie_is_secure(request: Request) -> bool:
    configured = os.getenv("PMS_AUTH_COOKIE_SECURE")
    if configured is not None:
        return configured.strip().lower() in {"1", "true", "yes", "on"}
    return request.url.scheme == "https" or request.url.hostname not in {"localhost", "127.0.0.1", "::1"}


def _send_email(message: EmailMessage, settings: SMTPSettings) -> None:
    context = ssl.create_default_context()
    try:
        if settings.use_ssl:
            server = smtplib.SMTP_SSL(settings.host, settings.port, timeout=10, context=context)
        else:
            server = smtplib.SMTP(settings.host, settings.port, timeout=10)
        with server:
            if settings.starttls:
                server.starttls(context=context)
                server.ehlo()
            if settings.username and settings.password:
                server.login(settings.username, settings.password)
            server.send_message(message)
    except smtplib.SMTPAuthenticationError as exc:
        logger.error("Email delivery failed: SMTP authentication rejected.")
        raise HTTPException(
            status_code=502,
            detail="Brevo rejected the SMTP credentials. Check the SMTP login and SMTP key in pms-backend/.env.",
        ) from exc
    except (OSError, smtplib.SMTPException) as exc:
        logger.error("Email delivery failed: %s", type(exc).__name__)
        raise HTTPException(status_code=502, detail="Unable to send a sign-in email. Please try again later.") from exc


def send_login_email(email: str, code: str, settings: SMTPSettings) -> None:
    message = EmailMessage()
    message["Subject"] = "Your password setup code"
    message["From"] = settings.sender
    message["To"] = email
    message.set_content(
        f"Your password setup code is {code}.\n\n"
        "It expires in 10 minutes and can only be used once. "
        "Use it to set or reset your password. If you did not request this code, you can ignore this email."
    )
    _send_email(message, settings)


def send_password_setup_link(email: str, link: str, settings: SMTPSettings) -> None:
    message = EmailMessage()
    message["Subject"] = "Set up or reset your password"
    message["From"] = settings.sender
    message["To"] = email
    message.set_content(
        f"Use this link to set or reset your password:\n\n{link}\n\n"
        "The link expires in 10 minutes and can only be used once. "
        "If you did not request it, you can ignore this email."
    )
    _send_email(message, settings)


@router.post("/auth/password/email/request", status_code=202)
def request_email_code(payload: EmailLoginRequest, db: Session = Depends(get_db)):
    secret = _auth_secret()
    delivery_mode = _email_delivery_mode()
    mail_settings = _smtp_settings() if delivery_mode == "smtp" else None
    email = str(payload.email).strip().lower()
    person_id = _person_id_for_email(db, email)
    if person_id is None and email not in admin_email_allowlist(db):
        return {
            "detail": "If this address can receive email, a verification code has been sent.",
            "delivery_mode": delivery_mode,
        }
    now = _utcnow()

    db.execute(
        delete(EmailLoginChallenge)
        .where(EmailLoginChallenge.expires_at < now)
        .execution_options(synchronize_session=False)
    )
    latest = db.scalar(
        select(EmailLoginChallenge)
        .where(EmailLoginChallenge.email == email)
        .order_by(EmailLoginChallenge.created_at.desc())
        .limit(1)
    )
    if latest is not None:
        seconds_since_request = (_as_utc(now) - _as_utc(latest.created_at)).total_seconds()
        if seconds_since_request < LOGIN_RESEND_INTERVAL.total_seconds():
            retry_after = max(1, int(LOGIN_RESEND_INTERVAL.total_seconds() - seconds_since_request))
            db.rollback()
            raise HTTPException(
                status_code=429,
                detail="Please wait before requesting another verification code.",
                headers={"Retry-After": str(retry_after)},
            )

    db.execute(delete(EmailLoginChallenge).where(EmailLoginChallenge.email == email))
    code = f"{secrets.randbelow(1_000_000):06d}"
    challenge = EmailLoginChallenge(
        email=email,
        code_hash="",
        created_at=now,
        expires_at=now + LOGIN_CODE_TTL,
    )
    db.add(challenge)
    db.flush()
    challenge.code_hash = _hash_code(email, challenge.id, code, secret)
    try:
        if mail_settings is None:
            logger.info("Development password setup code for %s: %s", email, code)
        else:
            send_login_email(email, code, mail_settings)
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    return {
        "detail": "If this address can receive email, a verification code has been sent.",
        "delivery_mode": delivery_mode,
    }


@router.post("/auth/email/request", status_code=202)
def request_email_link(payload: EmailLoginRequest, db: Session = Depends(get_db)):
    secret = _auth_secret()
    delivery_mode = _email_delivery_mode()
    mail_settings = _smtp_settings() if delivery_mode == "smtp" else None
    email = str(payload.email).strip().lower()
    person_id = _person_id_for_email(db, email)
    if person_id is None and email not in admin_email_allowlist(db):
        return {
            "detail": "If this address can receive email, a password setup link has been sent.",
            "delivery_mode": delivery_mode,
        }

    now = _utcnow()
    db.execute(
        delete(EmailLoginLink)
        .where(EmailLoginLink.expires_at < now)
        .execution_options(synchronize_session=False)
    )
    latest = db.scalar(
        select(EmailLoginLink)
        .where(EmailLoginLink.email == email)
        .order_by(EmailLoginLink.created_at.desc())
        .limit(1)
    )
    if latest is not None:
        seconds_since_request = (_as_utc(now) - _as_utc(latest.created_at)).total_seconds()
        if seconds_since_request < LOGIN_RESEND_INTERVAL.total_seconds():
            retry_after = max(1, int(LOGIN_RESEND_INTERVAL.total_seconds() - seconds_since_request))
            db.rollback()
            raise HTTPException(
                status_code=429,
                detail="Please wait before requesting another password setup link.",
                headers={"Retry-After": str(retry_after)},
            )

    db.execute(delete(EmailLoginLink).where(EmailLoginLink.email == email))
    token = _encode_urlsafe(secrets.token_bytes(32))
    login_link = EmailLoginLink(
        email=email,
        token_hash="",
        created_at=now,
        expires_at=now + EMAIL_LINK_TTL,
    )
    db.add(login_link)
    db.flush()
    login_link.token_hash = _hash_email_token(token, secret)
    login_url = f"{_auth_public_url()}/church-center/login?token={quote(token, safe='')}"
    try:
        if mail_settings is None:
            logger.info("Development password setup link for %s: %s", email, login_url)
        else:
            send_password_setup_link(email, login_url, mail_settings)
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    return {
        "detail": "If this address can receive email, a password setup link has been sent.",
        "delivery_mode": delivery_mode,
    }


@router.post("/auth/password/setup")
def setup_password_with_link(
    payload: PasswordSetupLinkRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    secret = _auth_secret()
    token_hash = _hash_email_token(payload.token, secret)
    now = _utcnow()
    login_link = db.scalar(
        select(EmailLoginLink)
        .where(
            EmailLoginLink.token_hash == token_hash,
            EmailLoginLink.consumed_at.is_(None),
            EmailLoginLink.expires_at > now,
        )
        .limit(1)
    )
    if login_link is None:
        raise HTTPException(status_code=400, detail="This password setup link is invalid or expired. Request a new one.")

    email = login_link.email
    person_id = _person_id_for_email(db, email)
    is_admin = email in admin_email_allowlist(db)
    if person_id is None and not is_admin:
        login_link.consumed_at = now
        db.commit()
        raise HTTPException(status_code=400, detail="This password setup link is invalid or expired. Request a new one.")

    user = db.scalar(select(AuthUser).where(func.lower(AuthUser.email) == email))
    if user is not None and user.person_id not in {None, person_id}:
        login_link.consumed_at = now
        db.commit()
        raise HTTPException(status_code=400, detail="This password setup link is invalid or expired. Request a new one.")

    consumed_result = db.execute(
        update(EmailLoginLink)
        .where(
            EmailLoginLink.id == login_link.id,
            EmailLoginLink.consumed_at.is_(None),
            EmailLoginLink.expires_at > now,
        )
        .values(consumed_at=now)
        .execution_options(synchronize_session=False)
    )
    consumed = cast(CursorResult, consumed_result)
    if consumed.rowcount != 1:
        db.rollback()
        raise HTTPException(status_code=400, detail="This password setup link is invalid or expired. Request a new one.")

    if person_id is not None:
        for linked_email in db.scalars(
            select(Email).where(
                Email.person_id == person_id,
                func.lower(Email.address) == email,
                Email.blocked.is_(False),
            )
        ):
            linked_email.verified = True
    if user is None:
        user = AuthUser(
            email=email,
            person_id=person_id,
            password_hash=_hash_password(payload.password),
        )
        db.add(user)
        db.flush()
    else:
        user.person_id = person_id
        user.password_hash = _hash_password(payload.password)
    user.last_login_at = now
    db.commit()

    response.set_cookie(
        key=SESSION_COOKIE,
        value=create_session_token(user.id, secret, now),
        max_age=int(SESSION_TTL.total_seconds()),
        httponly=True,
        secure=_cookie_is_secure(request),
        samesite="lax",
        path="/",
    )
    return {"authenticated": True, "user": auth_user_summary(user, request, db)}


@router.post("/auth/password/login")
def login_with_password(
    payload: PasswordLoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    secret = _auth_secret()
    email = str(payload.email).strip().lower()
    user = db.scalar(select(AuthUser).where(func.lower(AuthUser.email) == email))
    if _local_any_credentials_allowed(request):
        if user is None:
            user = AuthUser(email=email, person_id=None)
            db.add(user)
            db.flush()
    else:
        stored_hash = user.password_hash if user is not None and user.password_hash else _DUMMY_PASSWORD_HASH
        valid_password = _verify_password(payload.password, stored_hash)
        if not valid_password or user is None or not _auth_user_has_access(user, db):
            raise HTTPException(status_code=401, detail="Email or password is incorrect.")

    now = _utcnow()
    assert user is not None
    user.last_login_at = now
    db.commit()
    response.set_cookie(
        key=SESSION_COOKIE,
        value=create_session_token(user.id, secret, now),
        max_age=int(SESSION_TTL.total_seconds()),
        httponly=True,
        secure=_cookie_is_secure(request),
        samesite="lax",
        path="/",
    )
    return {"authenticated": True, "user": auth_user_summary(user, request, db)}


@router.post("/auth/password/setup-code")
def setup_password(
    payload: PasswordSetupRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    secret = _auth_secret()
    email = str(payload.email).strip().lower()
    person_id = _person_id_for_email(db, email)
    if person_id is None and email not in admin_email_allowlist(db):
        raise HTTPException(status_code=400, detail="The verification code is invalid or expired.")
    now = _utcnow()
    challenge = db.scalar(
        select(EmailLoginChallenge)
        .where(
            EmailLoginChallenge.email == email,
            EmailLoginChallenge.consumed_at.is_(None),
            EmailLoginChallenge.expires_at > now,
        )
        .order_by(EmailLoginChallenge.created_at.desc())
        .limit(1)
    )
    if challenge is None:
        raise HTTPException(status_code=400, detail="The verification code is invalid or expired.")
    if challenge.attempt_count >= LOGIN_MAX_ATTEMPTS:
        raise HTTPException(status_code=429, detail="Too many attempts. Request a new verification code.")

    expected_hash = _hash_code(email, challenge.id, payload.code, secret)
    if not hmac.compare_digest(challenge.code_hash, expected_hash):
        challenge.attempt_count += 1
        if challenge.attempt_count >= LOGIN_MAX_ATTEMPTS:
            challenge.consumed_at = now
        db.commit()
        raise HTTPException(status_code=400, detail="The verification code is invalid or expired.")

    consumed_result = db.execute(
        update(EmailLoginChallenge)
        .where(
            EmailLoginChallenge.id == challenge.id,
            EmailLoginChallenge.consumed_at.is_(None),
            EmailLoginChallenge.expires_at > now,
            EmailLoginChallenge.attempt_count < LOGIN_MAX_ATTEMPTS,
        )
        .values(consumed_at=now)
        .execution_options(synchronize_session=False)
    )
    consumed = cast(CursorResult, consumed_result)
    if consumed.rowcount != 1:
        db.rollback()
        raise HTTPException(status_code=400, detail="The verification code is invalid or expired.")

    user = db.scalar(select(AuthUser).where(func.lower(AuthUser.email) == email))
    if user is not None and user.person_id not in {None, person_id}:
        db.rollback()
        raise HTTPException(status_code=400, detail="The password setup code is invalid or expired.")

    for linked_email in db.scalars(
        select(Email).where(
            Email.person_id == person_id,
            func.lower(Email.address) == email,
            Email.blocked.is_(False),
        )
    ):
        linked_email.verified = True
    if user is None:
        user = AuthUser(email=email, person_id=person_id, password_hash=_hash_password(payload.password))
        db.add(user)
        db.flush()
    else:
        user.person_id = person_id
        user.password_hash = _hash_password(payload.password)
    user.last_login_at = now
    db.commit()

    response.set_cookie(
        key=SESSION_COOKIE,
        value=create_session_token(user.id, secret, now),
        max_age=int(SESSION_TTL.total_seconds()),
        httponly=True,
        secure=_cookie_is_secure(request),
        samesite="lax",
        path="/",
    )
    return {"authenticated": True, "user": auth_user_summary(user, request, db)}


@router.get("/auth/me")
def get_auth_session(request: Request, db: Session = Depends(get_db)):
    user = _auth_user_from_request(request, db)
    if user is None:
        return {"authenticated": False}
    return {"authenticated": True, "user": auth_user_summary(user, request, db)}


@router.post("/auth/logout")
def logout(request: Request, response: Response):
    response.delete_cookie(
        key=SESSION_COOKIE,
        path="/",
        httponly=True,
        secure=_cookie_is_secure(request),
        samesite="lax",
    )
    return {"authenticated": False}
