"""
Automated 16-Step Business Workflow & Compliance Test (Section 19)
Tests the complete Honey Chain journey end-to-end against real FastAPI endpoints,
SQLAlchemy ORM, Alembic-migrated schema, ReportLab/openpyxl exports, and a local Hardhat EVM node.
"""
import base64
import json
import os
import subprocess
import sys
import time
import urllib.request

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BACKEND_DIR = os.path.join(ROOT_DIR, "backend")
BLOCKCHAIN_DIR = os.path.join(ROOT_DIR, "blockchain")
sys.path.insert(0, BACKEND_DIR)

HARDHAT_DEV_KEY_0 = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"
LOCAL_RPC = "http://127.0.0.1:8545"


def wait_for_rpc(url: str, timeout: float = 25.0) -> bool:
    deadline = time.time() + timeout
    payload = json.dumps({"jsonrpc": "2.0", "method": "eth_chainId", "params": [], "id": 1}).encode("utf-8")
    while time.time() < deadline:
        try:
            req = urllib.request.Request(url, data=payload, headers={"Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=2) as resp:
                if resp.status == 200:
                    return True
        except Exception:
            time.sleep(0.5)
    return False


def run_16_step_workflow():
    print("Starting ephemeral local Hardhat EVM node for 16-step business workflow test...")
    npx_cmd = "npx.cmd" if os.name == "nt" else "npx"
    node_proc = subprocess.Popen(
        [npx_cmd, "hardhat", "node", "--hostname", "127.0.0.1", "--port", "8545"],
        cwd=BLOCKCHAIN_DIR,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    deployed_meta_path = os.path.join(BLOCKCHAIN_DIR, "deployedContract.json")
    had_deployed_before = os.path.exists(deployed_meta_path)

    # Track temporary identifiers for clean teardown
    suffix = int(time.time())
    bk_email = f"wf16_bk_{suffix}@honeychain.io"
    proc_email = f"wf16_proc_{suffix}@honeychain.io"
    dist_email = f"wf16_dist_{suffix}@honeychain.io"
    cust_email = f"wf16_cust_{suffix}@honeychain.io"
    batch_id = f"HNY-WF16-{suffix}"
    dev_serial = f"ESP32-WF16-{suffix}"
    uploaded_urls = []

    try:
        assert wait_for_rpc(LOCAL_RPC), "Local Hardhat EVM node did not start in time."
        deploy_proc = subprocess.run(
            [npx_cmd, "hardhat", "run", "scripts/deploy.js", "--network", "localhost"],
            cwd=BLOCKCHAIN_DIR,
            capture_output=True,
            text=True,
            timeout=60,
        )
        assert deploy_proc.returncode == 0, f"Deploy failed: {deploy_proc.stderr}\n{deploy_proc.stdout}"
        with open(deployed_meta_path, "r", encoding="utf-8") as fp:
            contract_address = json.load(fp)["address"]

        os.environ["SEPOLIA_RPC_URL"] = LOCAL_RPC
        os.environ["WEB3_RPC_URL"] = LOCAL_RPC
        os.environ["CONTRACT_ADDRESS"] = contract_address
        os.environ["BLOCKCHAIN_PRIVATE_KEY"] = HARDHAT_DEV_KEY_0

        from fastapi.testclient import TestClient
        from app.main import app
        from app.database import SessionLocal
        from app.config import settings
        from app.auth import create_access_token
        from app.models import (
            Apiary,
            HoneyBatch,
            IoTDevice,
            User,
            UserRole,
        )

        client = TestClient(app)

        db_adm = SessionLocal()
        try:
            adm_user = db_adm.query(User).filter(User.role == UserRole.ADMIN).first()
            assert adm_user is not None
            adm_headers = {"Authorization": f"Bearer {create_access_token({'sub': adm_user.email, 'role': adm_user.role, 'id': adm_user.id})}"}
        finally:
            db_adm.close()

        # STEP 1: Register a beekeeper (plus processor, distributor, customer)
        bk_reg = client.post("/api/auth/register", json={
            "full_name": "WF16 Beekeeper",
            "email": bk_email,
            "phone": "9876500001",
            "village_city": "Sirsi",
            "state": "Karnataka",
            "role": "beekeeper",
            "farm_name": "WF16 Forest Apiary",
            "password": "WfPassword123!",
            "confirm_password": "WfPassword123!",
        })
        assert bk_reg.status_code == 200, bk_reg.text
        bk_id = bk_reg.json()["user"]["id"]
        bk_headers = {"Authorization": f"Bearer {bk_reg.json()['access_token']}"}
        assert bk_reg.json()["user"]["is_approved"] is False

        proc_reg = client.post("/api/auth/register", json={
            "full_name": "WF16 Processor",
            "email": proc_email,
            "phone": "9876500002",
            "village_city": "Bengaluru",
            "state": "Karnataka",
            "role": "processor",
            "organization": "WF16 Bio-Refinery",
            "password": "WfPassword123!",
            "confirm_password": "WfPassword123!",
        })
        assert proc_reg.status_code == 200, proc_reg.text
        proc_id = proc_reg.json()["user"]["id"]
        proc_headers = {"Authorization": f"Bearer {proc_reg.json()['access_token']}"}

        dist_reg = client.post("/api/auth/register", json={
            "full_name": "WF16 Distributor",
            "email": dist_email,
            "phone": "9876500003",
            "village_city": "Mysuru",
            "state": "Karnataka",
            "role": "distributor",
            "organization": "WF16 Cold Logistics",
            "password": "WfPassword123!",
            "confirm_password": "WfPassword123!",
        })
        assert dist_reg.status_code == 200, dist_reg.text
        dist_id = dist_reg.json()["user"]["id"]
        dist_headers = {"Authorization": f"Bearer {dist_reg.json()['access_token']}"}

        cust_reg = client.post("/api/auth/register", json={
            "full_name": "WF16 Customer",
            "email": cust_email,
            "role": "customer",
            "password": "WfPassword123!",
            "confirm_password": "WfPassword123!",
        })
        assert cust_reg.status_code == 200, cust_reg.text
        print("✅ Step 1: Register beekeeper, processor, distributor & customer: PASSED")

        # Unapproved business accounts must be blocked until Admin approves
        assert client.post("/api/beekeeping/apiaries", headers=bk_headers, json={
            "name": "Blocked Apiary", "location_name": "Sirsi", "latitude": 14.6, "longitude": 74.8
        }).status_code == 403
        assert client.get("/api/processor/batches", headers=proc_headers).status_code == 403
        assert client.get("/api/distributor/batches", headers=dist_headers).status_code == 403

        # STEP 2: Approve the beekeeper, processor, and distributor
        for uid in (bk_id, proc_id, dist_id):
            ap_res = client.post(f"/api/admin/users/{uid}/approve", headers=adm_headers)
            assert ap_res.status_code == 200 and ap_res.json()["is_approved"] is True
        print("✅ Step 2: Admin approval for beekeeper, processor & distributor: PASSED")

        # STEP 3: Register an apiary
        apiary_res = client.post("/api/beekeeping/apiaries", headers=bk_headers, json={
            "name": "WF16 Western Ghats Reserve",
            "location_name": "Sirsi, Karnataka",
            "latitude": 14.6195,
            "longitude": 74.8354,
            "flora_type": "Wild Acacia & Forest Nectar",
            "bee_species": "Apis cerana indica",
        })
        assert apiary_res.status_code == 200, apiary_res.text
        apiary_id = apiary_res.json()["id"]
        print("✅ Step 3: Register apiary with GPS coordinates: PASSED")

        # STEP 4: Add beehives + inspection + register IoT node
        hive_res = client.post("/api/beekeeping/hives", headers=bk_headers, json={
            "hive_code": f"HIVE-WF16-{suffix}",
            "apiary_id": apiary_id,
            "hive_type": "Langstroth 10-Frame",
            "queen_status": "Marked - Vigorous",
            "colony_strength": "Strong",
            "health_status": "Healthy",
        })
        assert hive_res.status_code == 200, hive_res.text
        hive_id = hive_res.json()["id"]

        insp_res = client.post("/api/beekeeping/inspections", headers=bk_headers, json={
            "beehive_id": hive_id,
            "inspection_date": "2026-12-01",
            "inspector_name": "WF16 Beekeeper",
            "queen_seen": True,
            "honey_stores_kg": 18.0,
        })
        assert insp_res.status_code == 200, insp_res.text

        iot_reg = client.post("/api/iot/devices", headers=bk_headers, json={
            "device_serial": dev_serial,
            "device_name": "WF16 Hive Sensor",
            "apiary_id": apiary_id,
            "beehive_id": hive_id,
        })
        assert iot_reg.status_code == 200, iot_reg.text
        iot_key = iot_reg.json()["api_key"]
        tel_in = client.post("/api/iot/telemetry", json={
            "api_key": iot_key,
            "device_serial": dev_serial,
            "temperature_c": 38.2,  # triggers TEMP_HIGH_RISK notification
            "humidity_percent": 58.0,
            "weight_kg": 46.5,
        })
        assert tel_in.status_code == 200 and "TEMP_HIGH_RISK" in tel_in.json()["alert_status"]
        print("✅ Step 4: Add beehives, log inspection, register IoT ESP32 & verify anomaly alert: PASSED")

        # STEPS 5 & 6: Record harvest & create unique honey batch (with validated certificate upload)
        valid_pdf = b"%PDF-1.4\n%WF16 Lab Doc"
        up_pdf = client.post("/api/batches/upload", headers=bk_headers, json={
            "filename": "wf16_doc.pdf",
            "content_base64": base64.b64encode(valid_pdf).decode(),
            "category": "certificate",
        })
        assert up_pdf.status_code == 200
        uploaded_urls.append(up_pdf.json()["url"])

        batch_res = client.post("/api/batches", headers=bk_headers, json={
            "batch_id": batch_id,
            "product_name": "WF16 Pure Sahyadri Acacia Honey",
            "apiary_id": apiary_id,
            "honey_variety": "Acacia",
            "harvest_date": "2026-12-02",
            "harvest_location": "Sirsi, Karnataka",
            "harvest_quantity_kg": 42.5,
            "lab_certificate_url": up_pdf.json()["url"],
            "register_on_blockchain": False,
            "is_public": True,
        })
        assert batch_res.status_code == 200, batch_res.text
        assert batch_res.json()["current_stage"] in {"Draft", "Harvested"}
        print("✅ Steps 5-6: Record harvest & create unique honey batch: PASSED")

        # STEP 7: Assign batch to processor (and distributor)
        assign_res = client.post(f"/api/batches/{batch_id}/assign", headers=bk_headers, json={
            "processor_id": proc_id,
            "distributor_id": dist_id,
        })
        assert assign_res.status_code == 200, assign_res.text
        assert assign_res.json()["assigned_processor_id"] == proc_id
        print("✅ Step 7: Assign batch to processor & distributor: PASSED")

        # STEPS 8 & 9: Accept, record processing & submit quality documents (must remain Unverified!)
        acc_res = client.post(f"/api/processor/batches/{batch_id}/accept", headers=proc_headers)
        assert acc_res.status_code == 200 and acc_res.json()["current_stage"] == "Processing"

        # Packaging must be blocked before Admin approval
        premature_pack = client.post(f"/api/processor/batches/{batch_id}/packaging", headers=proc_headers, json={
            "packaging_date": "2026-12-03", "bottle_count": 80, "bottle_size_g": 500, "best_before_date": "2028-12-03"
        })
        assert premature_pack.status_code == 400

        proc_res = client.post(f"/api/processor/batches/{batch_id}/process-and-test", headers=proc_headers, json={
            "processor_name": "WF16 Bio-Refinery",
            "processing_date": "2026-12-03",
            "filtration_method": "Cold Micro-Filtration",
            "temperature_c": 31.5,
            "moisture_percent": 17.1,
            "fructose_glucose_ratio": 1.38,
            "acidity_meq_kg": 18.0,
            "hmf_value_mg_kg": 4.2,
            "diastase_activity_dn": 25.0,
            "lab_name": "Eurofins Lab",
            "testing_date": "2026-12-03",
            "certificate_number": f"CERT-WF16-{suffix}",
            "lab_report_url": up_pdf.json()["url"],
        })
        assert proc_res.status_code == 200, proc_res.text
        qr_id = proc_res.json()["quality_report_id"]
        assert proc_res.json()["quality_review_status"] == "Submitted"
        assert proc_res.json()["is_independently_verified"] is False

        # Public verify before review must honestly say NOT independently verified
        pre_ver = client.get(f"/api/batches/verify/{batch_id}").json()
        assert pre_ver["processing_record"]["is_independently_verified"] is False
        assert pre_ver["processing_record"]["review_status"] == "Submitted"
        print("✅ Steps 8-9: Record processing & submit quality documents (unverified until reviewed): PASSED")

        # STEP 10: Admin reviews & approves the quality report + approves batch + processor packages
        rev_1 = client.post(f"/api/admin/quality-reports/{qr_id}/review", headers=adm_headers, json={"status": "Under Review"})
        assert rev_1.status_code == 200
        rev_2 = client.post(f"/api/admin/quality-reports/{qr_id}/review", headers=adm_headers, json={"status": "Verified", "notes": "ISO verified"})
        assert rev_2.status_code == 200 and rev_2.json()["is_independently_verified"] is True

        adm_app = client.post(f"/api/admin/batches/{batch_id}/approve", headers=adm_headers)
        assert adm_app.status_code == 200

        pack_res = client.post(f"/api/processor/batches/{batch_id}/packaging", headers=proc_headers, json={
            "packaging_date": "2026-12-03", "bottle_count": 85, "bottle_size_g": 500, "best_before_date": "2028-12-03"
        })
        assert pack_res.status_code == 200 and pack_res.json()["current_stage"] == "Packaged"
        print("✅ Step 10: Admin approves quality report & batch + processor packaging: PASSED")

        # STEP 11: Register batch records on blockchain (real local Hardhat EVM tx)
        bc_res = client.post(f"/api/batches/{batch_id}/register-blockchain", headers=bk_headers)
        assert bc_res.status_code == 200, bc_res.text
        assert bc_res.json()["is_blockchain_registered"] is True
        assert bc_res.json()["blockchain_status"] == "Confirmed"
        assert bc_res.json()["blockchain_tx_hash"].startswith("0x")
        print("✅ Step 11: Register batch records on blockchain smart contract: PASSED")

        # STEP 12: Generate QR code
        qr_img_res = client.get(f"/api/batches/{batch_id}/qrcode")
        assert qr_img_res.status_code == 200 and qr_img_res.headers.get("content-type") == "image/png"
        print("✅ Step 12: Generate QR code PNG: PASSED")

        # STEPS 13 & 14: Open public QR verification page (no login) & verify record hash
        pub_ver = client.get(f"/api/batches/verify/{batch_id}")
        assert pub_ver.status_code == 200
        pub_data = pub_ver.json()
        assert pub_data["cryptographic_proof"]["is_authentic"] is True
        assert pub_data["cryptographic_proof"]["blockchain_verified"] is True
        assert pub_data["cryptographic_proof"]["match"] is True
        assert pub_data["processing_record"]["is_independently_verified"] is True
        assert "email" not in pub_data.get("beekeeper", {})  # No private user info leaked
        print("✅ Steps 13-14: Public QR verification & live on-chain SHA-256 hash verification: PASSED")

        # STEP 15: Record warehouse intake, dispatch & delivery
        recv_res = client.post(f"/api/distributor/batches/{batch_id}/receive", headers=dist_headers, json={
            "warehouse_name": "WF16 Hub", "warehouse_location": "Bengaluru Hub"
        })
        assert recv_res.status_code == 200
        disp_res = client.post(f"/api/distributor/batches/{batch_id}/dispatch", headers=dist_headers, json={
            "to_actor_name": "Organic Store", "to_actor_role": "Retailer",
            "carrier_name": "GreenChain Carrier", "vehicle_id": "KA-01-COLD-99",
            "from_location": "Bengaluru Hub", "to_location": "Mysuru Retail"
        })
        assert disp_res.status_code == 200 and disp_res.json()["current_stage"] == "Distributed"

        deliv_res = client.post(f"/api/distributor/batches/{batch_id}/deliver", headers=dist_headers, json={
            "location": "Mysuru Organic Store", "recipient_name": "Ananya Store Mgr"
        })
        assert deliv_res.status_code == 200 and deliv_res.json()["current_stage"] == "Delivered"
        print("✅ Step 15: Distributor warehouse receive, dispatch & delivery: PASSED")

        # STEP 16: Customer sees complete updated traceability timeline & all 8 PDF/Excel reports export cleanly
        final_ver = client.get(f"/api/batches/verify/{batch_id}").json()
        assert final_ver["current_stage"] == "Delivered"
        stages_seen = {ev["stage"] for ev in final_ver["events"]}
        assert {"Harvested", "Processing", "Quality Testing", "Approved", "Packaged", "Distributed", "Delivered"}.issubset(stages_seen)

        for rtype in [
            "honey_production", "apiary_inspection", "beekeeper_activity",
            "batch_traceability", "quality_testing", "blockchain_transactions",
            "distribution", "iot_monitoring",
        ]:
            assert client.get(f"/api/reports/export/{rtype}/pdf", headers=adm_headers).status_code == 200
            assert client.get(f"/api/reports/export/{rtype}/excel", headers=adm_headers).status_code == 200
        print("✅ Step 16: Customer full timeline verified + all 8 PDF & Excel compliance exports: PASSED")

        # Cleanup temporary test records & files
        db = SessionLocal()
        try:
            dev_row = db.query(IoTDevice).filter(IoTDevice.device_serial == dev_serial).first()
            if dev_row:
                db.delete(dev_row)
            b_row = db.query(HoneyBatch).filter(HoneyBatch.batch_id == batch_id).first()
            if b_row:
                db.delete(b_row)
            db.commit()
            for em in (bk_email, proc_email, dist_email, cust_email):
                u_row = db.query(User).filter(User.email == em).first()
                if u_row:
                    for ap in db.query(Apiary).filter(Apiary.beekeeper_id == u_row.id).all():
                        db.delete(ap)
                    if u_row.beekeeper_profile:
                        db.delete(u_row.beekeeper_profile)
                    db.delete(u_row)
            db.commit()
        finally:
            db.close()

        for rel_url in uploaded_urls:
            fpath = os.path.join(settings.STORAGE_DIR, rel_url.replace("/storage/", ""))
            if os.path.exists(fpath):
                os.remove(fpath)
        qr_file = os.path.join(settings.STORAGE_DIR, "qrcodes", f"qr_{batch_id}.png")
        if os.path.exists(qr_file):
            os.remove(qr_file)

        print("\n🎉 ALL 16 BUSINESS WORKFLOW STEPS & COMPLIANCE EXPORTS PASSED WITH 100% SUCCESS!")
    finally:
        node_proc.terminate()
        try:
            node_proc.wait(timeout=5)
        except Exception:
            node_proc.kill()
        if not had_deployed_before and os.path.exists(deployed_meta_path):
            os.remove(deployed_meta_path)


if __name__ == "__main__":
    run_16_step_workflow()
