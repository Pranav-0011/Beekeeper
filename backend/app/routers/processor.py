import hashlib
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.database import get_db
from app.models import (
    HoneyBatch,
    BatchStage,
    ProcessingRecord,
    PackagingRecord,
    QualityReport,
    QualityReportStatus,
    SupplyChainEvent,
    Notification,
    AuditLog,
    User,
    UserRole,
)
from app.schemas import ProcessingRecordCreate, PackagingRecordCreate
from app.auth import require_roles
from app.blockchain import blockchain_service

router = APIRouter(prefix="/processor", tags=["Honey Processing & Lab Testing"])


def _latest_quality_report(batch: HoneyBatch):
    return batch.quality_reports[0] if batch.quality_reports else None


@router.get("/batches")
def get_processor_batches(
    current_user: User = Depends(require_roles([UserRole.PROCESSOR, UserRole.ADMIN])),
    db: Session = Depends(get_db)
):
    """
    Returns batches assigned to the processor (or unassigned batches available for intake),
    or all batches for an administrator.
    """
    query = db.query(HoneyBatch)
    if current_user.role == UserRole.PROCESSOR:
        query = query.filter(
            (HoneyBatch.assigned_processor_id == current_user.id)
            | (HoneyBatch.assigned_processor_id.is_(None))
        )
    batches = query.order_by(HoneyBatch.created_at.desc()).all()
    results = []
    for b in batches:
        latest_qr = _latest_quality_report(b)
        if latest_qr:
            qr_status = latest_qr.review_status
        elif b.processing_record and b.processing_record.is_independently_verified:
            qr_status = QualityReportStatus.VERIFIED
        elif b.processing_record:
            qr_status = QualityReportStatus.SUBMITTED
        else:
            qr_status = "Not Submitted"

        results.append({
            "id": b.id,
            "batch_id": b.batch_id,
            "product_name": b.product_name,
            "honey_variety": b.honey_variety,
            "harvest_date": b.harvest_date,
            "harvest_quantity_kg": b.harvest_quantity_kg,
            "current_stage": b.current_stage,
            "assigned_processor_id": b.assigned_processor_id,
            "is_assigned_to_me": b.assigned_processor_id == current_user.id,
            "is_approved": b.is_approved_by_admin,
            "is_quality_certified": b.is_quality_certified,
            "quality_review_status": qr_status,
            "latest_quality_report_id": latest_qr.id if latest_qr else None,
            "beekeeper_name": b.beekeeper.full_name if b.beekeeper else "Unknown",
            "farm_name": b.beekeeper.beekeeper_profile.farm_name if (b.beekeeper and b.beekeeper.beekeeper_profile) else "Local Farm",
            "has_processing_record": b.processing_record is not None,
            "has_packaging_record": b.packaging_record is not None,
        })
    return results


@router.post("/batches/{batch_id}/accept")
def accept_batch_for_processing(
    batch_id: str,
    current_user: User = Depends(require_roles([UserRole.PROCESSOR, UserRole.ADMIN])),
    db: Session = Depends(get_db)
):
    """Accepts a harvested batch into Processing and records an append-only SupplyChainEvent."""
    batch = db.query(HoneyBatch).filter(HoneyBatch.batch_id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Batch not found")

    if current_user.role == UserRole.PROCESSOR and batch.assigned_processor_id not in (None, current_user.id):
        raise HTTPException(status_code=403, detail="This batch is assigned to another processor.")

    if batch.current_stage not in {BatchStage.HARVESTED, "Draft", BatchStage.PROCESSING}:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot accept batch at stage '{batch.current_stage}'. Batch must be in Draft or Harvested stage.",
        )

    if current_user.role == UserRole.PROCESSOR:
        batch.assigned_processor_id = current_user.id
    batch.current_stage = BatchStage.PROCESSING

    intake_hash = hashlib.sha256(f"ACCEPT:{batch_id}:{current_user.id}".encode("utf-8")).hexdigest()
    tx = blockchain_service.record_stage_transition_on_chain(
        batch_id=batch_id,
        stage=BatchStage.PROCESSING,
        event_title="Batch Accepted for Honey Processing",
        actor_name=current_user.full_name,
        actor_role="Honey Processor",
        location=current_user.organization or "Honey Processing Facility",
        metadata_hash=intake_hash,
    )

    db.add(SupplyChainEvent(
        batch_id=batch.id,
        stage=BatchStage.PROCESSING,
        event_title="Accepted by Processing Facility",
        description=f"Batch accepted into processing workflow by {current_user.full_name}.",
        actor_name=current_user.full_name,
        actor_role="Honey Processor",
        location=current_user.organization or "Processing Facility",
        document_hash=intake_hash,
        blockchain_tx_hash=tx.get("transaction_hash"),
        block_number=tx.get("block_number"),
    ))
    db.add(Notification(
        user_id=batch.beekeeper_id,
        title="Batch Accepted for Processing",
        message=f"Processor {current_user.full_name} accepted batch {batch_id} into Processing.",
        type="info",
        link="beekeeper",
    ))
    db.add(AuditLog(
        user_id=current_user.id,
        user_name=current_user.full_name,
        user_role=current_user.role,
        action="BATCH_PROCESSING_ACCEPTED",
        entity_type="HoneyBatch",
        entity_id=batch_id,
        details=f"Accepted batch {batch_id} for processing",
    ))
    db.commit()
    return {"success": True, "batch_id": batch_id, "current_stage": batch.current_stage}


