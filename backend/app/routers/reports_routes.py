import csv
import io
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.orm import Session
from app.auth import get_optional_current_user, require_roles
from app.database import get_db
from app.models import (
    Apiary,
    BlockchainTransaction,
    DistributionRecord,
    HiveInspection,
    HoneyBatch,
    IoTDevice,
    QualityReport,
    SensorReading,
    SupplyChainEvent,
    User,
    UserRole,
)
from app.reports import (
    generate_batch_pdf_report,
    generate_production_excel_report,
    generate_tabular_excel_report,
    generate_tabular_pdf_report,
)
from app.config import settings
from app.blockchain import blockchain_service

router = APIRouter(prefix="/reports", tags=["Analytics & Export Reports"])


def _allowed_batches_query(db: Session, current_user: Optional[User]):
    query = db.query(HoneyBatch)
    if current_user is None or current_user.role in {UserRole.GUEST, UserRole.CUSTOMER}:
        return query.filter(HoneyBatch.is_public == True)
    if current_user.role == UserRole.BEEKEEPER:
        return query.filter((HoneyBatch.is_public == True) | (HoneyBatch.beekeeper_id == current_user.id))
    return query


def _build_ledger_entries(
    db: Session,
    current_user: Optional[User] = None,
    search: Optional[str] = None,
    record_type: Optional[str] = None,
    verification_result: Optional[str] = None,
    stage: Optional[str] = None,
):
    entries = []
    batches = _allowed_batches_query(db, current_user).order_by(HoneyBatch.created_at.desc()).all()
    allowed_batch_ids = {b.id for b in batches}
    for b in batches:
        is_confirmed = bool(b.is_blockchain_registered and b.blockchain_status == "Confirmed")
        ver_status = (
            "Verified on Sepolia"
            if is_confirmed
            else ("Failed" if b.blockchain_status == "Failed" else "Unverified / Pending")
        )
        reg_ts = (
            b.blockchain_registered_at.isoformat()
            if b.blockchain_registered_at
            else (b.created_at.isoformat() if b.created_at else "")
        )
        entries.append({
            "id": f"REG-{b.id}",
            "record_type": "Batch Registration",
            "batch_id": b.batch_id,
            "product_name": b.product_name,
            "honey_variety": b.honey_variety,
            "stage": b.current_stage,
            "transaction_hash": b.blockchain_tx_hash,
            "block_number": b.block_number,
            "explorer_url": blockchain_service.get_sepolia_explorer_url(b.blockchain_tx_hash),
            "record_hash": b.record_hash,
            "registration_timestamp": reg_ts,
            "verification_result": ver_status,
            "blockchain_status": b.blockchain_status or ("Confirmed" if is_confirmed else "Not Registered"),
            "actor_name": b.beekeeper.full_name if b.beekeeper else "Beekeeper",
            "location": b.harvest_location or (b.apiary.location_name if b.apiary else ""),
            "details": f"Registered {b.harvest_quantity_kg} kg {b.honey_variety} batch",
        })

    events = db.query(SupplyChainEvent).order_by(SupplyChainEvent.timestamp.desc()).all()
    for ev in events:
        if ev.batch_id not in allowed_batch_ids:
            continue
        b = ev.batch
        has_tx = bool(ev.blockchain_tx_hash)
        entries.append({
            "id": f"EVT-{ev.id}",
            "record_type": "Blockchain Event" if has_tx else "Supply Chain Event",
            "batch_id": b.batch_id if b else f"BATCH-{ev.batch_id}",
            "product_name": ev.event_title,
            "honey_variety": b.honey_variety if b else "",
            "stage": ev.stage,
            "transaction_hash": ev.blockchain_tx_hash,
            "block_number": ev.block_number,
            "explorer_url": blockchain_service.get_sepolia_explorer_url(ev.blockchain_tx_hash),
            "record_hash": ev.document_hash or (b.record_hash if b else ""),
            "registration_timestamp": ev.timestamp.isoformat() if ev.timestamp else "",
            "verification_result": "Verified on Sepolia" if has_tx else "Database Event Only",
            "blockchain_status": "Confirmed" if has_tx else "Not Anchored",
            "actor_name": f"{ev.actor_name} ({ev.actor_role})",
            "location": ev.location,
            "details": ev.description,
        })

    # Apply filters cleanly
    if record_type:
        rt_lower = record_type.strip().lower()
        entries = [e for e in entries if rt_lower in e["record_type"].lower()]
    if verification_result:
        vr_lower = verification_result.strip().lower()
        entries = [e for e in entries if vr_lower in e["verification_result"].lower()]
    if stage:
        st_lower = stage.strip().lower()
        entries = [e for e in entries if st_lower == (e["stage"] or "").lower()]
    if search:
        q = search.strip().lower()
        entries = [
            e for e in entries
            if q in (e["batch_id"] or "").lower()
            or q in (e["transaction_hash"] or "").lower()
            or q in (e["product_name"] or "").lower()
            or q in (e["actor_name"] or "").lower()
            or q in (e["record_hash"] or "").lower()
        ]

    entries.sort(key=lambda x: x["registration_timestamp"] or "", reverse=True)
    return entries


