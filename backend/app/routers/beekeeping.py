import datetime
from collections import defaultdict
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from typing import Optional, List
from app.database import get_db
from app.models import (
    Apiary,
    ApiaryFinance,
    ApiaryTask,
    Beehive,
    HiveInspection,
    HiveTreatment,
    HoneyBatch,
    User,
    UserRole,
    AuditLog,
)
from app.schemas import (
    ApiaryCreate,
    ApiaryFinanceCreate,
    ApiaryTaskCreate,
    ApiaryUpdate,
    BeehiveCreate,
    BeehiveUpdate,
    HiveTreatmentCreate,
    InspectionCreate,
)
from app.auth import get_current_user, require_roles

router = APIRouter(prefix="/beekeeping", tags=["Beekeeping & Apiary Management"])


def _serialize_apiary(ap: Apiary) -> dict:
    return {
        "id": ap.id,
        "apiary_code": ap.apiary_code,
        "name": ap.name,
        "beekeeper_id": ap.beekeeper_id,
        "beekeeper_name": ap.beekeeper.full_name if ap.beekeeper else "Unknown",
        "farm_name": ap.beekeeper.beekeeper_profile.farm_name if (ap.beekeeper and ap.beekeeper.beekeeper_profile) else "Independent Farm",
        "location_name": ap.location_name,
        "address": ap.address,
        "village_city": ap.village_city,
        "state": ap.state,
        "latitude": ap.latitude,
        "longitude": ap.longitude,
        "altitude_m": ap.altitude_m,
        "apiary_type": ap.apiary_type or "Stationary",
        "flora_type": ap.flora_type,
        "bee_species": ap.bee_species,
        "hive_count": len(ap.hives),
        "established_date": ap.established_date,
        "photo_url": ap.photo_url,
        "notes": ap.notes,
        "created_at": ap.created_at.isoformat() if ap.created_at else None,
        "updated_at": ap.updated_at.isoformat() if ap.updated_at else None,
    }


def _serialize_hive(h: Beehive) -> dict:
    return {
        "id": h.id,
        "hive_code": h.hive_code,
        "hive_name": h.hive_name or h.hive_code,
        "apiary_id": h.apiary_id,
        "apiary_name": h.apiary.name if h.apiary else "Unknown",
        "hive_type": h.hive_type,
        "installation_date": h.installation_date,
        "queen_status": h.queen_status,
        "queen_age_months": h.queen_age_months,
        "colony_strength": h.colony_strength,
        "health_status": h.health_status,
        "location": h.location or (h.apiary.location_name if h.apiary else None),
        "notes": h.notes,
        "image_url": h.image_url,
        "last_inspection_date": h.last_inspection_date,
        "expected_harvest_date": h.expected_harvest_date,
        "inspections_count": len(h.inspections),
        "created_at": h.created_at.isoformat() if h.created_at else None,
        "updated_at": h.updated_at.isoformat() if h.updated_at else None,
        "iot_device": {
            "serial": h.iot_devices[0].device_serial,
            "battery": h.iot_devices[0].battery_level_percent,
            "is_active": h.iot_devices[0].is_active,
        } if h.iot_devices else None,
    }


def _strength_to_percent(strength: Optional[str]) -> int:
    s = (strength or "").lower()
    if "strong" in s:
        return 90
    if "moderate" in s or "medium" in s:
        return 65
    if "weak" in s:
        return 35
    return 75


@router.get("/apiaries")
def get_apiaries(
    beekeeper_id: Optional[int] = None,
    current_user: User = Depends(require_roles([UserRole.BEEKEEPER, UserRole.ADMIN])),
    db: Session = Depends(get_db)
):
    query = db.query(Apiary)
    if current_user.role == UserRole.BEEKEEPER:
        query = query.filter(Apiary.beekeeper_id == current_user.id)
    elif beekeeper_id:
        query = query.filter(Apiary.beekeeper_id == beekeeper_id)
    apiaries = query.order_by(Apiary.id.desc()).all()
    return [_serialize_apiary(ap) for ap in apiaries]


