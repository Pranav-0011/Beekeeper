export type UserRole = 'admin' | 'beekeeper' | 'guest' | 'processor' | 'distributor' | 'customer';

export type BatchStage = 
  | 'Harvested'
  | 'Processing'
  | 'Quality Testing'
  | 'Approved'
  | 'Packaged'
  | 'Distributed'
  | 'Delivered';

export interface User {
  id: number;
  account_id?: string;
  firebase_uid?: string | null;
  auth_provider?: string | null;
  realtime_db_synced?: boolean;
  email: string;
  full_name: string;
  role: UserRole;
  phone?: string;
  village_city?: string;
  state?: string;
  organization?: string;
  avatar_url?: string;
  wallet_address?: string;
  bio?: string;
  is_active: boolean;
  is_approved: boolean;
  is_verified?: boolean;
  oauth_provider?: string | null;
  created_at?: string;
  blockchain_summary?: {
    network: string;
    configured: boolean;
    contract_address?: string | null;
    user_wallet_address?: string | null;
    batches_count: number;
    onchain_batches_count: number;
  };
  beekeeper_profile?: {
    farm_name: string;
    license_number?: string;
    address?: string;
    bio?: string;
    certification_status?: string;
    experience_years?: number;
  };
}

export interface SupplyChainEvent {
  stage: BatchStage;
  event_title: string;
  description: string;
  actor_name: string;
  actor_role: string;
  location: string;
  timestamp: string;
  document_hash?: string;
  blockchain_tx_hash?: string;
  block_number?: number;
}

export interface ProcessingRecord {
  processor_name: string;
  processing_date: string;
  filtration_method: string;
  purification_details: string;
  temperature_c: number;
  moisture_percent: number;
  fructose_glucose_ratio: number;
  acidity_meq_kg: number;
  hmf_value_mg_kg: number;
  diastase_activity_dn: number;
  lab_name: string;
  testing_date: string;
  certificate_number: string;
  lab_report_hash?: string;
  lab_report_url?: string;
  is_independently_verified: boolean;
  review_status?: string;
  review_notes?: string | null;
}

export interface PackagingRecord {
  packaging_date: string;
  bottle_count: number;
  bottle_size_g: number;
  packaging_type: string;
  best_before_date: string;
  barcode_gtin: string;
}

export interface HoneyBatch {
  id: number;
  batch_id: string;
  product_name: string;
  beekeeper_id?: number;
  assigned_processor_id?: number | null;
  assigned_processor_name?: string | null;
  assigned_distributor_id?: number | null;
  assigned_distributor_name?: string | null;
  apiary_id?: number;
  honey_variety: string;
  harvest_date: string;
  harvest_quantity_kg: number;
  harvest_location?: string;
  gps_coordinates?: string;
  flower_source?: string;
  honey_colour?: string;
  processing_date?: string;
  storage_info?: string;
  description?: string;
  harvest_images?: string[];
  lab_certificate_url?: string;
  hive_id_code?: string;
  collection_method?: string;
  beekeeper_observations?: string;
  created_by_user_id?: number;
  created_by_name?: string;
  updated_at?: string;
  current_stage: BatchStage | 'Draft';
  is_blockchain_registered?: boolean;
  blockchain_status?: 'Not Registered' | 'Pending' | 'Confirmed' | 'Failed' | string;
  blockchain_network?: string;
  blockchain_registered_at?: string;
  blockchain_error?: string;
  wallet_address?: string;
  explorer_url?: string;
  is_approved_by_admin: boolean;
  is_quality_certified: boolean;
  is_public?: boolean;
  record_hash: string;
  blockchain_tx_hash?: string;
  block_number?: number;
  smart_contract_address?: string;
  qr_code_url?: string;
  product_image_url?: string;
  notes?: string;
  beekeeper_name?: string;
  farm_name?: string;
  apiary_name?: string;
  apiary_location?: string;
  created_at?: string;
  beekeeper?: {
    name: string;
    farm_name: string;
    license: string;
    bio?: string;
    certification: string;
  };
  apiary?: {
    name: string;
    location_name: string;
    latitude: number;
    longitude: number;
    altitude_m: number;
    flora_type: string;
    bee_species: string;
  };
  cryptographic_proof?: {
    is_authentic: boolean;
    computed_hash: string;
    on_chain_hash: string;
    match: boolean;
    status: string;
    algorithm: string;
    is_simulated: boolean;
    verification_timestamp: string;
  };
  blockchain?: {
    transaction_hash: string;
    block_number: number;
    smart_contract_address: string;
    record_hash: string;
    is_simulated: boolean;
    network: string;
  };
  processing_record?: ProcessingRecord;
  packaging_record?: PackagingRecord;
  events?: SupplyChainEvent[];
}

export interface Apiary {
  id: number;
  apiary_code: string;
  name: string;
  beekeeper_id: number;
  beekeeper_name: string;
  farm_name: string;
  location_name: string;
  address?: string;
  village_city?: string;
  state?: string;
  latitude: number;
  longitude: number;
  altitude_m: number;
  apiary_type?: string;
  flora_type: string;
  bee_species: string;
  hive_count: number;
  established_date: string;
  photo_url?: string;
  notes?: string;
  created_at?: string;
  updated_at?: string;
}

export interface Beehive {
  id: number;
  hive_code: string;
  hive_name?: string;
  apiary_id: number;
  apiary_name?: string;
  hive_type: string;
  installation_date?: string;
  queen_status: string;
  queen_age_months: number;
  colony_strength: string;
  health_status: string;
  location?: string;
  notes?: string;
  image_url?: string;
  last_inspection_date?: string;
  expected_harvest_date?: string;
  inspections_count?: number;
  created_at?: string;
  updated_at?: string;
  iot_device?: {
    serial: string;
    battery: number;
    is_active: boolean;
  };
}

export interface HiveInspection {
  id: number;
  beehive_id: number;
  inspection_date: string;
  inspector_name: string;
  queen_seen: boolean;
  eggs_larvae_present: boolean;
  brood_pattern: string;
  honey_stores_kg: number;
  pollen_stores_level: string;
  pests_diseases: string;
  temper: string;
  actions_taken?: string;
  notes?: string;
}

export interface IoTDevice {
  id: number;
  device_serial: string;
  device_name: string;
  apiary_id: number;
  apiary_name: string;
  beehive_id: number;
  hive_code: string;
  firmware_version: string;
  is_active: boolean;
  is_hardware_connected?: boolean;
  is_simulated?: boolean;
  hive_status?: string;
  battery_level_percent: number;
  wifi_signal_rssi: number;
  last_seen?: string;
  last_updated?: string;
  latest_reading?: {
    temperature_c: number;
    humidity_percent: number;
    weight_kg: number;
    battery_percent: number;
    acoustic_frequency_hz: number;
    alert_flags: string;
    is_simulated?: boolean;
    timestamp: string;
  };
}

export interface NotificationItem {
  id: number;
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'alert';
  link?: string;
  is_read: boolean;
  created_at: string;
}
