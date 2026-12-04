import datetime
import random
import secrets
from fastapi import APIRouter, Depends, HTTPException, Header, status
from sqlalchemy.orm import Session
from typing import Optional
from app.database import get_db
from app.models import IoTDevice, SensorReading, Beehive, Apiary, Notification, AuditLog, User, UserRole
from app.schemas import IoTDeviceCreateIn, SensorTelemetryIn
from app.auth import require_roles
from app.config import settings

router = APIRouter(prefix="/iot", tags=["Smart Beehive IoT Telemetry"])


def _compute_hive_status(reading: Optional[SensorReading]) -> str:
    if not reading:
        return "Optimal (Demo Baseline)"
    flags = (reading.alert_flags or "NORMAL").upper()
    if "HIGH" in flags or "CHILL" in flags or "LOW" in flags or "SWARM" in flags:
        return "Alert"
    if not (34.0 <= reading.temperature_c <= 36.2) or not (45.0 <= reading.humidity_percent <= 72.0):
        return "Attention Needed"
    return "Healthy / Optimal"


@router.get("/devices")
def get_devices(db: Session = Depends(get_db)):
    """
    List all registered ESP32 and IoT nodes with connectivity status.
    Clearly labels whether readings come from real hardware or demo simulation.
    """
    devices = db.query(IoTDevice).all()
    results = []
    for d in devices:
        latest_reading = db.query(SensorReading).filter(SensorReading.device_id == d.id).order_by(SensorReading.timestamp.desc()).first()
        is_sim = True if (not latest_reading or getattr(latest_reading, "is_simulated", True) is not False) else False
        results.append({
            "id": d.id,
            "device_serial": d.device_serial,
            "device_name": d.device_name,
            "apiary_id": d.apiary_id,
            "apiary_name": d.apiary.name if d.apiary else "Unassigned",
            "beehive_id": d.beehive_id,
            "hive_code": d.beehive.hive_code if d.beehive else "Unassigned",
            "firmware_version": d.firmware_version,
            "is_active": d.is_active,
            "is_hardware_connected": not is_sim,
            "is_simulated": is_sim,
            "hive_status": _compute_hive_status(latest_reading),
            "battery_level_percent": d.battery_level_percent,
            "wifi_signal_rssi": d.wifi_signal_rssi,
            "last_seen": d.last_seen.isoformat() if d.last_seen else None,
            "last_updated": latest_reading.timestamp.isoformat() if (latest_reading and latest_reading.timestamp) else (d.last_seen.isoformat() if d.last_seen else None),
            "latest_reading": {
                "temperature_c": latest_reading.temperature_c if latest_reading else 34.8,
                "humidity_percent": latest_reading.humidity_percent if latest_reading else 58.2,
                "weight_kg": latest_reading.weight_kg if latest_reading else 44.5,
                "battery_percent": latest_reading.battery_percent if latest_reading else 94.0,
                "acoustic_frequency_hz": latest_reading.acoustic_frequency_hz if latest_reading else 242.0,
                "alert_flags": latest_reading.alert_flags if latest_reading else "NORMAL",
                "is_simulated": is_sim,
                "timestamp": latest_reading.timestamp.isoformat() if latest_reading else None
            }
        })
    return results


