# Honey Chain — Technical & Architectural Decisions

This log records key engineering decisions, trade-offs, and assumptions guiding Honey Chain's incremental evolution.

---

### ADR-001: Preserve & Upgrade Vite + React + TypeScript + Tailwind SPA
- **Decision:** Keep and enhance the existing Vite + React 19 + TypeScript + Tailwind CSS v4 frontend (`frontend/`) rather than rewriting to Next.js.
- **Context:** Honey Chain already has functional role dashboards (`BeekeeperDashboard`, `ProcessorDashboard`, `DistributorDashboard`, `AdminDashboard`, `CustomerPortal`), QR scanning (`jsqr`), data visualization (`recharts`), and the redesigned editorial landing/verification views verified cleanly via TypeScript and Vite production builds.
- **Consequence:** Zero regression to existing working UI; effort focuses on adding missing workflows, consistent loading/empty/error UX, and E2E integration.

### ADR-002: Dual PostgreSQL + SQLite Configuration with Alembic Migrations
- **Decision:** Use SQLAlchemy configured via `DATABASE_URL` to support PostgreSQL in production/staging (`postgresql+psycopg2://...`) while keeping SQLite (`sqlite:///./honeychain.db`) as the zero-setup local fallback, and introduce **Alembic** migrations (`backend/alembic/`) instead of SQLite-only `ALTER TABLE` startup checks.
- **Context:** Reviewers and evaluators run the platform locally without always provisioning a PostgreSQL server, yet final deployment targets PostgreSQL with proper schema migrations.
- **Consequence:** Every new table (`quality_reports`, `blockchain_transactions`, `qr_codes`) and column is tracked via Alembic `upgrade head` compatible with both engines (`render_as_batch=True`).

### ADR-003: Server-Side Signer Bridge (`ethersBridge.js`) & Strict Anti-Spoofing Policy
- **Decision:** Keep all private keys strictly in server `.env` (`BLOCKCHAIN_PRIVATE_KEY`) and execute Solidity transactions (`HoneyTraceability.sol` on Ethereum Sepolia or local Hardhat EVM) via `backend/app/blockchain.py` -> `blockchain/ethersBridge.js`.
- **Context:** Never expose private keys to browser code or Git; never fabricate transaction hashes or mark batches `Confirmed` unless `tx.wait(1)` returns status `1`.
- **Consequence:** When `.env` credentials are missing/invalid or the signer has 0 ETH, registration fails honestly with structured `error_code` (`MISSING_CONFIG`, `INVALID_CONFIG`, `INSUFFICIENT_SEPOLIA_ETH`, `CONTRACT_NOT_DEPLOYED`, `RPC_CONNECTION_FAILED`). Local automated E2E tests spin up an ephemeral Hardhat EVM node (`http://127.0.0.1:8545`) and explicitly label it as local EVM testing, never Sepolia testnet.

### ADR-004: Decouple Uploaded Lab Documents from Independent Quality Verification
- **Decision:** Move quality verification status into an explicit `QualityReport` review lifecycle (`Submitted` -> `Under Review` -> `Verified` | `Rejected`) controlled only by authorized administrators/verifiers.
- **Context:** Currently `POST /api/processor/batches/{batch_id}/process-and-test` sets `is_independently_verified = True` and `batch.is_quality_certified = True` immediately upon submission, which violates Section 7 ("An uploaded laboratory document must not automatically be treated as independently verified certification").
- **Consequence:** Public verification displays `"Quality report not independently verified"` until an administrator reviews and sets status to `Verified`.

### ADR-005: Strict Separation of Real ESP32 Hardware Telemetry vs Demo Mode
- **Decision:** Keep an explicit `is_simulated` boolean on every `SensorReading` row and surface a visible `DEMO / SIMULATED DATA` indicator whenever no live `is_simulated = False` ESP32 telemetry exists for a device.
- **Context:** Mixing simulated and physical hardware telemetry misleads users.
- **Consequence:** Physical ESP32 nodes calling `POST /api/iot/telemetry` with their registered `device_serial` + `api_key` write `is_simulated = False` and automatically switch the UI to Live Hardware mode while generating in-app alert notifications on threshold violations.

### ADR-006: `.env`-Driven SMTP Email Verification & Google OAuth with Safe Dev Fallback
- **Decision:** Implement email verification tokens and Google OAuth ID-token sign-in configurable via `.env` (`SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `GOOGLE_CLIENT_ID`), with an explicit development preview/fallback banner when external credentials are absent.
- **Context:** Enables testing all authentication flows locally without external SMTP/Google Cloud credentials while remaining production-ready when keys are supplied.