@router.get("/apiaries/{apiary_id}")
def get_apiary_details(
    apiary_id: int,
    current_user: User = Depends(require_roles([UserRole.BEEKEEPER, UserRole.ADMIN])),
    db: Session = Depends(get_db),
):
    ap = db.query(Apiary).filter(Apiary.id == apiary_id).first()
    if not ap:
        raise HTTPException(status_code=404, detail="Apiary not found")
    if current_user.role == UserRole.BEEKEEPER and ap.beekeeper_id != current_user.id:
        raise HTTPException(status_code=403, detail="Unauthorized access to apiary")

    batches = (
        db.query(HoneyBatch)
        .filter(HoneyBatch.apiary_id == ap.id)
        .order_by(HoneyBatch.harvest_date.desc(), HoneyBatch.id.desc())
        .all()
    )
    data = _serialize_apiary(ap)
    data["hives"] = [_serialize_hive(h) for h in ap.hives]
    data["total_production_kg"] = round(sum(float(b.harvest_quantity_kg or 0) for b in batches), 2)
    data["batches"] = [
        {
            "id": b.id,
            "batch_id": b.batch_id,
            "product_name": b.product_name,
            "honey_variety": b.honey_variety,
            "harvest_date": b.harvest_date,
            "harvest_quantity_kg": b.harvest_quantity_kg,
            "current_stage": b.current_stage,
            "is_blockchain_registered": bool(b.is_blockchain_registered),
            "blockchain_status": b.blockchain_status,
        }
        for b in batches
    ]
    return data


@router.post("/apiaries")
def create_apiary(
    apiary_in: ApiaryCreate,
    current_user: User = Depends(require_roles([UserRole.BEEKEEPER, UserRole.ADMIN])),
    db: Session = Depends(get_db)
):
    code_num = db.query(Apiary).count() + 1
    apiary_code = f"API-2026-{code_num:03d}"
    while db.query(Apiary).filter(Apiary.apiary_code == apiary_code).first():
        code_num += 1
        apiary_code = f"API-2026-{code_num:03d}"

    new_apiary = Apiary(
        apiary_code=apiary_code,
        name=apiary_in.name.strip(),
        beekeeper_id=current_user.id,
        location_name=apiary_in.location_name.strip(),
        address=(apiary_in.address or "").strip() or None,
        village_city=(apiary_in.village_city or "").strip() or None,
        state=(apiary_in.state or "").strip() or None,
        latitude=apiary_in.latitude,
        longitude=apiary_in.longitude,
        altitude_m=apiary_in.altitude_m or 450.0,
        apiary_type=(apiary_in.apiary_type or "Stationary").strip(),
        flora_type=apiary_in.flora_type,
        bee_species=apiary_in.bee_species,
        established_date=apiary_in.established_date,
        photo_url=apiary_in.photo_url or "https://images.unsplash.com/photo-1473081556163-2a17de81fc97?auto=format&fit=crop&w=1200&q=80",
        notes=apiary_in.notes
    )
    db.add(new_apiary)
    db.commit()
    db.refresh(new_apiary)

    db.add(AuditLog(
        user_id=current_user.id,
        user_name=current_user.full_name,
        user_role=current_user.role,
        action="APIARY_CREATED",
        entity_type="Apiary",
        entity_id=apiary_code,
        details=f"Created apiary {apiary_in.name} in {apiary_in.location_name}"
    ))
    db.commit()
    db.refresh(new_apiary)
    return _serialize_apiary(new_apiary)


@router.put("/apiaries/{apiary_id}")
def update_apiary(
    apiary_id: int,
    apiary_in: ApiaryUpdate,
    current_user: User = Depends(require_roles([UserRole.BEEKEEPER, UserRole.ADMIN])),
    db: Session = Depends(get_db),
):
    ap = db.query(Apiary).filter(Apiary.id == apiary_id).first()
    if not ap:
        raise HTTPException(status_code=404, detail="Apiary not found")
    if current_user.role == UserRole.BEEKEEPER and ap.beekeeper_id != current_user.id:
        raise HTTPException(status_code=403, detail="Unauthorized to edit this apiary")

    for field in [
        "name",
        "location_name",
        "address",
        "village_city",
        "state",
        "latitude",
        "longitude",
        "altitude_m",
        "apiary_type",
        "flora_type",
        "bee_species",
        "established_date",
        "photo_url",
        "notes",
    ]:
        val = getattr(apiary_in, field, None)
        if val is not None:
            setattr(ap, field, val.strip() if isinstance(val, str) else val)
    ap.updated_at = datetime.datetime.utcnow()

    db.add(AuditLog(
        user_id=current_user.id,
        user_name=current_user.full_name,
        user_role=current_user.role,
        action="APIARY_UPDATED",
        entity_type="Apiary",
        entity_id=ap.apiary_code,
        details=f"Updated apiary {ap.name}",
    ))
    db.commit()
    db.refresh(ap)
    return _serialize_apiary(ap)


