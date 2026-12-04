# Honey Chain — System Architecture

**Project:** HONEY CHAIN — Blockchain-Based Honey Traceability and Smart Beekeeping Management System  
**Tagline:** *Every Drop Has a Story.*

---

## 1. High-Level Layered Architecture

Honey Chain separates presentation, API business logic, relational persistence, file storage, and cryptographic blockchain settlement into distinct tiers so no private key or unauthorized state transition ever crosses trust boundaries.

```mermaid
flowchart TB
    subgraph Clients["Client Layer (Responsive Web & Mobile QR)"]
        WebApp["React 19 + TypeScript + Tailwind SPA (Vite)"]
        QRScanner["Mobile Browser / QR Scanner (/verify/BATCH-ID)"]
        ESP32["ESP32 Smart Hive Hardware (Optional / DEMO MODE fallback)"]
    end

    subgraph API["Application & API Layer (FastAPI / Python)"]
        Auth["Auth & RBAC Middleware (JWT + Argon2 + Role Guards)"]
        Routers["Domain Routers: auth, beekeeping, batches, processor, distributor, admin, iot, reports, notifications"]
        ReportGen["Report Engine (ReportLab PDF + openpyxl Excel + CSV)"]
        Bridge["BlockchainService (Canonical SHA-256 + Subprocess Bridge)"]
    end

    subgraph Data["Persistence & Storage Layer"]
        DB["Relational DB (SQLAlchemy ORM: PostgreSQL / SQLite + Alembic Migrations)"]
        Storage["File Storage (/backend/storage: QR PNGs, Lab PDFs, Harvest & Delivery Docs)"]
    end

    subgraph Chain["Blockchain Layer (Solidity + Hardhat + Ethers.js v6)"]
        EthersJS["blockchain/ethersBridge.js (Server Signer Only)"]
        Contract["HoneyTraceability.sol (Ethereum Sepolia Testnet / Local Hardhat EVM)"]
    end

    WebApp -->|HTTPS JSON + Bearer JWT| Auth
    QRScanner -->|Public GET /api/batches/verify/id| Routers
    ESP32 -->|POST /api/iot/telemetry + x-api-key| Routers
    Auth --> Routers
    Routers --> DB
    Routers --> Storage
    Routers --> ReportGen
    Routers --> Bridge
    Bridge -->|JSON stdin/stdout| EthersJS
    EthersJS -->|JSON-RPC + Signed Tx| Contract
```

---

## 2. How the Modules Connect

1. **Public Website & Customer Portal (`LandingPage.tsx`, `CustomerPortal.tsx`, `PublicVerifyPage.tsx`)**
   - Unauthenticated visitors browse the landing page, inspect the public honey catalog (`is_public == true`), and verify any bottle via `/verify/{batch_id}` or live camera/file QR scan (`jsqr`).
   - Private beekeeper contact details (email, phone, personal address, user credentials) are stripped from all public endpoints.

2. **Authentication, RBAC & Governance (`auth.py`, `auth_routes.py`, `admin.py`)**
   - Passwords use Argon2 hashing; sessions use HS256 JWT bearer tokens.
   - Public registration permits `customer`/`guest`, `beekeeper`, `processor`, and `distributor` accounts while explicitly rejecting `admin` self-registration (`403 Forbidden`).
   - Backend `require_roles([...])` dependencies enforce authorization on every API endpoint, independent of frontend UI route guards.
   - *(Planned Phase upgrade)* Business roles (`beekeeper`, `processor`, `distributor`) require explicit administrator approval (`is_approved == true`) plus email verification (`is_verified`) and optional Google OAuth driven via `.env`.

3. **Beekeeping & Harvest Origin (`beekeeping.py`, `BeekeeperDashboard.tsx`, `HoneyBatchForm.tsx`)**
   - Beekeepers register farms (`BeekeeperProfile`), apiaries (`API-2026-XXX` with GPS coordinates), individual beehives (`HIVE-...` linked to an apiary), and inspection logs (`HiveInspection`).
   - Harvesting creates a `HoneyBatch` (`HNY-YYYY-XXXX`) storing off-chain metadata, photographs, and a deterministic canonical SHA-256 `record_hash`.

