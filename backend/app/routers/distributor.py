import datetime
import hashlib
from typing import Optional
from fastapi import APIRouter, Body, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from app.database import get_db
from app.models import (
    AuditLog,
    BatchStage,
    BlockchainTransaction,
    DistributionRecord,
    HoneyBatch,
    Notification,
    SupplyChainEvent,
    User,
    UserRole,
)
from app.schemas import CustodyTransferCreate, DeliveryConfirmIn, WarehouseReceiveIn
from app.auth import require_roles
from app.blockchain import blockchain_service

router = APIRouter(prefix="/distributor", tags=["Distribution & Cold-Chain Logistics"])


@router.get("/batches")
def get_distribution_batches(
    current_user: User = Depends(require_roles([UserRole.DISTRIBUTOR, UserRole.ADMIN])),
    db: Session = Depends(get_db)
):
    """
    Returns batches that are Approved, Packaged, Distributed, or Delivered,
    including distribution warehouse/custody transfer history.
    """
    query = db.query(HoneyBatch).filter(
        HoneyBatch.current_stage.in_([
            BatchStage.APPROVED,
            BatchStage.PACKAGED,
            BatchStage.DISTRIBUTED,
            BatchStage.DELIVERED,
        ])
    )
    if current_user.role == UserRole.DISTRIBUTOR:
        query = query.filter(
            (HoneyBatch.assigned_distributor_id == current_user.id)
            | (HoneyBatch.assigned_distributor_id.is_(None))
        )

    batches = query.order_by(HoneyBatch.created_at.desc()).all()
    results = []
    for b in batches:
        results.append({
            "id": b.id,
            "batch_id": b.batch_id,
            "product_name": b.product_name,
            "honey_variety": b.honey_variety,
            "harvest_quantity_kg": b.harvest_quantity_kg,
            "current_stage": b.current_stage,
            "assigned_distributor_id": b.assigned_distributor_id,
            "bottle_count": b.packaging_record.bottle_count if b.packaging_record else None,
            "bottle_size_g": b.packaging_record.bottle_size_g if b.packaging_record else None,
            "events_count": len(b.events),
            "farm_name": b.beekeeper.beekeeper_profile.farm_name if (b.beekeeper and b.beekeeper.beekeeper_profile) else "Local Farm",
            "qr_code_url": b.qr_code_url,
            "distribution_history": [
                {
                    "id": dr.id,
                    "action_type": dr.action_type,
                    "warehouse_name": dr.warehouse_name,
                    "warehouse_location": dr.warehouse_location,
                    "carrier_name": dr.carrier_name,
                    "vehicle_id": dr.vehicle_id,
                    "from_location": dr.from_location,
                    "to_location": dr.to_location,
                    "custodian_name": dr.custodian_name,
                    "delivery_document_url": dr.delivery_document_url,
                    "notes": dr.notes,
                    "blockchain_tx_hash": dr.blockchain_tx_hash,
                    "created_at": dr.created_at.strftime("%Y-%m-%d %H:%M") if dr.created_at else None,
                }
                for dr in b.distribution_records
            ],
        })
    return results


