# HiveTrace API

## Deploy the backend to Vercel

Create a Vercel project from this repository and set its **Root Directory** to
`backend`. Vercel detects the FastAPI application in `index.py` and installs
the dependencies in `requirements.txt`. Keep the Python runtime at 3.12 or
newer.

Configure these environment variables for every environment you deploy:

- `DATABASE_URL`: a persistent PostgreSQL connection string. SQLite is rejected
  in Vercel because function filesystems are ephemeral.
- `SECRET_KEY`: a unique, high-entropy JWT signing secret.
- `IOT_SECRET_API_KEY`: a unique device authentication secret.
- `BLOB_STORE_ID` and Blob credentials: connect a **public** Vercel Blob store
  to the project. Uploaded images and certificates are stored there.
- `FRONTEND_APP_URL`: the deployed frontend origin.
- `PUBLIC_VERIFY_BASE_URL`: the deployed frontend URL ending in `/verify`.

Add the blockchain and optional email/OAuth variables only if those integrations
are configured. Database migrations must be applied to PostgreSQL before
serving traffic. Demo data is not automatically seeded in Vercel deployments.
The API caps individual image and certificate uploads at 3 MB on Vercel to fit
the serverless request payload limit.

Run migrations from `backend/` with `DATABASE_URL` set to the production
connection string:

```powershell
python -m alembic upgrade head
```

Demo users are not created automatically. Provision the first administrator
once, from a trusted local machine with `DATABASE_URL` set to the same database:

```powershell
$env:HONEYCHAIN_ADMIN_EMAIL = "admin@example.com"
$env:HONEYCHAIN_ADMIN_NAME = "HiveTrace Administrator"
$env:HONEYCHAIN_ADMIN_PASSWORD = "use-a-unique-password-of-at-least-12-characters"
python create_admin.py
```

Deploy the frontend as a second Vercel project with **Root Directory** `frontend`
and set `VITE_API_BASE_URL` to this backend's URL ending in `/api`. Because
frontend environment variables are embedded at build time, redeploy it after
changing the API URL.

The local-storage-directory fallback is temporary on Vercel; files written there
do not survive function recycling. Production uploads use Blob. The
ethers.js bridge is a Node subprocess located in the repository's `blockchain/`
directory, so blockchain transaction submission needs a separately deployed
Node bridge or a non-serverless backend host.
