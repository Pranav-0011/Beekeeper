import datetime
import qrcode
import os
import hashlib
import secrets
from app.database import SessionLocal, Base, engine
from app.config import IS_VERCEL, settings
from app.auth import hash_password
from app.blockchain import blockchain_service
from app.models import (
    User, UserRole, BeekeeperProfile, Apiary, Beehive, HiveInspection,
    HoneyBatch, BatchStage, ProcessingRecord, PackagingRecord,
    SupplyChainEvent, IoTDevice, SensorReading, Notification, AuditLog
)

def generate_qr(batch_id: str) -> str:
    if IS_VERCEL:
        return f"/api/batches/{batch_id}/qrcode"

    qr = qrcode.QRCode(
        version=1,
        error_correction=qrcode.constants.ERROR_CORRECT_H,
        box_size=10,
        border=2,
    )
    verify_url = f"{settings.PUBLIC_VERIFY_BASE_URL}/{batch_id}"
    qr.add_data(verify_url)
    qr.make(fit=True)
    img = qr.make_image(fill_color="#163B2B", back_color="#FFFFFF")
    
    file_name = f"qr_{batch_id}.png"
    file_path = os.path.join(settings.STORAGE_DIR, "qrcodes", file_name)
    img.save(file_path)
    return f"/storage/qrcodes/{file_name}"

