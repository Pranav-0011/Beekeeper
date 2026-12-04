# Honey Chain — API Documentation

**Base Prefix:** `/api`  
**Interactive OpenAPI Docs:** `GET /docs` (Swagger UI) and `GET /redoc`  
**Auth Scheme:** `Authorization: Bearer <JWT>`

> Endpoints marked **[Implemented]** are live in `backend/app/routers/`. Endpoints marked **[Planned]** are scheduled in the implementation roadmap (`PROJECT_STATUS.md`).

---

## 1. Health & System (`/`, `/api/health`)

| Method | Path | Auth | Description | Status |
|---|---|---|---|---|
| `GET` | `/` | Public | Platform banner & blockchain readiness summary | [Implemented] |
| `GET` | `/api/health` | Public | DB connectivity & Sepolia configuration state | [Implemented] |

---

## 2. Authentication & Profile (`/api/auth`)

| Method | Path | Auth | Description | Status |
|---|---|---|---|---|
| `POST` | `/api/auth/register` | Public | Register `beekeeper`, `processor`, `distributor`, `customer`, or `guest` (`admin` forbidden) | [Implemented] |
| `POST` | `/api/auth/login` | Public | Authenticate with email + password, returns JWT + user profile | [Implemented] |
| `POST` | `/api/auth/logout` | Bearer | Audit user logout event | [Implemented] |
| `GET` | `/api/auth/me` | Bearer | Fetch current authenticated user profile | [Implemented] |
| `PUT` | `/api/auth/me` | Bearer | Update profile fields (role locked server-side) | [Implemented] |
| `POST` | `/api/auth/forgot-password` | Public | Generate hashed password reset token with expiry | [Implemented] |
| `POST` | `/api/auth/reset-password` | Public | Reset password using valid token | [Implemented] |
| `POST` | `/api/auth/verify-email` | Public | Verify email token (SMTP `.env` or dev fallback) | [Implemented] |
| `POST` | `/api/auth/resend-verification` | Public | Resend email verification code | [Implemented] |
| `GET` | `/api/auth/oauth-config` | Public | Check Google OAuth and SMTP availability | [Implemented] |
| `POST` | `/api/auth/google` | Public | Exchange Google ID token for Honey Chain JWT (`503` if unset) | [Implemented] |

---

## 3. Beekeeping, Apiaries & Hives (`/api/beekeeping`)

| Method | Path | Roles | Description | Status |
|---|---|---|---|---|
| `GET` | `/api/beekeeping/apiaries` | `beekeeper`, `admin` | List apiaries (scoped to owner for beekeepers) | [Implemented] |
| `POST` | `/api/beekeeping/apiaries` | `beekeeper`, `admin` | Register apiary with GPS & flora metadata | [Implemented] |
| `GET` | `/api/beekeeping/hives` | `beekeeper`, `admin` | List beehives optionally filtered by `apiary_id` | [Implemented] |
| `POST` | `/api/beekeeping/hives` | `beekeeper`, `admin` | Add individual hive to owned apiary | [Implemented] |
| `GET` | `/api/beekeeping/hives/{hive_id}/inspections` | `beekeeper`, `admin` | Get inspection history for a hive | [Implemented] |
| `POST` | `/api/beekeeping/inspections` | `beekeeper`, `admin` | Log hive inspection (queen, brood, pests, stores) | [Implemented] |
| `GET` | `/api/beekeeping/seasonal-calendar` | `beekeeper`, `admin` | Seasonal apiculture activity reference | [Implemented] |

---

## 4. Honey Batches, Blockchain & Verification (`/api/batches`)

