from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from typing import Optional, List
from app.database import get_db
from app.models import Apiary, Beehive, HiveInspection, User, UserRole, AuditLog, HoneyBatch
from app.schemas import ApiaryCreate, BeehiveCreate, InspectionCreate
from app.auth import get_current_user, require_roles

router = APIRouter(prefix="/beekeeping", tags=["Beekeeping & Apiary Management"])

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
    apiaries = query.all()
    results = []
    for ap in apiaries:
        results.append({
            "id": ap.id,
            "apiary_code": ap.apiary_code,
            "name": ap.name,
            "beekeeper_id": ap.beekeeper_id,
            "beekeeper_name": ap.beekeeper.full_name if ap.beekeeper else "Unknown",
            "farm_name": ap.beekeeper.beekeeper_profile.farm_name if (ap.beekeeper and ap.beekeeper.beekeeper_profile) else "Independent Farm",
            "location_name": ap.location_name,
            "latitude": ap.latitude,
            "longitude": ap.longitude,
            "altitude_m": ap.altitude_m,
            "flora_type": ap.flora_type,
            "bee_species": ap.bee_species,
            "hive_count": len(ap.hives),
            "established_date": ap.established_date,
            "photo_url": ap.photo_url,
            "notes": ap.notes
        })
    return results

@router.post("/apiaries")
def create_apiary(
    apiary_in: ApiaryCreate,
    current_user: User = Depends(require_roles([UserRole.BEEKEEPER, UserRole.ADMIN])),
    db: Session = Depends(get_db)
):
    code_count = db.query(Apiary).count() + 1
    apiary_code = f"API-2026-{code_count:03d}"

    new_apiary = Apiary(
        apiary_code=apiary_code,
        name=apiary_in.name,
        beekeeper_id=current_user.id,
        location_name=apiary_in.location_name,
        latitude=apiary_in.latitude,
        longitude=apiary_in.longitude,
        altitude_m=apiary_in.altitude_m,
        flora_type=apiary_in.flora_type,
        bee_species=apiary_in.bee_species,
        established_date=apiary_in.established_date,
        photo_url=apiary_in.photo_url or "https://images.unsplash.com/photo-1473081556163-2a17de81fc97?auto=format&fit=crop&w=1200&q=80",
        notes=apiary_in.notes
    )
    db.add(new_apiary)
    db.commit()
    db.refresh(new_apiary)

    audit = AuditLog(
        user_id=current_user.id,
        user_name=current_user.full_name,
        user_role=current_user.role,
        action="APIARY_CREATED",
        entity_type="Apiary",
        entity_id=apiary_code,
        details=f"Created apiary {apiary_in.name} in {apiary_in.location_name}"
    )
    db.add(audit)
    db.commit()
    db.refresh(new_apiary)

    return {
        "id": new_apiary.id,
        "apiary_code": new_apiary.apiary_code,
        "name": new_apiary.name,
        "beekeeper_id": new_apiary.beekeeper_id,
        "location_name": new_apiary.location_name,
        "latitude": new_apiary.latitude,
        "longitude": new_apiary.longitude,
        "flora_type": new_apiary.flora_type,
        "bee_species": new_apiary.bee_species,
        "photo_url": new_apiary.photo_url,
    }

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
    hives = query.all()
    results = []
    for h in hives:
        results.append({
            "id": h.id,
            "hive_code": h.hive_code,
            "apiary_id": h.apiary_id,
            "apiary_name": h.apiary.name if h.apiary else "Unknown",
            "hive_type": h.hive_type,
            "queen_status": h.queen_status,
            "queen_age_months": h.queen_age_months,
            "colony_strength": h.colony_strength,
            "health_status": h.health_status,
            "last_inspection_date": h.last_inspection_date,
            "expected_harvest_date": h.expected_harvest_date,
            "inspections_count": len(h.inspections),
            "iot_device": {
                "serial": h.iot_devices[0].device_serial,
                "battery": h.iot_devices[0].battery_level_percent,
                "is_active": h.iot_devices[0].is_active
            } if h.iot_devices else None
        })
    return results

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

    new_hive = Beehive(
        hive_code=hive_in.hive_code,
        apiary_id=hive_in.apiary_id,
        hive_type=hive_in.hive_type,
        queen_status=hive_in.queen_status,
        queen_age_months=hive_in.queen_age_months,
        colony_strength=hive_in.colony_strength,
        health_status=hive_in.health_status,
        last_inspection_date=hive_in.last_inspection_date,
        expected_harvest_date=hive_in.expected_harvest_date
    )
    db.add(new_hive)
    db.commit()
    db.refresh(new_hive)

    return {
        "id": new_hive.id,
        "hive_code": new_hive.hive_code,
        "apiary_id": new_hive.apiary_id,
        "hive_type": new_hive.hive_type,
        "queen_status": new_hive.queen_status,
        "colony_strength": new_hive.colony_strength,
        "health_status": new_hive.health_status,
    }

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
