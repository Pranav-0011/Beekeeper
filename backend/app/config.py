import os
import re
import tempfile
from sqlalchemy.engine import make_url

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
ROOT_ENV_PATH = os.path.join(ROOT_DIR, ".env")


def _load_root_dotenv():
    """Loads root .env variables into process env without overriding explicit shell env vars."""
    if not os.path.exists(ROOT_ENV_PATH):
        return
    try:
        with open(ROOT_ENV_PATH, "r", encoding="utf-8") as fp:
            for line in fp:
                line = line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                k, v = line.split("=", 1)
                key = k.strip()
                val = v.strip().strip('"').strip("'")
                if key and key not in os.environ:
                    os.environ[key] = val
    except Exception:
        pass


_load_root_dotenv()

IS_VERCEL = os.getenv("VERCEL") == "1"


def _normalize_database_url(raw_url: str) -> str:
    """Normalizes database URLs and anchors relative SQLite paths to the repository root."""
    url = (raw_url or "").strip()
    if not url:
        url = "sqlite:///./honeychain.db"
    if url.startswith("postgres://"):
        return "postgresql+psycopg2://" + url[len("postgres://"):]
    if url.startswith("postgresql://") and "+psycopg2" not in url and "+asyncpg" not in url:
        return "postgresql+psycopg2://" + url[len("postgresql://"):]
    if url.startswith("sqlite:"):
        parsed_url = make_url(url)
        database_path = parsed_url.database
        if database_path and database_path != ":memory:" and not os.path.isabs(database_path):
            absolute_path = os.path.abspath(os.path.join(ROOT_DIR, database_path))
            return parsed_url.set(database=absolute_path).render_as_string(hide_password=False)
    return url


