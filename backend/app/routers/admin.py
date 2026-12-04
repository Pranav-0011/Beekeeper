import datetime
from collections import defaultdict
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy import func
from app.database import get_db
from app.models import (
    User, UserRole, Apiary, Beehive, HoneyBatch, BatchStage,
    IoTDevice, AuditLog, SupplyChainEvent, SuspiciousReport,
    QualityReport, QualityReportStatus, ProcessingRecord, Notification,
)
from app.schemas import QualityReportReviewIn
from app.auth import get_current_user, require_roles
from app.blockchain import blockchain_service
from app.routers.batches import _serialize_batch_summary

router = APIRouter(prefix="/admin", tags=["Administration & Governance"])

@router.get("/metrics")
def get_system_metrics(
    current_user: User = Depends(require_roles([UserRole.ADMIN])),
    db: Session = Depends(get_db)
):
    """
    Returns live dynamic statistics from the database.
    Zero hardcoded values. Protected strictly for Admin role.
    """
    total_users = db.query(User).count()
    total_beekeepers = db.query(User).filter(User.role == UserRole.BEEKEEPER).count()
    total_apiaries = db.query(Apiary).count()
    total_hives = db.query(Beehive).count()
    all_batches = db.query(HoneyBatch).order_by(HoneyBatch.created_at.desc()).all()
    total_batches = len(all_batches)

    total_prod_kg = sum(float(b.harvest_quantity_kg or 0.0) for b in all_batches)
    verified_batches = sum(1 for b in all_batches if b.is_approved_by_admin)
    pending_batches = sum(1 for b in all_batches if not b.is_approved_by_admin)
    confirmed_blockchain_records = sum(
        1 for b in all_batches
        if bool(b.is_blockchain_registered) and (b.blockchain_status == "Confirmed")
    )
    pending_records = sum(
        1 for b in all_batches
        if not (bool(b.is_blockchain_registered) and (b.blockchain_status == "Confirmed"))
    )
    active_iot = db.query(IoTDevice).filter(IoTDevice.is_active == True).count()
    total_tx_events = db.query(SupplyChainEvent).count()

    # Dynamic monthly, yearly, regional, stage, beekeeper & quality statistics computed from DB
    month_buckets = defaultdict(lambda: {"production_kg": 0.0, "batches": 0})
    year_buckets = defaultdict(lambda: {"production_kg": 0.0, "batches": 0})
    region_buckets = defaultdict(float)
    variety_buckets = defaultdict(float)
    stage_buckets = defaultdict(int)
    bk_buckets = defaultdict(lambda: {"name": "Unknown", "batches": 0, "production_kg": 0.0})

    for b in all_batches:
        qty = float(b.harvest_quantity_kg or 0.0)
        month_key = (b.harvest_date or "")[:7] or "Unknown"
        year_key = (b.harvest_date or "")[:4] or "Unknown"
        month_buckets[month_key]["production_kg"] += qty
        month_buckets[month_key]["batches"] += 1
        year_buckets[year_key]["production_kg"] += qty
        year_buckets[year_key]["batches"] += 1
        variety_buckets[b.honey_variety or "Other"] += qty
        loc_name = b.harvest_location or (b.apiary.location_name if b.apiary else "Other Region")
        region_buckets[loc_name] += qty
        stage_buckets[b.current_stage or "Harvested"] += 1
        bk_key = str(b.beekeeper_id)
        bk_buckets[bk_key]["name"] = b.beekeeper.full_name if b.beekeeper else f"Beekeeper #{b.beekeeper_id}"
        bk_buckets[bk_key]["batches"] += 1
        bk_buckets[bk_key]["production_kg"] += qty

    monthly_data = [
        {
            "month": mk,
            "production_kg": round(vals["production_kg"], 1),
            "batches": vals["batches"],
        }
        for mk, vals in sorted(month_buckets.items())
    ]

    yearly_data = [
        {
            "year": yk,
            "production_kg": round(vals["production_kg"], 1),
            "batches": vals["batches"],
        }
        for yk, vals in sorted(year_buckets.items())
    ]

    regional_production = [
        {"region": rname, "production_kg": round(rkg, 1)}
        for rname, rkg in sorted(region_buckets.items(), key=lambda x: -x[1])
    ]

    stage_distribution = [
        {"stage": st, "count": cnt}
        for st, cnt in stage_buckets.items()
    ]

    beekeeper_activity = [
        {"name": v["name"], "batches": v["batches"], "production_kg": round(v["production_kg"], 1)}
        for v in sorted(bk_buckets.values(), key=lambda x: -x["production_kg"])
    ]

    all_qrs = db.query(QualityReport).all()
    qr_counts = defaultdict(int)
    for qr in all_qrs:
        qr_counts[qr.review_status] += 1
    quality_report_stats = [
        {"status": st, "count": qr_counts.get(st, 0)}
        for st in ["Submitted", "Under Review", "Verified", "Rejected"]
    ]

    regional_data = [
        {
            "name": vname,
            "value": round(vkg, 1),
            "percentage": round((vkg / total_prod_kg * 100), 1) if total_prod_kg > 0 else 0.0,
        }
        for vname, vkg in sorted(variety_buckets.items(), key=lambda x: -x[1])
    ]

    recent_registrations = [
        {
            "batch_id": b.batch_id,
            "product_name": b.product_name,
            "honey_variety": b.honey_variety,
            "harvest_quantity_kg": b.harvest_quantity_kg,
            "beekeeper_name": b.beekeeper.full_name if b.beekeeper else "Unknown",
            "blockchain_status": b.blockchain_status or ("Confirmed" if b.is_blockchain_registered else "Not Registered"),
            "is_approved_by_admin": bool(b.is_approved_by_admin),
            "is_public": bool(b.is_public),
            "created_at": b.created_at.strftime("%Y-%m-%d %H:%M") if b.created_at else None,
        }
        for b in all_batches[:8]
    ]

    # Recent Blockchain ledger events
    recent_events = db.query(SupplyChainEvent).order_by(SupplyChainEvent.timestamp.desc()).limit(10).all()
    tx_list = []
    for ev in recent_events:
        tx_list.append({
            "id": ev.id,
            "batch_id": ev.batch.batch_id if ev.batch else None,
            "stage": ev.stage,
            "event_title": ev.event_title,
            "actor_name": ev.actor_name,
            "actor_role": ev.actor_role,
            "location": ev.location,
            "tx_hash": ev.blockchain_tx_hash,
            "block_number": ev.block_number,
            "explorer_url": blockchain_service.get_sepolia_explorer_url(ev.blockchain_tx_hash),
            "timestamp": ev.timestamp.strftime("%Y-%m-%d %H:%M") if ev.timestamp else "N/A"
        })

    return {
        "total_users": total_users,
        "total_beekeepers": total_beekeepers,
        "total_apiaries": total_apiaries,
        "total_hives": total_hives,
        "total_batches": total_batches,
        "total_production_kg": round(total_prod_kg, 1),
        "verified_batches": verified_batches,
        "pending_batches": pending_batches,
        "confirmed_blockchain_records": confirmed_blockchain_records,
        "pending_records": pending_records,
        "active_iot_devices": active_iot,
        "blockchain_transactions": total_tx_events,
        "monthly_production": monthly_data,
        "yearly_production": yearly_data,
        "regional_production": regional_production,
        "regional_distribution": regional_data,
        "stage_distribution": stage_distribution,
        "beekeeper_activity": beekeeper_activity,
        "quality_report_stats": quality_report_stats,
        "recent_registrations": recent_registrations,
        "recent_transactions": tx_list
    }

