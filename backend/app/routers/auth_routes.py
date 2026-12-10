import base64
import datetime
import hashlib
import os
import re
import secrets
import smtplib
import uuid
from email.message import EmailMessage
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from app.config import IS_VERCEL, settings
from app.database import get_db
from app.firebase_service import firebase_service, sanitize_rtdb_key
from app.storage import store_public_file
from app.models import User, BeekeeperProfile, HoneyBatch, UserRole, AuditLog, Notification
from app.schemas import (
    UserLogin,
    UserRegister,
    UserProfileUpdate,
    UserAvatarUpload,
    TokenResponse,
    ForgotPasswordRequest,
    ResetPasswordRequest,
    VerifyEmailRequest,
    ResendVerificationRequest,
    GoogleAuthRequest,
    FirebaseAuthLoginRequest,
)
from app.auth import (
    hash_password,
    verify_password,
    needs_rehash,
    create_access_token,
    get_current_user,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])

EMAIL_REGEX = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
BUSINESS_APPROVAL_ROLES = {UserRole.BEEKEEPER, UserRole.PROCESSOR, UserRole.DISTRIBUTOR}


def _dispatch_email(to_email: str, subject: str, body: str) -> dict:
    """Sends email over SMTP when configured in .env; otherwise returns honest dev_fallback mode."""
    if settings.SMTP_HOST and settings.SMTP_USER and settings.SMTP_PASSWORD:
        try:
            msg = EmailMessage()
            msg["Subject"] = subject
            msg["From"] = settings.SMTP_FROM_EMAIL or settings.SMTP_USER
            msg["To"] = to_email
            msg.set_content(body)
            with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as server:
                server.starttls()
                server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
                server.send_message(msg)
            return {"sent_via": "smtp"}
        except Exception as exc:
            return {"sent_via": "dev_fallback", "smtp_error": str(exc)}
    return {"sent_via": "dev_fallback"}


def _serialize_user(user: User, db: Session | None = None) -> dict:
    env_status = settings.validate_blockchain_env()
    contract_addr = (os.getenv("CONTRACT_ADDRESS") or "").strip() or None
    batches_count = 0
    onchain_batches_count = 0
    if db is not None:
        try:
            q = db.query(HoneyBatch)
            if user.role == UserRole.BEEKEEPER:
                q = q.filter(HoneyBatch.beekeeper_id == user.id)
            elif user.role == UserRole.PROCESSOR:
                q = q.filter(HoneyBatch.assigned_processor_id == user.id)
            elif user.role == UserRole.DISTRIBUTOR:
                q = q.filter(HoneyBatch.assigned_distributor_id == user.id)
            elif user.role in {UserRole.CUSTOMER, UserRole.GUEST}:
                q = q.filter(HoneyBatch.is_public == True)
            batches_count = q.count()
            onchain_batches_count = q.filter(
                HoneyBatch.is_blockchain_registered == True,
                HoneyBatch.blockchain_status == "Confirmed",
            ).count()
        except Exception:
            pass

    data = {
        "id": user.id,
        "account_id": f"HC-{user.id:04d}",
        "firebase_uid": user.firebase_uid,
        "auth_provider": "firebase" if user.firebase_uid else (user.oauth_provider or "local"),
        "realtime_db_synced": firebase_service.is_configured(),
        "email": user.email,
        "full_name": user.full_name,
        "role": user.role,
        "phone": user.phone,
        "village_city": user.village_city,
        "state": user.state,
        "organization": user.organization,
        "avatar_url": user.avatar_url,
        "wallet_address": user.wallet_address,
        "bio": user.bio or (user.beekeeper_profile.bio if user.beekeeper_profile else None),
        "is_active": user.is_active,
        "is_approved": user.is_approved,
        "is_verified": bool(user.is_verified),
        "oauth_provider": user.oauth_provider,
        "created_at": user.created_at.isoformat() if user.created_at else None,
        "blockchain_summary": {
            "network": "Ethereum Sepolia Testnet",
            "configured": bool(env_status.get("configured")),
            "contract_address": contract_addr,
            "user_wallet_address": user.wallet_address,
            "batches_count": batches_count,
            "onchain_batches_count": onchain_batches_count,
        },
    }
    if user.role == UserRole.BEEKEEPER and user.beekeeper_profile:
        prof = user.beekeeper_profile
        data["beekeeper_profile"] = {
            "farm_name": prof.farm_name,
            "license_number": prof.license_number,
            "address": prof.address,
            "bio": prof.bio,
            "certification_status": prof.certification_status,
            "experience_years": prof.experience_years,
        }
    return data


