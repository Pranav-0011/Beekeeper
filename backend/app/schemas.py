from pydantic import BaseModel, Field
from typing import Optional, List, Any
import datetime

# --- Auth Schemas ---
class UserLogin(BaseModel):
    email: str
    password: str

class ForgotPasswordRequest(BaseModel):
    email: str

class ResetPasswordRequest(BaseModel):
    email: str
    reset_code: str
    new_password: str


class VerifyEmailRequest(BaseModel):
    email: str
    code: str


class ResendVerificationRequest(BaseModel):
    email: str


class GoogleAuthRequest(BaseModel):
    id_token: str
    role: str = "customer"


class FirebaseAuthLoginRequest(BaseModel):
    id_token: str
    role: str = "customer"
    full_name: Optional[str] = None
    phone: Optional[str] = None
    village_city: Optional[str] = None
    state: Optional[str] = None
    farm_name: Optional[str] = None
    organization: Optional[str] = None

class UserRegister(BaseModel):
    email: str
    password: str
    confirm_password: Optional[str] = None
    full_name: str
    role: str = "guest" # beekeeper or guest (admin cannot be self-registered)
    phone: Optional[str] = None
    village_city: Optional[str] = None
    state: Optional[str] = None
    organization: Optional[str] = None
    farm_name: Optional[str] = None
    bio: Optional[str] = None

class UserProfileUpdate(BaseModel):
    full_name: Optional[str] = None
    phone: Optional[str] = None
    village_city: Optional[str] = None
    state: Optional[str] = None
    organization: Optional[str] = None
    avatar_url: Optional[str] = None
    wallet_address: Optional[str] = None
    farm_name: Optional[str] = None
    license_number: Optional[str] = None
    experience_years: Optional[int] = None
    bio: Optional[str] = None

class UserAvatarUpload(BaseModel):
    filename: str
    content_base64: str

class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    firebase_uid: Optional[str] = None
    firebase_id_token: Optional[str] = None
    firebase_custom_token: Optional[str] = None
    auth_provider: Optional[str] = "firebase"
    user: dict

class UserOut(BaseModel):
    id: int
    email: str
    full_name: str
    role: str
    phone: Optional[str] = None
    village_city: Optional[str] = None
    state: Optional[str] = None
    organization: Optional[str] = None
    avatar_url: Optional[str] = None
    wallet_address: Optional[str] = None
    bio: Optional[str] = None
    is_active: bool
    is_approved: bool
    is_verified: bool
    created_at: datetime.datetime

    class Config:
        from_attributes = True

# --- Apiary & Hive Schemas ---
class ApiaryCreate(BaseModel):
    name: str
    location_name: str
    address: Optional[str] = None
    village_city: Optional[str] = None
    state: Optional[str] = None
    latitude: float
    longitude: float
    altitude_m: Optional[float] = 450.0
    apiary_type: Optional[str] = "Stationary"
    flora_type: Optional[str] = "Wild Flora"
    bee_species: Optional[str] = "Apis mellifera carnica"
    established_date: Optional[str] = "2022-03-01"
    photo_url: Optional[str] = None
    notes: Optional[str] = None


class ApiaryUpdate(BaseModel):
    name: Optional[str] = None
    location_name: Optional[str] = None
    address: Optional[str] = None
    village_city: Optional[str] = None
    state: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    altitude_m: Optional[float] = None
    apiary_type: Optional[str] = None
    flora_type: Optional[str] = None
    bee_species: Optional[str] = None
    established_date: Optional[str] = None
    photo_url: Optional[str] = None
    notes: Optional[str] = None


class BeehiveCreate(BaseModel):
    hive_code: Optional[str] = None
    hive_name: Optional[str] = None
    apiary_id: int
    hive_type: str = "Langstroth 10-Frame"
    installation_date: Optional[str] = None
    queen_status: str = "Marked - Vigorous"
    queen_age_months: int = 6
    colony_strength: str = "Strong"
    health_status: str = "Healthy"
    location: Optional[str] = None
    notes: Optional[str] = None
    image_url: Optional[str] = None
    last_inspection_date: Optional[str] = None
    expected_harvest_date: Optional[str] = None


class BeehiveUpdate(BaseModel):
    hive_code: Optional[str] = None
    hive_name: Optional[str] = None
    apiary_id: Optional[int] = None
    hive_type: Optional[str] = None
    installation_date: Optional[str] = None
    queen_status: Optional[str] = None
    queen_age_months: Optional[int] = None
    colony_strength: Optional[str] = None
    health_status: Optional[str] = None
    location: Optional[str] = None
    notes: Optional[str] = None
    image_url: Optional[str] = None
    last_inspection_date: Optional[str] = None
    expected_harvest_date: Optional[str] = None

class InspectionCreate(BaseModel):
    beehive_id: int
    inspection_date: str
    inspector_name: str
    queen_seen: bool = True
    eggs_larvae_present: bool = True
    brood_pattern: str = "Solid & Compact"
    honey_stores_kg: float = 12.0
    pollen_stores_level: str = "Abundant"
    pests_diseases: str = "None observed"
    temper: str = "Calm"
    actions_taken: Optional[str] = None
    notes: Optional[str] = None

# --- Honey Batch Schemas ---
class BatchFileUpload(BaseModel):
    filename: str
    content_base64: str
    category: str = "product" # product, harvest, certificate