@router.delete("/apiaries/{apiary_id}")
def delete_apiary(
    apiary_id: int,
    current_user: User = Depends(require_roles([UserRole.BEEKEEPER, UserRole.ADMIN])),
    db: Session = Depends(get_db),
):
    ap = db.query(Apiary).filter(Apiary.id == apiary_id).first()
    if not ap:
        raise HTTPException(status_code=404, detail="Apiary not found")
    if current_user.role == UserRole.BEEKEEPER and ap.beekeeper_id != current_user.id:
        raise HTTPException(status_code=403, detail="Unauthorized to delete this apiary")

    batch_count = db.query(HoneyBatch).filter(HoneyBatch.apiary_id == ap.id).count()
    if batch_count > 0:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot delete apiary with {batch_count} linked honey batch(es) preserved for traceability.",
        )

    code = ap.apiary_code
    name = ap.name
    db.delete(ap)
    db.add(AuditLog(
        user_id=current_user.id,
        user_name=current_user.full_name,
        user_role=current_user.role,
        action="APIARY_DELETED",
        entity_type="Apiary",
        entity_id=code,
        details=f"Deleted apiary {name}",
    ))
    db.commit()
    return {"success": True, "deleted_id": apiary_id}


@router.get("/hives")
def get_hives(
    apiary_id: Optional[int] = None,
    current_user: User = Depends(require_roles([UserRole.BEEKEEPER, UserRole.ADMIN])),
    db: Session = Depends(get_db)
):
    query = db.query(Beehive).join(Apiary)
    if current_user.role == UserRole.BEEKEEPER:
        query = query.filter(Apiary.beekeeper_id == current_user.id)
    if apiary_id:
        query = query.filter(Beehive.apiary_id == apiary_id)
    hives = query.order_by(Beehive.id.desc()).all()
    return [_serialize_hive(h) for h in hives]


@router.get("/hives/{hive_id}")
def get_hive_details(
    hive_id: int,
    current_user: User = Depends(require_roles([UserRole.BEEKEEPER, UserRole.ADMIN])),
    db: Session = Depends(get_db),
):
    h = db.query(Beehive).filter(Beehive.id == hive_id).first()
    if not h:
        raise HTTPException(status_code=404, detail="Beehive not found")
    if current_user.role == UserRole.BEEKEEPER and h.apiary and h.apiary.beekeeper_id != current_user.id:
        raise HTTPException(status_code=403, detail="Unauthorized access to hive")

    inspections = (
        db.query(HiveInspection)
        .filter(HiveInspection.beehive_id == h.id)
        .order_by(HiveInspection.inspection_date.desc(), HiveInspection.id.desc())
        .all()
    )
    treatments = (
        db.query(HiveTreatment)
        .filter(HiveTreatment.beehive_id == h.id)
        .order_by(HiveTreatment.applied_date.desc(), HiveTreatment.id.desc())
        .all()
    )
    batches = (
        db.query(HoneyBatch)
        .filter(HoneyBatch.apiary_id == h.apiary_id, HoneyBatch.hive_id_code == h.hive_code)
        .order_by(HoneyBatch.harvest_date.desc())
        .all()
    )
    data = _serialize_hive(h)
    data["inspections"] = [
        {
            "id": ins.id,
            "inspection_date": ins.inspection_date,
            "inspector_name": ins.inspector_name,
            "queen_seen": ins.queen_seen,
            "brood_pattern": ins.brood_pattern,
            "honey_stores_kg": ins.honey_stores_kg,
            "pollen_stores_level": ins.pollen_stores_level,
            "pests_diseases": ins.pests_diseases,
            "temper": ins.temper,
            "actions_taken": ins.actions_taken,
            "notes": ins.notes,
        }
        for ins in inspections
    ]
    data["treatments"] = [
        {
            "id": tr.id,
            "record_type": tr.record_type,
            "product_name": tr.product_name,
            "dosage": tr.dosage,
            "applied_date": tr.applied_date,
            "next_due_date": tr.next_due_date,
            "notes": tr.notes,
        }
        for tr in treatments
    ]
    data["batches"] = [
        {
            "batch_id": b.batch_id,
            "product_name": b.product_name,
            "honey_variety": b.honey_variety,
            "harvest_date": b.harvest_date,
            "harvest_quantity_kg": b.harvest_quantity_kg,
            "blockchain_status": b.blockchain_status,
        }
        for b in batches
    ]
    return data