@router.post("/register", response_model=TokenResponse)
def register(user_in: UserRegister, db: Session = Depends(get_db)):
    email_clean = user_in.email.strip().lower()
    if not EMAIL_REGEX.match(email_clean):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please provide a valid email address.",
        )

    full_name_clean = user_in.full_name.strip()
    if len(full_name_clean) < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Full name must be at least 2 characters.",
        )

    if len(user_in.password) < 6:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password must be at least 6 characters long.",
        )

    if user_in.confirm_password is not None and user_in.password != user_in.confirm_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password and confirm password do not match.",
        )

    phone_digits = re.sub(r"\D", "", user_in.phone or "")
    if user_in.phone is not None and len(phone_digits) > 0 and len(phone_digits) < 7:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please enter a valid mobile number.",
        )

    existing = db.query(User).filter(func.lower(User.email) == email_clean).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="An account with this email address already exists.",
        )

    requested_role = (user_in.role or UserRole.GUEST).strip().lower()
    # Explicitly prevent self-registration as admin
    if requested_role == UserRole.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator accounts cannot be created via public registration.",
        )

    allowed_public_roles = {
        UserRole.BEEKEEPER,
        UserRole.GUEST,
        UserRole.CUSTOMER,
        UserRole.PROCESSOR,
        UserRole.DISTRIBUTOR,
    }
    role = requested_role if requested_role in allowed_public_roles else UserRole.GUEST

    village_clean = user_in.village_city.strip() if user_in.village_city else None
    state_clean = user_in.state.strip() if user_in.state else None
    location_str = ", ".join([p for p in [village_clean, state_clean] if p]) or None

    requires_admin_approval = role in BUSINESS_APPROVAL_ROLES
    verify_code = str(secrets.randbelow(900000) + 100000)

    firebase_uid = None
    firebase_created = False
    if firebase_service.is_configured():
        existing_fb = firebase_service.get_user_by_email(email_clean)
        if existing_fb is not None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="An account with this email address already exists in Firebase Authentication.",
            )
        try:
            fb_created = firebase_service.create_user(
                email=email_clean,
                password=user_in.password,
                full_name=full_name_clean,
                role=role,
            )
            firebase_uid = fb_created["uid"]
            firebase_created = True
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Firebase registration failed: {exc}",
            )

    new_user = User(
        firebase_uid=firebase_uid,
        email=email_clean,
        hashed_password=hash_password(user_in.password),
        full_name=full_name_clean,
        role=role,
        phone=user_in.phone.strip() if user_in.phone else None,
        village_city=village_clean,
        state=state_clean,
        organization=user_in.organization.strip() if user_in.organization else None,
        oauth_provider="firebase" if firebase_uid else None,
        oauth_subject_id=firebase_uid,
        is_active=True,
        is_approved=not requires_admin_approval,
        is_verified=False,
        email_verification_token_hash=hashlib.sha256(verify_code.encode("utf-8")).hexdigest(),
        email_verification_expires_at=datetime.datetime.utcnow() + datetime.timedelta(minutes=30),
    )
    db.add(new_user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        if firebase_created and firebase_uid:
            try:
                from firebase_admin import auth as fb_auth_mod
                fb_auth_mod.delete_user(firebase_uid, app=firebase_service._app)
            except Exception:
                pass
        if db.query(User.id).filter(func.lower(User.email) == email_clean).first():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="An account with this email address already exists.",
            )
        raise
    db.refresh(new_user)

    if firebase_uid:
        firebase_service.set_user_claims(
            firebase_uid,
            {"role": new_user.role, "user_id": new_user.id, "account_id": f"HC-{new_user.id:04d}"},
        )

    if role == UserRole.BEEKEEPER:
        profile = BeekeeperProfile(
            user_id=new_user.id,
            farm_name=(user_in.farm_name.strip() if user_in.farm_name else None) or f"{full_name_clean}'s Apiary",
            address=location_str,
            bio=(user_in.bio.strip() if user_in.bio else None) or "Independent sustainable apiculturist.",
            license_number=f"APIC-{new_user.id:04d}",
            certification_status="Pending Organic Audit",
        )
        db.add(profile)
        db.commit()
        db.refresh(new_user)

    if requires_admin_approval:
        admins = db.query(User).filter(User.role == UserRole.ADMIN).all()
        for adm in admins:
            db.add(Notification(
                user_id=adm.id,
                title=f"New {role.capitalize()} Pending Approval",
                message=f"{full_name_clean} ({email_clean}) registered as a {role} and awaits approval.",
                type="warning",
                link="admin",
            ))

    email_dispatch = _dispatch_email(
        email_clean,
        "Verify your HiveTrace email address",
        f"Welcome to HiveTrace, {full_name_clean}.\n\nYour 6-digit email verification code is: {verify_code}\nThis code expires in 30 minutes.",
    )

    audit = AuditLog(
        user_id=new_user.id,
        user_name=new_user.full_name,
        user_role=new_user.role,
        action="USER_REGISTERED",
        entity_type="User",
        entity_id=str(new_user.id),
        details=f"New user registered via Firebase Auth with role '{new_user.role}' (uid={firebase_uid or 'local'})",
    )
    db.add(audit)
    db.commit()

    firebase_id_token = None
    firebase_custom_token = None
    if firebase_uid:
        try:
            fb_signin = firebase_service.sign_in_with_password(email_clean, user_in.password)
            firebase_id_token = fb_signin.get("id_token")
        except Exception:
            pass
        firebase_custom_token = firebase_service.create_custom_token(
            firebase_uid,
            {"role": new_user.role, "user_id": new_user.id},
        )

    token = create_access_token(data={"sub": new_user.email, "role": new_user.role, "id": new_user.id, "firebase_uid": firebase_uid})
    resp = {
        "access_token": token,
        "token_type": "bearer",
        "firebase_uid": firebase_uid,
        "firebase_id_token": firebase_id_token,
        "firebase_custom_token": firebase_custom_token,
        "auth_provider": "firebase" if firebase_uid else "local",
        "user": _serialize_user(new_user, db=db),
        "verification_required": True,
        "email_delivery_mode": email_dispatch["sent_via"],
    }
    if email_dispatch["sent_via"] == "dev_fallback":
        resp["dev_verification_code"] = verify_code
    return resp