class BatchCreate(BaseModel):
    batch_id: Optional[str] = None
    product_name: str
    apiary_id: Optional[int] = None
    honey_variety: str
    harvest_date: str
    harvest_location: Optional[str] = None
    gps_coordinates: Optional[str] = None
    flower_source: Optional[str] = None
    harvest_quantity_kg: float
    honey_colour: Optional[str] = None
    processing_date: Optional[str] = None
    storage_info: Optional[str] = None
    description: Optional[str] = None
    product_image_url: Optional[str] = None
    harvest_images: Optional[List[str]] = None
    lab_certificate_url: Optional[str] = None
    hive_id_code: Optional[str] = None
    notes: Optional[str] = None
    collection_method: Optional[str] = None
    beekeeper_observations: Optional[str] = None
    register_on_blockchain: bool = False
    is_public: bool = False

class BatchUpdate(BaseModel):
    product_name: Optional[str] = None
    apiary_id: Optional[int] = None
    honey_variety: Optional[str] = None
    harvest_date: Optional[str] = None
    harvest_location: Optional[str] = None
    gps_coordinates: Optional[str] = None
    flower_source: Optional[str] = None
    harvest_quantity_kg: Optional[float] = None
    honey_colour: Optional[str] = None
    processing_date: Optional[str] = None
    storage_info: Optional[str] = None
    description: Optional[str] = None
    product_image_url: Optional[str] = None
    harvest_images: Optional[List[str]] = None
    lab_certificate_url: Optional[str] = None
    hive_id_code: Optional[str] = None
    notes: Optional[str] = None
    collection_method: Optional[str] = None
    beekeeper_observations: Optional[str] = None
    is_public: Optional[bool] = None

class BatchVisibilityUpdate(BaseModel):
    is_public: bool

class BatchStageUpdate(BaseModel):
    stage: str
    event_title: str
    description: str
    actor_name: str
    actor_role: str
    location: str

class BatchBlockchainRegisterIn(BaseModel):
    beekeeper_wallet: Optional[str] = None


class BatchAssignIn(BaseModel):
    processor_id: Optional[int] = None
    distributor_id: Optional[int] = None


class QualityReportReviewIn(BaseModel):
    status: str # Under Review, Verified, Rejected
    notes: Optional[str] = None

class BatchEventCreateIn(BaseModel):
    event_type: str # Harvested, Processed, Quality Tested, Packaged, Dispatched
    description: str
    actor_name: Optional[str] = None
    location: str

class ProcessingRecordCreate(BaseModel):
    processor_name: str
    processing_date: str
    filtration_method: str = "Cold Micro-Filtration (150 microns)"
    purification_details: str = "Low-temperature settling tank, zero heat treatment."
    temperature_c: float = 32.0
    moisture_percent: float = 17.0
    fructose_glucose_ratio: float = 1.35
    acidity_meq_kg: float = 19.5
    hmf_value_mg_kg: float = 4.5
    diastase_activity_dn: float = 24.0
    lab_name: str = "Eurofins Agroscience Bio-Purity Laboratories"
    testing_date: str
    certificate_number: str
    lab_report_url: Optional[str] = None

class PackagingRecordCreate(BaseModel):
    packaging_date: str
    bottle_count: int
    bottle_size_g: int
    packaging_type: str = "Amber Glass Hexagonal Jar"
    best_before_date: str
    barcode_gtin: Optional[str] = "8901234567890"

class CustodyTransferCreate(BaseModel):
    to_actor_name: str
    to_actor_role: str
    carrier_name: str
    vehicle_id: str
    from_location: str
    to_location: str
    warehouse_name: Optional[str] = None
    warehouse_location: Optional[str] = None
    delivery_document_url: Optional[str] = None
    notes: Optional[str] = None


class WarehouseReceiveIn(BaseModel):
    warehouse_name: str
    warehouse_location: str
    notes: Optional[str] = None


class DeliveryConfirmIn(BaseModel):
    location: str
    recipient_name: str
    warehouse_name: Optional[str] = None
    delivery_document_url: Optional[str] = None
    notes: Optional[str] = None


# --- IoT Schemas ---
class IoTDeviceCreateIn(BaseModel):
    device_serial: str
    device_name: str
    apiary_id: int
    beehive_id: Optional[int] = None
    firmware_version: str = "v2.4.1-honeychain"


class SensorTelemetryIn(BaseModel):
    api_key: str
    device_serial: str
    temperature_c: float
    humidity_percent: float
    weight_kg: float
    battery_percent: Optional[float] = 95.0
    acoustic_frequency_hz: Optional[float] = 240.0

class SuspiciousReportCreate(BaseModel):
    batch_id: str
    reporter_name: str
    reporter_email: str
    reason: str
    details: str


# --- ApiManager-Inspired Apiary Operations Schemas ---
class HiveTreatmentCreate(BaseModel):
    beehive_id: int
    record_type: str = "Treatment"  # Treatment | Feeding
    product_name: str
    dosage: Optional[str] = None
    applied_date: str
    next_due_date: Optional[str] = None
    notes: Optional[str] = None


class ApiaryTaskCreate(BaseModel):
    apiary_id: Optional[int] = None
    beehive_id: Optional[int] = None
    title: str
    category: str = "Inspection"
    due_date: str
    priority: str = "Medium"  # Low | Medium | High
    notes: Optional[str] = None


class ApiaryFinanceCreate(BaseModel):
    apiary_id: Optional[int] = None
    entry_type: str = "Expense"  # Income | Expense
    category: str
    description: str
    amount: float
    entry_date: str