@router.post("/hives")
def create_hive(
    hive_in: BeehiveCreate,
    current_user: User = Depends(require_roles([UserRole.BEEKEEPER, UserRole.ADMIN])),
    db: Session = Depends(get_db)
):
    apiary = db.query(Apiary).filter(Apiary.id == hive_in.apiary_id).first()
    if not apiary:
        raise HTTPException(status_code=404, detail="Apiary not found")
    if current_user.role == UserRole.BEEKEEPER and apiary.beekeeper_id != current_user.id:
        raise HTTPException(status_code=403, detail="You can only add hives to your own apiaries")

    code = (hive_in.hive_code or "").strip()
    if not code:
        num = db.query(Beehive).count() + 1
        code = f"HIVE-{num:03d}"
        while db.query(Beehive).filter(Beehive.hive_code == code).first():
            num += 1
            code = f"HIVE-{num:03d}"
    elif db.query(Beehive).filter(Beehive.hive_code == code).first():
        raise HTTPException(status_code=400, detail=f"Hive ID '{code}' already exists.")

    new_hive = Beehive(
        hive_code=code,
        hive_name=(hive_in.hive_name or "").strip() or code,
        apiary_id=hive_in.apiary_id,
        hive_type=hive_in.hive_type,
        installation_date=(hive_in.installation_date or "").strip() or datetime.date.today().isoformat(),
        queen_status=hive_in.queen_status,
        queen_age_months=hive_in.queen_age_months,
        colony_strength=hive_in.colony_strength,
        health_status=hive_in.health_status,
        location=(hive_in.location or "").strip() or apiary.location_name,
        notes=(hive_in.notes or "").strip() or None,
        image_url=(hive_in.image_url or "").strip() or None,
        last_inspection_date=hive_in.last_inspection_date,
        expected_harvest_date=hive_in.expected_harvest_date
    )
    db.add(new_hive)
    apiary.hive_count = len(apiary.hives) + 1
    db.commit()
    db.refresh(new_hive)
    return _serialize_hive(new_hive)


@router.put("/hives/{hive_id}")
def update_hive(
    hive_id: int,
    hive_in: BeehiveUpdate,
    current_user: User = Depends(require_roles([UserRole.BEEKEEPER, UserRole.ADMIN])),
    db: Session = Depends(get_db),
):
    hive = db.query(Beehive).filter(Beehive.id == hive_id).first()
    if not hive:
        raise HTTPException(status_code=404, detail="Beehive not found")
    if current_user.role == UserRole.BEEKEEPER and hive.apiary and hive.apiary.beekeeper_id != current_user.id:
        raise HTTPException(status_code=403, detail="Unauthorized to edit this hive")

    if hive_in.hive_code and hive_in.hive_code.strip() != hive.hive_code:
        if db.query(Beehive).filter(Beehive.hive_code == hive_in.hive_code.strip(), Beehive.id != hive.id).first():
            raise HTTPException(status_code=400, detail="Hive ID already in use")
        hive.hive_code = hive_in.hive_code.strip()

    if hive_in.apiary_id is not None and hive_in.apiary_id != hive.apiary_id:
        target_ap = db.query(Apiary).filter(Apiary.id == hive_in.apiary_id).first()
        if not target_ap:
            raise HTTPException(status_code=404, detail="Target apiary not found")
        if current_user.role == UserRole.BEEKEEPER and target_ap.beekeeper_id != current_user.id:
            raise HTTPException(status_code=403, detail="Unauthorized target apiary")
        hive.apiary_id = hive_in.apiary_id

    for field in [
        "hive_name",
        "hive_type",
        "installation_date",
        "queen_status",
        "queen_age_months",
        "colony_strength",
        "health_status",
        "location",
        "notes",
        "image_url",
        "last_inspection_date",
        "expected_harvest_date",
    ]:
        val = getattr(hive_in, field, None)
        if val is not None:
            setattr(hive, field, val.strip() if isinstance(val, str) else val)
    hive.updated_at = datetime.datetime.utcnow()

    db.commit()
    db.refresh(hive)
    return _serialize_hive(hive)


