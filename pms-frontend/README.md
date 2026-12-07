# PMS frontend

React + Vite client for the People Management System. It runs independently from the Python API in `pms-backend`.

## Run locally

```powershell
npm install
npm run dev
```

By default the client expects the API at `http://127.0.0.1:8000/api`. Set `VITE_API_URL` in a local `.env` file to override it.

## AXON Health dashboard module

The staff dashboard includes an **AXON Health** navigation item. Set `VITE_AXON_PORTAL_URL` in the frontend's local `.env` file to the URL serving the AXON portal. The module is embedded in the PMS dashboard, while AXON keeps its own frontend, API, database, and sign-in for this integration milestone.

For local development, run the AXON API on port `8001` and its Vite frontend on port `5174`. Configure the AXON frontend's `VITE_API_BASE_URL` as `http://127.0.0.1:8001/api/v1`, and set the PMS frontend's `VITE_AXON_PORTAL_URL` as `http://localhost:5174`. Keep the AXON API's database and secrets separate from PMS. The AXON API must allow the AXON frontend origin in CORS settings.

In production, configure `VITE_AXON_PORTAL_URL` to the deployed AXON portal, allow that portal's origin in AXON API CORS, and configure the AXON web server's Content-Security-Policy `frame-ancestors` to allow the PMS origin. The apps do not share sign-in, user roles, client records, or databases yet; do not treat the dashboard embedding as single sign-on or data synchronization.
