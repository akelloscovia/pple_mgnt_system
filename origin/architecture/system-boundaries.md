# System boundaries

## PMS

- **Frontend:** React 18 and Vite. Staff, member, and public Church Center-style pages are in `pms-frontend/src/App.jsx`.
- **Backend:** Synchronous FastAPI and SQLAlchemy in `pms-backend`. SQLite is the local default; `PMS_DATABASE_URL` can select another SQLAlchemy database.
- **Authentication:** PMS sessions use the `church_center_session` HttpOnly cookie. The staff application currently requires an allowlisted administrator. Authenticated member accounts can access their linked member profile.
- **Primary domain:** Organizations, people, contact methods, households, notes, saved lists, forms and workflows.

## AXON Health

- **Frontend:** React 19, TypeScript, React Router and Vite.
- **Backend:** Async FastAPI and SQLAlchemy. PostgreSQL is documented for deployment; SQLite is supported for local development. Alembic manages schema migrations.
- **Authentication:** AXON staff use bearer access tokens with email verification codes. Residents use a distinct token flow for resident messaging.
- **Primary domain:** Staff assignments, clients and care stages, family services, houses and beds, appointments, referrals, logs, fees, documents, work tracking, inbox, messaging, reports and AI Ask workflows.

## Important boundary

PMS `Person` records and AXON `Client` records represent different domain concepts and use different identifiers and lifecycle rules. Do not equate or synchronize them without an approved mapping and migration plan.

Likewise, PMS cookie sessions and AXON bearer tokens are not interchangeable. The embedded AXON portal performs its own authentication. The PMS iframe only combines navigation and display.
