# PMS backend

FastAPI service backed by SQLite by default. The models follow the supplied people-management schema for the directory, contact methods, households, lookup values, notes, lists, forms, and workflows.

## Run locally

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
# Fill in the local .env values before using email sign-in.
uvicorn app.main:app --reload --env-file .env
```

The API is available at `http://127.0.0.1:8000`, with interactive docs at `/docs`. The database is created as `pms.sqlite3` in this folder. Set `PMS_DATABASE_URL` to use another SQLAlchemy database URL. Startup creates a generic organization and directory settings only; it does not create sample people or contact information. Add profiles from the frontend when you are ready.

Forms support open, closed, archived, and recently deleted states through `PATCH /api/forms/{id}/status`. New forms can persist their configured fields and settings through `POST /api/forms`, and `GET /api/forms/{id}` returns the saved builder configuration. SQLite startup adds the form lifecycle/settings columns and creates the form-fields table when needed.

Saved lists store rule criteria, whether all or any rules must match, and whether inactive profiles are included. `POST /api/lists/preview` returns the current matching profile count without saving a list; `POST /api/lists` persists the list criteria. SQLite startup adds these settings to existing lists tables.

## Church Center email and password sign-in

The public Church Center login uses an email and password. Signing in does not require an email code or link. A one-time email link is used only when a user first sets or later resets their password; the link expires after 10 minutes and can only be used once. Configure:

- `PMS_AUTH_SECRET`: a persistent random secret of at least 32 bytes. Generate one with `py -c "import secrets; print(secrets.token_urlsafe(48))"`.
- `PMS_AUTH_ALLOW_ANY_CREDENTIALS_LOCAL=true` enables a temporary local-testing sign-in that accepts any valid email and non-empty password. It only works when the request client, request host, and `PMS_AUTH_PUBLIC_URL` are all loopback addresses. Keep it unset or `false` outside local development; it is disabled by default.
- `PMS_AUTH_PUBLIC_URL`: the public frontend origin used in email links (defaults to `http://127.0.0.1:5173` for local development).
- `PMS_SMTP_HOST`, `PMS_SMTP_PORT`, and `PMS_EMAIL_FROM`.
- `PMS_SMTP_USER` and `PMS_SMTP_PASSWORD` when the SMTP server requires authentication.
- `PMS_SMTP_STARTTLS` (defaults to `true`) or `PMS_SMTP_USE_SSL` (defaults to `false`).
- `PMS_AUTH_EMAIL_MODE=console` to print password setup/reset links in the backend terminal during local development instead of sending email. The default is `smtp`; do not enable console delivery in production.
- `PMS_AUTH_COOKIE_SECURE=true` when TLS is terminated by a reverse proxy. Loopback HTTP development defaults to a non-secure cookie.
- `PMS_ADMIN_EMAILS`: optional comma-separated bootstrap administrators. You can also add and remove staff administrators in the staff dashboard under **Staff access**, optionally setting or editing an initial password; dashboard-managed accounts are stored in the application database. Passwords are hashed and can’t be retrieved; admins can send a setup/reset link later. Dashboard-added admins can sign in without a People record, while member accounts must match a People record.

Keep SMTP credentials and the signing secret in the local environment or secret manager; do not commit them. Password setup/reset links are sent only to email addresses matched to exactly one non-deleted People record or approved as administrators. Following a link sets or resets the password and verifies the linked email. Administrators can create an admin-only account to bootstrap the staff application. Other unknown or ambiguous addresses receive no email and get the same generic response as eligible addresses. Links expire after 10 minutes and can be requested once per minute. Sessions use a 12-hour HttpOnly cookie.

For Brevo, copy `.env.example` to `.env`, verify your sender address with Brevo, and retrieve the SMTP login and SMTP key from Brevo's **SMTP & API** settings. Set `PMS_EMAIL_FROM` to your verified sender address, `PMS_SMTP_USER` to the SMTP login, and `PMS_SMTP_PASSWORD` to the SMTP key (not an API key). The template uses Brevo's SMTP relay with STARTTLS on port 587. Keep `.env` local and restart the backend after changing it. See [Brevo's SMTP relay documentation](https://developers.brevo.com/docs/smtp-integration) for credential and connection details.

The auth endpoints are `POST /api/auth/password/login`, `POST /api/auth/email/request` (setup/reset link), `POST /api/auth/password/setup`, `GET /api/auth/me`, and `POST /api/auth/logout`. The staff application API requires an authenticated administrator; member sessions can view their own profile and household at `GET /api/member/profile` and update their phone/address through `PATCH /api/member/profile`. The verified sign-in email is read-only in the member portal. Public Church Center pages and `/api/health` remain public. If SMTP or the signing secret is missing, password setup/reset fails explicitly rather than pretending that a link was sent.

Run the auth unit tests from this directory with `python -m unittest discover -s tests`.