@router.post("/login", response_model=TokenResponse)
def login(credentials: UserLogin, db: Session = Depends(get_db)):
    email_clean = credentials.email.strip().lower()
    if not EMAIL_REGEX.match(email_clean):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please enter a valid email address.",
        )

    user = db.query(User).filter(func.lower(User.email) == email_clean).first()
    firebase_uid = user.firebase_uid if user else None
    firebase_id_token = None
    firebase_custom_token = None

    if firebase_service.is_configured():
        try:
            fb_signin = firebase_service.sign_in_with_password(email_clean, credentials.password)
            firebase_uid = fb_signin["uid"]
            firebase_id_token = fb_signin.get("id_token")
        except ValueError as fb_err:
            err_code = str(fb_err).upper()
            if "USER_DISABLED" in err_code:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Account is currently disabled in Firebase Authentication.",
                )
            if "TOO_MANY_ATTEMPTS" in err_code:
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Too many failed login attempts. Please wait a moment and try again.",
                )

            # Check if this is an older local account not yet created in Firebase Auth
            fb_existing = firebase_service.get_user_by_email(email_clean)
            if fb_existing is None and user and verify_password(credentials.password, user.hashed_password):
                fb_created = firebase_service.create_user(
                    email=email_clean,
                    password=credentials.password,
                    full_name=user.full_name,
                    role=user.role,
                    user_id=user.id,
                )
                firebase_uid = fb_created["uid"]
                user.firebase_uid = firebase_uid
                db.commit()
                try:
                    fb_signin2 = firebase_service.sign_in_with_password(email_clean, credentials.password)
                    firebase_id_token = fb_signin2.get("id_token")
                except Exception:
                    pass
            else:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Incorrect email or password.",
                    headers={"WWW-Authenticate": "Bearer"},
                )

        # If Firebase user existed in Firebase Console / RTDB without a local SQLite row, hydrate from RTDB
        if user is None and firebase_uid:
            rtdb_profile = firebase_service.rtdb_get(f"users/{firebase_uid}") or {}
            fb_record = firebase_service.get_user_by_email(email_clean)
            role = (rtdb_profile.get("role") or UserRole.CUSTOMER).strip().lower()
            if role == UserRole.ADMIN:
                role = UserRole.CUSTOMER
            user = User(
                firebase_uid=firebase_uid,
                email=email_clean,
                hashed_password=hash_password(credentials.password),
                full_name=rtdb_profile.get("full_name") or (fb_record.display_name if fb_record else None) or email_clean.split("@")[0],
                role=role,
                phone=rtdb_profile.get("phone"),
                village_city=rtdb_profile.get("village_city"),
                state=rtdb_profile.get("state"),
                organization=rtdb_profile.get("organization"),
                avatar_url=rtdb_profile.get("avatar_url"),
                wallet_address=rtdb_profile.get("wallet_address"),
                bio=rtdb_profile.get("bio"),
                oauth_provider="firebase",
                oauth_subject_id=firebase_uid,
                is_active=bool(rtdb_profile.get("is_active", True)),
                is_approved=bool(rtdb_profile.get("is_approved", role not in BUSINESS_APPROVAL_ROLES)),
                is_verified=bool(fb_record.email_verified) if fb_record else True,
            )
            db.add(user)
            db.commit()
            db.refresh(user)
    else:
        if not user or not verify_password(credentials.password, user.hashed_password):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Incorrect email or password.",
                headers={"WWW-Authenticate": "Bearer"},
            )

    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is currently suspended. Contact an administrator.",
        )

    changed = False
    if firebase_uid and user.firebase_uid != firebase_uid:
        user.firebase_uid = firebase_uid
        changed = True
    if needs_rehash(user.hashed_password):
        user.hashed_password = hash_password(credentials.password)
        changed = True
    if changed:
        db.commit()
        db.refresh(user)

    if firebase_uid:
        firebase_service.set_user_claims(
            firebase_uid,
            {"role": user.role, "user_id": user.id, "account_id": f"HC-{user.id:04d}"},
        )
        firebase_custom_token = firebase_service.create_custom_token(
            firebase_uid,
            {"role": user.role, "user_id": user.id},
        )
        try:
            firebase_service.sync_user_record(user)
        except Exception:
            pass

    audit = AuditLog(
        user_id=user.id,
        user_name=user.full_name,
        user_role=user.role,
        action="USER_LOGIN",
        entity_type="User",
        entity_id=str(user.id),
        details=f"User signed in via {'Firebase Auth' if firebase_uid else 'local auth'} with role '{user.role}'",
    )
    db.add(audit)
    db.commit()

    token = create_access_token(data={"sub": user.email, "role": user.role, "id": user.id, "firebase_uid": firebase_uid})
    return {
        "access_token": token,
        "token_type": "bearer",
        "firebase_uid": firebase_uid,
        "firebase_id_token": firebase_id_token,
        "firebase_custom_token": firebase_custom_token,
        "auth_provider": "firebase" if firebase_uid else "local",
        "user": _serialize_user(user, db=db),
    }


