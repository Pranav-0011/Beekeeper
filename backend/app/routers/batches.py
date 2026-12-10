import base64
import datetime
import hashlib
import io
import json
import os
import uuid
from typing import List, Optional

import qrcode
from fastapi import APIRouter, Depends, HTTPException, Response, status
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.auth import get_current_user, get_optional_current_user, require_roles
from app.blockchain import blockchain_service
from app.config import IS_VERCEL, settings
from app.database import get_db
from app.storage import store_public_file
from app.models import (
    Apiary,
    AuditLog,
    BatchStage,
    BlockchainTransaction,
    FavoriteBatch,
    HoneyBatch,
    Notification,
    QRCode,
    QualityReport,
    QualityReportStatus,
    SupplyChainEvent,
    User,
    UserRole,
)
from app.schemas import (
    BatchAssignIn,
    BatchBlockchainRegisterIn,
    BatchCreate,
    BatchEventCreateIn,
    BatchFileUpload,
    BatchStageUpdate,
    BatchUpdate,
    BatchVisibilityUpdate,
)

router = APIRouter(prefix="/batches", tags=["Honey Batches & Traceability"])

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
DOC_EXTENSIONS = {".pdf", ".jpg", ".jpeg", ".png"}
MAX_IMAGE_BYTES = (3 if IS_VERCEL else 5) * 1024 * 1024
MAX_DOC_BYTES = (3 if IS_VERCEL else 10) * 1024 * 1024


def _resolve_verify_url(batch_id: str, base_url: Optional[str] = None) -> str:
    if base_url:
        cleaned = base_url.strip().rstrip("/")
        if cleaned.startswith(("http://", "https://")) and len(cleaned) <= 255:
            return f"{cleaned}/verify/{batch_id}"
    return f"{settings.PUBLIC_VERIFY_BASE_URL.rstrip('/')}/{batch_id}"


def create_qr_for_batch(batch_id: str, base_url: Optional[str] = None) -> str:
    if IS_VERCEL:
        return f"/api/batches/{batch_id}/qrcode"

    qr = qrcode.QRCode(
        version=1,
        error_correction=qrcode.constants.ERROR_CORRECT_H,
        box_size=10,
        border=2,
    )
    verify_url = _resolve_verify_url(batch_id, base_url=base_url)
    qr.add_data(verify_url)
    qr.make(fit=True)
    img = qr.make_image(fill_color="#163B2B", back_color="#FFFFFF")

    file_name = f"qr_{batch_id}.png"
    file_path = os.path.join(settings.STORAGE_DIR, "qrcodes", file_name)
    img.save(file_path)
    return f"/storage/qrcodes/{file_name}"


def _next_unique_batch_id(db: Session) -> str:
    year = 2026
    next_num = db.query(HoneyBatch).count() + 1
    candidate = f"HNY-{year}-{next_num:04d}"
    while db.query(HoneyBatch).filter(HoneyBatch.batch_id == candidate).first():
        next_num += 1
        candidate = f"HNY-{year}-{next_num:04d}"
    return candidate


def _parse_harvest_images(raw_json: Optional[str]) -> List[str]:
    if not raw_json:
        return []
    try:
        parsed = json.loads(raw_json)
        return parsed if isinstance(parsed, list) else []
    except Exception:
        return []


def _serialize_batch_summary(b: HoneyBatch) -> dict:
    is_bc = bool(
        b.is_blockchain_registered
        if b.is_blockchain_registered is not None
        else bool(b.blockchain_tx_hash)
    )
    return {
        "id": b.id,
        "batch_id": b.batch_id,
        "product_name": b.product_name,
        "beekeeper_id": b.beekeeper_id,
        "apiary_id": b.apiary_id,
        "honey_variety": b.honey_variety,
        "harvest_date": b.harvest_date,
        "harvest_quantity_kg": b.harvest_quantity_kg,
        "harvest_location": b.harvest_location or (b.apiary.location_name if b.apiary else None),
        "gps_coordinates": b.gps_coordinates
        or (f"{b.apiary.latitude}, {b.apiary.longitude}" if b.apiary else None),
        "flower_source": b.flower_source or b.honey_variety,
        "honey_colour": b.honey_colour,
        "processing_date": b.processing_date,
        "storage_info": b.storage_info,
        "description": b.description,
        "product_image_url": b.product_image_url,
        "harvest_images": _parse_harvest_images(b.harvest_images_json),
        "lab_certificate_url": b.lab_certificate_url,
        "hive_id_code": b.hive_id_code,
        "collection_method": b.collection_method,
        "beekeeper_observations": b.beekeeper_observations,
        "notes": b.notes,
        "current_stage": b.current_stage,
        "is_blockchain_registered": is_bc,
        "blockchain_status": b.blockchain_status or ("Confirmed" if is_bc else "Not Registered"),
        "blockchain_network": b.blockchain_network or ("Ethereum Sepolia Testnet" if is_bc else None),
        "blockchain_registered_at": b.blockchain_registered_at.isoformat() if b.blockchain_registered_at else None,
        "blockchain_error": b.blockchain_error,
        "wallet_address": b.wallet_address,
        "explorer_url": blockchain_service.get_sepolia_explorer_url(b.blockchain_tx_hash),
        "is_approved_by_admin": b.is_approved_by_admin,
        "is_quality_certified": b.is_quality_certified,
        "assigned_processor_id": b.assigned_processor_id,
        "assigned_processor_name": b.assigned_processor.full_name if b.assigned_processor else None,
        "assigned_distributor_id": b.assigned_distributor_id,
        "assigned_distributor_name": b.assigned_distributor.full_name if b.assigned_distributor else None,
        "unit_of_measurement": getattr(b, "unit_of_measurement", "kg") or "kg",
        "is_public": bool(b.is_public) if b.is_public is not None else False,
        "record_hash": b.record_hash,
        "blockchain_tx_hash": b.blockchain_tx_hash,
        "block_number": b.block_number,
        "smart_contract_address": b.smart_contract_address,
        "qr_code_url": b.qr_code_url,
        "beekeeper_name": b.beekeeper.full_name if b.beekeeper else "Unknown",
        "farm_name": b.beekeeper.beekeeper_profile.farm_name
        if (b.beekeeper and b.beekeeper.beekeeper_profile)
        else "Local Heritage Farm",
        "apiary_name": b.apiary.name if b.apiary else "Primary Apiary",
        "apiary_location": b.apiary.location_name if b.apiary else "Alps Reserve",
        "created_by_user_id": b.created_by_user_id or b.beekeeper_id,
        "created_by_name": b.created_by_name or (b.beekeeper.full_name if b.beekeeper else "Unknown"),
        "created_at": b.created_at.isoformat() if b.created_at else None,
        "updated_at": b.updated_at.isoformat() if b.updated_at else None,
    }


