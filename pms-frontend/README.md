# PMS frontend

React + Vite client for the People Management System. It runs independently from the Python API in `pms-backend`.

## Run locally

```powershell
npm install
npm run dev
```

By default the client expects the API at `http://127.0.0.1:8000/api`. Set `VITE_API_URL` in a local `.env` file to override it.