@router.post("/logout")
def logout_user(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    audit = AuditLog(
        user_id=current_user.id,
        user_name=current_user.full_name,
        user_role=current_user.role,
        action="USER_LOGOUT",
        entity_type="User",
        entity_id=str(current_user.id),
        details="User signed out",
    )
    db.add(audit)
    db.commit()
    return {"success": True, "message": "Signed out successfully."}


@router.get("/me")
def get_profile(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _serialize_user(current_user, db=db)


@router.put("/me")
def update_profile(
    profile_in: UserProfileUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Allows authenticated users to update their own profile metadata, bio, avatar, and wallet address.
    Role, active status, and approval status cannot be modified here.
    """
    if profile_in.full_name is not None and len(profile_in.full_name.strip()) >= 2:
        current_user.full_name = profile_in.full_name.strip()
    if profile_in.phone is not None:
        current_user.phone = profile_in.phone.strip()
    if profile_in.village_city is not None:
        current_user.village_city = profile_in.village_city.strip()
    if profile_in.state is not None:
        current_user.state = profile_in.state.strip()
    if profile_in.organization is not None:
        current_user.organization = profile_in.organization.strip()
    if profile_in.avatar_url is not None:
        current_user.avatar_url = profile_in.avatar_url.strip() or None
    if profile_in.bio is not None:
        current_user.bio = profile_in.bio.strip() or None
    if profile_in.wallet_address is not None:
        w = profile_in.wallet_address.strip()
        if w:
            if not re.fullmatch(r"0x[a-fA-F0-9]{40}", w):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Wallet address must be a valid 42-character Ethereum address (0x...).",
                )
            current_user.wallet_address = w
        else:
            current_user.wallet_address = None

    if current_user.role == UserRole.BEEKEEPER and current_user.beekeeper_profile:
        if profile_in.farm_name is not None and profile_in.farm_name.strip():
            current_user.beekeeper_profile.farm_name = profile_in.farm_name.strip()
        if profile_in.bio is not None:
            current_user.beekeeper_profile.bio = profile_in.bio.strip()
        if profile_in.license_number is not None and profile_in.license_number.strip():
            current_user.beekeeper_profile.license_number = profile_in.license_number.strip()
        if profile_in.experience_years is not None and profile_in.experience_years >= 0:
            current_user.beekeeper_profile.experience_years = profile_in.experience_years
        if current_user.village_city or current_user.state:
            current_user.beekeeper_profile.address = ", ".join(
                [p for p in [current_user.village_city, current_user.state] if p]
            )

    db.commit()
    db.refresh(current_user)
    if current_user.firebase_uid and firebase_service.is_configured():
        try:
            firebase_service.update_user_profile(
                current_user.firebase_uid,
                display_name=current_user.full_name,
                photo_url=current_user.avatar_url,
            )
        except Exception:
            pass
    return _serialize_user(current_user, db=db)


@router.post("/me/avatar")
async def upload_profile_avatar(
    upload_in: UserAvatarUpload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Uploads and saves an authenticated user's profile avatar image (JPG/PNG/WEBP, max 5 MB)."""
    ext = os.path.splitext(upload_in.filename.strip().lower())[1]
    if ext not in {".jpg", ".jpeg", ".png", ".webp"}:
        raise HTTPException(
            status_code=400,
            detail="Invalid image type. Allowed formats: .jpg, .jpeg, .png, .webp.",
        )

    b64_data = upload_in.content_base64.strip()
    if "," in b64_data and b64_data.startswith("data:"):
        b64_data = b64_data.split(",", 1)[1]

    try:
        raw_bytes = base64.b64decode(b64_data, validate=True)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid encoded image file.")

    max_bytes = (3 if IS_VERCEL else 5) * 1024 * 1024
    if len(raw_bytes) == 0 or len(raw_bytes) > max_bytes:
        raise HTTPException(
            status_code=400,
            detail=f"Image must be between 1 byte and {max_bytes // (1024 * 1024)} MB.",
        )

    # Basic image magic-byte check
    is_valid_img = (
        raw_bytes[:3] == b"\xff\xd8\xff"
        or raw_bytes[:8] == b"\x89PNG\r\n\x1a\n"
        or (raw_bytes[:4] == b"RIFF" and raw_bytes[8:12] == b"WEBP")
    )
    if not is_valid_img:
        raise HTTPException(status_code=400, detail="File header does not match a valid JPG, PNG, or WEBP image.")

    filename = f"avatar_{current_user.id}_{uuid.uuid4().hex[:8]}{ext}"
    current_user.avatar_url = await store_public_file(
        f"uploads/avatars/{filename}",
        raw_bytes,
        content_type=f"image/{'jpeg' if ext in {'.jpg', '.jpeg'} else ext[1:]}",
    )
    db.commit()
    db.refresh(current_user)
    if current_user.firebase_uid and firebase_service.is_configured():
        try:
            firebase_service.update_user_profile(
                current_user.firebase_uid,
                photo_url=current_user.avatar_url,
            )
        except Exception:
            pass
    return _serialize_user(current_user, db=db)


@router.post("/forgot-password")
def forgot_password(req: ForgotPasswordRequest, db: Session = Depends(get_db)):
    """
    Generates a cryptographically random 6-digit password reset code with a 15-minute expiry.
    """
    email_clean = req.email.strip().lower()
    if not EMAIL_REGEX.match(email_clean):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please enter a valid email address.",
        )

    user = db.query(User).filter(func.lower(User.email) == email_clean).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No HiveTrace account is registered with this email address.",
        )

    reset_code = str(secrets.randbelow(900000) + 100000)
    user.reset_code_hash = hashlib.sha256(reset_code.encode("utf-8")).hexdigest()
    user.reset_code_expires_at = datetime.datetime.utcnow() + datetime.timedelta(minutes=15)

    audit = AuditLog(
        user_id=user.id,
        user_name=user.full_name,
        user_role=user.role,
        action="PASSWORD_RESET_DISPATCHED",
        entity_type="User",
        entity_id=str(user.id),
        details=f"Password reset verification code generated for {user.email}",
    )
    db.add(audit)
    db.commit()

    email_dispatch = _dispatch_email(
        user.email,
        "HiveTrace Password Reset Code",
        f"Your HiveTrace password reset verification code is: {reset_code}\nValid for 15 minutes.",
    )
    if user.firebase_uid and firebase_service.is_configured():
        firebase_service.send_password_reset_email(user.email)
    res = {
        "success": True,
        "message": f"A 6-digit verification code has been issued for {user.email} (valid for 15 minutes).",
        "email_delivery_mode": email_dispatch["sent_via"],
    }
    if email_dispatch["sent_via"] == "dev_fallback":
        res["demo_verification_code"] = reset_code
    return res


@router.post("/reset-password")
def reset_password(req: ResetPasswordRequest, db: Session = Depends(get_db)):
    """
    Verifies the stored reset code hash & expiration, then securely updates the user's password.
    """
    email_clean = req.email.strip().lower()
    user = db.query(User).filter(func.lower(User.email) == email_clean).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No HiveTrace account is registered with this email address.",
        )

    if not user.reset_code_hash or not user.reset_code_expires_at:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No active password reset request found. Please request a new code.",
        )

    if datetime.datetime.utcnow() > user.reset_code_expires_at:
        user.reset_code_hash = None
        user.reset_code_expires_at = None
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Verification code has expired. Please request a new reset code.",
        )

    submitted_hash = hashlib.sha256(req.reset_code.strip().encode("utf-8")).hexdigest()
    if not secrets.compare_digest(submitted_hash, user.reset_code_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid verification code. Please check and try again.",
        )

    if len(req.new_password) < 6:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password must be at least 6 characters long.",
        )

    user.hashed_password = hash_password(req.new_password)
    user.reset_code_hash = None
    user.reset_code_expires_at = None

    if firebase_service.is_configured():
        try:
            if user.firebase_uid:
                firebase_service.update_user_profile(user.firebase_uid, password=req.new_password)
            else:
                fb_u = firebase_service.get_user_by_email(user.email)
                if fb_u:
                    user.firebase_uid = fb_u.uid
                    firebase_service.update_user_profile(fb_u.uid, password=req.new_password)
        except Exception:
            pass

    audit = AuditLog(
        user_id=user.id,
        user_name=user.full_name,
        user_role=user.role,
        action="PASSWORD_RESET_COMPLETED",
        entity_type="User",
        entity_id=str(user.id),
        details="User password updated successfully via verified reset code",
    )
    db.add(audit)
    db.commit()

    return {
        "success": True,
        "message": "Your password has been successfully reset. You may now sign in with your new password.",
    }