| Method | Path | Access | Description | Status |
|---|---|---|---|---|
| `GET` | `/api/batches` | Public / Auth | Public catalog (`is_public == true`) with search, variety, location & sort | [Implemented] |
| `GET` | `/api/batches/my-batches` | `beekeeper`, `admin` | List batches owned by authenticated beekeeper | [Implemented] |
| `GET` | `/api/batches/next-id` | `beekeeper`, `admin` | Preview next unique `HNY-YYYY-XXXX` batch ID | [Implemented] |
| `GET` | `/api/batches/blockchain/config-status` | Public | Check Sepolia RPC, Contract Address, Signer balance (no secrets exposed) | [Implemented] |
| `POST` | `/api/batches/upload` | `beekeeper`, `processor`, `distributor`, `admin` | Upload validated image/PDF (`magic bytes` + extension + size check) | [Implemented] |
| `POST` | `/api/batches` | `beekeeper`, `admin` | Create honey batch with canonical SHA-256 hash & optional Sepolia registration | [Implemented] |
| `PUT` | `/api/batches/{batch_id}` | `beekeeper` (owner), `admin` | Edit unconfirmed batch draft (blocked once confirmed on-chain) | [Implemented] |
| `POST` | `/api/batches/{batch_id}/register-blockchain` | `beekeeper` (owner), `admin` | Register batch on Sepolia (`Pending -> Confirmed` or `Failed` with HTTP `400/409/502/503/504`) | [Implemented] |
| `POST` | `/api/batches/{batch_id}/events` | `beekeeper`, `processor`, `distributor`, `admin` | Append on-chain `addBatchEvent()` for confirmed batches | [Implemented] |
| `POST` | `/api/batches/{batch_id}/stage` | `beekeeper`, `processor`, `distributor`, `admin` | Update lifecycle stage & record supply-chain event | [Implemented] |
| `POST` | `/api/batches/{batch_id}/visibility` | `beekeeper` (owner), `admin` | Toggle public catalog visibility (`is_public`) | [Implemented] |
| `GET` | `/api/batches/{batch_id}/qrcode` | Public | Generate/return QR PNG encoding `/verify/{batch_id}` with optional `base_url` | [Implemented] |
| `GET` | `/api/batches/verify/{batch_id}` | Public | Recompute SHA-256 hash, verify on-chain via `verifyBatch()`, return non-PII provenance | [Implemented] |
| `GET` | `/api/batches/{batch_id}` | Public / Auth | Get batch details (restricted to `is_public` for anonymous/customer users) | [Implemented] |
| `GET` | `/api/batches/favorites` | Auth | List user's favorite batches | [Implemented] |
| `POST` | `/api/batches/{batch_id}/favorite` | Auth | Toggle favorite batch | [Implemented] |
| `GET` | `/api/batches/partners` | `beekeeper`, `admin` | List approved processors & distributors | [Implemented] |
| `POST` | `/api/batches/{batch_id}/assign` | `beekeeper` (owner), `admin` | Assign batch to specific processor / distributor | [Implemented] |

---

## 5. Processing & Quality Control (`/api/processor`)

| Method | Path | Roles | Description | Status |
|---|---|---|---|---|
| `GET` | `/api/processor/batches` | `processor`, `admin` | View batches for processing/testing | [Implemented] |
| `POST` | `/api/processor/batches/{batch_id}/process-and-test` | `processor`, `admin` | Record processing parameters & submit unverified quality lab report | [Implemented] |
| `POST` | `/api/processor/batches/{batch_id}/packaging` | `processor`, `admin` | Record bottling, bottle count/size, GTIN, best-before (requires Approved) | [Implemented] |
| `POST` | `/api/processor/batches/{batch_id}/accept` | `processor`, `admin` | Accept assigned/draft/harvested batch into `Processing` | [Implemented] |
| `GET` | `/api/admin/quality-reports` | `admin` | List submitted quality reports & review statuses | [Implemented] |
| `POST` | `/api/admin/quality-reports/{report_id}/review` | `admin` | Transition quality report (`Under Review -> Verified / Rejected`) | [Implemented] |

---

## 6. Distribution & Logistics (`/api/distributor`)

| Method | Path | Roles | Description | Status |
|---|---|---|---|---|
| `GET` | `/api/distributor/batches` | `distributor`, `admin` | List approved/packaged/distributed/delivered batches | [Implemented] |
| `POST` | `/api/distributor/batches/{batch_id}/dispatch` | `distributor`, `admin` | Record dispatch, carrier, vehicle, custody transfer & event | [Implemented] |
| `POST` | `/api/distributor/batches/{batch_id}/deliver` | `distributor`, `admin` | Confirm final delivery & custody handover | [Implemented] |
| `POST` | `/api/distributor/batches/{batch_id}/receive` | `distributor`, `admin` | Record warehouse intake & custody transfer | [Implemented] |