@router.get("/users")
def list_users(
    current_user: User = Depends(require_roles([UserRole.ADMIN])),
    db: Session = Depends(get_db)
):
    users = db.query(User).order_by(User.created_at.desc()).all()
    results = []
    for u in users:
        results.append({
            "id": u.id,
            "full_name": u.full_name,
            "email": u.email,
            "phone": u.phone,
            "village_city": u.village_city,
            "state": u.state,
            "role": u.role,
            "organization": u.organization,
            "is_active": u.is_active,
            "is_approved": u.is_approved,
            "farm_name": u.beekeeper_profile.farm_name if u.beekeeper_profile else None,
            "certification_status": u.beekeeper_profile.certification_status if u.beekeeper_profile else None,
            "created_at": u.created_at.strftime("%Y-%m-%d") if u.created_at else None
        })
    return results

@router.post("/users/{user_id}/toggle-status")
def toggle_user_status(
    user_id: int,
    current_user: User = Depends(require_roles([UserRole.ADMIN])),
    db: Session = Depends(get_db)
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if user.id == current_user.id:
        raise HTTPException(status_code=400, detail="Administrators cannot suspend their own active account.")
    user.is_active = not user.is_active
    audit = AuditLog(
        user_id=current_user.id,
        user_name=current_user.full_name,
        user_role=current_user.role,
        action="USER_STATUS_UPDATED",
        entity_type="User",
        entity_id=str(user_id),
        details=f"Account {user.email} marked {'Active' if user.is_active else 'Suspended'} by Admin"
    )
    db.add(audit)
    db.commit()
    return {"success": True, "user_id": user_id, "is_active": user.is_active}

@router.post("/users/{user_id}/approve")
def approve_business_user(
    user_id: int,
    current_user: User = Depends(require_roles([UserRole.ADMIN])),
    db: Session = Depends(get_db)
):
    from app.models import Notification
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    user.is_approved = True
    if user.beekeeper_profile:
        user.beekeeper_profile.certification_status = "Approved Certified Beekeeper"
    db.add(AuditLog(
        user_id=current_user.id,
        user_name=current_user.full_name,
        user_role=current_user.role,
        action="USER_ACCOUNT_APPROVED",
        entity_type="User",
        entity_id=str(user.id),
        details=f"Approved {user.role} account for {user.email}",
    ))
    db.add(Notification(
        user_id=user.id,
        title="Account Approved",
        message=f"Your {user.role.capitalize()} account has been approved by an administrator. Full portal features are now unlocked.",
        type="success",
        link=user.role if user.role in {"beekeeper", "processor", "distributor"} else "customer",
    ))
    db.commit()
    return {"success": True, "user_id": user.id, "role": user.role, "is_approved": True, "message": f"{user.role.capitalize()} successfully approved"}


@router.post("/users/{user_id}/approve-beekeeper")
def approve_beekeeper(
    user_id: int,
    current_user: User = Depends(require_roles([UserRole.ADMIN])),
    db: Session = Depends(get_db)
):
    return approve_business_user(user_id=user_id, current_user=current_user, db=db)

@router.post("/batches/{batch_id}/approve")
def approve_honey_batch(
    batch_id: str,
    current_user: User = Depends(require_roles([UserRole.ADMIN])),
    db: Session = Depends(get_db)
):
    batch = db.query(HoneyBatch).filter(HoneyBatch.batch_id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Batch not found")

    batch.is_approved_by_admin = True
    batch.current_stage = BatchStage.APPROVED

    tx = blockchain_service.record_stage_transition_on_chain(
        batch_id=batch_id,
        stage=BatchStage.APPROVED,
        event_title="Batch Verified & Approved by Oversight Authority",
        actor_name=current_user.full_name,
        actor_role="Administrator",
        location="Honey Chain Central Oversight",
        metadata_hash=batch.record_hash
    )

    ev = SupplyChainEvent(
        batch_id=batch.id,
        stage=BatchStage.APPROVED,
        event_title="Regulatory Certification Approved",
        description="Comprehensive review of laboratory testing completed. Certified compliant with European Honey Directive and Food Safety Standards.",
        actor_name=current_user.full_name,
        actor_role="Administrator",
        location="Honey Chain Governance Portal",
        document_hash=batch.record_hash,
        blockchain_tx_hash=tx.get("transaction_hash"),
        block_number=tx.get("block_number")
    )
    db.add(ev)

    audit = AuditLog(
        user_id=current_user.id,
        user_name=current_user.full_name,
        user_role=current_user.role,
        action="BATCH_APPROVED",
        entity_type="HoneyBatch",
        entity_id=batch_id,
        details=f"Admin approved batch {batch_id}"
    )
    db.add(audit)
    db.add(Notification(
        user_id=batch.beekeeper_id,
        title="Honey Batch Approved",
        message=f"Batch {batch_id} has been approved by administrator {current_user.full_name}.",
        type="success",
        link="beekeeper",
    ))
    db.commit()

    return {"success": True, "batch_id": batch_id, "is_approved": True}

@router.post("/batches/{batch_id}/reject")
def reject_honey_batch(
    batch_id: str,
    reason: str,
    current_user: User = Depends(require_roles([UserRole.ADMIN])),
    db: Session = Depends(get_db)
):
    batch = db.query(HoneyBatch).filter(HoneyBatch.batch_id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Batch not found")

    batch.is_approved_by_admin = False
    audit = AuditLog(
        user_id=current_user.id,
        user_name=current_user.full_name,
        user_role=current_user.role,
        action="BATCH_REJECTED",
        entity_type="HoneyBatch",
        entity_id=batch_id,
        details=f"Rejected batch {batch_id}. Reason: {reason}"
    )
    db.add(audit)
    db.commit()
    return {"success": True, "batch_id": batch_id, "is_approved": False, "reason": reason}

@router.get("/audit-logs")
def get_audit_logs(
    limit: int = 50,
    current_user: User = Depends(require_roles([UserRole.ADMIN])),
    db: Session = Depends(get_db)
):
    logs = db.query(AuditLog).order_by(AuditLog.timestamp.desc()).limit(limit).all()
    results = []
    for log in logs:
        results.append({
            "id": log.id,
            "user_name": log.user_name,
            "user_role": log.user_role,
            "action": log.action,
            "entity_type": log.entity_type,
            "entity_id": log.entity_id,
            "details": log.details,
            "timestamp": log.timestamp.strftime("%Y-%m-%d %H:%M:%S") if log.timestamp else None
        })
    return results


@router.get("/batches")
def list_all_batches_admin(
    current_user: User = Depends(require_roles([UserRole.ADMIN])),
    db: Session = Depends(get_db)
):
    """Protected Admin batch register with full blockchain & visibility controls."""
    batches = db.query(HoneyBatch).order_by(HoneyBatch.created_at.desc()).all()
    return [_serialize_batch_summary(b) for b in batches]


@router.get("/transactions")
def list_blockchain_transactions_admin(
    current_user: User = Depends(require_roles([UserRole.ADMIN])),
    db: Session = Depends(get_db)
):
    """Protected Admin endpoint combining Sepolia batch registrations and lifecycle events."""
    tx_rows = []
    batches = db.query(HoneyBatch).order_by(HoneyBatch.created_at.desc()).all()
    for b in batches:
        tx_rows.append({
            "record_kind": "Batch Registration",
            "batch_id": b.batch_id,
            "product_name": b.product_name,
            "stage": b.current_stage,
            "transaction_hash": b.blockchain_tx_hash,
            "block_number": b.block_number,
            "blockchain_status": b.blockchain_status or ("Confirmed" if b.is_blockchain_registered else "Not Registered"),
            "explorer_url": blockchain_service.get_sepolia_explorer_url(b.blockchain_tx_hash),
            "actor_name": b.beekeeper.full_name if b.beekeeper else "Unknown",
            "timestamp": (
                b.blockchain_registered_at.strftime("%Y-%m-%d %H:%M:%S")
                if b.blockchain_registered_at
                else (b.created_at.strftime("%Y-%m-%d %H:%M:%S") if b.created_at else None)
            ),
        })

    events = db.query(SupplyChainEvent).order_by(SupplyChainEvent.timestamp.desc()).all()
    for ev in events:
        tx_rows.append({
            "record_kind": "Supply Chain Event",
            "batch_id": ev.batch.batch_id if ev.batch else None,
            "product_name": ev.event_title,
            "stage": ev.stage,
            "transaction_hash": ev.blockchain_tx_hash,
            "block_number": ev.block_number,
            "blockchain_status": "Confirmed" if ev.blockchain_tx_hash else "Off-Chain Log",
            "explorer_url": blockchain_service.get_sepolia_explorer_url(ev.blockchain_tx_hash),
            "actor_name": ev.actor_name,
            "timestamp": ev.timestamp.strftime("%Y-%m-%d %H:%M:%S") if ev.timestamp else None,
        })
    return tx_rows


@router.get("/suspicious-reports")
def list_suspicious_reports_admin(
    current_user: User = Depends(require_roles([UserRole.ADMIN])),
    db: Session = Depends(get_db)
):
    """Protected Admin queue for consumer counterfeit / verification incident reports."""
    reports = db.query(SuspiciousReport).order_by(SuspiciousReport.created_at.desc()).all()
    return [
        {
            "id": r.id,
            "batch_id": r.batch_id,
            "reporter_name": r.reporter_name,
            "reporter_email": r.reporter_email,
            "reason": r.reason,
            "details": r.details,
            "status": r.status,
            "created_at": r.created_at.strftime("%Y-%m-%d %H:%M:%S") if r.created_at else None,
        }
        for r in reports
    ]


@router.post("/suspicious-reports/{report_id}/status")
def update_suspicious_report_status(
    report_id: int,
    new_status: str = "Resolved",
    current_user: User = Depends(require_roles([UserRole.ADMIN])),
    db: Session = Depends(get_db)
):
    rep = db.query(SuspiciousReport).filter(SuspiciousReport.id == report_id).first()
    if not rep:
        raise HTTPException(status_code=404, detail="Report not found")
    rep.status = new_status
    db.commit()
    return {"success": True, "id": report_id, "status": rep.status}


@router.get("/quality-reports")
def list_quality_reports_admin(
    current_user: User = Depends(require_roles([UserRole.ADMIN])),
    db: Session = Depends(get_db),
):
    """Lists submitted quality laboratory reports awaiting independent verification or reviewed."""
    reports = db.query(QualityReport).order_by(QualityReport.created_at.desc()).all()
    results = []
    for r in reports:
        b = r.batch
        results.append({
            "id": r.id,
            "batch_id": b.batch_id if b else str(r.batch_id),
            "product_name": b.product_name if b else "Unknown Batch",
            "honey_variety": b.honey_variety if b else "",
            "submitted_by_name": r.submitted_by.full_name if r.submitted_by else "Processor",
            "moisture_percent": r.moisture_percent,
            "sugar_ratio": r.sugar_ratio,
            "acidity_meq_kg": r.acidity_meq_kg,
            "hmf_value_mg_kg": r.hmf_value_mg_kg,
            "diastase_activity_dn": r.diastase_activity_dn,
            "lab_name": r.lab_name,
            "testing_date": r.testing_date,
            "certificate_number": r.certificate_number,
            "report_file_url": r.report_file_url,
            "report_hash": r.report_hash,
            "review_status": r.review_status,
            "reviewed_by_name": r.reviewed_by.full_name if r.reviewed_by else None,
            "reviewed_at": r.reviewed_at.strftime("%Y-%m-%d %H:%M") if r.reviewed_at else None,
            "review_notes": r.review_notes,
            "created_at": r.created_at.strftime("%Y-%m-%d %H:%M") if r.created_at else None,
        })
    return results


@router.post("/quality-reports/{report_id}/review")
def review_quality_report_admin(
    report_id: int,
    review_in: QualityReportReviewIn,
    current_user: User = Depends(require_roles([UserRole.ADMIN])),
    db: Session = Depends(get_db),
):
    """Allows an authorized administrator to mark a quality report Under Review, Verified, or Rejected."""
    allowed = {
        QualityReportStatus.UNDER_REVIEW,
        QualityReportStatus.VERIFIED,
        QualityReportStatus.REJECTED,
    }
    if review_in.status not in allowed:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid review status. Must be one of: {sorted(allowed)}",
        )

    rep = db.query(QualityReport).filter(QualityReport.id == report_id).first()
    if not rep:
        raise HTTPException(status_code=404, detail="Quality report not found")

    batch = rep.batch
    rep.review_status = review_in.status
    rep.reviewed_by_id = current_user.id
    rep.reviewed_at = datetime.datetime.utcnow()
    rep.review_notes = review_in.notes.strip() if review_in.notes else None

    proc = db.query(ProcessingRecord).filter(ProcessingRecord.batch_id == rep.batch_id).first()
    if review_in.status == QualityReportStatus.VERIFIED:
        if proc:
            proc.is_independently_verified = True
        if batch:
            batch.is_quality_certified = True
    else:
        if proc:
            proc.is_independently_verified = False
        if batch:
            batch.is_quality_certified = False

    if batch:
        db.add(AuditLog(
            user_id=current_user.id,
            user_name=current_user.full_name,
            user_role=current_user.role,
            action="QUALITY_REPORT_REVIEWED",
            entity_type="HoneyBatch",
            entity_id=batch.batch_id,
            details=f"Quality report #{rep.id} ({rep.certificate_number}) marked '{rep.review_status}'",
        ))
        db.add(Notification(
            user_id=batch.beekeeper_id,
            title=f"Quality Report {rep.review_status}",
            message=f"Laboratory report #{rep.certificate_number} for batch {batch.batch_id} was marked '{rep.review_status}'.",
            type="success" if rep.review_status == QualityReportStatus.VERIFIED else "warning",
            link="beekeeper",
        ))
        if rep.submitted_by_id and rep.submitted_by_id != batch.beekeeper_id:
            db.add(Notification(
                user_id=rep.submitted_by_id,
                title=f"Quality Report {rep.review_status}",
                message=f"Quality report #{rep.certificate_number} for batch {batch.batch_id} was marked '{rep.review_status}'.",
                type="success" if rep.review_status == QualityReportStatus.VERIFIED else "warning",
                link="processor",
            ))

    db.commit()
    return {
        "success": True,
        "id": rep.id,
        "batch_id": batch.batch_id if batch else None,
        "review_status": rep.review_status,
        "is_independently_verified": review_in.status == QualityReportStatus.VERIFIED,
    }