4. **Processing, Quality Control & Admin Oversight (`processor.py`, `admin.py`, `ProcessorDashboard.tsx`, `AdminDashboard.tsx`)**
   - Batches transition along the immutable lifecycle:
     `HARVESTED -> PROCESSING -> QUALITY TESTING -> APPROVED -> PACKAGED -> DISTRIBUTED -> DELIVERED`.
   - Every transition appends a new `SupplyChainEvent` row and an `AuditLog` entry without overwriting historical records.
   - *(Planned Phase upgrade)* Uploading a laboratory document creates a `QualityReport` in `Submitted` state (`Under Review` -> `Verified` / `Rejected` by Admin), ensuring uploaded PDFs are never auto-certified.

5. **Blockchain Integrity & QR Verification (`blockchain.py`, `ethersBridge.js`, `HoneyTraceability.sol`)**
   - **Off-chain:** Images, certificates, notes, and relational links live in SQL + `/storage`.
   - **On-chain:** `HoneyTraceability.sol` stores `batchId`, canonical 64-char `recordHash`, `beekeeperWallet`, `registrationTimestamp`, `currentStage`, and append-only `BatchEvent` structs.
   - **Verification:** `GET /api/batches/verify/{batch_id}` recomputes the canonical SHA-256 hash from DB columns and calls `verifyBatch(batchId, computedHash)` on-chain via `ethersBridge.js`. If unconfigured or unconfirmed, verification honestly reports pending/unverified rather than simulating success.
   - **QR Code:** `qrcode` generates `qr_{batch_id}.png` encoding `/verify/{batch_id}` with configurable host/LAN base URL for cross-device mobile scanning.

6. **Distribution & Custody Chain (`distributor.py`, `DistributorDashboard.tsx`)**
   - Distributors receive approved/packaged batches, record dispatch/warehouse/transit custody transfers, attach delivery proof, and anchor `Dispatched` / `Delivered` events on-chain and in `SupplyChainEvent`.

7. **Smart IoT Monitoring (`iot.py`, `IoTDashboard.tsx`)**
   - Real physical ESP32 devices authenticate via `device_serial` + per-device `api_key` on `POST /api/iot/telemetry`, storing readings with `is_simulated = False`.
   - When no physical device is connected, simulated pulses are flagged `is_simulated = True` and presented under explicit **DEMO / SIMULATED DATA** banners so simulated and hardware telemetry are never conflated.

8. **Analytics, Reports & Notifications (`reports.py`, `reports_routes.py`, `notifications.py`)**
   - Database-computed analytics power Admin and Beekeeper charts.
   - Export center produces PDF authenticity certificates (`ReportLab`), Excel workbooks (`openpyxl`), and CSV ledgers, while in-app notifications alert users to approvals, stage changes, quality reviews, and IoT anomalies.

---

## 3. End-to-End 16-Step Traceability Flow

```mermaid
sequenceDiagram
    participant BK as Beekeeper
    participant AD as Administrator
    participant API as FastAPI Backend
    participant PR as Processor
    participant CH as Sepolia Smart Contract
    participant DI as Distributor
    participant CU as Customer / QR

    BK->>API: 1. Register Beekeeper Account
    AD->>API: 2. Approve Beekeeper Registration
    BK->>API: 3-4. Create Apiary & Beehives
    BK->>API: 5-6. Record Harvest & Create Honey Batch (HNY-2026-XXXX)
    BK->>API: 7. Assign Batch to Processor
    PR->>API: 8-9. Record Processing & Submit Quality Report (Submitted)
    AD->>API: 10. Review & Verify Quality Report (Verified) + Approve Batch
    BK->>API: 11. Trigger On-Chain Registration
    API->>CH: registerBatch(batchId, sha256Hash, metadata)
    CH-->>API: Tx Hash + Block Number (Confirmed)
    API->>API: 12. Generate QR Code (/verify/batch_id)
    PR->>API: Record Packaging (PACKAGED)
    DI->>API: 15. Record Dispatch & Delivery (DISTRIBUTED -> DELIVERED)
    API->>CH: addBatchEvent(Dispatched / Delivered)
    CU->>API: 13-14 & 16. Scan QR -> GET /api/batches/verify/batch_id
    API->>CH: verifyBatch(batchId, recomputedHash)
    CH-->>CU: Authentic Verified Proof + Full Timeline
```
