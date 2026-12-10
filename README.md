# Honey Chain — Blockchain-Based Honey Traceability & Smart Beekeeping Platform

Honey Chain is a full-stack apiculture, smart hive monitoring, and blockchain traceability web platform built with **React + TypeScript + Tailwind CSS**, **FastAPI + SQLAlchemy (SQLite)**, and **Solidity + Ethers.js (Ethereum Sepolia)**.

---

## Core Modules & Architecture

1. **Authentication & Role-Based Access Control (RBAC)**
   - Secure Argon2 password hashing, JWT Bearer tokens, `Remember Me` persistence, and DB-hashed password reset flow.
   - Strict server-side RBAC isolating **Guest/Customer**, **Beekeeper**, **Processor**, **Distributor**, and **Admin** routes.
   - Public registration enforces non-admin roles (`beekeeper` or `guest`); role self-escalation is blocked on all endpoints.
2. **Beekeeper Dashboard & Multi-Section Batch Registration**
   - Manage apiaries, beehives, inspections, harvests, QR seals, and catalog visibility (`is_public`).
   - Pre-blockchain editing allowed; batches become immutable once confirmed on Ethereum Sepolia.
   - Validated image and laboratory document uploads (`/api/batches/upload` with extension + magic-byte checks).
3. **Ethereum Sepolia Smart Contract (`blockchain/contracts/HoneyTraceability.sol`)**
   - Server-side `ethersBridge.js` bridge executes `registerBatch()`, `verifyBatch()`, `getBatch()`, and `addBatchEvent()` (`Harvested`, `Processed`, `Quality Tested`, `Packaged`, `Dispatched`).
   - Deterministic canonical SHA-256 hashing of batch manifests; batches are **never** marked verified until confirmed on-chain (`Pending` → `Confirmed` / `Failed`).
4. **Public Honey Catalog & QR Code Verification**
   - Displays only batches explicitly marked publicly visible by their beekeeper or an administrator.
   - Search by Batch ID, filter by Honey Type & Location, and sort by Harvest Date.
   - Dynamic cross-device QR generation (`/api/batches/{batch_id}/qrcode?base_url=...`) supporting LAN IP / deployed domains for scanning from another device.
5. **Smart IoT Hive Dashboard**
   - Displays Hive Temperature, Hive Humidity, Hive Status, Last Updated Time, and separate Historical Temperature, Humidity, and Weight charts.
   - Explicitly displays **DEMO / SIMULATED DATA** banners when no physical ESP32 hardware is attached, and switches cleanly to hardware mode when readings arrive via `POST /api/iot/telemetry`.
6. **Admin Dashboard & Compliance Reports / Ledger**
   - Admin governance for users, beekeeper approvals, suspensions, batch approvals, visibility toggles, verification alerts, and Sepolia transaction logs.
   - Filterable Ledger & Reports Center exporting **CSV** (`/api/reports/ledger/csv`), **Excel** (`/api/reports/production/excel`), and **PDF Certificates** (`/api/reports/batch/{batch_id}/pdf`).

---

## Setup Instructions (Local Development)

### Prerequisites
- Python 3.10+
- Node.js 18+ and npm

### 1. Configure Environment Variables (`.env`)
Copy `.env.example` to `.env` in the project root (`d:\project BEE\.env`, excluded from Git via `.gitignore`):
```env
SECRET_KEY="replace-with-a-strong-random-jwt-secret"
DATABASE_URL="sqlite:///./honeychain.db"
SEPOLIA_RPC_URL="https://eth-sepolia.g.alchemy.com/v2/YOUR_API_KEY"
CONTRACT_ADDRESS="YOUR_DEPLOYED_HONEY_TRACEABILITY_ADDRESS"
BLOCKCHAIN_PRIVATE_KEY="YOUR_FUNDED_SEPOLIA_WALLET_PRIVATE_KEY"
PUBLIC_VERIFY_BASE_URL="http://localhost:5173/verify"
```
> Private keys must remain strictly in server-side environment variables (`.env`) and never in frontend source files or version control.

### 2. Install & Deploy the Smart Contract (Sepolia)
```powershell
cd blockchain
npm install
npx hardhat compile
npx hardhat test
npx hardhat run scripts/deploy.js --network sepolia
```
Copy the deployed contract address into `.env` under `CONTRACT_ADDRESS`.

### 3. Run Database Migrations & Start the Backend
```powershell
cd backend
pip install -r requirements.txt
python -m alembic upgrade head
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```
API docs are available at `http://localhost:8000/docs`. Supports PostgreSQL (`DATABASE_URL="postgresql+psycopg2://..."`) and SQLite (`sqlite:///./honeychain.db`). Relative SQLite paths are resolved from the repository root, regardless of the backend's launch directory, so the root `honeychain.db` is used consistently. Set an absolute SQLite path in `DATABASE_URL` to select a different database file.

On Windows, you can start both services from the repository root with `.\run_all.ps1`; it waits for the backend health endpoint before starting the frontend and reuses healthy services. For manual startup, run `python run_backend.py` from the repository root, wait for `http://127.0.0.1:8000/api/health` to return `healthy`, then run `npm run dev` from `frontend`.

### 4. Run the Frontend
```powershell
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`. To scan QR codes from a smartphone on the same Wi-Fi network, use the printed `Network` LAN URL (e.g. `http://192.168.x.x:5173`) inside the QR modal host field.

---

## Deployment Instructions (Production)

1. **Smart Contract**: Deploy `HoneyTraceability.sol` via Hardhat to Ethereum Sepolia (`npx hardhat run scripts/deploy.js --network sepolia`) using a dedicated funded deployer/signer wallet, and authorize any additional registrant addresses via `setAuthorizedRegistrant()`.
2. **Environment & Secrets**: Set `SECRET_KEY`, `DATABASE_URL` (PostgreSQL recommended for production), `SEPOLIA_RPC_URL`, `CONTRACT_ADDRESS`, `BLOCKCHAIN_PRIVATE_KEY`, `IOT_SECRET_API_KEY`, and `PUBLIC_VERIFY_BASE_URL` (e.g., `https://your-domain.com/verify`) in your hosting provider's secret manager (Render / Railway / Fly.io / VM systemd env).
3. **Frontend Build**:
   ```powershell
   cd frontend
   npm ci
   npm run build
   ```
   Deploy `backend/` and `frontend/` as two Vercel projects (see [backend](backend/README.md) and [frontend](frontend/README.md) deployment instructions). Use PostgreSQL and a public Vercel Blob store for persistent production data and uploads.
4. **HTTPS**: Ensure production traffic runs over HTTPS so QR verification links, bearer tokens, and clipboard copy APIs function cleanly across mobile browsers.

---

## Automated Verification Suites

Run these checks locally before deployment:
- **Backend & Security Suite**: `python backend/test_api.py`
- **Blockchain EVM End-to-End Suite**: `python backend/test_blockchain_e2e.py`
- **Full 16-Step Business Workflow Suite**: `python backend/test_16step_workflow.py`
- **Smart Contract Unit Tests**: `cd blockchain; npx hardhat test`
- **Frontend Typecheck & Production Build**: `cd frontend; npx tsc --noEmit; npm run build`