@router.get("/ledger")
def get_ledger_history(
    search: Optional[str] = None,
    record_type: Optional[str] = None,
    verification_result: Optional[str] = None,
    stage: Optional[str] = None,
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
):
    """Returns batch registration, blockchain transaction, and event history scoped by user access rules."""
    return _build_ledger_entries(
        db,
        current_user=current_user,
        search=search,
        record_type=record_type,
        verification_result=verification_result,
        stage=stage,
    )


@router.get("/ledger/csv")
def export_ledger_csv(
    search: Optional[str] = None,
    record_type: Optional[str] = None,
    verification_result: Optional[str] = None,
    stage: Optional[str] = None,
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
):
    """Exports filtered Batch Registration, Blockchain Transaction, and Event History as CSV."""
    rows = _build_ledger_entries(
        db,
        current_user=current_user,
        search=search,
        record_type=record_type,
        verification_result=verification_result,
        stage=stage,
    )
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "Record Type",
        "Batch ID",
        "Title / Product",
        "Stage",
        "Transaction Hash",
        "Block Number",
        "Record SHA-256 Hash",
        "Registration Timestamp",
        "Verification Result",
        "Actor",
        "Location",
        "Details",
    ])
    for r in rows:
        writer.writerow([
            r["record_type"],
            r["batch_id"],
            r["product_name"],
            r["stage"],
            r["transaction_hash"] or "N/A",
            r["block_number"] or "",
            r["record_hash"],
            r["registration_timestamp"],
            r["verification_result"],
            r["actor_name"],
            r["location"],
            r["details"],
        ])
    return Response(
        content=output.getvalue().encode("utf-8-sig"),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=HiveTrace_Ledger_Report.csv"},
    )

@router.get("/batch/{batch_id}/pdf")
def export_batch_pdf(
    batch_id: str,
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
):
    batch = db.query(HoneyBatch).filter(HoneyBatch.batch_id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Batch not found")
    if not batch.is_public and not batch.is_blockchain_registered:
        is_owner = current_user is not None and batch.beekeeper_id == current_user.id
        is_priv = current_user is not None and current_user.role in {UserRole.ADMIN, UserRole.PROCESSOR, UserRole.DISTRIBUTOR}
        if not is_owner and not is_priv:
            raise HTTPException(status_code=403, detail="Unauthorized access to private draft report")

    events_list = []
    for ev in batch.events:
        events_list.append({
            "stage": ev.stage,
            "event_title": ev.event_title,
            "actor_name": ev.actor_name,
            "actor_role": ev.actor_role,
            "location": ev.location,
            "timestamp": ev.timestamp.strftime("%Y-%m-%d %H:%M") if ev.timestamp else "N/A"
        })

    proc_dict = {}
    if batch.processing_record:
        p = batch.processing_record
        proc_dict = {
            "moisture_percent": p.moisture_percent,
            "fructose_glucose_ratio": p.fructose_glucose_ratio,
            "acidity_meq_kg": p.acidity_meq_kg,
            "hmf_value_mg_kg": p.hmf_value_mg_kg,
            "diastase_activity_dn": p.diastase_activity_dn,
            "lab_name": p.lab_name,
            "certificate_number": p.certificate_number
        }

    batch_payload = {
        "batch_id": batch.batch_id,
        "honey_variety": batch.honey_variety,
        "harvest_date": batch.harvest_date,
        "harvest_quantity_kg": batch.harvest_quantity_kg,
        "farm_name": batch.beekeeper.beekeeper_profile.farm_name if (batch.beekeeper and batch.beekeeper.beekeeper_profile) else "Artisan Farm",
        "apiary_location": batch.apiary.location_name if batch.apiary else "Alps Biosphere",
        "flora_type": batch.apiary.flora_type if batch.apiary else "Wild Flora",
        "record_hash": batch.record_hash,
        "blockchain_tx_hash": batch.blockchain_tx_hash,
        "contract_address": settings.CONTRACT_ADDRESS,
        "block_number": batch.block_number,
        "is_blockchain_verified": bool(batch.is_blockchain_registered and batch.blockchain_status == "Confirmed"),
        "processing_record": proc_dict,
        "events": events_list
    }

    pdf_bytes = generate_batch_pdf_report(batch_payload)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition":             f"attachment; filename=HiveTrace_Certificate_{batch_id}.pdf"
        }
    )