---

## 7. Smart Beehive IoT (`/api/iot`)

| Method | Path | Access | Description | Status |
|---|---|---|---|---|
| `GET` | `/api/iot/devices` | Public / Auth | List ESP32 nodes with `is_simulated` & `is_hardware_connected` status | [Implemented] |
| `POST` | `/api/iot/devices` | `beekeeper`, `admin` | Register a new ESP32 sensor device and issue API key | [Implemented] |
| `GET` | `/api/iot/devices/{device_id}/telemetry` | Public / Auth | Historical temperature, humidity, weight & acoustic readings | [Implemented] |
| `POST` | `/api/iot/telemetry` | ESP32 (`api_key`) | Hardware telemetry ingestion (`is_simulated=False`) + anomaly alerts | [Implemented] |
| `POST` | `/api/iot/simulate-fluctuation` | Auth/Demo | Inject clearly marked simulated reading (`is_simulated=True`) | [Implemented] |

---

## 8. Administration, Notifications & Reports (`/api/admin`, `/api/notifications`, `/api/reports`)

| Method | Path | Roles | Description | Status |
|---|---|---|---|---|
| `GET` | `/api/admin/metrics` | `admin` | Real DB-computed KPIs, production analytics, stage & variety charts | [Implemented] |
| `GET` | `/api/admin/users` | `admin` | List all platform users & approval/active states | [Implemented] |
| `POST` | `/api/admin/users/{user_id}/toggle-status` | `admin` | Activate or suspend user accounts (self-lockout prevented) | [Implemented] |
| `POST` | `/api/admin/users/{user_id}/approve-beekeeper` | `admin` | Approve beekeeper account | [Implemented] |
| `POST` | `/api/admin/users/{user_id}/approve` | `admin` | Approve any business account (`beekeeper`, `processor`, `distributor`) | [Implemented] |
| `POST` | `/api/admin/batches/{batch_id}/approve` | `admin` | Approve honey batch & log audit event | [Implemented] |
| `POST` | `/api/admin/batches/{batch_id}/reject` | `admin` | Reject honey batch with reason | [Implemented] |
| `GET` | `/api/admin/batches` | `admin` | List all batches across all beekeepers | [Implemented] |
| `GET` | `/api/admin/transactions` | `admin` | Blockchain transaction history & status monitor | [Implemented] |
| `GET` | `/api/admin/audit-logs` | `admin` | Query system security & workflow audit logs | [Implemented] |
| `GET` | `/api/admin/suspicious-reports` | `admin` | View consumer-submitted suspicious reports | [Implemented] |
| `POST` | `/api/admin/suspicious-reports/{report_id}/status` | `admin` | Resolve or dismiss suspicious reports | [Implemented] |
| `GET` | `/api/notifications` | Bearer | Fetch current user's notifications | [Implemented] |
| `POST` | `/api/notifications/{id}/read` | Bearer | Mark notification read | [Implemented] |
| `POST` | `/api/notifications/report-suspicious` | Public / Auth | Submit suspicious honey batch report | [Implemented] |
| `GET` | `/api/reports/ledger` | Scoped | Filterable blockchain/supply-chain ledger entries | [Implemented] |
| `GET` | `/api/reports/ledger/csv` | Scoped | Export CSV compliance ledger | [Implemented] |
| `GET` | `/api/reports/batch/{batch_id}/pdf` | Scoped | Export ReportLab PDF Traceability Certificate | [Implemented] |
| `GET` | `/api/reports/production/excel` | Scoped | Export openpyxl Excel production workbook | [Implemented] |
| `GET` | `/api/reports/public-stats` | Public | Live non-PII platform summary metrics | [Implemented] |
| `GET` | `/api/reports/export/{report_type}/{file_format}` | Auth (`admin`/`beekeeper`/`processor`/`distributor`) | Unified PDF & Excel generator for all 8 compliance reports | [Implemented] |