@router.post("/batches/{batch_id}/process-and-test")
def save_processing_and_quality(
    batch_id: str,
    record_in: ProcessingRecordCreate,
    current_user: User = Depends(require_roles([UserRole.PROCESSOR, UserRole.ADMIN])),
    db: Session = Depends(get_db)
):
    batch = db.query(HoneyBatch).filter(HoneyBatch.batch_id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Batch not found")

    if current_user.role == UserRole.PROCESSOR and batch.assigned_processor_id not in (None, current_user.id):
        raise HTTPException(status_code=403, detail="You can only submit processing records for batches assigned to you.")

    if batch.current_stage not in {BatchStage.HARVESTED, "Draft", BatchStage.PROCESSING, BatchStage.QUALITY_TESTING}:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot submit processing/quality report while batch is in '{batch.current_stage}' stage.",
        )

    lab_content = f"{record_in.certificate_number}:{record_in.lab_name}:{record_in.moisture_percent}:{record_in.hmf_value_mg_kg}"
    lab_hash = hashlib.sha256(lab_content.encode("utf-8")).hexdigest()
    report_url = record_in.lab_report_url or batch.lab_certificate_url

    # Uploaded lab report MUST start unverified until an administrator reviews it
    existing_proc = db.query(ProcessingRecord).filter(ProcessingRecord.batch_id == batch.id).first()
    if existing_proc:
        existing_proc.processor_name = record_in.processor_name
        existing_proc.processing_date = record_in.processing_date
        existing_proc.filtration_method = record_in.filtration_method
        existing_proc.purification_details = record_in.purification_details
        existing_proc.temperature_c = record_in.temperature_c
        existing_proc.moisture_percent = record_in.moisture_percent
        existing_proc.fructose_glucose_ratio = record_in.fructose_glucose_ratio
        existing_proc.acidity_meq_kg = record_in.acidity_meq_kg
        existing_proc.hmf_value_mg_kg = record_in.hmf_value_mg_kg
        existing_proc.diastase_activity_dn = record_in.diastase_activity_dn
        existing_proc.lab_name = record_in.lab_name
        existing_proc.testing_date = record_in.testing_date
        existing_proc.certificate_number = record_in.certificate_number
        existing_proc.lab_report_hash = lab_hash
        if report_url:
            existing_proc.lab_report_url = report_url
        existing_proc.is_independently_verified = False
    else:
        db.add(ProcessingRecord(
            batch_id=batch.id,
            processor_name=record_in.processor_name,
            processing_date=record_in.processing_date,
            filtration_method=record_in.filtration_method,
            purification_details=record_in.purification_details,
            temperature_c=record_in.temperature_c,
            moisture_percent=record_in.moisture_percent,
            fructose_glucose_ratio=record_in.fructose_glucose_ratio,
            acidity_meq_kg=record_in.acidity_meq_kg,
            hmf_value_mg_kg=record_in.hmf_value_mg_kg,
            diastase_activity_dn=record_in.diastase_activity_dn,
            lab_name=record_in.lab_name,
            testing_date=record_in.testing_date,
            certificate_number=record_in.certificate_number,
            lab_report_hash=lab_hash,
            lab_report_url=report_url,
            is_independently_verified=False,
        ))

    qr_row = QualityReport(
        batch_id=batch.id,
        submitted_by_id=current_user.id,
        moisture_percent=record_in.moisture_percent,
        sugar_ratio=record_in.fructose_glucose_ratio,
        acidity_meq_kg=record_in.acidity_meq_kg,
        hmf_value_mg_kg=record_in.hmf_value_mg_kg,
        diastase_activity_dn=record_in.diastase_activity_dn,
        lab_name=record_in.lab_name,
        testing_date=record_in.testing_date,
        certificate_number=record_in.certificate_number,
        report_file_url=report_url,
        report_hash=lab_hash,
        review_status=QualityReportStatus.SUBMITTED,
    )
    db.add(qr_row)

    if current_user.role == UserRole.PROCESSOR and not batch.assigned_processor_id:
        batch.assigned_processor_id = current_user.id
    batch.current_stage = BatchStage.QUALITY_TESTING
    batch.is_quality_certified = False

    tx = blockchain_service.record_stage_transition_on_chain(
        batch_id=batch_id,
        stage=BatchStage.QUALITY_TESTING,
        event_title="Laboratory Quality Report Submitted",
        actor_name=record_in.lab_name,
        actor_role="Honey Processor & Analytical Lab",
        location=record_in.lab_name,
        metadata_hash=lab_hash,
    )

    db.add(SupplyChainEvent(
        batch_id=batch.id,
        stage=BatchStage.QUALITY_TESTING,
        event_title=f"Lab Report Submitted ({record_in.lab_name})",
        description=f"Moisture {record_in.moisture_percent}%, HMF {record_in.hmf_value_mg_kg} mg/kg, Cert #{record_in.certificate_number}. Pending independent verification review.",
        actor_name=record_in.processor_name,
        actor_role="Honey Processor",
        location=record_in.lab_name,
        document_hash=lab_hash,
        blockchain_tx_hash=tx.get("transaction_hash"),
        block_number=tx.get("block_number"),
    ))

    admins = db.query(User).filter(User.role == UserRole.ADMIN).all()
    for adm in admins:
        db.add(Notification(
            user_id=adm.id,
            title="Quality Report Ready for Review",
            message=f"Processor {current_user.full_name} submitted quality certificate #{record_in.certificate_number} for batch {batch_id}.",
            type="warning",
            link="admin",
        ))

    db.add(AuditLog(
        user_id=current_user.id,
        user_name=current_user.full_name,
        user_role=current_user.role,
        action="QUALITY_REPORT_SUBMITTED",
        entity_type="HoneyBatch",
        entity_id=batch_id,
        details=f"Submitted quality report (Status: Submitted, Cert: {record_in.certificate_number})",
    ))
    db.commit()
    db.refresh(qr_row)

    return {
        "success": True,
        "batch_id": batch_id,
        "quality_report_id": qr_row.id,
        "quality_review_status": qr_row.review_status,
        "is_independently_verified": False,
        "lab_hash": lab_hash,
        "transaction_hash": tx.get("transaction_hash"),
        "blockchain_status": tx.get("blockchain_status", "Failed"),
        "message": "Processing and quality report submitted for independent verification review.",
    }


