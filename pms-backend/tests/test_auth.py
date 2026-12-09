import os
import smtplib
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

from fastapi import HTTPException
from starlette.requests import Request
from starlette.responses import Response
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.auth import (
    SESSION_TTL,
    SESSION_COOKIE,
    SMTPSettings,
    _auth_secret,
    _hash_email_token,
    _verify_password,
    admin_email_allowlist,
    create_session_token,
    get_current_auth_user,
    get_auth_session,
    logout,
    read_session_token,
    require_admin,
    login_with_password,
    request_email_code,
    request_email_link,
    send_login_email,
    send_password_setup_link,
    setup_password,
    setup_password_with_link as complete_password_setup_link,
)
from app.database import Base
from app.main import create_admin, delete_admin, list_admins, update_admin_password
from app.models import AuthUser, Email, EmailLoginChallenge, EmailLoginLink, Organization, Person
from app.schemas import AdminEmailCreate, AdminPasswordUpdate, EmailLoginRequest, PasswordLoginRequest, PasswordSetupLinkRequest, PasswordSetupRequest


class EmailLoginTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine)
        self.environment = patch.dict(os.environ, {
            "PMS_AUTH_SECRET": "test-auth-secret-" + "x" * 40,
            "PMS_SMTP_HOST": "smtp.example.test",
            "PMS_SMTP_PORT": "587",
            "PMS_EMAIL_FROM": "noreply@example.com",
            "PMS_SMTP_STARTTLS": "true",
        }, clear=True)
        self.environment.start()
        self.addCleanup(self.engine.dispose)
        self.addCleanup(self.db.close)
        self.addCleanup(self.environment.stop)
        organization = Organization(name="Test Community")
        self.db.add(organization)
        self.db.flush()
        self.person = Person(
            organization_id=organization.id,
            first_name="Sample",
            last_name="Member",
        )
        self.db.add(self.person)
        self.db.flush()
        self.db.add(Email(person_id=self.person.id, address="member@example.com", is_primary=True))
        self.db.commit()

    def request_code(self, email="member@example.com"):
        return request_email_code(EmailLoginRequest(email=email), self.db)

    def request_magic_link(self, email="member@example.com"):
        return request_email_link(EmailLoginRequest(email=email), self.db)

    def set_password_from_link(self, token, password="correct-horse-battery"):
        request = Request({
            "type": "http",
            "method": "POST",
            "scheme": "http",
            "server": ("127.0.0.1", 8000),
            "client": ("127.0.0.1", 12345),
            "path": "/api/auth/password/setup",
            "query_string": b"",
            "headers": [],
        })
        response = Response()
        result = complete_password_setup_link(
            PasswordSetupLinkRequest(token=token, password=password),
            request,
            response,
            self.db,
        )
        return result, response

    def token_from_sent_link(self, send_email):
        login_url = send_email.call_args.args[1]
        return parse_qs(urlsplit(login_url).query)["token"][0]

    def make_request(self, path, client_host="127.0.0.1", server_host="127.0.0.1", headers=None):
        return Request({
            "type": "http",
            "method": "POST",
            "scheme": "http",
            "server": (server_host, 8000),
            "client": (client_host, 12345),
            "path": path,
            "query_string": b"",
            "headers": headers or [],
        })

    def setup_password(self, email, code, password="correct-horse-battery"):
        request = Request({
            "type": "http",
            "method": "POST",
            "scheme": "http",
            "server": ("127.0.0.1", 8000),
            "client": ("127.0.0.1", 12345),
            "path": "/api/auth/password/setup-code",
            "query_string": b"",
            "headers": [],
        })
        response = Response()
        result = setup_password(
            PasswordSetupRequest(email=email, code=code, password=password),
            request,
            response,
            self.db,
        )
        return result, response

    def test_request_persists_only_a_hash_and_throttles_resends(self):
        with patch("app.auth.send_login_email") as send_email:
            result = self.request_code("Member@Example.com")
            self.assertIn("verification code has been sent", result["detail"])
            send_email.assert_called_once()

            challenge = self.db.scalar(select(EmailLoginChallenge))
            code = send_email.call_args.args[1]
            assert challenge is not None
            self.assertEqual(challenge.email, "member@example.com")
            self.assertNotEqual(challenge.code_hash, code)
            self.assertEqual(len(challenge.code_hash), 64)
            self.assertGreater(challenge.expires_at, challenge.created_at)

            with self.assertRaises(HTTPException) as raised:
                self.request_code("member@example.com")
            self.assertEqual(raised.exception.status_code, 429)
            self.assertEqual(send_email.call_count, 1)

    def test_password_setup_link_request_sends_only_a_hashed_single_use_token(self):
        with patch("app.auth.send_password_setup_link") as send_email:
            result = self.request_magic_link("Member@Example.com")

        token = self.token_from_sent_link(send_email)
        link = self.db.scalar(select(EmailLoginLink))
        self.assertEqual(result["delivery_mode"], "smtp")
        self.assertIn("password setup link has been sent", result["detail"])
        self.assertNotIn(token, str(result))
        self.assertIsNotNone(link)
        assert link is not None
        self.assertEqual(link.email, "member@example.com")
        self.assertEqual(link.token_hash, _hash_email_token(token, _auth_secret()))
        self.assertEqual(len(token), 43)

    def test_password_setup_link_sets_password_and_cannot_be_reused(self):
        with patch("app.auth.send_password_setup_link") as send_email:
            self.request_magic_link()
        token = self.token_from_sent_link(send_email)

        result, response = self.set_password_from_link(token)

        self.assertTrue(result["authenticated"])
        self.assertEqual(result["user"]["email"], "member@example.com")
        self.assertIn(f"{SESSION_COOKIE}=", response.headers["set-cookie"])
        user = self.db.scalar(select(AuthUser).where(AuthUser.email == "member@example.com"))
        assert user is not None
        assert user.password_hash is not None
        self.assertTrue(_verify_password("correct-horse-battery", user.password_hash))
        linked_email = self.db.scalar(select(Email).where(Email.address == "member@example.com"))
        assert linked_email is not None
        self.assertTrue(linked_email.verified)
        with self.assertRaises(HTTPException) as raised:
            self.set_password_from_link(token)
        self.assertEqual(raised.exception.status_code, 400)

    def test_expired_password_setup_link_is_rejected(self):
        with patch("app.auth.send_password_setup_link") as send_email:
            self.request_magic_link()
        token = self.token_from_sent_link(send_email)
        link = self.db.scalar(select(EmailLoginLink))
        assert link is not None
        link.expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
        self.db.commit()

        with self.assertRaises(HTTPException) as raised:
            self.set_password_from_link(token)
        self.assertEqual(raised.exception.status_code, 400)

    def test_password_setup_link_request_is_throttled_and_unknown_email_is_not_sent(self):
        with patch("app.auth.send_password_setup_link") as send_email:
            self.request_magic_link()
            with self.assertRaises(HTTPException) as raised:
                self.request_magic_link()
            self.assertEqual(raised.exception.status_code, 429)
            self.assertEqual(send_email.call_count, 1)

        with patch("app.auth.send_password_setup_link") as send_email:
            self.request_magic_link("unknown@example.com")
        send_email.assert_not_called()
        self.assertIsNone(
            self.db.scalar(select(EmailLoginLink).where(EmailLoginLink.email == "unknown@example.com"))
        )

    def test_valid_code_sets_password_and_creates_authenticated_session(self):
        with patch("app.auth.send_login_email") as send_email:
            self.request_code()
            code = send_email.call_args.args[1]

        result, response = self.setup_password("member@example.com", code)

        self.assertTrue(result["authenticated"])
        self.assertEqual(result["user"]["email"], "member@example.com")
        self.assertEqual(result["user"]["person_id"], self.person.id)
        self.assertEqual(result["user"]["role"], "member")
        user = self.db.scalar(select(AuthUser).where(AuthUser.email == "member@example.com"))
        self.assertIsNotNone(user)
        assert user is not None
        self.assertEqual(user.person_id, self.person.id)
        self.assertNotEqual(user.password_hash, "correct-horse-battery")
        assert user.password_hash is not None
        self.assertTrue(_verify_password("correct-horse-battery", user.password_hash))
        set_cookie = response.headers["set-cookie"]
        self.assertIn(f"{SESSION_COOKIE}=", set_cookie)
        self.assertIn("httponly", set_cookie.lower())
        self.assertIn("samesite=lax", set_cookie.lower())
        cookie_value = set_cookie.split(";", 1)[0].split("=", 1)[1]
        authenticated_request = Request({
            "type": "http",
            "method": "GET",
            "scheme": "http",
            "server": ("127.0.0.1", 8000),
            "client": ("127.0.0.1", 12345),
            "path": "/api/auth/me",
            "query_string": b"",
            "headers": [(b"cookie", f"{SESSION_COOKIE}={cookie_value}".encode())],
        })
        session = get_auth_session(authenticated_request, self.db)
        self.assertTrue(session["authenticated"])
        self.assertEqual(session.get("user"), {
            "email": "member@example.com",
            "person_id": self.person.id,
            "role": "member",
        })

        with self.assertRaises(HTTPException) as raised:
            self.setup_password("member@example.com", code)
        self.assertEqual(raised.exception.status_code, 400)

    def test_password_login_accepts_correct_password_and_rejects_wrong_password(self):
        with patch("app.auth.send_password_setup_link") as send_email:
            self.request_magic_link()
        token = self.token_from_sent_link(send_email)
        self.set_password_from_link(token)

        request = Request({
            "type": "http",
            "method": "POST",
            "scheme": "http",
            "server": ("127.0.0.1", 8000),
            "client": ("127.0.0.1", 12345),
            "path": "/api/auth/password/login",
            "query_string": b"",
            "headers": [],
        })
        response = Response()
        result = login_with_password(
            PasswordLoginRequest(email="member@example.com", password="correct-horse-battery"),
            request,
            response,
            self.db,
        )
        self.assertTrue(result["authenticated"])
        self.assertIn(f"{SESSION_COOKIE}=", response.headers["set-cookie"])

        with self.assertRaises(HTTPException) as raised:
            login_with_password(
                PasswordLoginRequest(email="member@example.com", password="wrong-password"),
                request,
                Response(),
                self.db,
            )
        self.assertEqual(raised.exception.status_code, 401)

    def test_existing_account_can_reset_password_with_a_new_code(self):
        with patch("app.auth.send_login_email") as send_email:
            self.request_code()
            first_code = send_email.call_args.args[1]
        self.setup_password("member@example.com", first_code)

        challenge = self.db.scalar(select(EmailLoginChallenge))
        assert challenge is not None
        challenge.created_at = challenge.created_at - timedelta(seconds=61)
        self.db.commit()
        with patch("app.auth.send_login_email") as send_email:
            self.request_code()
            recovery_code = send_email.call_args.args[1]
        self.setup_password("member@example.com", recovery_code, "a-new-password-phrase")

        user = self.db.scalar(select(AuthUser).where(AuthUser.email == "member@example.com"))
        assert user is not None and user.password_hash is not None
        self.assertTrue(_verify_password("a-new-password-phrase", user.password_hash))
        self.assertFalse(_verify_password("correct-horse-battery", user.password_hash))

    def test_expired_code_is_rejected(self):
        with patch("app.auth.send_login_email") as send_email:
            self.request_code()
            code = send_email.call_args.args[1]

        challenge = self.db.scalar(select(EmailLoginChallenge))
        assert challenge is not None
        challenge.expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
        self.db.commit()

        request = Request({
            "type": "http",
            "method": "POST",
            "scheme": "http",
            "server": ("127.0.0.1", 8000),
            "client": ("127.0.0.1", 12345),
            "path": "/api/auth/password/setup",
            "query_string": b"",
            "headers": [],
        })
        with self.assertRaises(HTTPException) as raised:
            self.setup_password("member@example.com", code)
        self.assertEqual(raised.exception.status_code, 400)

    def test_logout_clears_the_session_cookie(self):
        request = Request({
            "type": "http",
            "method": "POST",
            "scheme": "http",
            "server": ("127.0.0.1", 8000),
            "client": ("127.0.0.1", 12345),
            "path": "/api/auth/logout",
            "query_string": b"",
            "headers": [],
        })
        response = Response()
        result = logout(request, response)
        self.assertFalse(result["authenticated"])
        set_cookie = response.headers["set-cookie"]
        self.assertIn("max-age=0", set_cookie.lower())
        self.assertIn("httponly", set_cookie.lower())

    def test_invalid_code_increments_attempt_count(self):
        with patch("app.auth.send_login_email") as send_email:
            self.request_code()
            actual_code = send_email.call_args.args[1]

        wrong_code = "000000" if actual_code != "000000" else "000001"
        with self.assertRaises(HTTPException) as raised:
            self.setup_password("member@example.com", wrong_code)
        self.assertEqual(raised.exception.status_code, 400)
        challenge = self.db.scalar(select(EmailLoginChallenge))
        assert challenge is not None
        self.assertEqual(challenge.attempt_count, 1)

    def test_missing_smtp_configuration_fails_without_sending(self):
        os.environ.pop("PMS_SMTP_HOST")
        with patch("app.auth.send_login_email") as send_email:
            with self.assertRaises(HTTPException) as raised:
                self.request_code()
        self.assertEqual(raised.exception.status_code, 503)
        send_email.assert_not_called()
        self.assertEqual(self.db.scalar(select(EmailLoginChallenge)), None)

    def test_smtp_authentication_failure_has_actionable_error(self):
        settings = SMTPSettings(
            host="smtp.example.test",
            port=587,
            sender="noreply@example.com",
            username="smtp-login",
            password="smtp-key",
            use_ssl=False,
            starttls=True,
        )

        with patch("app.auth.ssl.create_default_context"), patch("app.auth.smtplib.SMTP") as smtp:
            connection = smtp.return_value
            connection.__enter__.return_value = connection
            connection.login.side_effect = smtplib.SMTPAuthenticationError(
                535,
                b"Authentication credentials invalid",
            )
            with self.assertRaises(HTTPException) as raised:
                send_login_email("member@example.com", "123456", settings)

        self.assertEqual(raised.exception.status_code, 502)
        self.assertIn("SMTP login and SMTP key", raised.exception.detail)

    def test_console_delivery_logs_code_only_in_opt_in_mode(self):
        os.environ["PMS_AUTH_EMAIL_MODE"] = "console"
        with self.assertLogs("app.auth", level="INFO") as logs:
            result = self.request_code()

        self.assertEqual(result["delivery_mode"], "console")
        self.assertTrue(any("Development password setup code for member@example.com:" in line for line in logs.output))
        self.assertNotIn("code", result)
        challenge = self.db.scalar(select(EmailLoginChallenge))
        self.assertIsNotNone(challenge)

    def test_unmatched_email_is_not_sent_a_code(self):
        with patch("app.auth.send_login_email") as send_email:
            result = self.request_code("unknown@example.com")
        self.assertIn("verification code has been sent", result["detail"])
        send_email.assert_not_called()
        self.assertEqual(self.db.scalar(select(EmailLoginChallenge)), None)

    def test_ambiguous_people_email_is_not_sent_a_code(self):
        duplicate = Person(
            organization_id=self.person.organization_id,
            first_name="Another",
            last_name="Member",
        )
        self.db.add(duplicate)
        self.db.flush()
        self.db.add(Email(person_id=duplicate.id, address="member@example.com"))
        self.db.commit()

        with patch("app.auth.send_login_email") as send_email:
            result = self.request_code()
        self.assertIn("verification code has been sent", result["detail"])
        send_email.assert_not_called()
        self.assertEqual(self.db.scalar(select(EmailLoginChallenge)), None)

    def test_allowlisted_admin_can_bootstrap_without_a_people_record(self):
        os.environ["PMS_ADMIN_EMAILS"] = "bootstrap@example.com"
        with patch("app.auth.send_login_email") as send_email:
            self.request_code("bootstrap@example.com")
            code = send_email.call_args.args[1]

        result, response = self.setup_password("bootstrap@example.com", code)

        self.assertTrue(result["authenticated"])
        self.assertEqual(result["user"]["role"], "admin")
        self.assertIsNone(result["user"]["person_id"])
        cookie_value = response.headers["set-cookie"].split(";", 1)[0].split("=", 1)[1]
        authenticated_request = Request({
            "type": "http",
            "method": "GET",
            "scheme": "http",
            "server": ("127.0.0.1", 8000),
            "client": ("127.0.0.1", 12345),
            "path": "/api/auth/me",
            "query_string": b"",
            "headers": [(b"cookie", f"{SESSION_COOKIE}={cookie_value}".encode())],
        })
        session = get_auth_session(authenticated_request, self.db)
        self.assertTrue(session["authenticated"])
        self.assertEqual(session.get("user"), {
            "email": "bootstrap@example.com",
            "person_id": None,
            "role": "admin",
        })
        require_admin(authenticated_request, get_current_auth_user(authenticated_request, self.db), self.db)

    def test_admin_access_comes_only_from_the_server_allowlist(self):
        user = AuthUser(email="member@example.com", person_id=self.person.id)
        request = self.make_request("/api/admin")
        os.environ["PMS_ADMIN_EMAILS"] = " MEMBER@example.com, admin@example.com "
        self.assertEqual(admin_email_allowlist(), {"member@example.com", "admin@example.com"})
        require_admin(request, user, self.db)
        os.environ["PMS_ADMIN_EMAILS"] = "other@example.com"
        with self.assertRaises(HTTPException) as raised:
            require_admin(request, user, self.db)
        self.assertEqual(raised.exception.status_code, 403)

    def test_local_any_credentials_mode_creates_a_local_admin_session(self):
        os.environ["PMS_AUTH_ALLOW_ANY_CREDENTIALS_LOCAL"] = "true"
        request = self.make_request("/api/auth/password/login")
        response = Response()

        result = login_with_password(
            PasswordLoginRequest(email="temporary@example.com", password="anything"),
            request,
            response,
            self.db,
        )

        self.assertTrue(result["authenticated"])
        self.assertEqual(result["user"]["email"], "temporary@example.com")
        self.assertEqual(result["user"]["role"], "admin")
        user = self.db.scalar(select(AuthUser).where(AuthUser.email == "temporary@example.com"))
        self.assertIsNotNone(user)
        assert user is not None
        self.assertIsNone(user.password_hash)
        cookie_value = response.headers["set-cookie"].split(";", 1)[0].split("=", 1)[1]
        authenticated_request = self.make_request(
            "/api/auth/me",
            headers=[(b"cookie", f"{SESSION_COOKIE}={cookie_value}".encode())],
        )
        self.assertTrue(get_auth_session(authenticated_request, self.db)["authenticated"])
        require_admin(authenticated_request, get_current_auth_user(authenticated_request, self.db), self.db)

    def test_dashboard_added_admin_can_set_password_and_sign_in_without_a_people_record(self):
        os.environ["PMS_ADMIN_EMAILS"] = "bootstrap@example.com"
        creator = AuthUser(email="bootstrap@example.com", person_id=None)
        created = create_admin(
            AdminEmailCreate(email="staff@example.com"),
            creator,
            self.db,
        )
        self.assertEqual(created["email"], "staff@example.com")
        self.assertEqual(created["source"], "dashboard")
        self.assertEqual(
            {admin["email"] for admin in list_admins(self.db)},
            {"bootstrap@example.com", "staff@example.com"},
        )

        with patch("app.auth.send_password_setup_link") as send_email:
            self.request_magic_link("staff@example.com")
        token = self.token_from_sent_link(send_email)
        setup_result, _ = self.set_password_from_link(token)
        self.assertEqual(setup_result["user"]["role"], "admin")
        user = self.db.scalar(select(AuthUser).where(AuthUser.email == "staff@example.com"))
        assert user is not None
        require_admin(self.make_request("/api/admins"), user, self.db)

        delete_admin(created["id"], creator, self.db)
        self.assertEqual(
            {admin["email"] for admin in list_admins(self.db)},
            {"bootstrap@example.com"},
        )
        with self.assertRaises(HTTPException) as raised:
            require_admin(self.make_request("/api/admins"), user, self.db)
        self.assertEqual(raised.exception.status_code, 403)

        os.environ["PMS_ADMIN_EMAILS"] = ""
        solo_admin = create_admin(
            AdminEmailCreate(email="solo@example.com"),
            creator,
            self.db,
        )
        with self.assertRaises(HTTPException) as raised:
            delete_admin(solo_admin["id"], AuthUser(email="solo@example.com"), self.db)
        self.assertEqual(raised.exception.status_code, 409)

    def test_dashboard_admin_initial_password_is_hashed_and_usable(self):
        os.environ["PMS_ADMIN_EMAILS"] = "bootstrap@example.com"
        created = create_admin(
            AdminEmailCreate(
                email="initial-password@example.com",
                password="Initial-Password-42",
            ),
            AuthUser(email="bootstrap@example.com"),
            self.db,
        )
        user = self.db.scalar(
            select(AuthUser).where(AuthUser.email == "initial-password@example.com")
        )
        assert user is not None
        self.assertNotEqual(user.password_hash, "Initial-Password-42")
        self.assertTrue(_verify_password("Initial-Password-42", user.password_hash))
        self.assertNotIn("password", created)

        updated = update_admin_password(
            created["id"],
            AdminPasswordUpdate(password="Updated-Password-43"),
            self.db,
        )
        self.assertNotIn("password", updated)
        self.assertFalse(_verify_password("Initial-Password-42", user.password_hash))
        self.assertTrue(_verify_password("Updated-Password-43", user.password_hash))

        result = login_with_password(
            PasswordLoginRequest(
                email="initial-password@example.com",
                password="Updated-Password-43",
            ),
            self.make_request("/api/auth/password/login"),
            Response(),
            self.db,
        )
        self.assertEqual(result["user"]["role"], "admin")

    def test_local_any_credentials_mode_rejects_non_local_requests(self):
        os.environ["PMS_AUTH_ALLOW_ANY_CREDENTIALS_LOCAL"] = "true"
        payload = PasswordLoginRequest(email="temporary@example.com", password="anything")
        response = Response()
        remote_request = self.make_request(
            "/api/auth/password/login",
            client_host="192.0.2.10",
        )
        with self.assertRaises(HTTPException) as raised:
            login_with_password(payload, remote_request, response, self.db)
        self.assertEqual(raised.exception.status_code, 401)

        os.environ["PMS_AUTH_PUBLIC_URL"] = "https://example.com"
        local_request = self.make_request("/api/auth/password/login")
        with self.assertRaises(HTTPException) as raised:
            login_with_password(payload, local_request, Response(), self.db)
        self.assertEqual(raised.exception.status_code, 401)

    def test_passwordless_legacy_user_cannot_reuse_old_session_cookie(self):
        user = AuthUser(email="member@example.com", person_id=self.person.id)
        self.db.add(user)
        self.db.commit()
        cookie = create_session_token(user.id, _auth_secret())
        request = Request({
            "type": "http",
            "method": "GET",
            "scheme": "http",
            "server": ("127.0.0.1", 8000),
            "client": ("127.0.0.1", 12345),
            "path": "/api/auth/me",
            "query_string": b"",
            "headers": [(b"cookie", f"{SESSION_COOKIE}={cookie}".encode())],
        })

        self.assertFalse(get_auth_session(request, self.db)["authenticated"])

    def test_session_signature_and_expiry_are_checked(self):
        secret = _auth_secret()
        issued_at = datetime(2026, 1, 1, tzinfo=timezone.utc)
        token = create_session_token(7, secret, issued_at)
        self.assertEqual(read_session_token(token, secret, issued_at + timedelta(minutes=1)), 7)
        self.assertIsNone(read_session_token(token + "x", secret, issued_at + timedelta(minutes=1)))
        self.assertIsNone(read_session_token(token, secret, issued_at + SESSION_TTL))


if __name__ == "__main__":
    unittest.main()