@router.delete("/hives/{hive_id}")
def delete_hive(
    hive_id: int,
    current_user: User = Depends(require_roles([UserRole.BEEKEEPER, UserRole.ADMIN])),
    db: Session = Depends(get_db),
):
    hive = db.query(Beehive).filter(Beehive.id == hive_id).first()
    if not hive:
        raise HTTPException(status_code=404, detail="Beehive not found")
    if current_user.role == UserRole.BEEKEEPER and hive.apiary and hive.apiary.beekeeper_id != current_user.id:
        raise HTTPException(status_code=403, detail="Unauthorized to delete this hive")

    ap = hive.apiary
    db.delete(hive)
    db.flush()
    if ap:
        ap.hive_count = db.query(Beehive).filter(Beehive.apiary_id == ap.id).count()
    db.commit()
    return {"success": True, "deleted_id": hive_id}

@router.get("/hives/{hive_id}/inspections")
def get_hive_inspections(
    hive_id: int,
    current_user: User = Depends(require_roles([UserRole.BEEKEEPER, UserRole.ADMIN])),
    db: Session = Depends(get_db)
):
    hive = db.query(Beehive).filter(Beehive.id == hive_id).first()
    if not hive:
        raise HTTPException(status_code=404, detail="Beehive not found")
    if current_user.role == UserRole.BEEKEEPER and hive.apiary.beekeeper_id != current_user.id:
        raise HTTPException(status_code=403, detail="Unauthorized access to another beekeeper's hive")
    
    inspections = db.query(HiveInspection).filter(HiveInspection.beehive_id == hive_id).order_by(HiveInspection.inspection_date.desc()).all()
    return inspections

@router.post("/inspections")
def record_inspection(
    insp_in: InspectionCreate,
    current_user: User = Depends(require_roles([UserRole.BEEKEEPER, UserRole.ADMIN])),
    db: Session = Depends(get_db)
):
    hive = db.query(Beehive).filter(Beehive.id == insp_in.beehive_id).first()
    if not hive:
        raise HTTPException(status_code=404, detail="Beehive not found")
    if current_user.role == UserRole.BEEKEEPER and hive.apiary.beekeeper_id != current_user.id:
        raise HTTPException(status_code=403, detail="You can only log inspections for your own hives")

    new_insp = HiveInspection(
        beehive_id=insp_in.beehive_id,
        inspection_date=insp_in.inspection_date,
        inspector_name=insp_in.inspector_name,
        queen_seen=insp_in.queen_seen,
        eggs_larvae_present=insp_in.eggs_larvae_present,
        brood_pattern=insp_in.brood_pattern,
        honey_stores_kg=insp_in.honey_stores_kg,
        pollen_stores_level=insp_in.pollen_stores_level,
        pests_diseases=insp_in.pests_diseases,
        temper=insp_in.temper,
        actions_taken=insp_in.actions_taken,
        notes=insp_in.notes
    )
    db.add(new_insp)
    
    # Update hive last inspection date
    hive.last_inspection_date = insp_in.inspection_date
    db.commit()

    return {"success": True, "message": "Inspection recorded successfully"}

@router.get("/seasonal-calendar")
def get_seasonal_calendar():
    """
    Returns annual seasonal harvesting and apicultural activity guide.
    """
    return [
        {
            "season": "Spring (March - May)",
            "focus": "Brood Expansion & First Honey Flow",
            "activities": [
                "Spring inspection for winter survival and queen laying pattern",
                "Reverse hive bodies and clean bottom boards",
                "Add early honey supers for Dandelion and Fruit Blossom flow",
                "Monitor for swarming indicators (queen cells, congestion)"
            ],
            "nectar_sources": "Black Locust (Acacia), Apple & Cherry Blossom, Dandelion, Wild Rapeseed",
            "harvest_window": "Late May (Acacia & Early Spring Blossom)"
        },
        {
            "season": "Early Summer (June - July)",
            "focus": "Peak Honey Extraction & Supering",
            "activities": [
                "Add third and fourth supers on strongest colonies",
                "Monitor hive scale weights daily via IoT sensors for peak nectar runs",
                "Extract capped honey frames (>80% capped cells)",
                "Conduct mite counts with sugar roll or alcohol wash"
            ],
            "nectar_sources": "Linden (Lime tree), Wildflower Meadows, Sweet Clover, Mountain Thyme",
            "harvest_window": "Mid June - Mid July (Linden & Summer Multifloral)"
        },
        {
            "season": "Late Summer & Autumn (August - October)",
            "focus": "Late Harvest & Winter Preparation",
            "activities": [
                "Harvest late Alpine Heather and Forest Honeydew",
                "Apply organic formic / oxalic acid Varroa treatment post-harvest",
                "Check winter food stores (minimum 18-22 kg honey per hive)",
                "Install entrance reducers and mouse guards"
            ],
            "nectar_sources": "Calluna Heather, Goldenrod, Aster, Pine Honeydew",
            "harvest_window": "Late August - September (Heather & Forest Honey)"
        },
        {
            "season": "Winter (November - February)",
            "focus": "Winter Cluster Protection & Equipment Maintenance",
            "activities": [
                "Ensure upper ventilation to avoid condensation chill",
                "Conduct trickle oxalic acid treatment during broodless window in December",
                "Assemble new frames, foundation, and clean equipment for spring",
                "Review IoT temperature data to verify cluster viability"
            ],
            "nectar_sources": "Dormant (Pollen & honey reserve consumption)",
            "harvest_window": "Dormant"
        }
    ]