@router.post("/verify-email")
def verify_email(req: VerifyEmailRequest, db: Session = Depends(get_db)):
    email_clean = req.email.strip().lower()
    user = db.query(User).filter(func.lower(User.email) == email_clean).first()
    if not user:
        raise HTTPException(status_code=404, detail="Account not found.")
    if user.is_verified:
        return {"success": True, "message": "Email already verified.", "user": _serialize_user(user)}
    if not user.email_verification_token_hash or not user.email_verification_expires_at:
        raise HTTPException(status_code=400, detail="No active email verification code. Request a new code.")
    if datetime.datetime.utcnow() > user.email_verification_expires_at:
        raise HTTPException(status_code=400, detail="Verification code expired. Please resend verification email.")

    submitted_hash = hashlib.sha256(req.code.strip().encode("utf-8")).hexdigest()
    if not secrets.compare_digest(submitted_hash, user.email_verification_token_hash):
        raise HTTPException(status_code=400, detail="Invalid email verification code.")

    user.is_verified = True
    user.verified_at = datetime.datetime.utcnow()
    user.email_verification_token_hash = None
    user.email_verification_expires_at = None
    if user.firebase_uid and firebase_service.is_configured():
        try:
            firebase_service.update_user_profile(user.firebase_uid, email_verified=True)
        except Exception:
            pass
    db.add(AuditLog(
        user_id=user.id,
        user_name=user.full_name,
        user_role=user.role,
        action="EMAIL_VERIFIED",
        entity_type="User",
        entity_id=str(user.id),
        details=f"Verified email {user.email}",
    ))
    db.commit()
    db.refresh(user)
    return {"success": True, "message": "Email verified successfully.", "user": _serialize_user(user)}


