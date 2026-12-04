# Honey Chain — Database Schema & Migration Design

Honey Chain uses **SQLAlchemy ORM** configured to support **PostgreSQL** in production (`DATABASE_URL=postgresql+psycopg2://...`) with **SQLite** fallback (`sqlite:///./honeychain.db`) for zero-dependency local development, managed through **Alembic** database migrations *(Phase 2 implementation target)*.

---

## 1. Entity-Relationship Diagram

```mermaid
erDiagram
    USERS ||--o| BEEKEEPER_PROFILES : "has profile"
    USERS ||--o{ APIARIES : "owns"
    USERS ||--o{ HONEY_BATCHES : "harvests"
    USERS ||--o{ NOTIFICATIONS : "receives"
    USERS ||--o{ AUDIT_LOGS : "triggers"
    USERS ||--o{ FAVORITE_BATCHES : "saves"

    APIARIES ||--o{ BEEHIVES : "contains"
    APIARIES ||--o{ HONEY_BATCHES : "originates"
    APIARIES ||--o{ IOT_DEVICES : "hosts"

    BEEHIVES ||--o{ HIVE_INSPECTIONS : "logged in"
    BEEHIVES ||--o{ IOT_DEVICES : "monitored by"
    BEEHIVES ||--o{ SENSOR_READINGS : "measured for"

    HONEY_BATCHES ||--o| PROCESSING_RECORDS : "processed via"
    HONEY_BATCHES ||--o{ QUALITY_REPORTS : "tested in"
    HONEY_BATCHES ||--o| PACKAGING_RECORDS : "packaged as"
    HONEY_BATCHES ||--o{ SUPPLY_CHAIN_EVENTS : "tracks lifecycle"
    HONEY_BATCHES ||--o{ BLOCKCHAIN_TRANSACTIONS : "anchored by"
    HONEY_BATCHES ||--o| QR_CODES : "identified by"
    HONEY_BATCHES ||--o{ SUSPICIOUS_REPORTS : "flagged in"

    IOT_DEVICES ||--o{ SENSOR_READINGS : "emits"

    USERS {
        int id PK
        string email UK
        string hashed_password
        string full_name
        string role
        bool is_active
        bool is_approved
        bool is_verified
        string oauth_provider "planned"
        datetime created_at
    }

    HONEY_BATCHES {
        int id PK
        string batch_id UK
        string product_name
        int beekeeper_id FK
        int apiary_id FK
        int assigned_processor_id FK "planned"
        int assigned_distributor_id FK "planned"
        string honey_variety
        string harvest_date
        float harvest_quantity_kg
        string current_stage
        string record_hash
        string blockchain_tx_hash
        int block_number
        string blockchain_status
        bool is_blockchain_registered
        bool is_approved_by_admin
        bool is_quality_certified
        bool is_public
    }

    QUALITY_REPORTS {
        int id PK "planned dedicated table"
        int batch_id FK
        int submitted_by_user_id FK
        float moisture_percent
        float sugar_ratio
        float acidity_meq_kg
        float hmf_value_mg_kg
        string lab_name
        string certificate_number
        string report_file_url
        string review_status "Submitted|Under Review|Verified|Rejected"
        int reviewed_by_user_id FK
        text review_notes
    }

    SUPPLY_CHAIN_EVENTS {
        int id PK
        int batch_id FK
        string stage
        string event_title
        text description
        string actor_name
        string actor_role
        string location
        datetime timestamp
        string document_hash
        string blockchain_tx_hash
        int block_number
    }

    BLOCKCHAIN_TRANSACTIONS {
        int id PK "planned dedicated ledger table"
        int batch_id FK
        string action_type
        string tx_hash UK
        int block_number
        string network
        string contract_address
        string status
        datetime confirmed_at
    }

    QR_CODES {
        int id PK "planned dedicated table"
        int batch_id FK
        string verify_url
        string image_path
        int scan_count
        datetime created_at
    }
```

---

## 2. Currently Implemented Tables (`backend/app/models.py`)

