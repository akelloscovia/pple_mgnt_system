import os
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

from fastapi import HTTPException
from starlette.requests import Request
from starlette.responses import Response
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.auth import (
    SESSION_TTL,
    SESSION_COOKIE,
    _auth_secret,
    admin_email_allowlist,
    create_session_token,
    get_current_auth_user,
    get_auth_session,
    logout,
    read_session_token,
    require_admin,
    request_email_code,
    verify_email_code,
)
from app.database import Base
from app.models import AuthUser, Email, EmailLoginChallenge, Organization, Person
from app.schemas import EmailLoginRequest, EmailLoginVerify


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

    def test_request_persists_only_a_hash_and_throttles_resends(self):
        with patch("app.auth.send_login_email") as send_email:
            result = self.request_code("Member@Example.com")
            self.assertIn("sign-in code has been sent", result["detail"])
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

    def test_valid_code_creates_auth_account_and_sets_http_only_cookie(self):
        with patch("app.auth.send_login_email") as send_email:
            self.request_code()
            code = send_email.call_args.args[1]

        request = Request({
            "type": "http",
            "method": "POST",
            "scheme": "http",
            "server": ("127.0.0.1", 8000),
            "client": ("127.0.0.1", 12345),
            "path": "/api/auth/email/verify",
            "query_string": b"",
            "headers": [],
        })
        response = Response()
        result = verify_email_code(
            EmailLoginVerify(email="member@example.com", code=code),
            request,
            response,
            self.db,
        )

        self.assertTrue(result["authenticated"])
        self.assertEqual(result["user"]["email"], "member@example.com")
        self.assertEqual(result["user"]["person_id"], self.person.id)
        self.assertEqual(result["user"]["role"], "member")
        user = self.db.scalar(select(AuthUser).where(AuthUser.email == "member@example.com"))
        self.assertIsNotNone(user)
        assert user is not None
        self.assertEqual(user.person_id, self.person.id)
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
            verify_email_code(
                EmailLoginVerify(email="member@example.com", code=code),
                request,
                Response(),
                self.db,
            )
        self.assertEqual(raised.exception.status_code, 400)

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
            "path": "/api/auth/email/verify",
            "query_string": b"",
            "headers": [],
        })
        with self.assertRaises(HTTPException) as raised:
            verify_email_code(
                EmailLoginVerify(email="member@example.com", code=code),
                request,
                Response(),
                self.db,
            )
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
        request = Request({
            "type": "http",
            "method": "POST",
            "scheme": "http",
            "server": ("127.0.0.1", 8000),
            "client": ("127.0.0.1", 12345),
            "path": "/api/auth/email/verify",
            "query_string": b"",
            "headers": [],
        })
        with self.assertRaises(HTTPException) as raised:
            verify_email_code(
                EmailLoginVerify(email="member@example.com", code=wrong_code),
                request,
                Response(),
                self.db,
            )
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

    def test_unmatched_email_is_not_sent_a_code(self):
        with patch("app.auth.send_login_email") as send_email:
            result = self.request_code("unknown@example.com")
        self.assertIn("sign-in code has been sent", result["detail"])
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
        self.assertIn("sign-in code has been sent", result["detail"])
        send_email.assert_not_called()
        self.assertEqual(self.db.scalar(select(EmailLoginChallenge)), None)

    def test_allowlisted_admin_can_bootstrap_without_a_people_record(self):
        os.environ["PMS_ADMIN_EMAILS"] = "bootstrap@example.com"
        with patch("app.auth.send_login_email") as send_email:
            self.request_code("bootstrap@example.com")
            code = send_email.call_args.args[1]

        request = Request({
            "type": "http",
            "method": "POST",
            "scheme": "http",
            "server": ("127.0.0.1", 8000),
            "client": ("127.0.0.1", 12345),
            "path": "/api/auth/email/verify",
            "query_string": b"",
            "headers": [],
        })
        response = Response()
        result = verify_email_code(
            EmailLoginVerify(email="bootstrap@example.com", code=code),
            request,
            response,
            self.db,
        )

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
        require_admin(get_current_auth_user(authenticated_request, self.db))

    def test_admin_access_comes_only_from_the_server_allowlist(self):
        user = AuthUser(email="member@example.com", person_id=self.person.id)
        os.environ["PMS_ADMIN_EMAILS"] = " MEMBER@example.com, admin@example.com "
        self.assertEqual(admin_email_allowlist(), {"member@example.com", "admin@example.com"})
        require_admin(user)
        os.environ["PMS_ADMIN_EMAILS"] = "other@example.com"
        with self.assertRaises(HTTPException) as raised:
            require_admin(user)
        self.assertEqual(raised.exception.status_code, 403)

    def test_session_signature_and_expiry_are_checked(self):
        secret = _auth_secret()
        issued_at = datetime(2026, 1, 1, tzinfo=timezone.utc)
        token = create_session_token(7, secret, issued_at)
        self.assertEqual(read_session_token(token, secret, issued_at + timedelta(minutes=1)), 7)
        self.assertIsNone(read_session_token(token + "x", secret, issued_at + timedelta(minutes=1)))
        self.assertIsNone(read_session_token(token, secret, issued_at + SESSION_TTL))


if __name__ == "__main__":
    unittest.main()