@router.get("/production/excel")
def export_production_excel(
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
):
    batches = _allowed_batches_query(db, current_user).all()
    apiaries = db.query(Apiary).all() if (current_user and current_user.role == UserRole.ADMIN) else []
    excel_bytes = generate_production_excel_report(batches, apiaries)
    return Response(
        content=excel_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": "attachment; filename=HiveTrace_Production_Report_2026.xlsx"
        }
    )


@router.get("/public-stats")
def get_public_platform_stats(db: Session = Depends(get_db)):
    """Returns non-PII live database statistics for the Honey Chain public website."""
    batches = db.query(HoneyBatch).all()
    return {
        "total_batches": len(batches),
        "public_batches": sum(1 for b in batches if b.is_public),
        "confirmed_blockchain_records": sum(
            1 for b in batches if bool(b.is_blockchain_registered) and b.blockchain_status == "Confirmed"
        ),
        "total_beekeepers": db.query(User).filter(User.role == UserRole.BEEKEEPER).count(),
        "total_apiaries": db.query(Apiary).count(),
        "total_production_kg": round(sum(float(b.harvest_quantity_kg or 0.0) for b in batches), 1),
    }


def _build_report_dataset(report_type: str, current_user: User, db: Session):
    is_admin = current_user.role == UserRole.ADMIN
    batches_q = _allowed_batches_query(db, current_user).order_by(HoneyBatch.created_at.desc())
    batches = batches_q.all()

    if report_type == "honey_production":
        return (
            "Honey Production Report",
            "Harvested volume, floral source, and batch stage breakdown",
            ["Batch ID", "Product Name", "Variety", "Harvest Date", "Qty (kg)", "Location", "Stage", "Blockchain"],
            [[b.batch_id, b.product_name, b.honey_variety, b.harvest_date, b.harvest_quantity_kg, b.harvest_location or (b.apiary.location_name if b.apiary else ""), b.current_stage, b.blockchain_status] for b in batches],
        )

    if report_type == "apiary_inspection":
        if current_user.role not in {UserRole.ADMIN, UserRole.BEEKEEPER}:
            raise HTTPException(status_code=403, detail="Only beekeepers and administrators can export apiary inspection reports.")
        inspections = db.query(HiveInspection).order_by(HiveInspection.created_at.desc()).all()
        rows = []
        for ins in inspections:
            hive = ins.beehive
            apiary = hive.apiary if hive else None
            if not is_admin and (not apiary or apiary.beekeeper_id != current_user.id):
                continue
            rows.append([
                ins.inspection_date,
                apiary.name if apiary else "N/A",
                hive.hive_code if hive else "N/A",
                ins.inspector_name,
                "Yes" if ins.queen_seen else "No",
                ins.brood_pattern,
                ins.honey_stores_kg,
                ins.pests_diseases,
            ])
        return (
            "Apiary Inspection Report",
            "Colony health, queen status, brood pattern, and pest observations",
            ["Date", "Apiary", "Hive", "Inspector", "Queen Seen", "Brood", "Stores (kg)", "Pests/Notes"],
            rows,
        )

    if report_type == "beekeeper_activity":
        if not is_admin:
            raise HTTPException(status_code=403, detail="Beekeeper activity report requires Administrator access.")
        bks = db.query(User).filter(User.role == UserRole.BEEKEEPER).all()
        rows = []
        for u in bks:
            u_batches = [b for b in batches if b.beekeeper_id == u.id]
            rows.append([
                u.full_name,
                u.beekeeper_profile.farm_name if u.beekeeper_profile else "Independent",
                len(u.apiaries),
                len(u_batches),
                round(sum(float(b.harvest_quantity_kg or 0) for b in u_batches), 1),
                "Approved" if u.is_approved else "Pending",
            ])
        return (
            "Beekeeper Activity Report",
            "Registered apiaries, total harvest batches, and production volume per beekeeper",
            ["Beekeeper", "Farm Name", "Apiaries", "Batches", "Total Yield (kg)", "Approval"],
            rows,
        )

    if report_type == "batch_traceability":
        return (
            "Batch Traceability Report",
            "SHA-256 manifest digest, lifecycle stage, and blockchain proof summary",
            ["Batch ID", "Variety", "Beekeeper", "Stage", "Events", "SHA-256 Hash", "Blockchain Status", "Approved"],
            [[b.batch_id, b.honey_variety, b.beekeeper.full_name if b.beekeeper else "Unknown", b.current_stage, len(b.events), b.record_hash[:20] + "...", b.blockchain_status, "Yes" if b.is_approved_by_admin else "No"] for b in batches],
        )

    if report_type == "quality_testing":
        qrs = db.query(QualityReport).order_by(QualityReport.created_at.desc()).all()
        allowed_ids = {b.id for b in batches}
        rows = [
            [
                r.batch.batch_id if r.batch else str(r.batch_id),
                r.lab_name,
                r.certificate_number,
                r.testing_date,
                f"{r.moisture_percent}%",
                f"{r.hmf_value_mg_kg} mg/kg",
                r.acidity_meq_kg,
                r.review_status,
            ]
            for r in qrs
            if is_admin or r.batch_id in allowed_ids
        ]
        return (
            "Quality Testing Report",
            "Laboratory purity metrics and independent verification review status",
            ["Batch ID", "Laboratory", "Certificate #", "Test Date", "Moisture", "HMF", "Acidity", "Review Status"],
            rows,
        )

    if report_type == "blockchain_transactions":
        txs = db.query(BlockchainTransaction).order_by(BlockchainTransaction.created_at.desc()).all()
        allowed_ids = {b.id for b in batches}
        rows = [
            [
                t.batch.batch_id if t.batch else str(t.batch_id),
                t.action_type,
                t.network or "Sepolia",
                t.tx_hash or "None",
                t.block_number or "—",
                t.status,
                t.error_code or "—",
                t.created_at.strftime("%Y-%m-%d %H:%M") if t.created_at else "—",
            ]
            for t in txs
            if is_admin or t.batch_id in allowed_ids
        ]
        return (
            "Blockchain Transaction Report",
            "Immutable on-chain batch registrations and lifecycle event receipts",
            ["Batch ID", "Action", "Network", "Tx Hash", "Block", "Status", "Error", "Timestamp"],
            rows,
        )

    if report_type == "distribution":
        dists = db.query(DistributionRecord).order_by(DistributionRecord.created_at.desc()).all()
        allowed_ids = {b.id for b in batches}
        rows = [
            [
                d.batch.batch_id if d.batch else str(d.batch_id),
                d.action_type,
                d.warehouse_name or "—",
                d.carrier_name or "—",
                d.vehicle_id or "—",
                d.from_location or "—",
                d.to_location or "—",
                d.custodian_name or "—",
            ]
            for d in dists
            if is_admin or d.batch_id in allowed_ids
        ]
        return (
            "Distribution & Logistics Report",
            "Warehouse intake, cold-chain transit, and final retail custody handovers",
            ["Batch ID", "Action", "Warehouse", "Carrier", "Vehicle", "From", "To", "Custodian"],
            rows,
        )

    if report_type == "iot_monitoring":
        devices = db.query(IoTDevice).all()
        rows = []
        for dev in devices:
            if not is_admin and (not dev.apiary or dev.apiary.beekeeper_id != current_user.id):
                continue
            latest = db.query(SensorReading).filter(SensorReading.device_id == dev.id).order_by(SensorReading.timestamp.desc()).first()
            rows.append([
                dev.device_serial,
                dev.device_name,
                dev.apiary.name if dev.apiary else "N/A",
                f"{latest.temperature_c} °C" if latest else "—",
                f"{latest.humidity_percent}%" if latest else "—",
                f"{latest.weight_kg} kg" if latest else "—",
                latest.alert_flags if latest else "NORMAL",
                "DEMO/SIMULATED" if (not latest or latest.is_simulated) else "ESP32 HARDWARE",
            ])
        return (
            "IoT Hive Monitoring Report",
            "ESP32 hive sensor telemetry, alerts, and hardware vs demo mode classification",
            ["Serial", "Device Name", "Apiary", "Temp", "Humidity", "Weight", "Alerts", "Data Source"],
            rows,
        )

    raise HTTPException(status_code=404, detail=f"Unknown report type '{report_type}'.")


@router.get("/export/{report_type}/{file_format}")
def export_compliance_report(
    report_type: str,
    file_format: str,
    current_user: User = Depends(require_roles([UserRole.ADMIN, UserRole.BEEKEEPER, UserRole.PROCESSOR, UserRole.DISTRIBUTOR])),
    db: Session = Depends(get_db),
):
    """Unified PDF and Excel export endpoint supporting all 8 Honey Chain compliance reports."""
    fmt = file_format.lower().strip()
    if fmt not in {"pdf", "excel"}:
        raise HTTPException(status_code=400, detail="Unsupported format. Use 'pdf' or 'excel'.")

    title, subtitle, headers, rows = _build_report_dataset(report_type, current_user, db)
    if fmt == "pdf":
        data = generate_tabular_pdf_report(title, subtitle, headers, rows)
        return Response(
            content=data,
            media_type="application/pdf",
            headers={"Content-Disposition": f"attachment; filename=HiveTrace_{report_type}.pdf"},
        )
    data = generate_tabular_excel_report(title, headers, rows)
    return Response(
        content=data,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename=HiveTrace_{report_type}.xlsx"},
    )