@router.post("/resend-verification")
def resend_verification(req: ResendVerificationRequest, db: Session = Depends(get_db)):
    email_clean = req.email.strip().lower()
    user = db.query(User).filter(func.lower(User.email) == email_clean).first()
    if not user:
        raise HTTPException(status_code=404, detail="Account not found.")
    code = str(secrets.randbelow(900000) + 100000)
    user.email_verification_token_hash = hashlib.sha256(code.encode("utf-8")).hexdigest()
    user.email_verification_expires_at = datetime.datetime.utcnow() + datetime.timedelta(minutes=30)
    db.commit()

    dispatch = _dispatch_email(
        email_clean,
        "HiveTrace Email Verification Code",
        f"Your 6-digit HiveTrace verification code is: {code} (valid 30 minutes).",
    )
    out = {
        "success": True,
        "message": f"Verification code issued for {email_clean}.",
        "email_delivery_mode": dispatch["sent_via"],
    }
    if dispatch["sent_via"] == "dev_fallback":
        out["dev_verification_code"] = code
    return out


@router.get("/oauth-config")
def get_oauth_config():
    return {
        "google_enabled": bool(settings.GOOGLE_CLIENT_ID),
        "google_client_id": settings.GOOGLE_CLIENT_ID or None,
        "smtp_enabled": bool(settings.SMTP_HOST and settings.SMTP_USER and settings.SMTP_PASSWORD),
    }


