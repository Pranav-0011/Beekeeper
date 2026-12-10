import hashlib
import os
import datetime
import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError, InvalidHashError
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.orm import Session
from app.config import settings
from app.database import get_db
from app.models import User

security = HTTPBearer(auto_error=False)
_ph = PasswordHasher()

def hash_password(password: str) -> str:
    return _ph.hash(password)

def _legacy_sha256_hash(password: str) -> str:
    salt = "honeychain_secure_salt_2026"
    return hashlib.sha256((password + salt).encode('utf-8')).hexdigest()

def verify_password(plain_password: str, hashed_password: str) -> bool:
    if not hashed_password:
        return False
    if hashed_password.startswith("$argon2"):
        try:
            return _ph.verify(hashed_password, plain_password)
        except (VerifyMismatchError, InvalidHashError):
            return False
    # Backwards-compatible verification for existing seeded SHA-256 hashes
    return _legacy_sha256_hash(plain_password) == hashed_password

def needs_rehash(hashed_password: str) -> bool:
    if not hashed_password or not hashed_password.startswith("$argon2"):
        return True
    return _ph.check_needs_rehash(hashed_password)

def create_access_token(data: dict, expires_delta: datetime.timedelta = None) -> str:
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.datetime.utcnow() + expires_delta
    else:
        expire = datetime.datetime.utcnow() + datetime.timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)
    return encoded_jwt

def _resolve_user_from_token(token: str, db: Session) -> User | None:
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        email: str = payload.get("sub")
        if email:
            user = db.query(User).filter(User.email == email).first()
            if user:
                return user
    except jwt.PyJWTError:
        pass

    # Fallback: accept native Firebase ID tokens issued by Firebase Auth
    try:
        from app.firebase_service import firebase_service

        if firebase_service.is_configured():
            decoded = firebase_service.verify_id_token(token)
            uid = decoded.get("uid") or decoded.get("sub")
            fb_email = (decoded.get("email") or "").strip().lower()
            if uid:
                user = db.query(User).filter(User.firebase_uid == uid).first()
                if user:
                    return user
            if fb_email:
                user = db.query(User).filter(User.email == fb_email).first()
                if user:
                    if uid and not user.firebase_uid:
                        user.firebase_uid = uid
                        db.commit()
                    return user
    except Exception:
        pass
    return None


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
    db: Session = Depends(get_db)
) -> User:
    if not credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token required",
            headers={"WWW-Authenticate": "Bearer"},
        )
    user = _resolve_user_from_token(credentials.credentials, db)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Inactive user account",
        )
    return user

def get_optional_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
    db: Session = Depends(get_db),
) -> User | None:
    if not credentials:
        return None
    user = _resolve_user_from_token(credentials.credentials, db)
    if not user or not user.is_active:
        return None
    return user


def require_roles(allowed_roles: list[str]):
    def role_checker(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role not in allowed_roles and current_user.role != "admin":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Access forbidden: requires one of roles {allowed_roles}",
            )
        if current_user.role in {"beekeeper", "processor", "distributor"} and not current_user.is_approved:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Your {current_user.role} account is pending administrator approval.",
            )
        return current_user
    return role_checker