def _validate_magic_bytes(data: bytes, ext: str) -> bool:
    if ext in {".jpg", ".jpeg"}:
        return data.startswith(b"\xff\xd8\xff")
    if ext == ".png":
        return data.startswith(b"\x89PNG\r\n\x1a\n")
    if ext == ".webp":
        return len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP"
    if ext == ".pdf":
        return data.startswith(b"%PDF")
    return False


@router.get("")
def get_batches(
    search: Optional[str] = None,
    stage: Optional[str] = None,
    variety: Optional[str] = None,
    location: Optional[str] = None,
    sort_by: Optional[str] = "harvest_date_desc",
    public_only: bool = False,
    is_approved: Optional[bool] = None,
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(HoneyBatch)
    # Enforce database read access rules: unauthenticated/guests see public catalog batches only;
    # beekeepers see public batches plus their own batches; admin/processor/distributor see all.
    if public_only or current_user is None or current_user.role in {UserRole.GUEST, UserRole.CUSTOMER}:
        query = query.filter(HoneyBatch.is_public == True)
    elif current_user.role == UserRole.BEEKEEPER:
        query = query.filter((HoneyBatch.is_public == True) | (HoneyBatch.beekeeper_id == current_user.id))
    if search or location:
        query = query.outerjoin(Apiary, HoneyBatch.apiary_id == Apiary.id)
    if search:
        s = f"%{search}%"
        query = query.filter(
            (HoneyBatch.batch_id.ilike(s))
            | (HoneyBatch.product_name.ilike(s))
            | (HoneyBatch.honey_variety.ilike(s))
            | (HoneyBatch.harvest_location.ilike(s))
            | (Apiary.location_name.ilike(s))
            | (HoneyBatch.record_hash.ilike(s))
            | (HoneyBatch.blockchain_tx_hash.ilike(s))
        )
    if stage:
        query = query.filter(HoneyBatch.current_stage == stage)
    if variety:
        query = query.filter(HoneyBatch.honey_variety.ilike(f"%{variety}%"))
    if location:
        loc_pat = f"%{location}%"
        query = query.filter(
            (HoneyBatch.harvest_location.ilike(loc_pat))
            | (Apiary.location_name.ilike(loc_pat))
        )
    if is_approved is not None:
        query = query.filter(HoneyBatch.is_approved_by_admin == is_approved)

    if sort_by == "harvest_date_asc":
        query = query.order_by(HoneyBatch.harvest_date.asc(), HoneyBatch.created_at.desc())
    elif sort_by == "created_at_desc":
        query = query.order_by(HoneyBatch.created_at.desc())
    else:
        query = query.order_by(HoneyBatch.harvest_date.desc(), HoneyBatch.created_at.desc())

    batches = query.all()
    return [_serialize_batch_summary(b) for b in batches]


@router.get("/favorites")
def get_my_favorite_batches(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Returns batch IDs and summaries bookmarked by the authenticated user."""
    favs = db.query(FavoriteBatch).filter(FavoriteBatch.user_id == current_user.id).all()
    fav_ids = [f.batch_id for f in favs]
    batches = (
        db.query(HoneyBatch).filter(HoneyBatch.batch_id.in_(fav_ids)).all()
        if fav_ids
        else []
    )
    return {
        "batch_ids": fav_ids,
        "batches": [_serialize_batch_summary(b) for b in batches],
    }


@router.post("/{batch_id}/favorite")
def toggle_favorite_batch(
    batch_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Toggles a honey batch in the authenticated user's favourites list."""
    batch = db.query(HoneyBatch).filter(HoneyBatch.batch_id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Honey batch not found")

    existing = (
        db.query(FavoriteBatch)
        .filter(FavoriteBatch.user_id == current_user.id, FavoriteBatch.batch_id == batch_id)
        .first()
    )
    if existing:
        db.delete(existing)
        is_fav = False
    else:
        db.add(FavoriteBatch(user_id=current_user.id, batch_id=batch_id))
        is_fav = True
    db.commit()

    all_ids = [
        f.batch_id
        for f in db.query(FavoriteBatch).filter(FavoriteBatch.user_id == current_user.id).all()
    ]
    return {"success": True, "batch_id": batch_id, "is_favorite": is_fav, "batch_ids": all_ids}


@router.get("/next-id")
def get_next_batch_id(
    current_user: User = Depends(require_roles([UserRole.BEEKEEPER, UserRole.ADMIN])),
    db: Session = Depends(get_db),
):
    """Returns the next unique suggested Batch ID (e.g., HNY-2026-0005)."""
    return {"suggested_batch_id": _next_unique_batch_id(db)}


@router.get("/blockchain/config-status")
def get_blockchain_config_status():
    """Reports whether Ethereum Sepolia RPC, deployed Contract Address, and Server Signer are configured."""
    return blockchain_service.get_configuration_status()


@router.get("/partners")
def list_supply_chain_partners(
    current_user: User = Depends(require_roles([UserRole.BEEKEEPER, UserRole.ADMIN])),
    db: Session = Depends(get_db),
):
    """Lists approved processors and distributors available for batch assignment."""
    partners = (
        db.query(User)
        .filter(
            User.role.in_([UserRole.PROCESSOR, UserRole.DISTRIBUTOR]),
            User.is_active == True,
            User.is_approved == True,
        )
        .all()
    )
    return {
        "processors": [
            {"id": u.id, "full_name": u.full_name, "organization": u.organization or "Honey Processing Facility"}
            for u in partners
            if u.role == UserRole.PROCESSOR
        ],
        "distributors": [
            {"id": u.id, "full_name": u.full_name, "organization": u.organization or "Logistics Partner"}
            for u in partners
            if u.role == UserRole.DISTRIBUTOR
        ],
    }


@router.get("/my-batches")
def get_my_batches(
    current_user: User = Depends(require_roles([UserRole.BEEKEEPER, UserRole.ADMIN])),
    db: Session = Depends(get_db),
):
    """Returns batches owned by the authenticated beekeeper (or all batches for Admin)."""
    query = db.query(HoneyBatch)
    if current_user.role == UserRole.BEEKEEPER:
        query = query.filter(HoneyBatch.beekeeper_id == current_user.id)
    batches = query.order_by(HoneyBatch.created_at.desc()).all()
    return [_serialize_batch_summary(b) for b in batches]


@router.post("/upload")
async def upload_batch_file(
    upload_in: BatchFileUpload,
    current_user: User = Depends(require_roles([UserRole.BEEKEEPER, UserRole.ADMIN])),
):
    """
    Validates and saves uploaded product images, harvest images, or lab certificates to /storage/uploads.
    Enforces extension whitelist, magic-byte verification, and file size caps.
    """
    category = (upload_in.category or "product").strip().lower()
    if category not in {"product", "harvest", "certificate"}:
        raise HTTPException(status_code=400, detail="Invalid upload category.")

    ext = os.path.splitext(upload_in.filename.strip().lower())[1]
    allowed_exts = DOC_EXTENSIONS if category == "certificate" else IMAGE_EXTENSIONS
    max_bytes = MAX_DOC_BYTES if category == "certificate" else MAX_IMAGE_BYTES

    if ext not in allowed_exts:
        allowed_list = ", ".join(sorted(allowed_exts))
        raise HTTPException(
            status_code=400,
            detail=f"Invalid file type '{ext or 'unknown'}'. Allowed formats: {allowed_list}.",
        )

    b64_data = upload_in.content_base64.strip()
    if "," in b64_data and b64_data.startswith("data:"):
        b64_data = b64_data.split(",", 1)[1]

    try:
        raw_bytes = base64.b64decode(b64_data, validate=True)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid encoded file content.")

    if len(raw_bytes) == 0:
        raise HTTPException(status_code=400, detail="Uploaded file cannot be empty.")

    if len(raw_bytes) > max_bytes:
        limit_mb = max_bytes // (1024 * 1024)
        raise HTTPException(
            status_code=400,
            detail=f"File exceeds maximum allowed size of {limit_mb} MB.",
        )

    if not _validate_magic_bytes(raw_bytes, ext):
        raise HTTPException(
            status_code=400,
            detail=f"File contents do not match the {ext} format.",
        )

    safe_name = f"{category}_{current_user.id}_{uuid.uuid4().hex[:12]}{ext}"
    file_url = await store_public_file(
        f"uploads/{safe_name}",
        raw_bytes,
        content_type="application/pdf" if ext == ".pdf" else f"image/{'jpeg' if ext in {'.jpg', '.jpeg'} else ext[1:]}",
    )

    return {
        "success": True,
        "url": file_url,
        "filename": upload_in.filename,
        "size_bytes": len(raw_bytes),
    }


@router.get("/{batch_id}/qrcode")
def get_dynamic_qr_code(
    batch_id: str,
    base_url: Optional[str] = None,
    db: Session = Depends(get_db),
):
    """Generates and streams a QR code PNG targeting any custom LAN or public verification origin."""
    batch = db.query(HoneyBatch).filter(HoneyBatch.batch_id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Honey batch not found")

    qr = qrcode.QRCode(
        version=1,
        error_correction=qrcode.constants.ERROR_CORRECT_H,
        box_size=10,
        border=2,
    )
    verify_url = _resolve_verify_url(batch_id, base_url=base_url)
    qr.add_data(verify_url)
    qr.make(fit=True)
    img = qr.make_image(fill_color="#163B2B", back_color="#FFFFFF")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return Response(content=buf.getvalue(), media_type="image/png")


@router.get("/verify/{batch_id}")
def verify_batch_public(
    batch_id: str,
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
):
    """
    PUBLIC VERIFICATION ENDPOINT:
    Validates batch integrity against stored on-chain hash when registered,
    or explicitly indicates Pending Blockchain Registration when in draft state.
    Private unpublished drafts (not public & not registered on-chain) are restricted to owner/admin.
    """
    batch = db.query(HoneyBatch).filter(HoneyBatch.batch_id == batch_id).first()
    if not batch:
        raise HTTPException(
            status_code=404,
            detail=f"Honey batch '{batch_id}' was not found in the registry.",
        )

    is_bc = bool(
        batch.is_blockchain_registered
        if batch.is_blockchain_registered is not None
        else bool(batch.blockchain_tx_hash)
    )
    if not batch.is_public and not is_bc:
        is_owner = current_user is not None and batch.beekeeper_id == current_user.id
        is_priv = current_user is not None and current_user.role in {UserRole.ADMIN, UserRole.PROCESSOR, UserRole.DISTRIBUTOR}
        if not is_owner and not is_priv:
            raise HTTPException(
                status_code=403,
                detail="This batch is a private draft and has not been published or anchored on-chain.",
            )

    batch_manifest = {
        "batch_id": batch.batch_id,
        "beekeeper_id": str(batch.beekeeper_id),
        "apiary_id": str(batch.apiary_id),
        "honey_variety": batch.honey_variety,
        "harvest_date": batch.harvest_date,
        "harvest_quantity_kg": batch.harvest_quantity_kg,
    }

    bc_status = batch.blockchain_status or ("Confirmed" if is_bc else "Not Registered")

    if is_bc:
        crypto_proof = blockchain_service.verify_batch_integrity(
            batch_id=batch.batch_id,
            current_data=batch_manifest,
            on_chain_stored_hash=batch.record_hash,
            is_blockchain_registered=True,
            blockchain_status=bc_status,
        )
    else:
        computed = blockchain_service.compute_canonical_hash(batch_manifest)
        crypto_proof = {
            "batch_id": batch.batch_id,
            "is_authentic": False,
            "blockchain_verified": False,
            "computed_hash": computed,
            "on_chain_hash": None,
            "match": False,
            "status": "FAILED_ON_CHAIN" if bc_status == "Failed" else "PENDING_BLOCKCHAIN_REGISTRATION",
            "blockchain_status": bc_status,
            "algorithm": "SHA-256 Canonical Digest",
            "network": "Not yet confirmed on Ethereum Sepolia",
            "verification_timestamp": None,
        }

    timeline = [
        {
            "stage": ev.stage,
            "event_title": ev.event_title,
            "description": ev.description,
            "actor_name": ev.actor_name,
            "actor_role": ev.actor_role,
            "location": ev.location,
            "timestamp": ev.timestamp.isoformat() if ev.timestamp else None,
            "document_hash": ev.document_hash,
            "blockchain_tx_hash": ev.blockchain_tx_hash,
            "block_number": ev.block_number,
        }
        for ev in batch.events
    ]

    proc_data = None
    latest_qr_report = batch.quality_reports[0] if batch.quality_reports else None
    if batch.processing_record:
        p = batch.processing_record
        is_indep_verified = (
            latest_qr_report.review_status == QualityReportStatus.VERIFIED
            if latest_qr_report
            else bool(p.is_independently_verified)
        )
        proc_data = {
            "processor_name": p.processor_name,
            "processing_date": p.processing_date,
            "filtration_method": p.filtration_method,
            "purification_details": p.purification_details,
            "temperature_c": p.temperature_c,
            "moisture_percent": p.moisture_percent,
            "fructose_glucose_ratio": p.fructose_glucose_ratio,
            "acidity_meq_kg": p.acidity_meq_kg,
            "hmf_value_mg_kg": p.hmf_value_mg_kg,
            "diastase_activity_dn": p.diastase_activity_dn,
            "lab_name": p.lab_name,
            "testing_date": p.testing_date,
            "certificate_number": p.certificate_number,
            "lab_report_hash": p.lab_report_hash,
            "lab_report_url": p.lab_report_url,
            "is_independently_verified": is_indep_verified,
            "review_status": latest_qr_report.review_status if latest_qr_report else (
                QualityReportStatus.VERIFIED if is_indep_verified else QualityReportStatus.SUBMITTED
            ),
            "review_notes": latest_qr_report.review_notes if latest_qr_report else None,
        }

    # Track public QR / verification scans cleanly in QRCode table
    if batch.qr_code_record:
        batch.qr_code_record.scan_count = (batch.qr_code_record.scan_count or 0) + 1
        batch.qr_code_record.last_scanned_at = datetime.datetime.utcnow()
        db.commit()
    elif batch.qr_code_url:
        db.add(QRCode(
            batch_id=batch.id,
            verify_url=_resolve_verify_url(batch.batch_id),
            image_path=batch.qr_code_url,
            scan_count=1,
            last_scanned_at=datetime.datetime.utcnow(),
        ))
        db.commit()

    pack_data = None
    if batch.packaging_record:
        pk = batch.packaging_record
        pack_data = {
            "packaging_date": pk.packaging_date,
            "bottle_count": pk.bottle_count,
            "bottle_size_g": pk.bottle_size_g,
            "packaging_type": pk.packaging_type,
            "best_before_date": pk.best_before_date,
            "barcode_gtin": pk.barcode_gtin,
        }

    base_data = _serialize_batch_summary(batch)
    base_data.update(
        {
            "beekeeper": {
                "id": batch.beekeeper_id,
                "name": batch.beekeeper.full_name if batch.beekeeper else "Unknown",
                "farm_name": batch.beekeeper.beekeeper_profile.farm_name
                if (batch.beekeeper and batch.beekeeper.beekeeper_profile)
                else "Heritage Honey Farm",
                "license": batch.beekeeper.beekeeper_profile.license_number
                if (batch.beekeeper and batch.beekeeper.beekeeper_profile)
                else "N/A",
                "bio": batch.beekeeper.beekeeper_profile.bio
                if (batch.beekeeper and batch.beekeeper.beekeeper_profile)
                else None,
                "certification": batch.beekeeper.beekeeper_profile.certification_status
                if (batch.beekeeper and batch.beekeeper.beekeeper_profile)
                else "Pending Review",
            },
            "apiary": {
                "name": batch.apiary.name if batch.apiary else "Primary Reserve",
                "location_name": batch.harvest_location
                or (batch.apiary.location_name if batch.apiary else "Apiary"),
                "latitude": batch.apiary.latitude if batch.apiary else 48.0,
                "longitude": batch.apiary.longitude if batch.apiary else 7.8,
                "altitude_m": batch.apiary.altitude_m if batch.apiary else 500.0,
                "flora_type": batch.flower_source
                or (batch.apiary.flora_type if batch.apiary else "Wild Flora"),
                "bee_species": batch.apiary.bee_species if batch.apiary else "Apis mellifera",
            },
            "cryptographic_proof": crypto_proof,
            "blockchain": {
                "transaction_hash": batch.blockchain_tx_hash,
                "block_number": batch.block_number,
                "smart_contract_address": batch.smart_contract_address if is_bc else None,
                "wallet_address": batch.wallet_address,
                "record_hash": batch.record_hash,
                "blockchain_status": bc_status,
                "blockchain_error": batch.blockchain_error,
                "registration_timestamp": batch.blockchain_registered_at.isoformat() if batch.blockchain_registered_at else None,
                "explorer_url": blockchain_service.get_sepolia_explorer_url(batch.blockchain_tx_hash),
                "network": batch.blockchain_network or (
                    "Ethereum Sepolia Testnet" if is_bc else "Pending Blockchain Registration"
                ),
            },
            "processing_record": proc_data,
            "packaging_record": pack_data,
            "events": timeline,
        }
    )
    return base_data


@router.get("/{batch_id}")
def get_batch_details(
    batch_id: str,
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
):
    return verify_batch_public(batch_id=batch_id, current_user=current_user, db=db)


@router.post("")
def create_batch(
    batch_in: BatchCreate,
    current_user: User = Depends(require_roles([UserRole.BEEKEEPER, UserRole.ADMIN])),
    db: Session = Depends(get_db),
):
    if not batch_in.product_name or not batch_in.product_name.strip():
        raise HTTPException(status_code=400, detail="Honey name is required.")
    if not batch_in.honey_variety or not batch_in.honey_variety.strip():
        raise HTTPException(status_code=400, detail="Honey type is required.")
    if not batch_in.harvest_date or not batch_in.harvest_date.strip():
        raise HTTPException(status_code=400, detail="Harvest date is required.")
    if batch_in.harvest_quantity_kg <= 0:
        raise HTTPException(status_code=400, detail="Honey quantity must be greater than 0 kg.")

    # Resolve or auto-create apiary
    apiary = None
    if batch_in.apiary_id:
        apiary = db.query(Apiary).filter(Apiary.id == batch_in.apiary_id).first()
        if not apiary:
            raise HTTPException(status_code=404, detail="Apiary not found")
        if current_user.role == UserRole.BEEKEEPER and apiary.beekeeper_id != current_user.id:
            raise HTTPException(
                status_code=403,
                detail="You can only register harvest batches for your own apiaries",
            )
    else:
        apiary = db.query(Apiary).filter(Apiary.beekeeper_id == current_user.id).first()
        if not apiary:
            loc_parts = [p for p in [current_user.village_city, current_user.state] if p]
            location_str = (
                batch_in.harvest_location.strip()
                if batch_in.harvest_location and batch_in.harvest_location.strip()
                else (", ".join(loc_parts) if loc_parts else "Primary Apiary Reserve")
            )
            farm_name = (
                current_user.beekeeper_profile.farm_name
                if current_user.beekeeper_profile
                else f"{current_user.full_name}'s Apiary"
            )
            ap_count = db.query(Apiary).count() + 1
            apiary = Apiary(
                apiary_code=f"API-2026-{ap_count:03d}",
                name=farm_name,
                beekeeper_id=current_user.id,
                location_name=location_str,
                latitude=14.6195,
                longitude=74.8354,
                flora_type=batch_in.flower_source or batch_in.honey_variety,
            )
            db.add(apiary)
            db.commit()
            db.refresh(apiary)

    # Prevent duplicate Batch IDs
    if batch_in.batch_id and batch_in.batch_id.strip():
        requested_id = batch_in.batch_id.strip().upper()
        if db.query(HoneyBatch).filter(HoneyBatch.batch_id == requested_id).first():
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Batch ID '{requested_id}' already exists. Duplicate Batch IDs are not allowed.",
            )
        new_batch_id = requested_id
    else:
        new_batch_id = _next_unique_batch_id(db)

    batch_manifest = {
        "batch_id": new_batch_id,
        "beekeeper_id": str(current_user.id),
        "apiary_id": str(apiary.id),
        "honey_variety": batch_in.honey_variety.strip(),
        "harvest_date": batch_in.harvest_date.strip(),
        "harvest_quantity_kg": float(batch_in.harvest_quantity_kg),
    }
    record_hash = blockchain_service.compute_canonical_hash(batch_manifest)

    if batch_in.register_on_blockchain:
        chain_receipt = blockchain_service.register_batch_on_chain(
            batch_id=new_batch_id,
            record_hash=record_hash,
            beekeeper_name=current_user.full_name,
            apiary_code=apiary.apiary_code,
            honey_variety=batch_in.honey_variety.strip(),
            harvest_quantity_kg=batch_in.harvest_quantity_kg,
        )
        if not chain_receipt.get("success"):
            return JSONResponse(
                status_code=503 if not chain_receipt.get("configured", True) else 502,
                content={
                    "success": False,
                    "blockchain_status": "Failed",
                    "configured": chain_receipt.get("configured", False),
                    "missing_config": chain_receipt.get("missing_config", []),
                    "error": chain_receipt.get("error", "Sepolia blockchain registration failed."),
                },
            )
        qr_path = create_qr_for_batch(new_batch_id)
        tx_hash = chain_receipt.get("transaction_hash")
        block_num = chain_receipt.get("block_number")
        contract_addr = chain_receipt.get("contract_address")
        wallet_addr = chain_receipt.get("wallet_address")
        bc_network = chain_receipt.get("network", "Ethereum Sepolia Testnet")
        bc_status = "Confirmed"
        bc_reg_at = datetime.datetime.utcnow()
        stage = BatchStage.HARVESTED
        is_bc_reg = True
    else:
        qr_path = None
        tx_hash = None
        block_num = None
        contract_addr = None
        wallet_addr = None
        bc_network = None
        bc_status = "Not Registered"
        bc_reg_at = None
        stage = "Draft"
        is_bc_reg = False

    harvest_location_clean = (
        batch_in.harvest_location.strip()
        if batch_in.harvest_location and batch_in.harvest_location.strip()
        else apiary.location_name
    )

    new_batch = HoneyBatch(
        batch_id=new_batch_id,
        product_name=batch_in.product_name.strip(),
        beekeeper_id=current_user.id,
        apiary_id=apiary.id,
        honey_variety=batch_in.honey_variety.strip(),
        harvest_date=batch_in.harvest_date.strip(),
        harvest_quantity_kg=batch_in.harvest_quantity_kg,
        harvest_location=harvest_location_clean,
        gps_coordinates=batch_in.gps_coordinates.strip() if batch_in.gps_coordinates else None,
        flower_source=batch_in.flower_source.strip() if batch_in.flower_source else batch_in.honey_variety.strip(),
        honey_colour=batch_in.honey_colour.strip() if batch_in.honey_colour else None,
        processing_date=batch_in.processing_date.strip() if batch_in.processing_date else None,
        storage_info=batch_in.storage_info.strip() if batch_in.storage_info else None,
        description=batch_in.description.strip() if batch_in.description else None,
        product_image_url=batch_in.product_image_url
        or "https://images.unsplash.com/photo-1587049352846-4a222e784d38?auto=format&fit=crop&w=800&q=80",
        harvest_images_json=json.dumps(batch_in.harvest_images or []),
        lab_certificate_url=batch_in.lab_certificate_url,
        hive_id_code=batch_in.hive_id_code.strip() if batch_in.hive_id_code else None,
        collection_method=batch_in.collection_method.strip() if batch_in.collection_method else None,
        beekeeper_observations=batch_in.beekeeper_observations.strip()
        if batch_in.beekeeper_observations
        else None,
        notes=batch_in.notes.strip() if batch_in.notes else None,
        current_stage=stage,
        record_hash=record_hash,
        blockchain_tx_hash=tx_hash,
        block_number=block_num,
        smart_contract_address=contract_addr,
        wallet_address=wallet_addr,
        blockchain_status=bc_status,
        blockchain_network=bc_network,
        blockchain_registered_at=bc_reg_at,
        is_blockchain_registered=is_bc_reg,
        is_approved_by_admin=False,
        is_quality_certified=False,
        is_public=bool(batch_in.is_public),
        qr_code_url=qr_path,
        created_by_user_id=current_user.id,
        created_by_name=current_user.full_name,
    )
    db.add(new_batch)
    db.commit()
    db.refresh(new_batch)

    if is_bc_reg:
        initial_event = SupplyChainEvent(
            batch_id=new_batch.id,
            stage=BatchStage.HARVESTED,
            event_title="Honey Comb Harvest Completed",
            description=f"Harvested {batch_in.harvest_quantity_kg} kg of raw {batch_in.honey_variety} honey. On-chain record created.",
            actor_name=current_user.full_name,
            actor_role="Beekeeper",
            location=harvest_location_clean,
            document_hash=record_hash,
            blockchain_tx_hash=tx_hash,
            block_number=block_num,
        )
        db.add(initial_event)

    audit = AuditLog(
        user_id=current_user.id,
        user_name=current_user.full_name,
        user_role=current_user.role,
        action="BATCH_CREATED" if is_bc_reg else "BATCH_DRAFT_CREATED",
        entity_type="HoneyBatch",
        entity_id=new_batch_id,
        details=f"{'Registered on blockchain' if is_bc_reg else 'Saved in database (pending blockchain)'} batch {new_batch_id} by {current_user.full_name}",
    )
    db.add(audit)
    db.commit()

    payload = _serialize_batch_summary(new_batch)
    payload["success"] = True
    payload["batch"] = _serialize_batch_summary(new_batch)
    return payload


@router.put("/{batch_id}")
def update_draft_batch(
    batch_id: str,
    batch_in: BatchUpdate,
    current_user: User = Depends(require_roles([UserRole.BEEKEEPER, UserRole.ADMIN])),
    db: Session = Depends(get_db),
):
    """
    Allows beekeepers to edit their own honey batch ONLY before it is registered on the blockchain.
    """
    batch = db.query(HoneyBatch).filter(HoneyBatch.batch_id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Honey batch not found")

    if current_user.role == UserRole.BEEKEEPER and batch.beekeeper_id != current_user.id:
        raise HTTPException(status_code=403, detail="You can only edit your own honey batches")

    if batch.is_blockchain_registered:
        raise HTTPException(
            status_code=400,
            detail="Immutable Record: Cannot edit batch details after blockchain registration.",
        )

    if batch_in.apiary_id is not None:
        apiary = db.query(Apiary).filter(Apiary.id == batch_in.apiary_id).first()
        if not apiary:
            raise HTTPException(status_code=404, detail="Apiary not found")
        if current_user.role == UserRole.BEEKEEPER and apiary.beekeeper_id != current_user.id:
            raise HTTPException(status_code=403, detail="You can only assign your own apiaries")
        batch.apiary_id = batch_in.apiary_id

    if batch_in.product_name is not None and batch_in.product_name.strip():
        batch.product_name = batch_in.product_name.strip()
    if batch_in.honey_variety is not None and batch_in.honey_variety.strip():
        batch.honey_variety = batch_in.honey_variety.strip()
    if batch_in.harvest_date is not None:
        batch.harvest_date = batch_in.harvest_date
    if batch_in.harvest_quantity_kg is not None:
        if batch_in.harvest_quantity_kg <= 0:
            raise HTTPException(status_code=400, detail="Harvest quantity must be greater than 0 kg")
        batch.harvest_quantity_kg = batch_in.harvest_quantity_kg
    if batch_in.harvest_location is not None:
        batch.harvest_location = batch_in.harvest_location.strip()
    if batch_in.gps_coordinates is not None:
        batch.gps_coordinates = batch_in.gps_coordinates.strip()
    if batch_in.flower_source is not None:
        batch.flower_source = batch_in.flower_source.strip()
    if batch_in.honey_colour is not None:
        batch.honey_colour = batch_in.honey_colour.strip()
    if batch_in.processing_date is not None:
        batch.processing_date = batch_in.processing_date.strip()
    if batch_in.storage_info is not None:
        batch.storage_info = batch_in.storage_info.strip()
    if batch_in.description is not None:
        batch.description = batch_in.description.strip()
    if batch_in.product_image_url is not None:
        batch.product_image_url = batch_in.product_image_url
    if batch_in.harvest_images is not None:
        batch.harvest_images_json = json.dumps(batch_in.harvest_images)
    if batch_in.lab_certificate_url is not None:
        batch.lab_certificate_url = batch_in.lab_certificate_url
    if batch_in.hive_id_code is not None:
        batch.hive_id_code = batch_in.hive_id_code.strip()
    if batch_in.collection_method is not None:
        batch.collection_method = batch_in.collection_method.strip()
    if batch_in.beekeeper_observations is not None:
        batch.beekeeper_observations = batch_in.beekeeper_observations.strip()
    if batch_in.notes is not None:
        batch.notes = batch_in.notes.strip()
    if batch_in.is_public is not None:
        batch.is_public = bool(batch_in.is_public)

    batch_manifest = {
        "batch_id": batch.batch_id,
        "beekeeper_id": str(batch.beekeeper_id),
        "apiary_id": str(batch.apiary_id),
        "honey_variety": batch.honey_variety,
        "harvest_date": batch.harvest_date,
        "harvest_quantity_kg": float(batch.harvest_quantity_kg),
    }
    batch.record_hash = blockchain_service.compute_canonical_hash(batch_manifest)

    audit = AuditLog(
        user_id=current_user.id,
        user_name=current_user.full_name,
        user_role=current_user.role,
        action="BATCH_DRAFT_UPDATED",
        entity_type="HoneyBatch",
        entity_id=batch.batch_id,
        details=f"Updated draft batch {batch.batch_id} prior to blockchain registration",
    )
    db.add(audit)
    db.commit()
    db.refresh(batch)

    payload = _serialize_batch_summary(batch)
    payload["success"] = True
    payload["message"] = "Batch details updated successfully."
    return payload


@router.post("/{batch_id}/register-blockchain")
def register_batch_on_blockchain(
    batch_id: str,
    reg_in: Optional[BatchBlockchainRegisterIn] = None,
    current_user: User = Depends(require_roles([UserRole.BEEKEEPER, UserRole.ADMIN])),
    db: Session = Depends(get_db),
):
    """
    Computes deterministic SHA-256 hash, submits registerBatch() to HoneyTraceability on Ethereum Sepolia
    via ethers.js, awaits transaction confirmation, and stores Pending / Confirmed / Failed status.
    """
    batch = db.query(HoneyBatch).filter(HoneyBatch.batch_id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Honey batch not found")

    if current_user.role == UserRole.BEEKEEPER and batch.beekeeper_id != current_user.id:
        raise HTTPException(status_code=403, detail="You can only register your own honey batches")

    if batch.is_blockchain_registered and batch.blockchain_status == "Confirmed":
        raise HTTPException(status_code=400, detail="Batch is already confirmed on the blockchain")

    apiary = batch.apiary
    batch_manifest = {
        "batch_id": batch.batch_id,
        "beekeeper_id": str(batch.beekeeper_id),
        "apiary_id": str(batch.apiary_id),
        "honey_variety": batch.honey_variety,
        "harvest_date": batch.harvest_date,
        "harvest_quantity_kg": float(batch.harvest_quantity_kg),
    }
    record_hash = blockchain_service.compute_canonical_hash(batch_manifest)

    # Mark Pending in DB prior to submitting transaction
    batch.record_hash = record_hash
    batch.blockchain_status = "Pending"
    batch.blockchain_error = None
    db.commit()

    chain_receipt = blockchain_service.register_batch_on_chain(
        batch_id=batch.batch_id,
        record_hash=record_hash,
        beekeeper_name=current_user.full_name,
        apiary_code=apiary.apiary_code if apiary else "API-2026-001",
        honey_variety=batch.honey_variety,
        harvest_quantity_kg=batch.harvest_quantity_kg,
        beekeeper_wallet=reg_in.beekeeper_wallet if reg_in else None,
    )

    if not chain_receipt.get("success"):
        err_msg = chain_receipt.get("error") or "Sepolia transaction failed or configuration is missing."
        err_code = chain_receipt.get("error_code") or (
            "MISSING_CONFIG" if not chain_receipt.get("configured", True) else "TX_FAILED"
        )
        batch.blockchain_status = "Failed"
        batch.blockchain_error = err_msg
        batch.is_blockchain_registered = False

        db.add(BlockchainTransaction(
            batch_id=batch.id,
            action_type="registerBatch",
            tx_hash=None,
            network="Ethereum Sepolia Testnet",
            status="Failed",
            error_code=err_code,
            error_message=err_msg,
        ))

        audit = AuditLog(
            user_id=current_user.id,
            user_name=current_user.full_name,
            user_role=current_user.role,
            action="BATCH_BLOCKCHAIN_FAILED",
            entity_type="HoneyBatch",
            entity_id=batch.batch_id,
            details=f"Blockchain registration failed ({err_code}) for {batch.batch_id}: {err_msg}",
        )
        db.add(audit)
        db.commit()
        db.refresh(batch)

        if err_code == "DUPLICATE_BATCH_ID":
            status_code = 409
        elif err_code == "TX_TIMEOUT":
            status_code = 504
        elif err_code in {
            "MISSING_CONFIG",
            "INVALID_CONFIG",
            "INVALID_CONTRACT_ADDRESS",
            "INVALID_PRIVATE_KEY",
            "CONTRACT_NOT_DEPLOYED",
        } or not chain_receipt.get("configured", True):
            status_code = 503
        elif err_code == "INVALID_WALLET_ADDRESS":
            status_code = 400
        else:
            status_code = 502

        return JSONResponse(
            status_code=status_code,
            content={
                "success": False,
                "blockchain_status": "Failed",
                "configured": chain_receipt.get("configured", False),
                "error_code": err_code,
                "missing_config": chain_receipt.get("missing_config", []),
                "invalid_config": chain_receipt.get("invalid_config", []),
                "signer_address": chain_receipt.get("signer_address"),
                "error": err_msg,
                "batch": _serialize_batch_summary(batch),
            },
        )

    qr_path = create_qr_for_batch(batch.batch_id)

    batch.record_hash = record_hash
    batch.blockchain_tx_hash = chain_receipt.get("transaction_hash")
    batch.block_number = chain_receipt.get("block_number")
    batch.smart_contract_address = chain_receipt.get("contract_address")
    batch.wallet_address = chain_receipt.get("wallet_address")
    batch.blockchain_network = chain_receipt.get("network", "Ethereum Sepolia Testnet")
    batch.blockchain_registered_at = datetime.datetime.utcnow()
    batch.blockchain_status = "Confirmed"
    batch.blockchain_error = None
    batch.is_blockchain_registered = True
    if not batch.current_stage:
        batch.current_stage = BatchStage.HARVESTED
    batch.qr_code_url = qr_path

    if batch.qr_code_record:
        batch.qr_code_record.verify_url = _resolve_verify_url(batch.batch_id)
        batch.qr_code_record.image_path = qr_path
    else:
        db.add(QRCode(
            batch_id=batch.id,
            verify_url=_resolve_verify_url(batch.batch_id),
            image_path=qr_path,
            scan_count=0,
        ))

    db.add(BlockchainTransaction(
        batch_id=batch.id,
        action_type="registerBatch",
        tx_hash=batch.blockchain_tx_hash,
        block_number=batch.block_number,
        network=batch.blockchain_network,
        contract_address=batch.smart_contract_address,
        signer_address=batch.wallet_address,
        status="Confirmed",
        confirmed_at=datetime.datetime.utcnow(),
    ))

    initial_event = SupplyChainEvent(
        batch_id=batch.id,
        stage=BatchStage.HARVESTED,
        event_title="Batch Registered on Ethereum Sepolia",
        description=f"Harvested {batch.harvest_quantity_kg} kg of {batch.honey_variety} honey. SHA-256 hash confirmed on-chain.",
        actor_name=current_user.full_name,
        actor_role="Beekeeper",
        location=batch.harvest_location or (apiary.location_name if apiary else "Beekeeper Apiary"),
        document_hash=record_hash,
        blockchain_tx_hash=batch.blockchain_tx_hash,
        block_number=batch.block_number,
    )
    db.add(initial_event)

    audit = AuditLog(
        user_id=current_user.id,
        user_name=current_user.full_name,
        user_role=current_user.role,
        action="BATCH_BLOCKCHAIN_CONFIRMED",
        entity_type="HoneyBatch",
        entity_id=batch.batch_id,
        details=f"Confirmed batch {batch.batch_id} on {batch.blockchain_network} (Tx: {batch.blockchain_tx_hash})",
    )
    db.add(audit)
    db.commit()
    db.refresh(batch)

    serialized = _serialize_batch_summary(batch)
    serialized["success"] = True
    serialized["batch"] = _serialize_batch_summary(batch)
    return serialized


@router.post("/{batch_id}/events")
def add_batch_blockchain_event(
    batch_id: str,
    event_in: BatchEventCreateIn,
    current_user: User = Depends(
        require_roles([UserRole.BEEKEEPER, UserRole.PROCESSOR, UserRole.DISTRIBUTOR, UserRole.ADMIN])
    ),
    db: Session = Depends(get_db),
):
    """
    Submits a supply-chain event (Harvested, Processed, Quality Tested, Packaged, Dispatched)
    via addBatchEvent() to HoneyTraceability on Ethereum Sepolia.
    """
    batch = db.query(HoneyBatch).filter(HoneyBatch.batch_id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Honey batch not found")

    if current_user.role == UserRole.BEEKEEPER and batch.beekeeper_id != current_user.id:
        raise HTTPException(status_code=403, detail="You can only add events to your own batches")

    if not batch.is_blockchain_registered or batch.blockchain_status != "Confirmed":
        raise HTTPException(
            status_code=400,
            detail="Batch must be Confirmed on Ethereum Sepolia before appending on-chain events.",
        )

    allowed_events = {"Harvested", "Processed", "Quality Tested", "Packaged", "Dispatched", "Approved", "Delivered"}
    if event_in.event_type not in allowed_events:
        raise HTTPException(status_code=400, detail=f"Unsupported event type. Allowed: {sorted(allowed_events)}")

    actor_name = (event_in.actor_name or current_user.full_name).strip()
    event_hash = hashlib.sha256(
        f"{batch_id}:{event_in.event_type}:{event_in.description}:{actor_name}:{event_in.location}".encode("utf-8")
    ).hexdigest()

    chain_res = blockchain_service.add_batch_event_on_chain(
        batch_id=batch_id,
        event_type=event_in.event_type,
        description=event_in.description.strip(),
        actor_name=actor_name,
        location=event_in.location.strip(),
        metadata_hash=event_hash,
    )

    if not chain_res.get("success"):
        status_code = 503 if not chain_res.get("configured", True) else 502
        return JSONResponse(
            status_code=status_code,
            content={
                "success": False,
                "blockchain_status": "Failed",
                "configured": chain_res.get("configured", False),
                "missing_config": chain_res.get("missing_config", []),
                "error": chain_res.get("error", "Failed to record event on Sepolia."),
            },
        )

    stage_map = {
        "Harvested": BatchStage.HARVESTED,
        "Processed": BatchStage.PROCESSING,
        "Quality Tested": BatchStage.QUALITY_TESTING,
        "Packaged": BatchStage.PACKAGED,
        "Dispatched": BatchStage.DISTRIBUTED,
        "Approved": BatchStage.APPROVED,
        "Delivered": BatchStage.DELIVERED,
    }
    batch.current_stage = stage_map.get(event_in.event_type, event_in.event_type)

    ev = SupplyChainEvent(
        batch_id=batch.id,
        stage=batch.current_stage,
        event_title=f"{event_in.event_type} (Sepolia Confirmed)",
        description=event_in.description.strip(),
        actor_name=actor_name,
        actor_role=current_user.role.capitalize(),
        location=event_in.location.strip(),
        document_hash=event_hash,
        blockchain_tx_hash=chain_res.get("transaction_hash"),
        block_number=chain_res.get("block_number"),
    )
    db.add(ev)
    db.commit()

    return {
        "success": True,
        "batch_id": batch_id,
        "event_type": event_in.event_type,
        "blockchain_status": "Confirmed",
        "transaction_hash": chain_res.get("transaction_hash"),
        "block_number": chain_res.get("block_number"),
        "explorer_url": chain_res.get("explorer_url"),
    }


@router.post("/{batch_id}/stage")
def update_batch_stage(
    batch_id: str,
    update_in: BatchStageUpdate,
    current_user: User = Depends(
        require_roles([UserRole.BEEKEEPER, UserRole.PROCESSOR, UserRole.DISTRIBUTOR, UserRole.ADMIN])
    ),
    db: Session = Depends(get_db),
):
    batch = db.query(HoneyBatch).filter(HoneyBatch.batch_id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Batch not found")
    if current_user.role == UserRole.BEEKEEPER and batch.beekeeper_id != current_user.id:
        raise HTTPException(status_code=403, detail="You can only update your own batches")

    batch.current_stage = update_in.stage

    event_payload = f"{batch_id}:{update_in.stage}:{update_in.description}:{update_in.actor_name}"
    event_hash = hashlib.sha256(event_payload.encode("utf-8")).hexdigest()

    tx_receipt = blockchain_service.record_stage_transition_on_chain(
        batch_id=batch_id,
        stage=update_in.stage,
        event_title=update_in.event_title,
        actor_name=update_in.actor_name,
        actor_role=update_in.actor_role,
        location=update_in.location,
        metadata_hash=event_hash,
    )

    ev = SupplyChainEvent(
        batch_id=batch.id,
        stage=update_in.stage,
        event_title=update_in.event_title,
        description=update_in.description,
        actor_name=update_in.actor_name,
        actor_role=update_in.actor_role,
        location=update_in.location,
        document_hash=event_hash,
        blockchain_tx_hash=tx_receipt.get("transaction_hash"),
        block_number=tx_receipt.get("block_number"),
    )
    db.add(ev)

    audit = AuditLog(
        user_id=current_user.id,
        user_name=current_user.full_name,
        user_role=current_user.role,
        action="STAGE_UPDATED",
        entity_type="HoneyBatch",
        entity_id=batch_id,
        details=f"Updated stage to {update_in.stage} ({update_in.event_title})",
    )
    db.add(audit)
    db.commit()

    return {
        "success": True,
        "batch_id": batch_id,
        "current_stage": batch.current_stage,
        "blockchain_status": tx_receipt.get("blockchain_status", "Failed"),
        "transaction_hash": tx_receipt.get("transaction_hash"),
        "block_number": tx_receipt.get("block_number"),
        "explorer_url": tx_receipt.get("explorer_url"),
    }


@router.post("/{batch_id}/visibility")
def update_batch_visibility(
    batch_id: str,
    vis_in: BatchVisibilityUpdate,
    current_user: User = Depends(require_roles([UserRole.BEEKEEPER, UserRole.ADMIN])),
    db: Session = Depends(get_db),
):
    """Allows the batch owner (beekeeper) or platform admin to publish/unpublish a batch in the Public Honey Catalog."""
    batch = db.query(HoneyBatch).filter(HoneyBatch.batch_id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Honey batch not found")

    if current_user.role == UserRole.BEEKEEPER and batch.beekeeper_id != current_user.id:
        raise HTTPException(status_code=403, detail="You can only manage visibility of your own batches")

    batch.is_public = bool(vis_in.is_public)
    audit = AuditLog(
        user_id=current_user.id,
        user_name=current_user.full_name,
        user_role=current_user.role,
        action="BATCH_VISIBILITY_UPDATED",
        entity_type="HoneyBatch",
        entity_id=batch_id,
        details=f"Catalog visibility set to {'Public' if batch.is_public else 'Private'} by {current_user.full_name}",
    )
    db.add(audit)
    db.commit()
    db.refresh(batch)

    payload = _serialize_batch_summary(batch)
    payload["success"] = True
    return payload


@router.post("/{batch_id}/assign")
def assign_batch_partners(
    batch_id: str,
    assign_in: BatchAssignIn,
    current_user: User = Depends(require_roles([UserRole.BEEKEEPER, UserRole.ADMIN])),
    db: Session = Depends(get_db),
):
    """Assigns a honey batch to an approved Processor and/or Distributor."""
    batch = db.query(HoneyBatch).filter(HoneyBatch.batch_id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Honey batch not found")

    if current_user.role == UserRole.BEEKEEPER and batch.beekeeper_id != current_user.id:
        raise HTTPException(status_code=403, detail="You can only assign your own honey batches.")

    if assign_in.processor_id is not None:
        proc_user = db.query(User).filter(User.id == assign_in.processor_id).first()
        if not proc_user or proc_user.role != UserRole.PROCESSOR or not proc_user.is_approved:
            raise HTTPException(status_code=400, detail="Selected processor account is invalid or not approved.")
        batch.assigned_processor_id = proc_user.id
        db.add(Notification(
            user_id=proc_user.id,
            title="New Honey Batch Assigned",
            message=f"{current_user.full_name} assigned honey batch {batch_id} to you for processing.",
            type="info",
            link="processor",
        ))

    if assign_in.distributor_id is not None:
        dist_user = db.query(User).filter(User.id == assign_in.distributor_id).first()
        if not dist_user or dist_user.role != UserRole.DISTRIBUTOR or not dist_user.is_approved:
            raise HTTPException(status_code=400, detail="Selected distributor account is invalid or not approved.")
        batch.assigned_distributor_id = dist_user.id
        db.add(Notification(
            user_id=dist_user.id,
            title="Honey Batch Assigned for Distribution",
            message=f"Batch {batch_id} has been assigned to you for cold-chain distribution.",
            type="info",
            link="distributor",
        ))

    db.add(AuditLog(
        user_id=current_user.id,
        user_name=current_user.full_name,
        user_role=current_user.role,
        action="BATCH_PARTNER_ASSIGNED",
        entity_type="HoneyBatch",
        entity_id=batch_id,
        details=f"Assigned processor_id={batch.assigned_processor_id}, distributor_id={batch.assigned_distributor_id}",
    ))
    db.commit()
    db.refresh(batch)
    out = _serialize_batch_summary(batch)
    out["success"] = True
    return out