# ---------------------------------------------------------------------------
# TREATMENTS & FEEDINGS (ApiManager-style Health & Residue Safety Logs)
# ---------------------------------------------------------------------------
@router.get("/treatments")
def get_treatments(
    beehive_id: Optional[int] = None,
    current_user: User = Depends(require_roles([UserRole.BEEKEEPER, UserRole.ADMIN])),
    db: Session = Depends(get_db),
):
    q = db.query(HiveTreatment)
    if current_user.role == UserRole.BEEKEEPER:
        q = q.filter(HiveTreatment.beekeeper_id == current_user.id)
    if beehive_id:
        q = q.filter(HiveTreatment.beehive_id == beehive_id)
    rows = q.order_by(HiveTreatment.applied_date.desc(), HiveTreatment.id.desc()).all()
    return [
        {
            "id": r.id,
            "beehive_id": r.beehive_id,
            "hive_code": r.beehive.hive_code if r.beehive else f"HIVE-{r.beehive_id}",
            "apiary_name": r.beehive.apiary.name if (r.beehive and r.beehive.apiary) else "",
            "record_type": r.record_type,
            "product_name": r.product_name,
            "dosage": r.dosage,
            "applied_date": r.applied_date,
            "next_due_date": r.next_due_date,
            "notes": r.notes,
        }
        for r in rows
    ]


@router.post("/treatments")
def create_treatment(
    payload: HiveTreatmentCreate,
    current_user: User = Depends(require_roles([UserRole.BEEKEEPER, UserRole.ADMIN])),
    db: Session = Depends(get_db),
):
    hive = db.query(Beehive).filter(Beehive.id == payload.beehive_id).first()
    if not hive:
        raise HTTPException(status_code=404, detail="Beehive not found")
    if current_user.role == UserRole.BEEKEEPER and hive.apiary and hive.apiary.beekeeper_id != current_user.id:
        raise HTTPException(status_code=403, detail="Unauthorized access to hive")

    rec_type = "Feeding" if (payload.record_type or "").strip().lower() == "feeding" else "Treatment"
    row = HiveTreatment(
        beehive_id=payload.beehive_id,
        beekeeper_id=current_user.id,
        record_type=rec_type,
        product_name=payload.product_name.strip(),
        dosage=(payload.dosage or "").strip() or None,
        applied_date=payload.applied_date,
        next_due_date=(payload.next_due_date or "").strip() or None,
        notes=(payload.notes or "").strip() or None,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"success": True, "id": row.id, "record_type": row.record_type}