@router.post("/batches/{batch_id}/packaging")
def save_packaging(
    batch_id: str,
    pack_in: PackagingRecordCreate,
    current_user: User = Depends(require_roles([UserRole.PROCESSOR, UserRole.ADMIN])),
    db: Session = Depends(get_db)
):
    batch = db.query(HoneyBatch).filter(HoneyBatch.batch_id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Batch not found")

    if current_user.role == UserRole.PROCESSOR and batch.assigned_processor_id not in (None, current_user.id):
        raise HTTPException(status_code=403, detail="You can only package batches assigned to you.")

    if current_user.role != UserRole.ADMIN and batch.current_stage not in {BatchStage.APPROVED, BatchStage.PACKAGED}:
        raise HTTPException(
            status_code=400,
            detail=f"Batch must be Approved before packaging (current stage: {batch.current_stage}).",
        )

    existing_pk = db.query(PackagingRecord).filter(PackagingRecord.batch_id == batch.id).first()
    if existing_pk:
        existing_pk.packaging_date = pack_in.packaging_date
        existing_pk.bottle_count = pack_in.bottle_count
        existing_pk.bottle_size_g = pack_in.bottle_size_g
        existing_pk.packaging_type = pack_in.packaging_type
        existing_pk.best_before_date = pack_in.best_before_date
    else:
        db.add(PackagingRecord(
            batch_id=batch.id,
            packaging_date=pack_in.packaging_date,
            bottle_count=pack_in.bottle_count,
            bottle_size_g=pack_in.bottle_size_g,
            packaging_type=pack_in.packaging_type,
            best_before_date=pack_in.best_before_date,
            barcode_gtin=pack_in.barcode_gtin or "8901234567890",
        ))

    batch.current_stage = BatchStage.PACKAGED
    pack_hash = hashlib.sha256(f"PACK:{batch_id}:{pack_in.bottle_count}:{pack_in.bottle_size_g}".encode("utf-8")).hexdigest()

    tx = blockchain_service.record_stage_transition_on_chain(
        batch_id=batch_id,
        stage=BatchStage.PACKAGED,
        event_title="Bottling & QR Tamper Seal Applied",
        actor_name=current_user.full_name,
        actor_role="Packaging Facility",
        location=current_user.organization or "PureFlow Packaging Line #1",
        metadata_hash=pack_hash,
    )

    db.add(SupplyChainEvent(
        batch_id=batch.id,
        stage=BatchStage.PACKAGED,
        event_title="Bottled and QR Coded",
        description=f"Bottled into {pack_in.bottle_count} jars ({pack_in.bottle_size_g}g each). Tamper-evident QR seals affixed.",
        actor_name=current_user.full_name,
        actor_role="Packaging Specialist",
        location=current_user.organization or "Packaging Line",
        document_hash=pack_hash,
        blockchain_tx_hash=tx.get("transaction_hash"),
        block_number=tx.get("block_number"),
    ))
    db.add(AuditLog(
        user_id=current_user.id,
        user_name=current_user.full_name,
        user_role=current_user.role,
        action="BATCH_PACKAGED",
        entity_type="HoneyBatch",
        entity_id=batch_id,
        details=f"Packaged {pack_in.bottle_count} x {pack_in.bottle_size_g}g units",
    ))
    db.commit()

    return {"success": True, "current_stage": BatchStage.PACKAGED, "message": "Packaging record saved and batch set to Packaged."}
