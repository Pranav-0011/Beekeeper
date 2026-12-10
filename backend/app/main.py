import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.config import IS_VERCEL, settings
from app.database import Base, engine, ensure_schema_columns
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

@app.get("/")
def root():
    from app.blockchain import blockchain_service
    cfg = blockchain_service.get_configuration_status()
    return {
        "project": "HiveTrace",
        "tagline": "From hive to home.",
        "status": "Operational",
        "version": "1.0.0",
        "docs": "/docs",
        "blockchain_mode": "Ethereum Sepolia Testnet (Configured)" if cfg.get("configured") else "Ethereum Sepolia Testnet (Configuration Required)",
    }

@app.get("/api/health")
def health():
    from app.blockchain import blockchain_service
    cfg = blockchain_service.get_configuration_status()
    return {
        "status": "healthy",
        "system": "HiveTrace Apiculture & Blockchain Core",
        "database": "Connected",
        "blockchain_configured": bool(cfg.get("configured")),
        "blockchain_ledger": cfg.get("network", "Ethereum Sepolia Testnet"),
    }