@router.post("/devices")
def register_iot_device(
    dev_in: IoTDeviceCreateIn,
    current_user: User = Depends(require_roles([UserRole.BEEKEEPER, UserRole.ADMIN])),
    db: Session = Depends(get_db),
):
    """Registers a physical ESP32 sensor node to an apiary/beehive and issues a device API key."""
    serial_clean = dev_in.device_serial.strip().upper()
    if len(serial_clean) < 3:
        raise HTTPException(status_code=400, detail="Device serial must be at least 3 characters.")
    if db.query(IoTDevice).filter(IoTDevice.device_serial == serial_clean).first():
        raise HTTPException(status_code=409, detail="An IoT device with this serial number is already registered.")

    apiary = db.query(Apiary).filter(Apiary.id == dev_in.apiary_id).first()
    if not apiary:
        raise HTTPException(status_code=404, detail="Apiary not found.")
    if current_user.role == UserRole.BEEKEEPER and apiary.beekeeper_id != current_user.id:
        raise HTTPException(status_code=403, detail="You can only register IoT devices on your own apiaries.")

    if dev_in.beehive_id is not None:
        hive = db.query(Beehive).filter(Beehive.id == dev_in.beehive_id, Beehive.apiary_id == apiary.id).first()
        if not hive:
            raise HTTPException(status_code=404, detail="Selected beehive does not belong to this apiary.")

    generated_api_key = f"esp32_{secrets.token_hex(12)}"
    device = IoTDevice(
        device_serial=serial_clean,
        device_name=dev_in.device_name.strip(),
        apiary_id=apiary.id,
        beehive_id=dev_in.beehive_id,
        api_key=generated_api_key,
        firmware_version=dev_in.firmware_version.strip(),
        is_active=True,
    )
    db.add(device)
    db.add(AuditLog(
        user_id=current_user.id,
        user_name=current_user.full_name,
        user_role=current_user.role,
        action="IOT_DEVICE_REGISTERED",
        entity_type="IoTDevice",
        entity_id=serial_clean,
        details=f"Registered ESP32 device {serial_clean} for apiary {apiary.name}",
    ))
    db.commit()
    db.refresh(device)

    return {
        "success": True,
        "id": device.id,
        "device_serial": device.device_serial,
        "device_name": device.device_name,
        "api_key": generated_api_key,
        "message": "ESP32 node registered. Store the issued API key securely in device firmware.",
    }

@router.get("/devices/{device_id}/telemetry")
def get_telemetry_history(device_id: int, limit: int = 50, db: Session = Depends(get_db)):
    """
    Fetch historical sensor telemetry series for Recharts data visualization.
    """
    device = db.query(IoTDevice).filter(IoTDevice.id == device_id).first()
    if not device:
        raise HTTPException(status_code=404, detail="IoT device not found")

    readings = db.query(SensorReading).filter(
        SensorReading.device_id == device_id
    ).order_by(SensorReading.timestamp.asc()).all()

    formatted = []
    has_real_hardware = False
    for r in readings:
        is_sim = True if getattr(r, "is_simulated", True) is not False else False
        if not is_sim:
            has_real_hardware = True
        formatted.append({
            "timestamp": r.timestamp.strftime("%H:%M") if r.timestamp else "",
            "full_timestamp": r.timestamp.isoformat() if r.timestamp else "",
            "temperature_c": r.temperature_c,
            "humidity_percent": r.humidity_percent,
            "weight_kg": r.weight_kg,
            "battery_percent": r.battery_percent,
            "alert_flags": r.alert_flags,
            "is_simulated": is_sim
        })

    latest_r = readings[-1] if readings else None
    return {
        "device_serial": device.device_serial,
        "device_name": device.device_name,
        "hive_code": device.beehive.hive_code if device.beehive else "N/A",
        "apiary_name": device.apiary.name if device.apiary else "N/A",
        "is_hardware_connected": has_real_hardware,
        "is_simulated": not has_real_hardware,
        "hive_status": _compute_hive_status(latest_r),
        "last_updated": latest_r.timestamp.isoformat() if (latest_r and latest_r.timestamp) else None,
        "readings": formatted[-limit:]
    }

