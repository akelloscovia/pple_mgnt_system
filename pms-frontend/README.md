# PMS frontend

React + Vite client for the People Management System. It runs independently from the Python API in `pms-backend`.

## Run locally

```powershell
npm install
npm run dev
```

By default the client expects the API at `http://127.0.0.1:8000/api`. Set `VITE_API_URL` in a local `.env` file to override it.

## Stepstone House dashboard module

The staff dashboard also includes a **Stepstone House** navigation item. Set `VITE_STEPSTONE_PORTAL_URL` in the frontend's `.env` file to the deployed Stepstone House URL. The supplied URL is `https://stepstonehouse.afrosoftug.com/`.