class Settings:
    PROJECT_NAME: str = "HiveTrace"
    VERSION: str = "1.0.0"
    API_V1_STR: str = "/api"

    # Secret Key for JWT
    SECRET_KEY: str = os.getenv("SECRET_KEY", "honeychain-ultra-secure-jwt-secret-key-2026-production")
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24 * 7  # 7 days

    # Database (PostgreSQL or SQLite fallback)
    DATABASE_URL: str = _normalize_database_url(os.getenv("DATABASE_URL", "sqlite:///./honeychain.db"))

    # Optional SMTP Email Verification
    SMTP_HOST: str = (os.getenv("SMTP_HOST") or "").strip()
    SMTP_PORT: int = int(os.getenv("SMTP_PORT", "587") or 587)
    SMTP_USER: str = (os.getenv("SMTP_USER") or "").strip()
    SMTP_PASSWORD: str = (os.getenv("SMTP_PASSWORD") or "").strip()
    SMTP_FROM_EMAIL: str = (os.getenv("SMTP_FROM_EMAIL") or "noreply@honeychain.local").strip()

    # Optional Google OAuth
    GOOGLE_CLIENT_ID: str = (os.getenv("GOOGLE_CLIENT_ID") or "").strip()

    # Firebase Admin SDK, Firebase Auth & Realtime Database
    FIREBASE_PROJECT_ID: str = (os.getenv("FIREBASE_PROJECT_ID") or "").strip()
    FIREBASE_CREDENTIALS_PATH: str = (os.getenv("FIREBASE_CREDENTIALS_PATH") or "").strip()
    FIREBASE_CREDENTIALS_JSON: str = (os.getenv("FIREBASE_CREDENTIALS_JSON") or "").strip()
    FIREBASE_DATABASE_URL: str = (os.getenv("FIREBASE_DATABASE_URL") or "").strip()
    FIREBASE_WEB_API_KEY: str = (os.getenv("FIREBASE_WEB_API_KEY") or "").strip()
    FIREBASE_AUTH_DOMAIN: str = (os.getenv("FIREBASE_AUTH_DOMAIN") or "").strip()
    FIREBASE_STORAGE_BUCKET: str = (os.getenv("FIREBASE_STORAGE_BUCKET") or "").strip()
    FIREBASE_APP_ID: str = (os.getenv("FIREBASE_APP_ID") or "").strip()
    FIREBASE_MESSAGING_SENDER_ID: str = (os.getenv("FIREBASE_MESSAGING_SENDER_ID") or "").strip()

    # Blockchain settings (Ethereum Sepolia Testnet via ethers.js)
    SEPOLIA_RPC_URL: str = (os.getenv("SEPOLIA_RPC_URL") or os.getenv("WEB3_RPC_URL") or "").strip()
    WEB3_RPC_URL: str = (os.getenv("WEB3_RPC_URL") or os.getenv("SEPOLIA_RPC_URL") or "").strip()
    CONTRACT_ADDRESS: str = (os.getenv("CONTRACT_ADDRESS") or "").strip()
    BLOCKCHAIN_PRIVATE_KEY: str = (os.getenv("BLOCKCHAIN_PRIVATE_KEY") or "").strip()

    # IoT Device API Token
    IOT_SECRET_API_KEY: str = os.getenv("IOT_SECRET_API_KEY", "honeychain-iot-esp32-auth-token-9981")

    # Frontend & QR Code base URLs
    FRONTEND_APP_URL: str = os.getenv("FRONTEND_APP_URL", "http://localhost:5173")
    PUBLIC_VERIFY_BASE_URL: str = os.getenv("PUBLIC_VERIFY_BASE_URL", "http://localhost:5173/verify")

    # Storage dir for generated QR codes & reports
    STORAGE_DIR: str = (
        os.path.join(tempfile.gettempdir(), "hivetrace-storage")
        if IS_VERCEL
        else os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "storage")
    )

    @staticmethod
    def validate_blockchain_env() -> dict:
        """
        Validates Sepolia RPC URL, Contract Address, and Private Key at startup or on demand.
        Checks both live process env and root .env without returning private key contents.
        """
        _load_root_dotenv()
        rpc_url = (os.getenv("SEPOLIA_RPC_URL") or os.getenv("WEB3_RPC_URL") or "").strip()
        contract_addr = (os.getenv("CONTRACT_ADDRESS") or "").strip()
        priv_key = (os.getenv("BLOCKCHAIN_PRIVATE_KEY") or "").strip()

        missing = []
        invalid = []

        if not rpc_url:
            missing.append("SEPOLIA_RPC_URL (or WEB3_RPC_URL)")
        elif not rpc_url.startswith(("http://", "https://", "ws://", "wss://")):
            invalid.append("SEPOLIA_RPC_URL must start with http://, https://, ws://, or wss://")

        if not contract_addr:
            missing.append("CONTRACT_ADDRESS")
        elif not re.fullmatch(r"0x[a-fA-F0-9]{40}", contract_addr):
            invalid.append("CONTRACT_ADDRESS must be a valid 42-character Ethereum address (0x...)")

        if not priv_key:
            missing.append("BLOCKCHAIN_PRIVATE_KEY")
        else:
            raw_hex = priv_key[2:] if priv_key.startswith(("0x", "0X")) else priv_key
            if not re.fullmatch(r"[a-fA-F0-9]{64}", raw_hex):
                invalid.append("BLOCKCHAIN_PRIVATE_KEY must be a valid 64-hex-character Ethereum private key")

        return {
            "env_file_exists": os.path.exists(ROOT_ENV_PATH),
            "configured": len(missing) == 0 and len(invalid) == 0,
            "missing_config": missing,
            "invalid_config": invalid,
            "rpc_configured": bool(rpc_url),
            "contract_address_set": bool(contract_addr),
            "private_key_set": bool(priv_key),
        }


settings = Settings()
if IS_VERCEL:
    if settings.DATABASE_URL.startswith("sqlite:"):
        raise RuntimeError("Set DATABASE_URL to a persistent PostgreSQL database for Vercel deployments.")
    if not os.getenv("SECRET_KEY") or settings.SECRET_KEY == "honeychain-ultra-secure-jwt-secret-key-2026-production":
        raise RuntimeError("Set a unique SECRET_KEY in the Vercel project environment.")
    if not os.getenv("IOT_SECRET_API_KEY"):
        raise RuntimeError("Set IOT_SECRET_API_KEY in the Vercel project environment.")

os.makedirs(settings.STORAGE_DIR, exist_ok=True)
os.makedirs(os.path.join(settings.STORAGE_DIR, "qrcodes"), exist_ok=True)
os.makedirs(os.path.join(settings.STORAGE_DIR, "reports"), exist_ok=True)
os.makedirs(os.path.join(settings.STORAGE_DIR, "uploads"), exist_ok=True)
