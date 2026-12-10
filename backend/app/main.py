import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.config import IS_VERCEL, settings
from app.database import Base, SessionLocal, engine, ensure_schema_columns
from app.firebase_service import firebase_service
from app.seed_data import seed_database
from app.routers import (
    auth_routes,
    batches,
    beekeeping,
    processor,
    distributor,
    iot,
    admin,
    reports_routes,
    notifications,
)

# Initialize database tables and non-destructive schema updates
Base.metadata.create_all(bind=engine)
ensure_schema_columns()

app = FastAPI(
    title="HiveTrace - Decentralized Honey Traceability & Smart Beekeeping API",
    description="Enterprise apiculture, IoT hive monitoring, and blockchain-based provenance verification.",
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc"
)

# CORS setup
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Static file serving for QR codes and reports
app.mount("/storage", StaticFiles(directory=settings.STORAGE_DIR), name="storage")

# Include Routers
app.include_router(auth_routes.router, prefix=settings.API_V1_STR)
app.include_router(batches.router, prefix=settings.API_V1_STR)
app.include_router(beekeeping.router, prefix=settings.API_V1_STR)
app.include_router(processor.router, prefix=settings.API_V1_STR)
app.include_router(distributor.router, prefix=settings.API_V1_STR)
app.include_router(iot.router, prefix=settings.API_V1_STR)
app.include_router(admin.router, prefix=settings.API_V1_STR)
app.include_router(reports_routes.router, prefix=settings.API_V1_STR)
app.include_router(notifications.router, prefix=settings.API_V1_STR)

@app.on_event("startup")
def on_startup():
    # Register Firebase Realtime Database ORM sync listeners and validate Firebase config
    firebase_service.register_sqlalchemy_listeners()
    fb_status = firebase_service.get_status(verify_live=False)
    if fb_status["configured"]:
        print(f"[Firebase Startup Check] Connected to {fb_status['project_id']} RTDB ({fb_status['database_url']}).")
    else:
        print(f"[Firebase Startup Check] Firebase not configured: {fb_status['init_error']}")

    # Validate blockchain environment configuration cleanly at startup
    env_check = settings.validate_blockchain_env()
    if not env_check["configured"]:
        issues = env_check["missing_config"] + env_check["invalid_config"]
        print(f"[Blockchain Startup Check] Ethereum Sepolia not configured yet: {'; '.join(issues)}")
    else:
        print(f"[Blockchain Startup Check] Ethereum Sepolia env validated for contract {os.getenv('CONTRACT_ADDRESS')}.")

    if not IS_VERCEL:
        # Automatically seed showcase data for local development.
        try:
            seed_database()
        except Exception as e:
            print(f"Startup seed notice: {e}")

    if fb_status["configured"]:
        try:
            with SessionLocal() as sync_db:
                res = firebase_service.sync_all_from_db(sync_db, force=False)
                if res.get("synced"):
                    print(f"[Firebase RTDB Initial Sync] Synced database collections to RTDB: {res.get('counts')}")
        except Exception as e:
            print(f"[Firebase RTDB Initial Sync Notice] {e}")

@app.get("/")
def root():
    from app.blockchain import blockchain_service
    cfg = blockchain_service.get_configuration_status()
    fb = firebase_service.get_status(verify_live=False)
    return {
        "project": "HiveTrace",
        "tagline": "From hive to home.",
        "status": "Operational",
        "version": "1.0.0",
        "docs": "/docs",
        "firebase_configured": fb["configured"],
        "firebase_project": fb["project_id"],
        "blockchain_mode": "Ethereum Sepolia Testnet (Configured)" if cfg.get("configured") else "Ethereum Sepolia Testnet (Configuration Required)",
    }

@app.get("/api/health")
def health():
    from app.blockchain import blockchain_service
    cfg = blockchain_service.get_configuration_status()
    fb = firebase_service.get_status(verify_live=False)
    return {
        "status": "healthy",
        "system": "HiveTrace Apiculture & Blockchain Core",
        "database": "Connected",
        "firebase_configured": fb["configured"],
        "firebase_auth_enabled": fb["auth_enabled"],
        "firebase_rtdb_url": fb["database_url"],
        "blockchain_configured": bool(cfg.get("configured")),
        "blockchain_ledger": cfg.get("network", "Ethereum Sepolia Testnet"),
    }
