import datetime
import os

from app.auth import hash_password
from app.database import SessionLocal
from app.models import User, UserRole


def main() -> None:
    email = os.getenv("HONEYCHAIN_ADMIN_EMAIL", "").strip().lower()
    password = os.getenv("HONEYCHAIN_ADMIN_PASSWORD", "")
    full_name = os.getenv("HONEYCHAIN_ADMIN_NAME", "").strip()
    if not email or not password or not full_name:
        raise SystemExit(
            "Set HONEYCHAIN_ADMIN_EMAIL, HONEYCHAIN_ADMIN_PASSWORD, and HONEYCHAIN_ADMIN_NAME."
        )
    if len(password) < 12:
        raise SystemExit("HONEYCHAIN_ADMIN_PASSWORD must be at least 12 characters.")

    with SessionLocal() as db:
        if db.query(User).filter(User.email == email).first():
            raise SystemExit(f"An account already exists for {email}.")
        db.add(
            User(
                email=email,
                hashed_password=hash_password(password),
                full_name=full_name,
                role=UserRole.ADMIN,
                is_active=True,
                is_approved=True,
                is_verified=True,
                verified_at=datetime.datetime.utcnow(),
            )
        )
        db.commit()
    print(f"Created administrator account for {email}.")


if __name__ == "__main__":
    main()
