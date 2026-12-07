# AXON Health dashboard integration

## Current implementation

PMS has an **AXON Health** item in its staff navigation. Selecting it renders the AXON portal in an iframe. The AXON URL is read from the PMS frontend build-time variable `VITE_AXON_PORTAL_URL`.

The iframe keeps the AXON application boundary intact:

- PMS continues using its own API and database.
- AXON continues using its own API and database.
- PMS sign-in does not grant AXON access. Users sign in to AXON inside the embedded portal.
- No PMS-to-AXON role mapping, person/client mapping, or data synchronization is implemented.

## Local development

Use distinct ports so the two APIs can run at the same time:

| Service | Suggested address |
| --- | --- |
| PMS frontend | `http://localhost:5173` |
| PMS API | `http://127.0.0.1:8000/api` |
| AXON frontend | `http://localhost:5174` |
| AXON API | `http://127.0.0.1:8001/api/v1` |

Set these local frontend variables:

```dotenv
# pms-frontend/.env
VITE_AXON_PORTAL_URL=http://localhost:5174

# axon_health/frontend/.env
VITE_API_BASE_URL=http://127.0.0.1:8001/api/v1
```

Start the AXON backend on port `8001`, then its Vite frontend on port `5174`. Keep each backend's database and secret configuration separate. The AXON API must allow the AXON frontend origin through CORS.

See `pms-frontend/README.md` and `axon_health/backend/README.md` for complete application setup instructions.

## Production requirements

1. Build PMS with `VITE_AXON_PORTAL_URL` set to the deployed AXON frontend URL.
2. Deploy AXON frontend and API independently, with the AXON frontend configured to call its own API.
3. Configure AXON API CORS for the AXON frontend origin.
4. Configure the AXON web server's Content-Security-Policy `frame-ancestors` to allow the PMS origin.
5. Use HTTPS for both deployed applications.
6. Preserve AXON authentication and role/assignment checks; iframe embedding is not an authorization mechanism.

## Future integration decisions

Before attempting single sign-on or shared records, define:

- Which system owns staff identity and role assignments.
- How PMS administrator/member accounts map to AXON admin, manager, coordinator and volunteer roles.
- Whether a PMS person can ever map to an AXON client, and which attributes are allowed to synchronize.
- Data ownership, conflict handling, audit requirements and migration/backfill behavior.
- A secure server-side identity/token exchange if seamless sign-in is required.
