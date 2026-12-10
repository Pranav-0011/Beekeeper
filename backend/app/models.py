import datetime
from sqlalchemy import Column, Integer, String, Float, Boolean, DateTime, ForeignKey, Text, Enum
from sqlalchemy.orm import relationship
from app.database import Base

class UserRole(str):
    ADMIN = "admin"
    BEEKEEPER = "beekeeper"
    GUEST = "guest"
    PROCESSOR = "processor"
    DISTRIBUTOR = "distributor"
    CUSTOMER = "customer"

class BatchStage(str):
    HARVESTED = "Harvested"
    PROCESSING = "Processing"
    QUALITY_TESTING = "Quality Testing"
    APPROVED = "Approved"
    PACKAGED = "Packaged"
    DISTRIBUTED = "Distributed"
    DELIVERED = "Delivered"

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    firebase_uid = Column(String(128), unique=True, index=True, nullable=True)
    email = Column(String(255), unique=True, index=True, nullable=False)
    hashed_password = Column(String(255), nullable=False)
    full_name = Column(String(255), nullable=False)
    role = Column(String(50), default=UserRole.GUEST, nullable=False)
    phone = Column(String(50), nullable=True)
    village_city = Column(String(150), nullable=True)
    state = Column(String(150), nullable=True)
    organization = Column(String(255), nullable=True)
    avatar_url = Column(String(500), nullable=True)
    wallet_address = Column(String(100), nullable=True)
    bio = Column(Text, nullable=True)
    is_active = Column(Boolean, default=True)
    is_approved = Column(Boolean, default=True) # for beekeepers & business entities
    is_verified = Column(Boolean, default=True)
    email_verification_token_hash = Column(String(255), nullable=True)
    email_verification_expires_at = Column(DateTime, nullable=True)
    verified_at = Column(DateTime, nullable=True)
    oauth_provider = Column(String(50), nullable=True)
    oauth_subject_id = Column(String(255), nullable=True)
    reset_code_hash = Column(String(255), nullable=True)
    reset_code_expires_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    # Relationships
    beekeeper_profile = relationship("BeekeeperProfile", back_populates="user", uselist=False)
    apiaries = relationship("Apiary", back_populates="beekeeper")
    batches = relationship("HoneyBatch", back_populates="beekeeper", foreign_keys="HoneyBatch.beekeeper_id")
    assigned_processing_batches = relationship("HoneyBatch", back_populates="assigned_processor", foreign_keys="HoneyBatch.assigned_processor_id")
    assigned_distribution_batches = relationship("HoneyBatch", back_populates="assigned_distributor", foreign_keys="HoneyBatch.assigned_distributor_id")
    notifications = relationship("Notification", back_populates="user", cascade="all, delete-orphan")
    audit_logs = relationship("AuditLog", back_populates="user")

class BeekeeperProfile(Base):
    __tablename__ = "beekeeper_profiles"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), unique=True, nullable=False)
    farm_name = Column(String(255), nullable=False)
    license_number = Column(String(100), unique=True, nullable=True)
    address = Column(String(500), nullable=True)
    bio = Column(Text, nullable=True)
    certification_status = Column(String(100), default="Certified Organic Apiculture")
    experience_years = Column(Integer, default=5)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    user = relationship("User", back_populates="beekeeper_profile")

