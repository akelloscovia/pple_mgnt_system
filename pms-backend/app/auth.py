import base64
import binascii
import hashlib
import hmac
import logging
import os
import secrets
import smtplib
import ssl
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from typing import cast

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import delete, func, select, update
from sqlalchemy.engine import CursorResult
from sqlalchemy.orm import Session

from .database import get_db
from .models import AuthUser, Email, EmailLoginChallenge, Person
from .schemas import EmailLoginRequest, EmailLoginVerify


logger = logging.getLogger(__name__)
router = APIRouter()

LOGIN_CODE_TTL = timedelta(minutes=10)
LOGIN_RESEND_INTERVAL = timedelta(seconds=60)
LOGIN_MAX_ATTEMPTS = 5
SESSION_TTL = timedelta(hours=12)
SESSION_COOKIE = "church_center_session"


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


def _hash_code(email: str, challenge_id: int, code: str, secret: bytes) -> str:
    value = f"{email}:{challenge_id}:{code}".encode("utf-8")
    return hmac.new(secret, value, hashlib.sha256).hexdigest()


def _encode_urlsafe(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).decode("ascii").rstrip("=")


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


def admin_email_allowlist() -> set[str]:
    return {
        email.strip().lower()
        for email in os.getenv("PMS_ADMIN_EMAILS", "").split(",")
        if email.strip()
    }


def auth_user_summary(user: AuthUser) -> dict[str, str | int | None]:
    return {
        "email": user.email,
        "person_id": user.person_id,
        "role": "admin" if user.email.lower() in admin_email_allowlist() else "member",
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
    if user is None:
        return None
    if user.person_id is None:
        return user if user.email.lower() in admin_email_allowlist() else None
    person = db.get(Person, user.person_id)
    if person is None or person.deleted_at is not None:
        return None
    linked_email = db.scalar(
        select(Email.id).where(
            Email.person_id == user.person_id,
            func.lower(Email.address) == user.email.lower(),
            Email.verified.is_(True),
            Email.blocked.is_(False),
        ).limit(1)
    )
    return user if linked_email is not None else None


def get_current_auth_user(
    request: Request,
    db: Session = Depends(get_db),
) -> AuthUser:
    user = _auth_user_from_request(request, db)
    if user is None:
        raise HTTPException(status_code=401, detail="Sign in with a linked People account.")
    return user


def require_admin(user: AuthUser = Depends(get_current_auth_user)) -> None:
    if user.email.lower() not in admin_email_allowlist():
        raise HTTPException(status_code=403, detail="Staff access is not enabled for this account.")


def _cookie_is_secure(request: Request) -> bool:
    configured = os.getenv("PMS_AUTH_COOKIE_SECURE")
    if configured is not None:
        return configured.strip().lower() in {"1", "true", "yes", "on"}
    return request.url.scheme == "https" or request.url.hostname not in {"localhost", "127.0.0.1", "::1"}


def send_login_email(email: str, code: str, settings: SMTPSettings) -> None:
    message = EmailMessage()
    message["Subject"] = "Your sign-in code"
    message["From"] = settings.sender
    message["To"] = email
    message.set_content(
        f"Your sign-in code is {code}.\n\n"
        "It expires in 10 minutes and can only be used once. "
        "If you did not request this code, you can ignore this email."
    )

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
    except (OSError, smtplib.SMTPException) as exc:
        logger.error("Sign-in email delivery failed: %s", type(exc).__name__)
        raise HTTPException(status_code=502, detail="Unable to send a sign-in code. Please try again later.") from exc


@router.post("/auth/email/request", status_code=202)
def request_email_code(payload: EmailLoginRequest, db: Session = Depends(get_db)):
    secret = _auth_secret()
    mail_settings = _smtp_settings()
    email = str(payload.email).strip().lower()
    person_id = _person_id_for_email(db, email)
    if person_id is None and email not in admin_email_allowlist():
        return {"detail": "If this address can receive email, a sign-in code has been sent."}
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
                detail="Please wait before requesting another sign-in code.",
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
        send_login_email(email, code, mail_settings)
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    return {"detail": "If this address can receive email, a sign-in code has been sent."}


@router.post("/auth/email/verify")
def verify_email_code(
    payload: EmailLoginVerify,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    secret = _auth_secret()
    email = str(payload.email).strip().lower()
    person_id = _person_id_for_email(db, email)
    if person_id is None and email not in admin_email_allowlist():
        raise HTTPException(status_code=400, detail="The sign-in code is invalid or expired.")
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
        raise HTTPException(status_code=400, detail="The sign-in code is invalid or expired.")
    if challenge.attempt_count >= LOGIN_MAX_ATTEMPTS:
        raise HTTPException(status_code=429, detail="Too many attempts. Request a new sign-in code.")

    expected_hash = _hash_code(email, challenge.id, payload.code, secret)
    if not hmac.compare_digest(challenge.code_hash, expected_hash):
        challenge.attempt_count += 1
        if challenge.attempt_count >= LOGIN_MAX_ATTEMPTS:
            challenge.consumed_at = now
        db.commit()
        raise HTTPException(status_code=400, detail="The sign-in code is invalid or expired.")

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
        raise HTTPException(status_code=400, detail="The sign-in code is invalid or expired.")

    user = db.scalar(select(AuthUser).where(AuthUser.email == email))
    for linked_email in db.scalars(
        select(Email).where(
            Email.person_id == person_id,
            func.lower(Email.address) == email,
            Email.blocked.is_(False),
        )
    ):
        linked_email.verified = True
    if user is None:
        user = AuthUser(email=email, person_id=person_id)
        db.add(user)
        db.flush()
    elif user.person_id not in {None, person_id}:
        db.rollback()
        raise HTTPException(status_code=400, detail="The sign-in code is invalid or expired.")
    else:
        user.person_id = person_id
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
    return {"authenticated": True, "user": auth_user_summary(user)}


@router.get("/auth/me")
def get_auth_session(request: Request, db: Session = Depends(get_db)):
    user = _auth_user_from_request(request, db)
    if user is None:
        return {"authenticated": False}
    return {"authenticated": True, "user": auth_user_summary(user)}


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