@router.delete("/treatments/{treatment_id}")
def delete_treatment(
    treatment_id: int,
    current_user: User = Depends(require_roles([UserRole.BEEKEEPER, UserRole.ADMIN])),
    db: Session = Depends(get_db),
):
    row = db.query(HiveTreatment).filter(HiveTreatment.id == treatment_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Record not found")
    if current_user.role == UserRole.BEEKEEPER and row.beekeeper_id != current_user.id:
        raise HTTPException(status_code=403, detail="Unauthorized")
    db.delete(row)
    db.commit()
    return {"success": True}


# ---------------------------------------------------------------------------
# TASK SCHEDULER & PLANNER
# ---------------------------------------------------------------------------
@router.get("/tasks")
def get_tasks(
    current_user: User = Depends(require_roles([UserRole.BEEKEEPER, UserRole.ADMIN])),
    db: Session = Depends(get_db),
):
    q = db.query(ApiaryTask)
    if current_user.role == UserRole.BEEKEEPER:
        q = q.filter(ApiaryTask.beekeeper_id == current_user.id)
    rows = q.order_by(ApiaryTask.is_completed.asc(), ApiaryTask.due_date.asc(), ApiaryTask.id.desc()).all()
    today_str = datetime.date.today().isoformat()
    return [
        {
            "id": t.id,
            "apiary_id": t.apiary_id,
            "apiary_name": t.apiary.name if t.apiary else None,
            "beehive_id": t.beehive_id,
            "hive_code": t.beehive.hive_code if t.beehive else None,
            "title": t.title,
            "category": t.category,
            "due_date": t.due_date,
            "priority": t.priority,
            "is_completed": bool(t.is_completed),
            "is_overdue": bool(not t.is_completed and t.due_date < today_str),
            "notes": t.notes,
        }
        for t in rows
    ]


@router.post("/tasks")
def create_task(
    payload: ApiaryTaskCreate,
    current_user: User = Depends(require_roles([UserRole.BEEKEEPER, UserRole.ADMIN])),
    db: Session = Depends(get_db),
):
    task = ApiaryTask(
        beekeeper_id=current_user.id,
        apiary_id=payload.apiary_id,
        beehive_id=payload.beehive_id,
        title=payload.title.strip(),
        category=payload.category.strip() or "Inspection",
        due_date=payload.due_date,
        priority=payload.priority if payload.priority in {"Low", "Medium", "High"} else "Medium",
        notes=(payload.notes or "").strip() or None,
    )
    db.add(task)
    db.commit()
    db.refresh(task)
    return {"success": True, "id": task.id}


@router.post("/tasks/{task_id}/toggle")
def toggle_task(
    task_id: int,
    current_user: User = Depends(require_roles([UserRole.BEEKEEPER, UserRole.ADMIN])),
    db: Session = Depends(get_db),
):
    task = db.query(ApiaryTask).filter(ApiaryTask.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    if current_user.role == UserRole.BEEKEEPER and task.beekeeper_id != current_user.id:
        raise HTTPException(status_code=403, detail="Unauthorized")
    task.is_completed = not bool(task.is_completed)
    task.completed_at = datetime.datetime.utcnow() if task.is_completed else None
    db.commit()
    return {"success": True, "is_completed": task.is_completed}


@router.delete("/tasks/{task_id}")
def delete_task(
    task_id: int,
    current_user: User = Depends(require_roles([UserRole.BEEKEEPER, UserRole.ADMIN])),
    db: Session = Depends(get_db),
):
    task = db.query(ApiaryTask).filter(ApiaryTask.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    if current_user.role == UserRole.BEEKEEPER and task.beekeeper_id != current_user.id:
        raise HTTPException(status_code=403, detail="Unauthorized")
    db.delete(task)
    db.commit()
    return {"success": True}


# ---------------------------------------------------------------------------
# FINANCIAL LEDGER (EXPENSES & EARNINGS) + ANALYTICS
# ---------------------------------------------------------------------------
@router.get("/finances")
def get_finances(
    current_user: User = Depends(require_roles([UserRole.BEEKEEPER, UserRole.ADMIN])),
    db: Session = Depends(get_db),
):
    q = db.query(ApiaryFinance)
    if current_user.role == UserRole.BEEKEEPER:
        q = q.filter(ApiaryFinance.beekeeper_id == current_user.id)
    rows = q.order_by(ApiaryFinance.entry_date.desc(), ApiaryFinance.id.desc()).all()

    total_income = sum(r.amount for r in rows if r.entry_type == "Income")
    total_expense = sum(r.amount for r in rows if r.entry_type == "Expense")
    return {
        "entries": [
            {
                "id": r.id,
                "apiary_id": r.apiary_id,
                "apiary_name": r.apiary.name if r.apiary else None,
                "entry_type": r.entry_type,
                "category": r.category,
                "description": r.description,
                "amount": round(r.amount, 2),
                "entry_date": r.entry_date,
            }
            for r in rows
        ],
        "summary": {
            "total_income": round(total_income, 2),
            "total_expense": round(total_expense, 2),
            "net_balance": round(total_income - total_expense, 2),
        },
    }


@router.post("/finances")
def create_finance_entry(
    payload: ApiaryFinanceCreate,
    current_user: User = Depends(require_roles([UserRole.BEEKEEPER, UserRole.ADMIN])),
    db: Session = Depends(get_db),
):
    if payload.amount <= 0:
        raise HTTPException(status_code=400, detail="Amount must be greater than zero.")
    entry_type = "Income" if (payload.entry_type or "").strip().lower() == "income" else "Expense"
    row = ApiaryFinance(
        beekeeper_id=current_user.id,
        apiary_id=payload.apiary_id,
        entry_type=entry_type,
        category=payload.category.strip(),
        description=payload.description.strip(),
        amount=float(payload.amount),
        entry_date=payload.entry_date,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"success": True, "id": row.id}


@router.delete("/finances/{entry_id}")
def delete_finance_entry(
    entry_id: int,
    current_user: User = Depends(require_roles([UserRole.BEEKEEPER, UserRole.ADMIN])),
    db: Session = Depends(get_db),
):
    row = db.query(ApiaryFinance).filter(ApiaryFinance.id == entry_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Entry not found")
    if current_user.role == UserRole.BEEKEEPER and row.beekeeper_id != current_user.id:
        raise HTTPException(status_code=403, detail="Unauthorized")
    db.delete(row)
    db.commit()
    return {"success": True}


@router.get("/analytics")
def get_beekeeping_analytics(
    current_user: User = Depends(require_roles([UserRole.BEEKEEPER, UserRole.ADMIN])),
    db: Session = Depends(get_db),
):
    batch_q = db.query(HoneyBatch)
    ap_q = db.query(Apiary)
    task_q = db.query(ApiaryTask)
    fin_q = db.query(ApiaryFinance)
    treat_q = db.query(HiveTreatment)

    if current_user.role == UserRole.BEEKEEPER:
        batch_q = batch_q.filter(HoneyBatch.beekeeper_id == current_user.id)
        ap_q = ap_q.filter(Apiary.beekeeper_id == current_user.id)
        task_q = task_q.filter(ApiaryTask.beekeeper_id == current_user.id)
        fin_q = fin_q.filter(ApiaryFinance.beekeeper_id == current_user.id)
        treat_q = treat_q.filter(HiveTreatment.beekeeper_id == current_user.id)

    batches = batch_q.all()
    apiaries = ap_q.all()
    tasks = task_q.all()
    finances = fin_q.all()
    treatments = treat_q.all()

    hives = [h for ap in apiaries for h in ap.hives]
    strength_counts: dict[str, int] = defaultdict(int)
    for h in hives:
        strength_counts[h.colony_strength or "Moderate"] += 1

    monthly_yield: dict[str, float] = defaultdict(float)
    for b in batches:
        ym = (b.harvest_date or "2026-01")[:7]
        monthly_yield[ym] += float(b.harvest_quantity_kg or 0)

    monthly_fin: dict[str, dict[str, float]] = defaultdict(lambda: {"income": 0.0, "expense": 0.0})
    for f in finances:
        ym = (f.entry_date or "2026-01")[:7]
        if f.entry_type == "Income":
            monthly_fin[ym]["income"] += float(f.amount)
        else:
            monthly_fin[ym]["expense"] += float(f.amount)

    total_income = sum(f.amount for f in finances if f.entry_type == "Income")
    total_expense = sum(f.amount for f in finances if f.entry_type == "Expense")
    avg_strength = (
        round(sum(_strength_to_percent(h.colony_strength) for h in hives) / len(hives))
        if hives
        else 0
    )
    inspections_count = sum(len(h.inspections) for h in hives)
    recent_tasks = [
        {
            "id": t.id,
            "title": t.title,
            "category": t.category,
            "due_date": t.due_date,
            "priority": t.priority,
            "is_completed": bool(t.is_completed),
            "apiary_name": t.apiary.name if t.apiary else None,
            "hive_code": t.beehive.hive_code if t.beehive else None,
        }
        for t in sorted(tasks, key=lambda x: (x.is_completed, x.due_date or ""))[:5]
    ]

    return {
        "kpis": {
            "total_apiaries": len(apiaries),
            "total_hives": len(hives),
            "inspections_count": inspections_count,
            "average_strength_percent": avg_strength,
            "total_yield_kg": round(sum(float(b.harvest_quantity_kg or 0) for b in batches), 2),
            "treatments_logged": len(treatments),
            "open_tasks": sum(1 for t in tasks if not t.is_completed),
            "completed_tasks": sum(1 for t in tasks if t.is_completed),
            "total_income": round(total_income, 2),
            "total_expense": round(total_expense, 2),
            "net_balance": round(total_income - total_expense, 2),
        },
        "recent_tasks": recent_tasks,
        "colony_strength": [{"name": k, "value": v} for k, v in strength_counts.items()],
        "monthly_yield": [
            {"month": k, "yield_kg": round(v, 2)} for k, v in sorted(monthly_yield.items())
        ],
        "monthly_finance": [
            {"month": k, "income": round(v["income"], 2), "expense": round(v["expense"], 2)}
            for k, v in sorted(monthly_fin.items())
        ],
    }