class Apiary(Base):
    __tablename__ = "apiaries"

    id = Column(Integer, primary_key=True, index=True)
    apiary_code = Column(String(50), unique=True, index=True, nullable=False) # e.g. API-2026-VALLEY
    name = Column(String(255), nullable=False)
    beekeeper_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    location_name = Column(String(255), nullable=False) # e.g. "Wildflower Valley, Black Forest Reserve"
    address = Column(String(300), nullable=True)
    village_city = Column(String(150), nullable=True)
    state = Column(String(150), nullable=True)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    altitude_m = Column(Float, default=450.0)
    apiary_type = Column(String(80), default="Stationary") # Stationary, Migratory, Rooftop, Forest Reserve
    flora_type = Column(String(255), default="Wild Acacia, Heather & Mountain Flora")
    bee_species = Column(String(255), default="Apis mellifera carnica (Carniolan)")
    hive_count = Column(Integer, default=0)
    established_date = Column(String(50), default="2021-04-15")
    photo_url = Column(String(500), nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    beekeeper = relationship("User", back_populates="apiaries")
    hives = relationship("Beehive", back_populates="apiary", cascade="all, delete-orphan")
    batches = relationship("HoneyBatch", back_populates="apiary")
    iot_devices = relationship("IoTDevice", back_populates="apiary")

class Beehive(Base):
    __tablename__ = "beehives"

    id = Column(Integer, primary_key=True, index=True)
    hive_code = Column(String(50), unique=True, index=True, nullable=False) # e.g. "HIVE-A1"
    hive_name = Column(String(150), nullable=True)
    apiary_id = Column(Integer, ForeignKey("apiaries.id"), nullable=False)
    hive_type = Column(String(100), default="Langstroth 10-Frame") # Langstroth, Top-Bar, Warre, Flow Hive
    installation_date = Column(String(50), nullable=True)
    queen_status = Column(String(100), default="Marked Yellow - Vigorous (Laying)")
    queen_age_months = Column(Integer, default=8)
    colony_strength = Column(String(50), default="Strong (9 frames)") # Strong, Moderate, Weak
    health_status = Column(String(50), default="Healthy - Zero Varroa") # Healthy, Under Observation, Treated
    location = Column(String(200), nullable=True)
    notes = Column(Text, nullable=True)
    image_url = Column(String(500), nullable=True)
    last_inspection_date = Column(String(50), nullable=True)
    expected_harvest_date = Column(String(50), nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    apiary = relationship("Apiary", back_populates="hives")
    inspections = relationship("HiveInspection", back_populates="beehive", cascade="all, delete-orphan")
    iot_devices = relationship("IoTDevice", back_populates="beehive")

class HiveInspection(Base):
    __tablename__ = "hive_inspections"

    id = Column(Integer, primary_key=True, index=True)
    beehive_id = Column(Integer, ForeignKey("beehives.id"), nullable=False)
    inspection_date = Column(String(50), nullable=False)
    inspector_name = Column(String(255), nullable=False)
    queen_seen = Column(Boolean, default=True)
    eggs_larvae_present = Column(Boolean, default=True)
    brood_pattern = Column(String(100), default="Solid & Compact") # Solid, Spotty, Failing
    honey_stores_kg = Column(Float, default=14.5)
    pollen_stores_level = Column(String(50), default="Abundant")
    pests_diseases = Column(String(255), default="None observed")
    temper = Column(String(50), default="Calm") # Calm, Nervous, Defensive
    actions_taken = Column(Text, nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    beehive = relationship("Beehive", back_populates="inspections")

class HoneyBatch(Base):
    __tablename__ = "honey_batches"

    id = Column(Integer, primary_key=True, index=True)
    batch_id = Column(String(100), unique=True, index=True, nullable=False) # e.g. "HNY-2026-0001"
    product_name = Column(String(255), nullable=False) # e.g. "Pure Artisan Mountain Acacia Honey"
    beekeeper_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    assigned_processor_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    assigned_distributor_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    apiary_id = Column(Integer, ForeignKey("apiaries.id"), nullable=False)
    honey_variety = Column(String(100), nullable=False) # Acacia, Wildflower, Heather, Lavender, Linden, Forest
    harvest_date = Column(String(50), nullable=False)
    harvest_quantity_kg = Column(Float, nullable=False)
    unit_of_measurement = Column(String(20), default="kg", nullable=False)
    current_stage = Column(String(50), default=BatchStage.HARVESTED, nullable=False)
    
    # Blockchain cryptographic verification fields
    record_hash = Column(String(64), nullable=False) # SHA-256 hash of batch manifest
    blockchain_tx_hash = Column(String(100), nullable=True) # 0x... Ethereum Sepolia transaction hash
    block_number = Column(Integer, nullable=True)
    smart_contract_address = Column(String(100), nullable=True)
    wallet_address = Column(String(100), nullable=True)
    blockchain_status = Column(String(50), default="Not Registered") # Not Registered, Pending, Confirmed, Failed
    blockchain_network = Column(String(100), nullable=True)
    blockchain_registered_at = Column(DateTime, nullable=True)
    blockchain_error = Column(Text, nullable=True)
    is_blockchain_registered = Column(Boolean, default=False)
    is_approved_by_admin = Column(Boolean, default=False)
    is_quality_certified = Column(Boolean, default=False)
    is_public = Column(Boolean, default=False) # Controlled by Beekeeper or Admin for Public Honey Catalog
    qr_code_url = Column(String(500), nullable=True)
    product_image_url = Column(String(500), nullable=True)
    notes = Column(Text, nullable=True)

    # Extended 4-Section Add Honey Batch Fields
    harvest_location = Column(String(255), nullable=True)
    gps_coordinates = Column(String(120), nullable=True)
    flower_source = Column(String(255), nullable=True)
    honey_colour = Column(String(100), nullable=True)
    processing_date = Column(String(50), nullable=True)
    storage_info = Column(String(255), nullable=True)
    description = Column(Text, nullable=True)
    harvest_images_json = Column(Text, nullable=True)
    lab_certificate_url = Column(String(500), nullable=True)
    hive_id_code = Column(String(100), nullable=True)
    collection_method = Column(String(150), nullable=True)
    beekeeper_observations = Column(Text, nullable=True)
    created_by_user_id = Column(Integer, nullable=True)
    created_by_name = Column(String(255), nullable=True)

    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    beekeeper = relationship("User", back_populates="batches", foreign_keys=[beekeeper_id])
    assigned_processor = relationship("User", back_populates="assigned_processing_batches", foreign_keys=[assigned_processor_id])
    assigned_distributor = relationship("User", back_populates="assigned_distribution_batches", foreign_keys=[assigned_distributor_id])
    apiary = relationship("Apiary", back_populates="batches")
    processing_record = relationship("ProcessingRecord", back_populates="batch", uselist=False, cascade="all, delete-orphan")
    quality_reports = relationship("QualityReport", back_populates="batch", order_by="desc(QualityReport.created_at)", cascade="all, delete-orphan")
    packaging_record = relationship("PackagingRecord", back_populates="batch", uselist=False, cascade="all, delete-orphan")
    distribution_records = relationship("DistributionRecord", back_populates="batch", order_by="desc(DistributionRecord.created_at)", cascade="all, delete-orphan")
    events = relationship("SupplyChainEvent", back_populates="batch", order_by="SupplyChainEvent.timestamp", cascade="all, delete-orphan")
    blockchain_transactions = relationship("BlockchainTransaction", back_populates="batch", order_by="desc(BlockchainTransaction.created_at)", cascade="all, delete-orphan")
    qr_code_record = relationship("QRCode", back_populates="batch", uselist=False, cascade="all, delete-orphan")

class ProcessingRecord(Base):
    __tablename__ = "processing_records"

    id = Column(Integer, primary_key=True, index=True)
    batch_id = Column(Integer, ForeignKey("honey_batches.id"), unique=True, nullable=False)
    processor_name = Column(String(255), nullable=False)
    processing_date = Column(String(50), nullable=False)
    filtration_method = Column(String(255), default="Cold Micro-Filtration (150 microns, Unheated)")
    purification_details = Column(Text, default="Settling tank purification under 32°C. No pasteurization to preserve live active enzymes and pollen count.")
    temperature_c = Column(Float, default=32.0)
    
    # Quality laboratory testing fields
    moisture_percent = Column(Float, default=17.2) # Standard max 20%
    fructose_glucose_ratio = Column(Float, default=1.35) # High ratio resists crystallization
    acidity_meq_kg = Column(Float, default=19.4) # Standard max 50 meq/kg
    hmf_value_mg_kg = Column(Float, default=4.8) # Hydroxymethylfurfural (Fresh raw honey < 10 mg/kg, max limit 40 mg/kg)
    diastase_activity_dn = Column(Float, default=24.5) # Enzyme activity indicator (> 8 Schade units)
    lab_name = Column(String(255), default="Eurofins Agroscience Bio-Purity Laboratories")
    testing_date = Column(String(50), default="2026-05-18")
    certificate_number = Column(String(100), default="CERT-ISO-17025-HN-99214")
    lab_report_hash = Column(String(64), nullable=True) # SHA-256 hash of lab document
    lab_report_url = Column(String(500), nullable=True)
    is_independently_verified = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    batch = relationship("HoneyBatch", back_populates="processing_record")

class PackagingRecord(Base):
    __tablename__ = "packaging_records"

    id = Column(Integer, primary_key=True, index=True)
    batch_id = Column(Integer, ForeignKey("honey_batches.id"), unique=True, nullable=False)
    packaging_date = Column(String(50), nullable=False)
    bottle_count = Column(Integer, nullable=False) # e.g. 500
    bottle_size_g = Column(Integer, nullable=False) # e.g. 500g
    packaging_type = Column(String(100), default="Amber Glass Hexagonal Jar with Tamper-Evident Seal")
    best_before_date = Column(String(50), default="2029-05-20")
    barcode_gtin = Column(String(100), default="8901234567890")
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    batch = relationship("HoneyBatch", back_populates="packaging_record")

class SupplyChainEvent(Base):
    __tablename__ = "supply_chain_events"

    id = Column(Integer, primary_key=True, index=True)
    batch_id = Column(Integer, ForeignKey("honey_batches.id"), nullable=False)
    stage = Column(String(50), nullable=False)
    event_title = Column(String(255), nullable=False)
    description = Column(Text, nullable=False)
    actor_name = Column(String(255), nullable=False)
    actor_role = Column(String(100), nullable=False) # Beekeeper, Processor, Lab Inspector, Admin, Distributor, Retailer
    location = Column(String(255), nullable=False)
    timestamp = Column(DateTime, default=datetime.datetime.utcnow)
    document_hash = Column(String(64), nullable=True) # SHA-256
    blockchain_tx_hash = Column(String(100), nullable=True)
    block_number = Column(Integer, nullable=True)

    batch = relationship("HoneyBatch", back_populates="events")

class IoTDevice(Base):
    __tablename__ = "iot_devices"

    id = Column(Integer, primary_key=True, index=True)
    device_serial = Column(String(100), unique=True, index=True, nullable=False) # e.g. "ESP32-HIVE-001"
    device_name = Column(String(255), nullable=False)
    apiary_id = Column(Integer, ForeignKey("apiaries.id"), nullable=False)
    beehive_id = Column(Integer, ForeignKey("beehives.id"), nullable=True)
    api_key = Column(String(100), nullable=False) # Device authentication key
    firmware_version = Column(String(50), default="v2.4.1-honeychain")
    is_active = Column(Boolean, default=True)
    battery_level_percent = Column(Float, default=94.0)
    wifi_signal_rssi = Column(Integer, default=-58)
    last_seen = Column(DateTime, default=datetime.datetime.utcnow)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    apiary = relationship("Apiary", back_populates="iot_devices")
    beehive = relationship("Beehive", back_populates="iot_devices")
    readings = relationship("SensorReading", back_populates="device", order_by="desc(SensorReading.timestamp)", cascade="all, delete-orphan")

class SensorReading(Base):
    __tablename__ = "sensor_readings"

    id = Column(Integer, primary_key=True, index=True)
    device_id = Column(Integer, ForeignKey("iot_devices.id"), nullable=False)
    beehive_id = Column(Integer, ForeignKey("beehives.id"), nullable=True)
    timestamp = Column(DateTime, default=datetime.datetime.utcnow, index=True)
    temperature_c = Column(Float, nullable=False) # Ideal brood nest 34.5°C - 35.5°C
    humidity_percent = Column(Float, nullable=False) # Ideal 50% - 65%
    weight_kg = Column(Float, nullable=False) # Continuous hive scale
    battery_percent = Column(Float, default=92.0)
    acoustic_frequency_hz = Column(Float, default=245.0) # Queen piping & swarming pre-warning
    alert_flags = Column(String(255), default="NORMAL") # NORMAL, TEMP_HIGH, TEMP_LOW, SWARMING_RISK, WEIGHT_DROP
    is_simulated = Column(Boolean, default=True) # True for demo/simulated readings, False for real physical ESP32 hardware

    device = relationship("IoTDevice", back_populates="readings")

class Notification(Base):
    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    title = Column(String(255), nullable=False)
    message = Column(Text, nullable=False)
    type = Column(String(50), default="info") # info, success, warning, blockchain, alert
    link = Column(String(255), nullable=True)
    is_read = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    user = relationship("User", back_populates="notifications")

class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    user_name = Column(String(255), nullable=True)
    user_role = Column(String(50), nullable=True)
    action = Column(String(100), nullable=False) # e.g. "BATCH_REGISTERED", "STAGE_UPDATED", "QUALITY_APPROVED"
    entity_type = Column(String(50), nullable=False) # "HoneyBatch", "Beehive", "User"
    entity_id = Column(String(100), nullable=False)
    details = Column(Text, nullable=True)
    ip_address = Column(String(50), default="127.0.0.1")
    timestamp = Column(DateTime, default=datetime.datetime.utcnow)

    user = relationship("User", back_populates="audit_logs")

class FavoriteBatch(Base):
    __tablename__ = "favorite_batches"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    batch_id = Column(String(100), nullable=False)
    notes = Column(String(255), nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

class SuspiciousReport(Base):
    __tablename__ = "suspicious_reports"

    id = Column(Integer, primary_key=True, index=True)
    batch_id = Column(String(100), nullable=False)
    reporter_name = Column(String(255), nullable=False)
    reporter_email = Column(String(255), nullable=False)
    reason = Column(String(255), nullable=False) # Tampered packaging, QR mismatch, taste issue, false label
    details = Column(Text, nullable=False)
    status = Column(String(50), default="Under Review") # Under Review, Resolved, Dismissed
    created_at = Column(DateTime, default=datetime.datetime.utcnow)


class QualityReportStatus(str):
    SUBMITTED = "Submitted"
    UNDER_REVIEW = "Under Review"
    VERIFIED = "Verified"
    REJECTED = "Rejected"


class QualityReport(Base):
    __tablename__ = "quality_reports"

    id = Column(Integer, primary_key=True, index=True)
    batch_id = Column(Integer, ForeignKey("honey_batches.id"), nullable=False, index=True)
    submitted_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    moisture_percent = Column(Float, nullable=False)
    sugar_ratio = Column(Float, nullable=False)
    acidity_meq_kg = Column(Float, nullable=False)
    hmf_value_mg_kg = Column(Float, nullable=False)
    diastase_activity_dn = Column(Float, default=20.0)
    lab_name = Column(String(255), nullable=False)
    testing_date = Column(String(50), nullable=False)
    certificate_number = Column(String(100), nullable=False)
    report_file_url = Column(String(500), nullable=True)
    report_hash = Column(String(64), nullable=True)
    review_status = Column(String(50), default=QualityReportStatus.SUBMITTED, nullable=False, index=True)
    reviewed_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    reviewed_at = Column(DateTime, nullable=True)
    review_notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    batch = relationship("HoneyBatch", back_populates="quality_reports")
    submitted_by = relationship("User", foreign_keys=[submitted_by_id])
    reviewed_by = relationship("User", foreign_keys=[reviewed_by_id])


class BlockchainTransaction(Base):
    __tablename__ = "blockchain_transactions"

    id = Column(Integer, primary_key=True, index=True)
    batch_id = Column(Integer, ForeignKey("honey_batches.id"), nullable=False, index=True)
    action_type = Column(String(50), nullable=False) # registerBatch, addBatchEvent
    tx_hash = Column(String(100), nullable=True, index=True)
    block_number = Column(Integer, nullable=True)
    network = Column(String(100), nullable=True)
    contract_address = Column(String(100), nullable=True)
    signer_address = Column(String(100), nullable=True)
    status = Column(String(50), default="Pending", nullable=False) # Pending, Confirmed, Failed
    error_code = Column(String(100), nullable=True)
    error_message = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    confirmed_at = Column(DateTime, nullable=True)

    batch = relationship("HoneyBatch", back_populates="blockchain_transactions")


class QRCode(Base):
    __tablename__ = "qr_codes"

    id = Column(Integer, primary_key=True, index=True)
    batch_id = Column(Integer, ForeignKey("honey_batches.id"), unique=True, nullable=False, index=True)
    verify_url = Column(String(500), nullable=False)
    image_path = Column(String(500), nullable=False)
    scan_count = Column(Integer, default=0, nullable=False)
    last_scanned_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    batch = relationship("HoneyBatch", back_populates="qr_code_record")


class DistributionRecord(Base):
    __tablename__ = "distribution_records"

    id = Column(Integer, primary_key=True, index=True)
    batch_id = Column(Integer, ForeignKey("honey_batches.id"), nullable=False, index=True)
    distributor_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    action_type = Column(String(50), nullable=False) # Received, Dispatched, Delivered
    warehouse_name = Column(String(255), nullable=True)
    warehouse_location = Column(String(255), nullable=True)
    carrier_name = Column(String(255), nullable=True)
    vehicle_id = Column(String(120), nullable=True)
    from_location = Column(String(255), nullable=True)
    to_location = Column(String(255), nullable=True)
    custodian_name = Column(String(255), nullable=True)
    custodian_role = Column(String(100), nullable=True)
    delivery_document_url = Column(String(500), nullable=True)
    notes = Column(Text, nullable=True)
    blockchain_tx_hash = Column(String(100), nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    batch = relationship("HoneyBatch", back_populates="distribution_records")
    distributor = relationship("User", foreign_keys=[distributor_id])


class HiveTreatment(Base):
    __tablename__ = "hive_treatments"

    id = Column(Integer, primary_key=True, index=True)
    beehive_id = Column(Integer, ForeignKey("beehives.id"), nullable=False, index=True)
    beekeeper_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    record_type = Column(String(50), default="Treatment", nullable=False)  # Treatment | Feeding
    product_name = Column(String(200), nullable=False)
    dosage = Column(String(120), nullable=True)
    applied_date = Column(String(50), nullable=False)
    next_due_date = Column(String(50), nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    beehive = relationship("Beehive")
    beekeeper = relationship("User")


class ApiaryTask(Base):
    __tablename__ = "apiary_tasks"

    id = Column(Integer, primary_key=True, index=True)
    beekeeper_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    apiary_id = Column(Integer, ForeignKey("apiaries.id"), nullable=True)
    beehive_id = Column(Integer, ForeignKey("beehives.id"), nullable=True)
    title = Column(String(255), nullable=False)
    category = Column(String(80), default="Inspection", nullable=False)
    due_date = Column(String(50), nullable=False)
    priority = Column(String(30), default="Medium", nullable=False)  # Low | Medium | High
    is_completed = Column(Boolean, default=False, nullable=False)
    completed_at = Column(DateTime, nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    beekeeper = relationship("User")
    apiary = relationship("Apiary")
    beehive = relationship("Beehive")


class ApiaryFinance(Base):
    __tablename__ = "apiary_finances"

    id = Column(Integer, primary_key=True, index=True)
    beekeeper_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    apiary_id = Column(Integer, ForeignKey("apiaries.id"), nullable=True)
    entry_type = Column(String(30), nullable=False)  # Income | Expense
    category = Column(String(100), nullable=False)
    description = Column(String(255), nullable=False)
    amount = Column(Float, nullable=False)
    entry_date = Column(String(50), nullable=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    beekeeper = relationship("User")
    apiary = relationship("Apiary")