@router.post("/batches/{batch_id}/receive")
def receive_batch_warehouse(
    batch_id: str,
    recv_in: WarehouseReceiveIn,
    current_user: User = Depends(require_roles([UserRole.DISTRIBUTOR, UserRole.ADMIN])),
    db: Session = Depends(get_db),
):
    """Records warehouse intake & custody acceptance for an approved/packaged honey batch."""
    batch = db.query(HoneyBatch).filter(HoneyBatch.batch_id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Batch not found")

    if current_user.role == UserRole.DISTRIBUTOR and batch.assigned_distributor_id not in (None, current_user.id):
        raise HTTPException(status_code=403, detail="This batch is assigned to another distributor.")

    if batch.current_stage not in {BatchStage.APPROVED, BatchStage.PACKAGED, BatchStage.DISTRIBUTED}:
        raise HTTPException(
            status_code=400,
            detail=f"Batch must be Approved or Packaged before warehouse intake (current: {batch.current_stage}).",
        )

    if current_user.role == UserRole.DISTRIBUTOR and not batch.assigned_distributor_id:
        batch.assigned_distributor_id = current_user.id

    intake_hash = hashlib.sha256(
        f"RECEIVE:{batch_id}:{recv_in.warehouse_name}:{recv_in.warehouse_location}".encode("utf-8")
    ).hexdigest()

    db.add(DistributionRecord(
        batch_id=batch.id,
        distributor_id=current_user.id,
        action_type="Received",
        warehouse_name=recv_in.warehouse_name.strip(),
        warehouse_location=recv_in.warehouse_location.strip(),
        custodian_name=current_user.full_name,
        custodian_role="Distributor Warehouse",
        notes=recv_in.notes,
    ))
    db.add(SupplyChainEvent(
        batch_id=batch.id,
        stage=batch.current_stage,
        event_title=f"Received at {recv_in.warehouse_name}",
        description=f"Warehouse intake logged at {recv_in.warehouse_location}. {recv_in.notes or ''}".strip(),
        actor_name=current_user.full_name,
        actor_role="Distributor",
        location=recv_in.warehouse_location.strip(),
        document_hash=intake_hash,
    ))
    db.add(AuditLog(
        user_id=current_user.id,
        user_name=current_user.full_name,
        user_role=current_user.role,
        action="BATCH_WAREHOUSE_RECEIVED",
        entity_type="HoneyBatch",
        entity_id=batch_id,
        details=f"Received at warehouse {recv_in.warehouse_name} ({recv_in.warehouse_location})",
    ))
    db.commit()
    return {"success": True, "batch_id": batch_id, "warehouse_name": recv_in.warehouse_name}


@router.post("/batches/{batch_id}/dispatch")
def dispatch_batch(
    batch_id: str,
    transfer_in: CustodyTransferCreate,
    current_user: User = Depends(require_roles([UserRole.DISTRIBUTOR, UserRole.ADMIN])),
    db: Session = Depends(get_db)
):
    batch = db.query(HoneyBatch).filter(HoneyBatch.batch_id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Batch not found")

    if current_user.role == UserRole.DISTRIBUTOR and batch.assigned_distributor_id not in (None, current_user.id):
        raise HTTPException(status_code=403, detail="This batch is assigned to another distributor.")

    if batch.current_stage not in {BatchStage.APPROVED, BatchStage.PACKAGED, BatchStage.DISTRIBUTED}:
        raise HTTPException(
            status_code=400,
            detail=f"Batch must be Approved or Packaged before dispatch (current: {batch.current_stage}).",
        )

    if current_user.role == UserRole.DISTRIBUTOR and not batch.assigned_distributor_id:
        batch.assigned_distributor_id = current_user.id
    batch.current_stage = BatchStage.DISTRIBUTED

    transfer_hash = hashlib.sha256(
        f"DISPATCH:{batch_id}:{transfer_in.carrier_name}:{transfer_in.vehicle_id}:{transfer_in.to_location}".encode("utf-8")
    ).hexdigest()

    tx = blockchain_service.record_stage_transition_on_chain(
        batch_id=batch_id,
        stage=BatchStage.DISTRIBUTED,
        event_title="Dispatched for Climate-Controlled Transit",
        actor_name=transfer_in.carrier_name,
        actor_role="Cold-Chain Carrier",
        location=f"{transfer_in.from_location} -> {transfer_in.to_location}",
        metadata_hash=transfer_hash,
    )

    if tx.get("transaction_hash"):
        db.add(BlockchainTransaction(
            batch_id=batch.id,
            action_type="addBatchEvent:Dispatched",
            tx_hash=tx.get("transaction_hash"),
            block_number=tx.get("block_number"),
            network=tx.get("network", "Ethereum Sepolia Testnet"),
            contract_address=tx.get("contract_address"),
            status="Confirmed",
            confirmed_at=datetime.datetime.utcnow(),
        ))

    db.add(DistributionRecord(
        batch_id=batch.id,
        distributor_id=current_user.id,
        action_type="Dispatched",
        warehouse_name=transfer_in.warehouse_name,
        warehouse_location=transfer_in.warehouse_location,
        carrier_name=transfer_in.carrier_name,
        vehicle_id=transfer_in.vehicle_id,
        from_location=transfer_in.from_location,
        to_location=transfer_in.to_location,
        custodian_name=transfer_in.to_actor_name,
        custodian_role=transfer_in.to_actor_role,
        delivery_document_url=transfer_in.delivery_document_url,
        notes=transfer_in.notes,
        blockchain_tx_hash=tx.get("transaction_hash"),
    ))

    db.add(SupplyChainEvent(
        batch_id=batch.id,
        stage=BatchStage.DISTRIBUTED,
        event_title=f"Custody Transfer to {transfer_in.carrier_name}",
        description=(
            f"Dispatched via vehicle {transfer_in.vehicle_id}. From: {transfer_in.from_location} to: {transfer_in.to_location}. "
            f"Consignment assigned to {transfer_in.to_actor_name} ({transfer_in.to_actor_role})."
            + (f" Warehouse: {transfer_in.warehouse_name}." if transfer_in.warehouse_name else "")
        ),
        actor_name=current_user.full_name,
        actor_role="Logistics Coordinator",
        location=transfer_in.from_location,
        document_hash=transfer_hash,
        blockchain_tx_hash=tx.get("transaction_hash"),
        block_number=tx.get("block_number"),
    ))

    db.add(Notification(
        user_id=batch.beekeeper_id,
        title="Honey Batch Dispatched",
        message=f"Batch {batch_id} was dispatched via {transfer_in.carrier_name} to {transfer_in.to_location}.",
        type="info",
        link="beekeeper",
    ))

    db.add(AuditLog(
        user_id=current_user.id,
        user_name=current_user.full_name,
        user_role=current_user.role,
        action="BATCH_DISPATCHED",
        entity_type="HoneyBatch",
        entity_id=batch_id,
        details=f"Dispatched via {transfer_in.carrier_name} ({transfer_in.vehicle_id})",
    ))
    db.commit()

    return {
        "success": True,
        "batch_id": batch_id,
        "current_stage": BatchStage.DISTRIBUTED,
        "transaction_hash": tx.get("transaction_hash"),
        "blockchain_status": tx.get("blockchain_status", "Failed"),
    }


@router.post("/batches/{batch_id}/deliver")
def mark_delivered(
    batch_id: str,
    location: Optional[str] = Query(default=None),
    recipient_name: Optional[str] = Query(default=None),
    payload: Optional[DeliveryConfirmIn] = Body(default=None),
    current_user: User = Depends(require_roles([UserRole.DISTRIBUTOR, UserRole.ADMIN])),
    db: Session = Depends(get_db)
):
    batch = db.query(HoneyBatch).filter(HoneyBatch.batch_id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Batch not found")

    if current_user.role == UserRole.DISTRIBUTOR and batch.assigned_distributor_id not in (None, current_user.id):
        raise HTTPException(status_code=403, detail="This batch is assigned to another distributor.")

    final_location = (payload.location if payload else location) or ""
    final_recipient = (payload.recipient_name if payload else recipient_name) or ""
    if not final_location.strip() or not final_recipient.strip():
        raise HTTPException(status_code=400, detail="Delivery location and recipient name are required.")

    batch.current_stage = BatchStage.DELIVERED
    delivery_hash = hashlib.sha256(
        f"DELIVERY:{batch_id}:{final_recipient.strip()}:{final_location.strip()}".encode("utf-8")
    ).hexdigest()

    tx = blockchain_service.record_stage_transition_on_chain(
        batch_id=batch_id,
        stage=BatchStage.DELIVERED,
        event_title="Final Destination Delivery Confirmed",
        actor_name=final_recipient.strip(),
        actor_role="Retail Custodian",
        location=final_location.strip(),
        metadata_hash=delivery_hash,
    )

    if tx.get("transaction_hash"):
        db.add(BlockchainTransaction(
            batch_id=batch.id,
            action_type="addBatchEvent:Delivered",
            tx_hash=tx.get("transaction_hash"),
            block_number=tx.get("block_number"),
            network=tx.get("network", "Ethereum Sepolia Testnet"),
            contract_address=tx.get("contract_address"),
            status="Confirmed",
            confirmed_at=datetime.datetime.utcnow(),
        ))

    db.add(DistributionRecord(
        batch_id=batch.id,
        distributor_id=current_user.id,
        action_type="Delivered",
        warehouse_name=payload.warehouse_name if payload else None,
        to_location=final_location.strip(),
        custodian_name=final_recipient.strip(),
        custodian_role="Retail Custodian",
        delivery_document_url=payload.delivery_document_url if payload else None,
        notes=payload.notes if payload else None,
        blockchain_tx_hash=tx.get("transaction_hash"),
    ))

    db.add(SupplyChainEvent(
        batch_id=batch.id,
        stage=BatchStage.DELIVERED,
        event_title="Delivery Handover Acknowledged",
        description=f"Honey shipment safely arrived at {final_location.strip()}. Custody acknowledged by {final_recipient.strip()}.",
        actor_name=final_recipient.strip(),
        actor_role="Retail Custodian",
        location=final_location.strip(),
        document_hash=delivery_hash,
        blockchain_tx_hash=tx.get("transaction_hash"),
        block_number=tx.get("block_number"),
    ))

    db.add(Notification(
        user_id=batch.beekeeper_id,
        title="Honey Batch Delivered",
        message=f"Batch {batch_id} arrived at {final_location.strip()} (received by {final_recipient.strip()}).",
        type="success",
        link="beekeeper",
    ))

    db.add(AuditLog(
        user_id=current_user.id,
        user_name=current_user.full_name,
        user_role=current_user.role,
        action="BATCH_DELIVERED",
        entity_type="HoneyBatch",
        entity_id=batch_id,
        details=f"Delivered to {final_recipient.strip()} at {final_location.strip()}",
    ))
    db.commit()

    return {
        "success": True,
        "batch_id": batch_id,
        "current_stage": BatchStage.DELIVERED,
        "transaction_hash": tx.get("transaction_hash"),
        "blockchain_status": tx.get("blockchain_status", "Failed"),
    }
