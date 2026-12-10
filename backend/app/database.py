from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker, declarative_base
from app.config import settings

# For SQLite, check_same_thread=False is needed for multi-threaded FastAPI workers
is_sqlite = settings.DATABASE_URL.startswith("sqlite")
connect_args = {"check_same_thread": False} if is_sqlite else {}
engine_kwargs = {"connect_args": connect_args, "echo": False}
if not is_sqlite:
    engine_kwargs["pool_pre_ping"] = True

engine = create_engine(settings.DATABASE_URL, **engine_kwargs)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()


def ensure_schema_columns():
    """Safely adds newly introduced columns to existing SQLite tables (Alembic handles PostgreSQL/full migrations)."""
    if not is_sqlite:
        return
    with engine.begin() as conn:
        cols = {row[1] for row in conn.execute(text("PRAGMA table_info(users)")).fetchall()}
        migrations = [
            ("village_city", "ALTER TABLE users ADD COLUMN village_city VARCHAR(150)"),
            ("state", "ALTER TABLE users ADD COLUMN state VARCHAR(150)"),
            ("reset_code_hash", "ALTER TABLE users ADD COLUMN reset_code_hash VARCHAR(255)"),
            ("reset_code_expires_at", "ALTER TABLE users ADD COLUMN reset_code_expires_at DATETIME"),
            ("email_verification_token_hash", "ALTER TABLE users ADD COLUMN email_verification_token_hash VARCHAR(255)"),
            ("email_verification_expires_at", "ALTER TABLE users ADD COLUMN email_verification_expires_at DATETIME"),
            ("verified_at", "ALTER TABLE users ADD COLUMN verified_at DATETIME"),
            ("oauth_provider", "ALTER TABLE users ADD COLUMN oauth_provider VARCHAR(50)"),
            ("oauth_subject_id", "ALTER TABLE users ADD COLUMN oauth_subject_id VARCHAR(255)"),
            ("wallet_address", "ALTER TABLE users ADD COLUMN wallet_address VARCHAR(100)"),
            ("bio", "ALTER TABLE users ADD COLUMN bio TEXT"),
            ("firebase_uid", "ALTER TABLE users ADD COLUMN firebase_uid VARCHAR(128)"),
        ]
        for col_name, ddl in migrations:
            if col_name not in cols:
                conn.execute(text(ddl))

        batch_cols = {row[1] for row in conn.execute(text("PRAGMA table_info(honey_batches)")).fetchall()}
        batch_migrations = [
            ("assigned_processor_id", "ALTER TABLE honey_batches ADD COLUMN assigned_processor_id INTEGER"),
            ("assigned_distributor_id", "ALTER TABLE honey_batches ADD COLUMN assigned_distributor_id INTEGER"),
            ("unit_of_measurement", "ALTER TABLE honey_batches ADD COLUMN unit_of_measurement VARCHAR(20) DEFAULT 'kg'"),
            ("is_blockchain_registered", "ALTER TABLE honey_batches ADD COLUMN is_blockchain_registered BOOLEAN DEFAULT 1"),
            ("harvest_location", "ALTER TABLE honey_batches ADD COLUMN harvest_location VARCHAR(255)"),
            ("gps_coordinates", "ALTER TABLE honey_batches ADD COLUMN gps_coordinates VARCHAR(120)"),
            ("flower_source", "ALTER TABLE honey_batches ADD COLUMN flower_source VARCHAR(255)"),
            ("honey_colour", "ALTER TABLE honey_batches ADD COLUMN honey_colour VARCHAR(100)"),
            ("processing_date", "ALTER TABLE honey_batches ADD COLUMN processing_date VARCHAR(50)"),
            ("storage_info", "ALTER TABLE honey_batches ADD COLUMN storage_info VARCHAR(255)"),
            ("description", "ALTER TABLE honey_batches ADD COLUMN description TEXT"),
            ("harvest_images_json", "ALTER TABLE honey_batches ADD COLUMN harvest_images_json TEXT"),
            ("lab_certificate_url", "ALTER TABLE honey_batches ADD COLUMN lab_certificate_url VARCHAR(500)"),
            ("hive_id_code", "ALTER TABLE honey_batches ADD COLUMN hive_id_code VARCHAR(100)"),
            ("collection_method", "ALTER TABLE honey_batches ADD COLUMN collection_method VARCHAR(150)"),
            ("beekeeper_observations", "ALTER TABLE honey_batches ADD COLUMN beekeeper_observations TEXT"),
            ("created_by_user_id", "ALTER TABLE honey_batches ADD COLUMN created_by_user_id INTEGER"),
            ("created_by_name", "ALTER TABLE honey_batches ADD COLUMN created_by_name VARCHAR(255)"),
            ("wallet_address", "ALTER TABLE honey_batches ADD COLUMN wallet_address VARCHAR(100)"),
            ("blockchain_status", "ALTER TABLE honey_batches ADD COLUMN blockchain_status VARCHAR(50) DEFAULT 'Not Registered'"),
            ("blockchain_network", "ALTER TABLE honey_batches ADD COLUMN blockchain_network VARCHAR(100)"),
            ("blockchain_registered_at", "ALTER TABLE honey_batches ADD COLUMN blockchain_registered_at DATETIME"),
            ("blockchain_error", "ALTER TABLE honey_batches ADD COLUMN blockchain_error TEXT"),
            ("is_public", "ALTER TABLE honey_batches ADD COLUMN is_public BOOLEAN DEFAULT 1"),
        ]
        for col_name, ddl in batch_migrations:
            if col_name not in batch_cols:
                conn.execute(text(ddl))

        sensor_cols = {row[1] for row in conn.execute(text("PRAGMA table_info(sensor_readings)")).fetchall()}
        if "is_simulated" not in sensor_cols:
            conn.execute(text("ALTER TABLE sensor_readings ADD COLUMN is_simulated BOOLEAN DEFAULT 1"))

        apiary_cols = {row[1] for row in conn.execute(text("PRAGMA table_info(apiaries)")).fetchall()}
        apiary_migrations = [
            ("address", "ALTER TABLE apiaries ADD COLUMN address VARCHAR(300)"),
            ("village_city", "ALTER TABLE apiaries ADD COLUMN village_city VARCHAR(150)"),
            ("state", "ALTER TABLE apiaries ADD COLUMN state VARCHAR(150)"),
            ("apiary_type", "ALTER TABLE apiaries ADD COLUMN apiary_type VARCHAR(80) DEFAULT 'Stationary'"),
            ("updated_at", "ALTER TABLE apiaries ADD COLUMN updated_at DATETIME"),
        ]
        for col_name, ddl in apiary_migrations:
            if col_name not in apiary_cols:
                conn.execute(text(ddl))

        hive_cols = {row[1] for row in conn.execute(text("PRAGMA table_info(beehives)")).fetchall()}
        hive_migrations = [
            ("hive_name", "ALTER TABLE beehives ADD COLUMN hive_name VARCHAR(150)"),
            ("installation_date", "ALTER TABLE beehives ADD COLUMN installation_date VARCHAR(50)"),
            ("location", "ALTER TABLE beehives ADD COLUMN location VARCHAR(200)"),
            ("notes", "ALTER TABLE beehives ADD COLUMN notes TEXT"),
            ("image_url", "ALTER TABLE beehives ADD COLUMN image_url VARCHAR(500)"),
            ("updated_at", "ALTER TABLE beehives ADD COLUMN updated_at DATETIME"),
        ]
        for col_name, ddl in hive_migrations:
            if col_name not in hive_cols:
                conn.execute(text(ddl))


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