@router.post("/google", response_model=TokenResponse)
def google_oauth_login(req: GoogleAuthRequest, db: Session = Depends(get_db)):
    if not settings.GOOGLE_CLIENT_ID:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Google OAuth is not configured on this server. Set GOOGLE_CLIENT_ID in .env to enable Google Sign-In.",
        )

    try:
        from google.oauth2 import id_token as google_id_token
        from google.auth.transport import requests as google_requests

        idinfo = google_id_token.verify_oauth2_token(
            req.id_token,
            google_requests.Request(),
            settings.GOOGLE_CLIENT_ID,
        )
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=f"Invalid Google ID token: {exc}")

    email_clean = (idinfo.get("email") or "").strip().lower()
    if not email_clean or not idinfo.get("email_verified"):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Google account email is not verified.")

    user = db.query(User).filter(func.lower(User.email) == email_clean).first()
    if not user:
        requested_role = (req.role or UserRole.CUSTOMER).strip().lower()
        if requested_role == UserRole.ADMIN or requested_role not in {
            UserRole.CUSTOMER,
            UserRole.GUEST,
            UserRole.BEEKEEPER,
            UserRole.PROCESSOR,
            UserRole.DISTRIBUTOR,
        }:
            requested_role = UserRole.CUSTOMER
        requires_approval = requested_role in BUSINESS_APPROVAL_ROLES
        user = User(
            email=email_clean,
            hashed_password=hash_password(secrets.token_urlsafe(32)),
            full_name=(idinfo.get("name") or email_clean.split("@")[0]).strip(),
            role=requested_role,
            avatar_url=idinfo.get("picture"),
            is_active=True,
            is_approved=not requires_approval,
            is_verified=True,
            verified_at=datetime.datetime.utcnow(),
            oauth_provider="google",
            oauth_subject_id=idinfo.get("sub"),
        )
        db.add(user)
        db.commit()
        db.refresh(user)
    else:
        if not user.is_active:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is suspended.")
        if not user.oauth_provider:
            user.oauth_provider = "google"
            user.oauth_subject_id = idinfo.get("sub")
        if not user.is_verified:
            user.is_verified = True
            user.verified_at = datetime.datetime.utcnow()
        db.commit()

    token = create_access_token(data={"sub": user.email, "role": user.role, "id": user.id})
    return {"access_token": token, "token_type": "bearer", "user": _serialize_user(user)}


@router.get("/firebase-config")
def get_firebase_client_config():
    """Returns safe public Firebase Web SDK config and live initialization status."""
    status_info = firebase_service.get_status(verify_live=False)
    return {
        "enabled": status_info["configured"],
        "auth_enabled": status_info["auth_enabled"],
        "projectId": settings.FIREBASE_PROJECT_ID or os.getenv("FIREBASE_PROJECT_ID") or None,
        "authDomain": settings.FIREBASE_AUTH_DOMAIN or os.getenv("FIREBASE_AUTH_DOMAIN") or None,
        "databaseURL": status_info["database_url"],
        "storageBucket": settings.FIREBASE_STORAGE_BUCKET or os.getenv("FIREBASE_STORAGE_BUCKET") or None,
        "messagingSenderId": settings.FIREBASE_MESSAGING_SENDER_ID or os.getenv("FIREBASE_MESSAGING_SENDER_ID") or None,
        "appId": settings.FIREBASE_APP_ID or os.getenv("FIREBASE_APP_ID") or None,
        "apiKey": settings.FIREBASE_WEB_API_KEY or os.getenv("FIREBASE_WEB_API_KEY") or None,
    }


@router.get("/firebase-status")
def get_firebase_status():
    """Reports real Firebase Auth & Realtime Database connectivity."""
    return firebase_service.get_status(verify_live=True)