def seed_database():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()

    # Check if already seeded
    if db.query(User).filter(User.email == "admin@honeychain.io").first():
        print("Database already seeded. Skipping initial seeding.")
        db.close()
        return

    print("🐝 Seeding HiveTrace database with realistic, high-fidelity apiculture & blockchain records...")

    # 1. Users (admin credentials read from environment or generated on initial bootstrap)
    admin_email = os.getenv("HONEYCHAIN_ADMIN_EMAIL", "admin@honeychain.io")
    admin_password = os.getenv("HONEYCHAIN_ADMIN_PASSWORD")
    if not admin_password:
        admin_password = secrets.token_urlsafe(14)
        print(f"🔐 Generated initial Admin bootstrap password for {admin_email}: {admin_password}")

    admin_user = User(
        email=admin_email,
        hashed_password=hash_password(admin_password),
        full_name="Dr. Eleanor Vance",
        role=UserRole.ADMIN,
        phone="+1 (555) 234-5678",
        village_city="Freiburg",
        state="Baden-Württemberg",
        organization="International Apiculture & Quality Oversight Board",
        is_active=True,
        is_approved=True,
        is_verified=True,
    )

    bk1 = User(
        email="beekeeper@honeychain.io",
        hashed_password=hash_password("Beekeeper2026!"),
        full_name="Alexander Thorne",
        role=UserRole.BEEKEEPER,
        phone="+1 (555) 345-6789",
        organization="Thorne Heritage Organic Apiaries",
        is_active=True,
        is_approved=True,
        is_verified=True,
    )

    bk2 = User(
        email="elena@honeychain.io",
        hashed_password=hash_password("Beekeeper2026!"),
        full_name="Elena Rostova",
        role=UserRole.BEEKEEPER,
        phone="+1 (555) 456-7890",
        organization="Alpine Wildflower Sanctuary",
        is_active=True,
        is_approved=True,
        is_verified=True,
    )

    processor = User(
        email="processor@honeychain.io",
        hashed_password=hash_password("Processor2026!"),
        full_name="Marcus Sterling",
        role=UserRole.PROCESSOR,
        phone="+1 (555) 567-8901",
        organization="PureFlow Artisan Honey Refinery & Bio-Lab",
        is_active=True,
        is_approved=True,
        is_verified=True,
    )

    distributor = User(
        email="distributor@honeychain.io",
        hashed_password=hash_password("Distributor2026!"),
        full_name="Claire Moreau",
        role=UserRole.DISTRIBUTOR,
        phone="+1 (555) 678-9012",
        organization="Veritas Eco-Logistics & Cold-Chain",
        is_active=True,
        is_approved=True,
        is_verified=True,
    )

    customer = User(
        email="customer@honeychain.io",
        hashed_password=hash_password("Customer2026!"),
        full_name="Sophia Reynolds",
        role=UserRole.CUSTOMER,
        phone="+1 (555) 789-0123",
        organization="Gourmet Artisan Honey Enthusiast",
        is_active=True,
        is_approved=True,
        is_verified=True,
    )

    db.add_all([admin_user, bk1, bk2, processor, distributor, customer])
    db.commit()
    db.refresh(bk1)
    db.refresh(bk2)

    # 2. Beekeeper Profiles
    prof1 = BeekeeperProfile(
        user_id=bk1.id,
        farm_name="Thorne Heritage Apiaries",
        license_number="APIC-CERT-EU-88219",
        address="Valley Ridge Way, Black Forest Nature Reserve, Germany",
        bio="4th-generation master beekeeper committed to biodynamic, chemical-free apiculture and rare wild varietal honeys.",
        certification_status="Demeter Biodynamic Certified",
        experience_years=18,
    )
    prof2 = BeekeeperProfile(
        user_id=bk2.id,
        farm_name="Alpine Wildflower Sanctuary",
        license_number="APIC-CERT-CH-99412",
        address="Highland Plateau, Bernese Oberland, Switzerland",
        bio="Pioneering high-altitude organic queen breeding and wild heather blossom preservation.",
        certification_status="Bio-Suisse Organic Certified",
        experience_years=12,
    )
    db.add_all([prof1, prof2])
    db.commit()

    # 3. Apiaries
    apiary1 = Apiary(
        apiary_code="API-2026-VALLEY",
        name="Wild Acacia Valley Reserve",
        beekeeper_id=bk1.id,
        location_name="Black Forest Biosphere, Germany",
        latitude=48.0125,
        longitude=7.8452,
        altitude_m=520.0,
        flora_type="Black Locust (Robinia pseudoacacia), Wild Blackberry, Alpine Linden",
        bee_species="Apis mellifera carnica (Carniolan Honey Bee)",
        hive_count=8,
        established_date="2018-05-12",
        photo_url="https://images.unsplash.com/photo-1473081556163-2a17de81fc97?auto=format&fit=crop&w=1200&q=80",
        notes="Pesticide-free buffer zone exceeding 5 km radius. Native woodland nectar sources."
    )

    apiary2 = Apiary(
        apiary_code="API-2026-ALPINE",
        name="Highland Heather & Mountain Meadow",
        beekeeper_id=bk2.id,
        location_name="Bernese Highland Ridge, Switzerland",
        latitude=46.6863,
        longitude=7.8632,
        altitude_m=1280.0,
        flora_type="Calluna vulgaris (Ling Heather), Alpine Clover, Mountain Thyme",
        bee_species="Apis mellifera mellifera (European Dark Bee)",
        hive_count=6,
        established_date="2020-04-18",
        photo_url="https://images.unsplash.com/photo-1587049352846-4a222e784d38?auto=format&fit=crop&w=1200&q=80",
        notes="High altitude apiary with dry microclimate, producing high-enzyme honey."
    )

    db.add_all([apiary1, apiary2])
    db.commit()
    db.refresh(apiary1)
    db.refresh(apiary2)

    # 4. Beehives
    hives_data = [
        ("HIVE-A1", apiary1.id, "Langstroth 10-Frame", "Marked Yellow - Vigorous", "Strong (10 frames)", "Healthy - Zero Varroa", "2026-05-10", "2026-06-15"),
        ("HIVE-A2", apiary1.id, "Langstroth 10-Frame", "Marked Red - Young Queen", "Strong (9 frames)", "Healthy", "2026-05-12", "2026-06-20"),
        ("HIVE-A3", apiary1.id, "Top-Bar Kenyan", "Marked Yellow - Vigorous", "Moderate (7 frames)", "Healthy", "2026-05-08", "2026-06-30"),
        ("HIVE-B1", apiary2.id, "Warré Hive (Eco-Purist)", "Unmarked - Natural Supersedure", "Strong (8 frames)", "Healthy - Native Resistance", "2026-05-14", "2026-07-10"),
        ("HIVE-B2", apiary2.id, "Langstroth 10-Frame", "Marked Green - Vigorous", "Strong (10 frames)", "Healthy", "2026-05-15", "2026-07-15"),
    ]

    hives = []
    for h in hives_data:
        hive = Beehive(
            hive_code=h[0],
            apiary_id=h[1],
            hive_type=h[2],
            queen_status=h[3],
            colony_strength=h[4],
            health_status=h[5],
            last_inspection_date=h[6],
            expected_harvest_date=h[7]
        )
        db.add(hive)
        hives.append(hive)
    db.commit()
    for h in hives:
        db.refresh(h)

    # 5. Hive Inspections
    insp1 = HiveInspection(
        beehive_id=hives[0].id,
        inspection_date="2026-05-10",
        inspector_name="Alexander Thorne",
        queen_seen=True,
        eggs_larvae_present=True,
        brood_pattern="Solid, Compact Capped Brood",
        honey_stores_kg=18.5,
        pollen_stores_level="Abundant (Multi-color Flora)",
        pests_diseases="Zero Varroa mites under sugar roll test",
        temper="Calm, Gentle",
        actions_taken="Added second honey super for incoming acacia flow.",
        notes="Colony is peak-strength and ready for early summer harvest."
    )
    insp2 = HiveInspection(
        beehive_id=hives[1].id,
        inspection_date="2026-05-12",
        inspector_name="Alexander Thorne",
        queen_seen=True,
        eggs_larvae_present=True,
        brood_pattern="Consistent Concentric Rings",
        honey_stores_kg=14.0,
        pollen_stores_level="Good",
        pests_diseases="None observed",
        temper="Gentle",
        actions_taken="Inspected brood chamber, cleaned bottom board.",
        notes="Colony expanding smoothly."
    )
    db.add_all([insp1, insp2])
    db.commit()

    # 6. Honey Batches (Different Stages)
    # Batch 1: Fully Delivered, On-Chain Verified (Showcase Flagship)
    b1_dict = {
        "batch_id": "HNY-2026-0001",
        "beekeeper_id": str(bk1.id),
        "apiary_id": str(apiary1.id),
        "honey_variety": "Wild Mountain Acacia",
        "harvest_date": "2026-05-15",
        "harvest_quantity_kg": 480.0
    }
    b1_record_hash = blockchain_service.compute_canonical_hash(b1_dict)
    b1_chain = blockchain_service.register_batch_on_chain(
        batch_id="HNY-2026-0001",
        record_hash=b1_record_hash,
        beekeeper_name=bk1.full_name,
        apiary_code=apiary1.apiary_code,
        honey_variety="Wild Mountain Acacia",
        harvest_quantity_kg=480.0
    )

    batch1 = HoneyBatch(
        batch_id="HNY-2026-0001",
        product_name="Reserve Organic Wild Mountain Acacia Honey",
        beekeeper_id=bk1.id,
        apiary_id=apiary1.id,
        honey_variety="Wild Mountain Acacia",
        harvest_date="2026-05-15",
        harvest_quantity_kg=480.0,
        current_stage=BatchStage.DELIVERED,
        record_hash=b1_record_hash,
        blockchain_tx_hash=b1_chain.get("transaction_hash"),
        block_number=b1_chain.get("block_number"),
        smart_contract_address=settings.CONTRACT_ADDRESS,
        is_approved_by_admin=True,
        is_quality_certified=True,
        is_public=True,
        qr_code_url=generate_qr("HNY-2026-0001"),
        product_image_url="https://images.unsplash.com/photo-1587049352846-4a222e784d38?auto=format&fit=crop&w=800&q=80",
        notes="First-flush acacia bloom. Exceptionally pale color, slow crystallization, delicate floral notes."
    )

    # Batch 2: In Distribution
    b2_dict = {
        "batch_id": "HNY-2026-0002",
        "beekeeper_id": str(bk1.id),
        "apiary_id": str(apiary1.id),
        "honey_variety": "black forest blossom",
        "harvest_date": "2026-05-18",
        "harvest_quantity_kg": 350.0
    }
    b2_record_hash = blockchain_service.compute_canonical_hash(b2_dict)
    b2_chain = blockchain_service.register_batch_on_chain(
        batch_id="HNY-2026-0002",
        record_hash=b2_record_hash,
        beekeeper_name=bk1.full_name,
        apiary_code=apiary1.apiary_code,
        honey_variety="Black Forest Blossom",
        harvest_quantity_kg=350.0
    )

    batch2 = HoneyBatch(
        batch_id="HNY-2026-0002",
        product_name="Raw Black Forest Blossom & Honeydew Honey",
        beekeeper_id=bk1.id,
        apiary_id=apiary1.id,
        honey_variety="Black Forest Blossom",
        harvest_date="2026-05-18",
        harvest_quantity_kg=350.0,
        current_stage=BatchStage.DISTRIBUTED,
        record_hash=b2_record_hash,
        blockchain_tx_hash=b2_chain.get("transaction_hash"),
        block_number=b2_chain.get("block_number"),
        smart_contract_address=settings.CONTRACT_ADDRESS,
        is_approved_by_admin=True,
        is_quality_certified=True,
        is_public=True,
        qr_code_url=generate_qr("HNY-2026-0002"),
        product_image_url="https://images.unsplash.com/photo-1587049352851-8d4e89133924?auto=format&fit=crop&w=800&q=80",
        notes="Rich amber color, earthy notes of wild pine and blackberry."
    )

    # Batch 3: Quality Testing in Progress
    b3_dict = {
        "batch_id": "HNY-2026-0003",
        "beekeeper_id": str(bk2.id),
        "apiary_id": str(apiary2.id),
        "honey_variety": "alpine heather",
        "harvest_date": "2026-05-20",
        "harvest_quantity_kg": 220.0
    }
    b3_record_hash = blockchain_service.compute_canonical_hash(b3_dict)
    b3_chain = blockchain_service.register_batch_on_chain(
        batch_id="HNY-2026-0003",
        record_hash=b3_record_hash,
        beekeeper_name=bk2.full_name,
        apiary_code=apiary2.apiary_code,
        honey_variety="Alpine Heather",
        harvest_quantity_kg=220.0
    )

    batch3 = HoneyBatch(
        batch_id="HNY-2026-0003",
        product_name="High-Altitude Wild Alpine Heather Honey",
        beekeeper_id=bk2.id,
        apiary_id=apiary2.id,
        honey_variety="Alpine Heather",
        harvest_date="2026-05-20",
        harvest_quantity_kg=220.0,
        current_stage=BatchStage.QUALITY_TESTING,
        record_hash=b3_record_hash,
        blockchain_tx_hash=b3_chain.get("transaction_hash"),
        block_number=b3_chain.get("block_number"),
        smart_contract_address=settings.CONTRACT_ADDRESS,
        is_approved_by_admin=False,
        is_quality_certified=False,
        is_public=True,
        qr_code_url=generate_qr("HNY-2026-0003"),
        product_image_url="https://images.unsplash.com/photo-1558642452-9d2a7deb7f62?auto=format&fit=crop&w=800&q=80",
        notes="Thixotropic heather jelly consistency, rich mineral bouquet."
    )

    # Batch 4: Harvested
    b4_dict = {
        "batch_id": "HNY-2026-0004",
        "beekeeper_id": str(bk2.id),
        "apiary_id": str(apiary2.id),
        "honey_variety": "mountain clover & thyme",
        "harvest_date": "2026-05-22",
        "harvest_quantity_kg": 310.0
    }
    b4_record_hash = blockchain_service.compute_canonical_hash(b4_dict)
    b4_chain = blockchain_service.register_batch_on_chain(
        batch_id="HNY-2026-0004",
        record_hash=b4_record_hash,
        beekeeper_name=bk2.full_name,
        apiary_code=apiary2.apiary_code,
        honey_variety="Mountain Clover & Thyme",
        harvest_quantity_kg=310.0
    )

    batch4 = HoneyBatch(
        batch_id="HNY-2026-0004",
        product_name="Pure Meadow Mountain Clover & Thyme Honey",
        beekeeper_id=bk2.id,
        apiary_id=apiary2.id,
        honey_variety="Mountain Clover & Thyme",
        harvest_date="2026-05-22",
        harvest_quantity_kg=310.0,
        current_stage=BatchStage.HARVESTED,
        record_hash=b4_record_hash,
        blockchain_tx_hash=b4_chain.get("transaction_hash"),
        block_number=b4_chain.get("block_number"),
        smart_contract_address=settings.CONTRACT_ADDRESS,
        is_approved_by_admin=False,
        is_quality_certified=False,
        is_public=True,
        qr_code_url=generate_qr("HNY-2026-0004"),
        product_image_url="https://images.unsplash.com/photo-1471943311424-646960669fbc?auto=format&fit=crop&w=800&q=80",
        notes="Delicate herbal fragrance with bright golden luminosity."
    )

    db.add_all([batch1, batch2, batch3, batch4])
    db.commit()
    db.refresh(batch1)
    db.refresh(batch2)
    db.refresh(batch3)
    db.refresh(batch4)

    # 7. Processing & Laboratory Testing Records
    proc1 = ProcessingRecord(
        batch_id=batch1.id,
        processor_name="PureFlow Artisan Honey Refinery & Bio-Lab",
        processing_date="2026-05-17",
        filtration_method="Cold Gravity Micro-Filtration (150 microns, Unheated)",
        purification_details="Settling tank purification strictly held at natural hive temperature (32°C). Zero pasteurization to preserve full bioactive diastase, invertase, and pollen grains.",
        temperature_c=31.8,
        moisture_percent=16.8, # Grade A premium raw (<18%)
        fructose_glucose_ratio=1.42, # Slow to crystallize
        acidity_meq_kg=18.2, # Excellent freshness
        hmf_value_mg_kg=3.9, # Ultra fresh raw (<10 mg/kg)
        diastase_activity_dn=26.4, # High natural enzyme activity
        lab_name="Eurofins Agroscience Bio-Purity Laboratories (ISO/IEC 17025)",
        testing_date="2026-05-18",
        certificate_number="CERT-ISO-17025-HN-99214",
        lab_report_hash=hashlib.sha256(b"CERT-ISO-17025-HN-99214-AUTHENTIC-ANALYSIS").hexdigest(),
        lab_report_url="/reports/lab-analysis-hny-0001.pdf",
        is_independently_verified=True,
    )

    proc2 = ProcessingRecord(
        batch_id=batch2.id,
        processor_name="PureFlow Artisan Honey Refinery & Bio-Lab",
        processing_date="2026-05-19",
        filtration_method="Coarse Stainless Mesh Filtration (200 microns)",
        purification_details="Slow settling tank clarification, unpasteurized cold-processed.",
        temperature_c=32.2,
        moisture_percent=17.4,
        fructose_glucose_ratio=1.28,
        acidity_meq_kg=21.0,
        hmf_value_mg_kg=5.1,
        diastase_activity_dn=22.8,
        lab_name="Eurofins Agroscience Bio-Purity Laboratories (ISO/IEC 17025)",
        testing_date="2026-05-20",
        certificate_number="CERT-ISO-17025-HN-99238",
        lab_report_hash=hashlib.sha256(b"CERT-ISO-17025-HN-99238-AUTHENTIC-ANALYSIS").hexdigest(),
        lab_report_url="/reports/lab-analysis-hny-0002.pdf",
        is_independently_verified=True,
    )

    db.add_all([proc1, proc2])
    db.commit()

    # 8. Packaging Records
    pack1 = PackagingRecord(
        batch_id=batch1.id,
        packaging_date="2026-05-19",
        bottle_count=960,
        bottle_size_g=500,
        packaging_type="Amber UV-Protected Hexagonal Glass Jar with Beeswax-Coated Tamper Seal",
        best_before_date="2029-05-19",
        barcode_gtin="8901234567890"
    )

    pack2 = PackagingRecord(
        batch_id=batch2.id,
        packaging_date="2026-05-21",
        bottle_count=700,
        bottle_size_g=500,
        packaging_type="Flint Glass Hexagonal Jar with Wooden Honey Dipper",
        best_before_date="2029-05-21",
        barcode_gtin="8901234567891"
    )
    db.add_all([pack1, pack2])
    db.commit()

    # 9. Supply Chain Event Timelines (For Batch 1: Full Lifecycle)
    events_b1 = [
        (
            BatchStage.HARVESTED,
            "Raw Honey Comb Harvested",
            "Super frames extracted manually using gentle radial unheated centrifugal extractor. Immediate transfer to food-grade 304 stainless settling drum.",
            bk1.full_name,
            "Master Beekeeper",
            apiary1.location_name,
            datetime.datetime(2026, 5, 15, 9, 30),
            b1_record_hash
        ),
        (
            BatchStage.PROCESSING,
            "Cold Gravity Micro-Filtration",
            "Transferred to PureFlow Bio-Lab. Settled under 32°C; coarse filtration at 150 microns to retain active flower pollen without heat degradation.",
            "Marcus Sterling",
            "Honey Processor",
            "PureFlow Facility, Freiburg",
            datetime.datetime(2026, 5, 17, 14, 15),
            hashlib.sha256(b"STAGE-PROCESSING-B1").hexdigest()
        ),
        (
            BatchStage.QUALITY_TESTING,
            "ISO/IEC 17025 Laboratory Purity Certification",
            "Full physicochemical analysis conducted: Moisture 16.8%, HMF 3.9 mg/kg, Diastase 26.4 DN. Zero synthetic sugar syrups (C4/C3 sugars) detected.",
            "Dr. Miriam Weiss",
            "Independent Lab Director",
            "Eurofins Bio-Purity Lab",
            datetime.datetime(2026, 5, 18, 16, 45),
            proc1.lab_report_hash
        ),
        (
            BatchStage.APPROVED,
            "Quality Oversight Board Approval",
            "Admin cryptographic validation confirmed. Smart contract authenticity badge signed and QR verification activated on public ledger.",
            admin_user.full_name,
            "System Administrator",
            "Honey Chain Oversight Portal",
            datetime.datetime(2026, 5, 18, 18, 30),
            hashlib.sha256(b"STAGE-ADMIN-APPROVAL-B1").hexdigest()
        ),
        (
            BatchStage.PACKAGED,
            "Bottling & Tamper-Evident QR Sealing",
            "Bottled into 960 amber glass jars (500g each). Individual cryptographic QR code labels applied with tamper-evident security seal.",
            "Marcus Sterling",
            "Packaging Director",
            "PureFlow Bottling Line #2",
            datetime.datetime(2026, 5, 19, 11, 20),
            hashlib.sha256(b"STAGE-PACKAGING-B1").hexdigest()
        ),
        (
            BatchStage.DISTRIBUTED,
            "Cold-Chain Logistics Custody Handover",
            "Dispatched via Veritas Climate-Controlled Transit (Vehicle #ECO-TRUCK-88). Real-time telemetry: 18.5°C transit temperature maintained.",
            distributor.full_name,
            "Logistics Director",
            "Veritas Central Logistics Hub",
            datetime.datetime(2026, 5, 20, 8, 0),
            hashlib.sha256(b"STAGE-DISTRIBUTION-B1").hexdigest()
        ),
        (
            BatchStage.DELIVERED,
            "Retailer & Customer Hub Delivery",
            "Consignment received and custody acknowledged at Gourmet Organic Distribution Flagship Store. Customer QR authenticity scanning enabled.",
            "Jean-Luc Dupont",
            "Retail Operations Manager",
            "L'Abeille Dorée Organic Emporium, Zurich",
            datetime.datetime(2026, 5, 21, 15, 30),
            hashlib.sha256(b"STAGE-DELIVERED-B1").hexdigest()
        )
    ]

    for ev in events_b1:
        tx_data = blockchain_service.record_stage_transition_on_chain(
            batch_id="HNY-2026-0001",
            stage=ev[0],
            event_title=ev[1],
            actor_name=ev[3],
            actor_role=ev[4],
            location=ev[5],
            metadata_hash=ev[7]
        )
        db_ev = SupplyChainEvent(
            batch_id=batch1.id,
            stage=ev[0],
            event_title=ev[1],
            description=ev[2],
            actor_name=ev[3],
            actor_role=ev[4],
            location=ev[5],
            timestamp=ev[6],
            document_hash=ev[7],
            blockchain_tx_hash=tx_data.get("transaction_hash"),
            block_number=tx_data.get("block_number")
        )
        db.add(db_ev)
    db.commit()

    # 10. IoT Devices & Telemetry
    iot1 = IoTDevice(
        device_serial="ESP32-HIVE-001",
        device_name="HiveSense-Pro Telemetry Pod #1",
        apiary_id=apiary1.id,
        beehive_id=hives[0].id,
        api_key=settings.IOT_SECRET_API_KEY,
        firmware_version="v2.4.1-honeychain",
        is_active=True,
        battery_level_percent=94.5,
        wifi_signal_rssi=-58,
        last_seen=datetime.datetime.utcnow()
    )

    iot2 = IoTDevice(
        device_serial="ESP32-HIVE-002",
        device_name="HiveSense-Pro Telemetry Pod #2",
        apiary_id=apiary1.id,
        beehive_id=hives[1].id,
        api_key=settings.IOT_SECRET_API_KEY,
        firmware_version="v2.4.1-honeychain",
        is_active=True,
        battery_level_percent=88.0,
        wifi_signal_rssi=-64,
        last_seen=datetime.datetime.utcnow()
    )
    db.add_all([iot1, iot2])
    db.commit()
    db.refresh(iot1)
    db.refresh(iot2)

    # Historical Telemetry for Hive 1 (past 24 hours)
    now = datetime.datetime.utcnow()
    base_weight = 42.5
    for i in range(24, 0, -1):
        sample_time = now - datetime.timedelta(hours=i)
        # Diurnal temperature cycle: peaks at 14:00, coolest at 04:00
        hour = sample_time.hour
        # Internal brood nest temp maintains 34.2 - 35.5 C
        temp = 34.8 + 0.5 * ((hour - 12) / 12.0)
        humidity = 58.0 + 3.0 * ((12 - hour) / 12.0)
        # Nectar inflow during daylight hours adds weight
        weight = base_weight + (0.12 * (24 - i))
        reading = SensorReading(
            device_id=iot1.id,
            beehive_id=hives[0].id,
            timestamp=sample_time,
            temperature_c=round(temp, 1),
            humidity_percent=round(humidity, 1),
            weight_kg=round(weight, 2),
            battery_percent=round(96.0 - (0.05 * (24 - i)), 1),
            acoustic_frequency_hz=242.0,
            alert_flags="NORMAL"
        )
        db.add(reading)
    db.commit()

    # 11. Notifications
    notifs = [
        Notification(
            user_id=admin_user.id,
            title="Batch Pending Quality Approval",
            message="Batch HNY-2026-0003 (Alpine Heather) laboratory analysis submitted by PureFlow Bio-Lab.",
            type="warning",
            link="/admin/batches",
            is_read=False
        ),
        Notification(
            user_id=bk1.id,
            title="Batch HNY-2026-0001 Delivered",
            message="Your honey harvest has completed delivery to retail and received 100% on-chain verification.",
            type="success",
            link="/beekeeper/batches",
            is_read=False
        ),
        Notification(
            user_id=bk1.id,
            title="Hive IoT Telemetry Optimal",
            message="Hive A1 brood nest temperature stable at 34.8°C with active honey super weight gain (+2.8 kg this week).",
            type="info",
            link="/iot",
            is_read=True
        )
    ]
    db.add_all(notifs)

    # 12. Audit Logs
    logs = [
        AuditLog(
            user_id=bk1.id,
            user_name=bk1.full_name,
            user_role=bk1.role,
            action="BATCH_REGISTERED",
            entity_type="HoneyBatch",
            entity_id="HNY-2026-0001",
            details="Registered 480 kg of Wild Mountain Acacia honey with SHA-256 record hash."
        ),
        AuditLog(
            user_id=admin_user.id,
            user_name=admin_user.full_name,
            user_role=admin_user.role,
            action="BATCH_APPROVED",
            entity_type="HoneyBatch",
            entity_id="HNY-2026-0001",
            details="Approved batch following Eurofins Lab certificate review."
        )
    ]
    db.add_all(logs)

    db.commit()
    db.close()
    print("✅ Database successfully seeded with rich apiculture and blockchain traceability dataset!")

if __name__ == "__main__":
    seed_database()