@router.post("/telemetry")
def ingest_esp32_telemetry(
    data: SensorTelemetryIn,
    db: Session = Depends(get_db)
):
    """
    Secure REST endpoint for physical ESP32 microcontrollers to push telemetry.
    Protected by per-device API key.
    """
    device = db.query(IoTDevice).filter(IoTDevice.device_serial == data.device_serial).first()
    if not device:
        raise HTTPException(status_code=404, detail="Unregistered ESP32 serial number")

    if device.api_key != data.api_key:
        raise HTTPException(status_code=401, detail="Unauthorized IoT device token")

    # Determine alert conditions
    alerts = []
    if data.temperature_c > 37.0:
        alerts.append("TEMP_HIGH_RISK")
    elif data.temperature_c < 32.0:
        alerts.append("TEMP_CHILL_RISK")
    
    if data.humidity_percent > 75.0:
        alerts.append("HUMIDITY_HIGH")
    elif data.humidity_percent < 40.0:
        alerts.append("HUMIDITY_LOW")

    alert_status = ",".join(alerts) if alerts else "NORMAL"

    new_reading = SensorReading(
        device_id=device.id,
        beehive_id=device.beehive_id,
        timestamp=datetime.datetime.utcnow(),
        temperature_c=data.temperature_c,
        humidity_percent=data.humidity_percent,
        weight_kg=data.weight_kg,
        battery_percent=data.battery_percent or device.battery_level_percent,
        acoustic_frequency_hz=data.acoustic_frequency_hz or 240.0,
        alert_flags=alert_status,
        is_simulated=False,
    )
    db.add(new_reading)

    device.battery_level_percent = data.battery_percent or device.battery_level_percent
    device.last_seen = datetime.datetime.utcnow()

    if alerts and device.apiary and device.apiary.beekeeper_id:
        db.add(Notification(
            user_id=device.apiary.beekeeper_id,
            title=f"Hive Sensor Alert: {device.device_serial}",
            message=f"Abnormal reading on {device.device_name}: {alert_status} (Temp {data.temperature_c}°C, Humidity {data.humidity_percent}%).",
            type="alert",
            link="iot",
        ))

    db.commit()

    return {
        "status": "ACCEPTED",
        "device": device.device_serial,
        "alert_status": alert_status,
        "server_time": datetime.datetime.utcnow().isoformat()
    }

@router.post("/simulate-fluctuation")
def simulate_sensor_pulse(device_id: int, db: Session = Depends(get_db)):
    """
    Academic demo helper: injects a realistic sensor reading to demonstrate
    live dashboard updates without needing a physical ESP32 powered on.
    Clearly marked as simulated telemetry.
    """
    device = db.query(IoTDevice).filter(IoTDevice.id == device_id).first()
    if not device:
        raise HTTPException(status_code=404, detail="Device not found")

    latest = db.query(SensorReading).filter(SensorReading.device_id == device_id).order_by(SensorReading.timestamp.desc()).first()
    base_temp = latest.temperature_c if latest else 34.8
    base_hum = latest.humidity_percent if latest else 58.0
    base_wt = latest.weight_kg if latest else 45.2

    # Natural micro-fluctuation
    new_temp = round(base_temp + random.uniform(-0.3, 0.4), 1)
    new_hum = round(max(40.0, min(80.0, base_hum + random.uniform(-1.0, 1.2))), 1)
    new_wt = round(base_wt + random.uniform(0.01, 0.05), 2) # gradual nectar inflow

    reading = SensorReading(
        device_id=device.id,
        beehive_id=device.beehive_id,
        timestamp=datetime.datetime.utcnow(),
        temperature_c=new_temp,
        humidity_percent=new_hum,
        weight_kg=new_wt,
        battery_percent=device.battery_level_percent,
        acoustic_frequency_hz=round(240.0 + random.uniform(-5.0, 5.0), 1),
        alert_flags="NORMAL",
        is_simulated=True,
    )
    db.add(reading)
    device.last_seen = datetime.datetime.utcnow()
    db.commit()

    return {
        "is_simulated": True,
        "mode": "DEMO_SIMULATION",
        "temperature_c": new_temp,
        "humidity_percent": new_hum,
        "weight_kg": new_wt,
        "timestamp": datetime.datetime.utcnow().isoformat()
    }