@router.post("/firebase-login", response_model=TokenResponse)
def firebase_token_login(req: FirebaseAuthLoginRequest, db: Session = Depends(get_db)):
    """
    Exchanges a verified Firebase Authentication ID token (from Firebase Client SDK email/password or Google popup)
    for a synchronized HiveTrace user session persisted in Firebase Realtime Database.
    """
    if not firebase_service.is_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Firebase Authentication is not configured on the backend.",
        )

    try:
        decoded = firebase_service.verify_id_token(req.id_token)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Invalid Firebase ID token: {exc}",
        )

    uid = decoded.get("uid") or decoded.get("sub")
    email_clean = (decoded.get("email") or "").strip().lower()
    if not uid or not email_clean:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Firebase ID token did not include a valid uid and email.",
        )

    user = db.query(User).filter((User.firebase_uid == uid) | (func.lower(User.email) == email_clean)).first()
    if not user:
        requested_role = (req.role or UserRole.CUSTOMER).strip().lower()
        allowed_public_roles = {
            UserRole.CUSTOMER,
            UserRole.GUEST,
            UserRole.BEEKEEPER,
            UserRole.PROCESSOR,
            UserRole.DISTRIBUTOR,
        }
        role = requested_role if requested_role in allowed_public_roles else UserRole.CUSTOMER
        requires_approval = role in BUSINESS_APPROVAL_ROLES
        full_name_clean = (req.full_name or decoded.get("name") or email_clean.split("@")[0]).strip()
        village_clean = req.village_city.strip() if req.village_city else None
        state_clean = req.state.strip() if req.state else None
        location_str = ", ".join([p for p in [village_clean, state_clean] if p]) or None

        user = User(
            firebase_uid=uid,
            email=email_clean,
            hashed_password=hash_password(secrets.token_urlsafe(32)),
            full_name=full_name_clean,
            role=role,
            phone=req.phone.strip() if req.phone else None,
            village_city=village_clean,
            state=state_clean,
            organization=req.organization.strip() if req.organization else None,
            avatar_url=decoded.get("picture"),
            is_active=True,
            is_approved=not requires_approval,
            is_verified=bool(decoded.get("email_verified", True)),
            verified_at=datetime.datetime.utcnow() if decoded.get("email_verified", True) else None,
            oauth_provider="firebase",
            oauth_subject_id=uid,
        )
        db.add(user)
        db.commit()
        db.refresh(user)

        if role == UserRole.BEEKEEPER:
            db.add(BeekeeperProfile(
                user_id=user.id,
                farm_name=(req.farm_name.strip() if req.farm_name else None) or f"{full_name_clean}'s Apiary",
                address=location_str,
                bio="Independent sustainable apiculturist.",
                license_number=f"APIC-{user.id:04d}",
                certification_status="Pending Organic Audit",
            ))
            db.commit()
            db.refresh(user)
    else:
        if not user.is_active:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is suspended.")
        changed = False
        if not user.firebase_uid:
            user.firebase_uid = uid
            changed = True
        if decoded.get("picture") and not user.avatar_url:
            user.avatar_url = decoded.get("picture")
            changed = True
        if decoded.get("email_verified") and not user.is_verified:
            user.is_verified = True
            user.verified_at = datetime.datetime.utcnow()
            changed = True
        if changed:
            db.commit()
            db.refresh(user)

    firebase_service.set_user_claims(
        uid,
        {"role": user.role, "user_id": user.id, "account_id": f"HC-{user.id:04d}"},
    )
    firebase_custom_token = firebase_service.create_custom_token(uid, {"role": user.role, "user_id": user.id})
    db.add(AuditLog(
        user_id=user.id,
        user_name=user.full_name,
        user_role=user.role,
        action="USER_LOGIN_FIREBASE",
        entity_type="User",
        entity_id=str(user.id),
        details=f"User signed in via Firebase Auth token (uid={uid})",
    ))
    db.commit()

    token = create_access_token(data={"sub": user.email, "role": user.role, "id": user.id, "firebase_uid": uid})
    return {
        "access_token": token,
        "token_type": "bearer",
        "firebase_uid": uid,
        "firebase_id_token": req.id_token,
        "firebase_custom_token": firebase_custom_token,
        "auth_provider": "firebase",
        "user": _serialize_user(user, db=db),
    }


@router.post("/rtdb-sync")
def sync_realtime_database(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Synchronizes all operational entities to Firebase Realtime Database."""
    if current_user.role != UserRole.ADMIN:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Administrator role required.")
    return firebase_service.sync_all_from_db(db, force=True)
