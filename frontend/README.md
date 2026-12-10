# HiveTrace frontend

## Local development

```powershell
npm ci
npm run dev
```

By default, the frontend calls `/api` and Vite proxies `/api` and `/storage` to
`http://127.0.0.1:8000`. To use another local API server, set
`VITE_API_BASE_URL` in a local `.env` file to its API base URL, including `/api`.

## Deploy to Vercel

1. Import the repository in Vercel and set **Root Directory** to `frontend`.
2. Keep the **Vite** framework preset and default build settings (`npm run build`,
   output directory `dist`).
3. Add the environment variable `VITE_API_BASE_URL` for **Production**, **Preview**,
   and any other environments you deploy. Set it to the publicly reachable HTTPS
   FastAPI URL including `/api`, for example `https://api.example.com/api`.
   Also set `VITE_SERVERLESS_UPLOAD_LIMITS=true` to keep base64 uploads within
   Vercel Function request limits.
4. Deploy. `vercel.json` routes client-side pages such as `/verify/:batchId` back
   to the app entry point.

The API URL is embedded in the frontend at build time, so redeploy after changing
it. The API server must be hosted separately from this static Vite frontend and
must allow requests from the deployed Vercel domain. Its database and uploaded
files also need persistent production storage. Keep secrets such as database
credentials and blockchain keys on the API host; never add them as `VITE_*`
variables.
