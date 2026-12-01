# PMS backend

FastAPI service backed by SQLite by default. The models follow the supplied people-management schema for the directory, contact methods, households, lookup values, notes, lists, forms, and workflows.

## Run locally

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload
```

The API is available at `http://127.0.0.1:8000`, with interactive docs at `/docs`. The database is created as `pms.sqlite3` in this folder. Set `PMS_DATABASE_URL` to use another SQLAlchemy database URL. Startup creates a generic organization and directory settings only; it does not create sample people or contact information. Add profiles from the frontend when you are ready.

Forms support open, closed, archived, and recently deleted states through `PATCH /api/forms/{id}/status`. New forms can persist their configured fields and settings through `POST /api/forms`, and `GET /api/forms/{id}` returns the saved builder configuration. SQLite startup adds the form lifecycle/settings columns and creates the form-fields table when needed.

Saved lists store rule criteria, whether all or any rules must match, and whether inactive profiles are included. `POST /api/lists/preview` returns the current matching profile count without saving a list; `POST /api/lists` persists the list criteria. SQLite startup adds these settings to existing lists tables.

## Church Center email sign-in

The public Church Center login uses email one-time codes. Before starting the backend, configure:

- `PMS_AUTH_SECRET`: a persistent random secret of at least 32 bytes. Generate one with `py -c "import secrets; print(secrets.token_urlsafe(48))"`.
- `PMS_SMTP_HOST`, `PMS_SMTP_PORT`, and `PMS_EMAIL_FROM`.
- `PMS_SMTP_USER` and `PMS_SMTP_PASSWORD` when the SMTP server requires authentication.
- `PMS_SMTP_STARTTLS` (defaults to `true`) or `PMS_SMTP_USE_SSL` (defaults to `false`).
- `PMS_AUTH_COOKIE_SECURE=true` when TLS is terminated by a reverse proxy. Loopback HTTP development defaults to a non-secure cookie.
- `PMS_ADMIN_EMAILS`: comma-separated email addresses of staff administrators. Allowlisted admins can sign in without a People record to bootstrap access; other member accounts must match a People record.

Keep SMTP credentials, the signing secret, and the admin allowlist in the local environment or secret manager; do not commit them. Member login codes are sent only to email addresses matched to exactly one non-deleted People record. Successful verification links the sign-in account to that profile. Allowlisted administrators are the sole exception and can create an admin-only account to bootstrap the staff application. Other unknown or ambiguous addresses receive no email and get the same generic response as eligible addresses. Codes expire after 10 minutes, allow five attempts, and can be requested once per minute. Successful sign-in uses a 12-hour HttpOnly cookie.

The auth endpoints are `POST /api/auth/email/request`, `POST /api/auth/email/verify`, `GET /api/auth/me`, and `POST /api/auth/logout`. The staff application API requires an authenticated email in `PMS_ADMIN_EMAILS`; member sessions can view their own profile and household at `GET /api/member/profile` and update their phone/address through `PATCH /api/member/profile`. The verified sign-in email is read-only in the member portal. Public Church Center pages and `/api/health` remain public. If SMTP or the signing secret is missing, sign-in fails explicitly rather than pretending that a code was sent.

Run the auth unit tests from this directory with `python -m unittest discover -s tests`.
