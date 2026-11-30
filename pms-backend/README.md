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

Forms support open, closed, archived, and recently deleted states through `PATCH /api/forms/{id}/status`. New forms can persist their configured fields and settings through `POST /api/forms`, and `GET /api/forms/{id}` returns the saved builder configuration. SQLite startup adds the form lifecycle/settings columns and creates the form-fields table when needed. Admin access filtering is not available until form permissions and admin accounts are configured.

Saved lists store rule criteria, whether all or any rules must match, and whether inactive profiles are included. `POST /api/lists/preview` returns the current matching profile count without saving a list; `POST /api/lists` persists the list criteria. SQLite startup adds these settings to existing lists tables.