| Table | Primary Key & Unique Indexes | Foreign Keys | Purpose |
|---|---|---|---|
| `users` | `id` (PK), `email` (Unique Index) | — | Core accounts (`admin`, `beekeeper`, `processor`, `distributor`, `customer`, `guest`), Argon2 password hashes, approval/active flags, password reset token hash & expiry. |
| `beekeeper_profiles` | `id` (PK), `license_number` (Unique) | `user_id` -> `users.id` (Unique) | Farm name, apiculture license, bio, experience, certification status. |
| `apiaries` | `id` (PK), `apiary_code` (Unique Index) | `beekeeper_id` -> `users.id` | Farm apiary sites (`API-2026-XXX`), GPS coordinates, altitude, flora, bee species. |
| `beehives` | `id` (PK), `hive_code` (Unique Index) | `apiary_id` -> `apiaries.id` | Individual colonies (`HIVE-XX`), hive type, queen status, colony strength, health. |
| `hive_inspections` | `id` (PK) | `beehive_id` -> `beehives.id` | Historical colony inspections (queen seen, brood pattern, honey stores, pests/diseases, actions). |
| `honey_batches` | `id` (PK), `batch_id` (Unique Index) | `beekeeper_id` -> `users.id`, `apiary_id` -> `apiaries.id` | Master honey batch record (`HNY-2026-XXXX`), 4-section harvest/storage metadata, SHA-256 `record_hash`, blockchain confirmation fields, visibility (`is_public`), lifecycle `current_stage`. |
| `processing_records` | `id` (PK) | `batch_id` -> `honey_batches.id` (Unique) | Filtration, purification, temperature, lab metrics (moisture, sugar ratio, acidity, HMF, diastase), lab name, certificate metadata. |
| `packaging_records` | `id` (PK) | `batch_id` -> `honey_batches.id` (Unique) | Bottle count, bottle size (g), packaging type, best-before date, GTIN barcode. |
| `supply_chain_events` | `id` (PK) | `batch_id` -> `honey_batches.id` | Append-only event history (`stage`, `event_title`, `actor_name`, `actor_role`, `location`, `timestamp`, `document_hash`, `blockchain_tx_hash`, `block_number`). |
| `iot_devices` | `id` (PK), `device_serial` (Unique Index) | `apiary_id` -> `apiaries.id`, `beehive_id` -> `beehives.id` | Registered ESP32 sensor nodes, per-device `api_key`, firmware, battery, RSSI, `last_seen`. |
| `sensor_readings` | `id` (PK), `timestamp` (Index) | `device_id` -> `iot_devices.id`, `beehive_id` -> `beehives.id` | Time-series temperature, humidity, weight, acoustic frequency, alert flags, and `is_simulated` separation flag. |
| `notifications` | `id` (PK) | `user_id` -> `users.id` | In-app notification center entries (`type`, `title`, `message`, `link`, `is_read`). |
| `audit_logs` | `id` (PK) | `user_id` -> `users.id` | Immutable security and workflow audit trail (`action`, `entity_type`, `entity_id`, `details`, `ip_address`). |
| `favorite_batches` | `id` (PK) | `user_id` -> `users.id` | Customer saved/favorite honey batches. |
| `suspicious_reports` | `id` (PK) | — (`batch_id` string) | Consumer-submitted tampering/mismatch reports (`Under Review`, `Resolved`, `Dismissed`). |

---

## 3. Planned Schema Additions (Phase 2 — Alembic Migration)

1. **`users` columns**: `email_verification_token_hash`, `email_verification_expires_at`, `verified_at`, `oauth_provider`, `oauth_subject_id`, plus default `is_approved=False` for newly registered `beekeeper`, `processor`, and `distributor` accounts until approved by Admin.
2. **`honey_batches` columns**: `assigned_processor_id` (`FK -> users.id`), `assigned_distributor_id` (`FK -> users.id`), `unit_of_measurement` (default `"kg"`).
3. **`quality_reports` table**: Dedicated quality report entity decoupled from `processing_records` so multiple lab submissions/revisions can be tracked with strict `review_status` (`Submitted` -> `Under Review` -> `Verified` | `Rejected`), `reviewed_by_id`, `reviewed_at`, and `review_notes`.
4. **`blockchain_transactions` table**: Dedicated transaction ledger table tracking every `registerBatch` and `addBatchEvent` attempt (`tx_hash`, `block_number`, `network`, `contract_address`, `status`, `error_code`, `created_at`).
5. **`qr_codes` table**: Tracks generated QR seal metadata (`batch_id`, `verify_url`, `image_path`, `scan_count`, `last_scanned_at`).
6. **`distribution_records` / custody fields**: Captures warehouse name, vehicle/carrier ID, transit temperature/notes, and delivery proof document URL.

---

## 4. Integrity & Security Rules

- **No Destructive Overwrites**: Batch events write new rows to `supply_chain_events` and `audit_logs`; confirmed blockchain batches reject edits to core manifest fields (`409` / `400`).
- **Cascading & Foreign Keys**: `Apiary -> Beehive -> HiveInspection` and `HoneyBatch -> SupplyChainEvent` maintain relational integrity with `ForeignKey` constraints.
- **Migration Strategy**: Replace ad-hoc `ensure_schema_columns()` SQLite-only checks with versioned **Alembic** migrations supporting both PostgreSQL and SQLite (`render_as_batch=True`).
