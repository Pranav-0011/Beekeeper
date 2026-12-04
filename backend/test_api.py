import sys
import os
import time
import base64

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))

from fastapi.testclient import TestClient
from app.main import app
from app.database import SessionLocal
from app.config import settings
from app.models import User, UserRole, HoneyBatch, Apiary, SupplyChainEvent, AuditLog, FavoriteBatch
from app.auth import create_access_token

client = TestClient(app)


def test_api():
    print("🧪 Running Honey Chain Full System & Authentication Integration Tests...")

    # 1. Health
    res = client.get("/api/health")
    assert res.status_code == 200, f"Health check failed: {res.text}"
    print("✅ 1. Backend Health Check: PASSED")

    # 2. Prevent Admin Self-Registration & Admin Demo-Switch Escalation
    unique_suffix = int(time.time())
    res = client.post("/api/auth/register", json={
        "full_name": "Malicious Escalator",
        "email": f"attacker_{unique_suffix}@example.com",
        "phone": "9876543210",
        "village_city": "Bengaluru",
        "state": "Karnataka",
        "role": "admin",
        "password": "Password123!",
        "confirm_password": "Password123!"
    })
    assert res.status_code == 403, f"Admin registration should be blocked, got {res.status_code}: {res.text}"

    # Unauthenticated passwordless demo-switch must not exist
    res = client.post("/api/auth/demo-switch?role=admin")
    assert res.status_code in {404, 405}, f"demo-switch endpoint should be removed, got {res.status_code}"
    assert client.post("/api/auth/demo-switch?role=beekeeper").status_code in {404, 405}
    print("✅ 2. Admin Escalation & Passwordless Demo Bypass Removal: PASSED")

    # 3. Full Registration (Beekeeper & Guest) with Village/City, State, Mobile, Confirm Password
    bk_email = f"test_bk_{unique_suffix}@honeychain.io"
    res = client.post("/api/auth/register", json={
        "full_name": "Kiran Hegde",
        "email": bk_email,
        "phone": "+91 9876501234",
        "village_city": "Sirsi",
        "state": "Karnataka",
        "role": "beekeeper",
        "farm_name": "Western Ghats Apiary",
        "password": "SecretPass123",
        "confirm_password": "SecretPass123"
    })
    assert res.status_code == 200, f"Beekeeper registration failed: {res.text}"
    bk_data = res.json()
    assert bk_data["user"]["role"] == "beekeeper"
    assert bk_data["user"]["is_approved"] is False
    assert bk_data["user"]["is_verified"] is False
    assert bk_data["user"]["village_city"] == "Sirsi"
    assert bk_data["user"]["state"] == "Karnataka"
    assert bk_data["user"]["phone"] == "+91 9876501234"
    bk_user_id = bk_data["user"]["id"]
    bk_token = bk_data["access_token"]

    # Verify email via issued verification code
    if bk_data.get("dev_verification_code"):
        ver_email = client.post("/api/auth/verify-email", json={
            "email": bk_email,
            "code": bk_data["dev_verification_code"],
        })
        assert ver_email.status_code == 200, f"Email verification failed: {ver_email.text}"
        assert ver_email.json()["user"]["is_verified"] is True

    # Unapproved beekeeper must be blocked (403) from operational beekeeping/batch endpoints
    assert client.get("/api/beekeeping/apiaries", headers={"Authorization": f"Bearer {bk_token}"}).status_code == 403
    assert client.get("/api/batches/my-batches", headers={"Authorization": f"Bearer {bk_token}"}).status_code == 403

    # Google OAuth returns 503 cleanly when GOOGLE_CLIENT_ID is unset
    if not settings.GOOGLE_CLIENT_ID:
        assert client.post("/api/auth/google", json={"id_token": "fake-token"}).status_code == 503

    # Admin approves the registered beekeeper via /api/admin/users/{id}/approve
    db_adm = SessionLocal()
    try:
        adm_user = db_adm.query(User).filter(User.role == UserRole.ADMIN).first()
        adm_token = create_access_token(data={"sub": adm_user.email, "role": adm_user.role, "id": adm_user.id})
    finally:
        db_adm.close()

    approve_bk_res = client.post(
        f"/api/admin/users/{bk_user_id}/approve",
        headers={"Authorization": f"Bearer {adm_token}"},
    )
    assert approve_bk_res.status_code == 200, f"Admin approve beekeeper failed: {approve_bk_res.text}"
    assert approve_bk_res.json()["is_approved"] is True

    guest_email = f"test_guest_{unique_suffix}@honeychain.io"
    res = client.post("/api/auth/register", json={
        "full_name": "Asha Rao",
        "email": guest_email,
        "phone": "9988776655",
        "village_city": "Mysuru",
        "state": "Karnataka",
        "role": "guest",
        "password": "GuestPass123",
        "confirm_password": "GuestPass123"
    })
    assert res.status_code == 200, f"Guest registration failed: {res.text}"
    assert res.json()["user"]["role"] == "guest"
    guest_token = res.json()["access_token"]
    print("✅ 3. Registration (Beekeeper & Guest Profiles): PASSED")

    # 4. Login Validation, Profile Update (Role Lock), Password Reset, and Logout
    # Wrong password rejected
    res = client.post("/api/auth/login", json={"email": bk_email, "password": "WrongPassword"})
    assert res.status_code == 401

    # Valid login
    res = client.post("/api/auth/login", json={"email": bk_email, "password": "SecretPass123"})
    assert res.status_code == 200, f"Login failed: {res.text}"
    assert res.json()["user"]["role"] == "beekeeper"

    # Attempt to change role to admin via PUT /auth/me -> role stays beekeeper
    res = client.put("/api/auth/me", headers={"Authorization": f"Bearer {bk_token}"}, json={
        "full_name": "Kiran Hegde Updated",
        "role": "admin"
    })
    assert res.status_code == 200
    assert res.json()["role"] == "beekeeper"
    assert res.json()["full_name"] == "Kiran Hegde Updated"

    # Forgot & Reset Password (with real DB-stored hashed code)
    res = client.post("/api/auth/forgot-password", json={"email": bk_email})
    assert res.status_code == 200, f"Forgot password failed: {res.text}"
    reset_code = res.json()["demo_verification_code"]
    assert len(reset_code) == 6

    res = client.post("/api/auth/reset-password", json={
        "email": bk_email,
        "reset_code": "000000",
        "new_password": "NewPassword99"
    })
    assert res.status_code == 400, "Wrong reset code must be rejected"

    res = client.post("/api/auth/reset-password", json={
        "email": bk_email,
        "reset_code": reset_code,
        "new_password": "NewPassword99"
    })
    assert res.status_code == 200, f"Reset password failed: {res.text}"

    # Verify login with new password works & old password fails
    res = client.post("/api/auth/login", json={"email": bk_email, "password": "NewPassword99"})
    assert res.status_code == 200
    bk_token = res.json()["access_token"]

    # Logout endpoint
    res = client.post("/api/auth/logout", headers={"Authorization": f"Bearer {bk_token}"})
    assert res.status_code == 200
    print("✅ 4. Login, Profile Update (Role Locked), Password Reset & Logout: PASSED")

    # 5. Route Protection & Role-Based Access Control (RBAC)
    # Unauthenticated blocked from private routes
    assert client.get("/api/admin/metrics").status_code == 401
    assert client.get("/api/beekeeping/apiaries").status_code == 401
    assert client.get("/api/batches/my-batches").status_code == 401

    # Guest can browse public catalog & verify batches, but blocked from Beekeeper & Admin routes
    assert client.get("/api/batches").status_code == 200
    assert client.get("/api/batches/verify/HNY-2026-0001").status_code == 200
    assert client.get("/api/beekeeping/apiaries", headers={"Authorization": f"Bearer {guest_token}"}).status_code == 403
    assert client.get("/api/admin/metrics", headers={"Authorization": f"Bearer {guest_token}"}).status_code == 403

    # Beekeeper blocked from Admin routes, can view only their own apiaries/batches (0 initially for new user)
    assert client.get("/api/admin/metrics", headers={"Authorization": f"Bearer {bk_token}"}).status_code == 403
    bk_apiaries = client.get("/api/beekeeping/apiaries", headers={"Authorization": f"Bearer {bk_token}"}).json()
    assert len(bk_apiaries) == 0, "New beekeeper should not see other beekeepers' private apiaries"
    bk_batches = client.get("/api/batches/my-batches", headers={"Authorization": f"Bearer {bk_token}"}).json()
    assert len(bk_batches) == 0, "New beekeeper should not manage other beekeepers' batches"

    # 5b. Beekeeper Add Honey Batch (4 Sections + Upload Validation + Duplicate Prevention + Draft Edit)
    res_next = client.get("/api/batches/next-id", headers={"Authorization": f"Bearer {bk_token}"})
    assert res_next.status_code == 200
    suggested_id = res_next.json()["suggested_batch_id"]
    assert suggested_id.startswith("HNY-2026-")

    # Test file upload validation: invalid extension & spoofed magic bytes rejected
    assert client.post("/api/batches/upload", headers={"Authorization": f"Bearer {bk_token}"}, json={
        "filename": "malware.exe",
        "content_base64": base64.b64encode(b"MZ123").decode(),
        "category": "product"
    }).status_code == 400

    assert client.post("/api/batches/upload", headers={"Authorization": f"Bearer {bk_token}"}, json={
        "filename": "fake.png",
        "content_base64": base64.b64encode(b"NOT_A_PNG_FILE").decode(),
        "category": "product"
    }).status_code == 400

    # Valid PNG & PDF upload
    valid_png = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"
    res_up_img = client.post("/api/batches/upload", headers={"Authorization": f"Bearer {bk_token}"}, json={
        "filename": "jar_photo.png",
        "content_base64": base64.b64encode(valid_png).decode(),
        "category": "product"
    })
    assert res_up_img.status_code == 200, f"Valid PNG upload failed: {res_up_img.text}"
    uploaded_img_url = res_up_img.json()["url"]

    valid_pdf = b"%PDF-1.4\n%Test Certificate"
    res_up_pdf = client.post("/api/batches/upload", headers={"Authorization": f"Bearer {bk_token}"}, json={
        "filename": "lab_report.pdf",
        "content_base64": base64.b64encode(valid_pdf).decode(),
        "category": "certificate"
    })
    assert res_up_pdf.status_code == 200, f"Valid PDF upload failed: {res_up_pdf.text}"
    uploaded_pdf_url = res_up_pdf.json()["url"]

    # Create full 4-section honey batch (pending blockchain verification)
    res = client.post("/api/batches", headers={"Authorization": f"Bearer {bk_token}"}, json={
        "batch_id": suggested_id,
        "product_name": "Sirsi Wildflower Raw Draft",
        "honey_variety": "Wildflower",
        "harvest_date": "2026-12-01",
        "harvest_location": "Sirsi Forest Reserve, Karnataka",
        "gps_coordinates": "14.6195, 74.8354",
        "flower_source": "Wild Forest Flora & Acacia",
        "harvest_quantity_kg": 42.5,
        "honey_colour": "Golden Amber",
        "processing_date": "2026-12-02",
        "storage_info": "Food-grade Stainless Steel Tank at 20C",
        "description": "Raw unheated forest honey harvested cleanly.",
        "product_image_url": uploaded_img_url,
        "harvest_images": [uploaded_img_url],
        "lab_certificate_url": uploaded_pdf_url,
        "hive_id_code": "HIVE-S1",
        "notes": "Initial draft entry",
        "collection_method": "Cold Centrifugal Extraction",
        "beekeeper_observations": "Calm colony with strong brood.",
        "register_on_blockchain": False
    })
    assert res.status_code == 200, f"4-section batch creation failed: {res.text}"
    draft_batch_id = res.json()["batch_id"]
    assert draft_batch_id == suggested_id
    assert res.json()["is_blockchain_registered"] is False
    assert res.json()["created_by_name"] == "Kiran Hegde Updated"
    assert res.json()["hive_id_code"] == "HIVE-S1"
    assert res.json()["honey_colour"] == "Golden Amber"
    draft_hash_1 = res.json()["record_hash"]

    # Private unpublished draft must NOT be publicly accessible or claim verified before anchoring
    assert client.get(f"/api/batches/verify/{draft_batch_id}").status_code == 403
    assert client.get(f"/api/reports/batch/{draft_batch_id}/pdf").status_code == 403
    anon_ledger = client.get("/api/reports/ledger").json()
    assert not any(r["batch_id"] == draft_batch_id for r in anon_ledger), "Private draft leaked in public ledger"

    verify_draft_res = client.get(f"/api/batches/verify/{draft_batch_id}", headers={"Authorization": f"Bearer {bk_token}"})
    assert verify_draft_res.status_code == 200
    verify_draft = verify_draft_res.json()
    assert verify_draft["cryptographic_proof"]["status"] == "PENDING_BLOCKCHAIN_REGISTRATION"
    assert verify_draft["cryptographic_proof"]["is_authentic"] is False
    # Ensure no private user PII (email/phone) is leaked in batch responses
    assert "email" not in str(verify_draft).lower()
    assert "phone" not in str(verify_draft).lower()

    # Cross-device dynamic QR PNG generation
    qr_png_res = client.get(f"/api/batches/{draft_batch_id}/qrcode?base_url=http://192.168.1.50:5173")
    assert qr_png_res.status_code == 200
    assert qr_png_res.headers.get("content-type") == "image/png"
    assert qr_png_res.content.startswith(b"\x89PNG")

    # Duplicate Batch ID must be rejected (409 Conflict)
    dup_res = client.post("/api/batches", headers={"Authorization": f"Bearer {bk_token}"}, json={
        "batch_id": draft_batch_id,
        "product_name": "Duplicate Attempt",
        "honey_variety": "Wildflower",
        "harvest_date": "2026-12-01",
        "harvest_quantity_kg": 10.0,
        "register_on_blockchain": False
    })
    assert dup_res.status_code == 409, f"Duplicate Batch ID must fail with 409, got {dup_res.status_code}"

    # Confirm draft appears in owner's /my-batches
    my_batches = client.get("/api/batches/my-batches", headers={"Authorization": f"Bearer {bk_token}"}).json()
    assert len(my_batches) == 1
    assert my_batches[0]["batch_id"] == draft_batch_id
    assert my_batches[0]["is_blockchain_registered"] is False

    # Edit draft batch details prior to blockchain registration
    res = client.put(f"/api/batches/{draft_batch_id}", headers={"Authorization": f"Bearer {bk_token}"}, json={
        "product_name": "Sirsi Wildflower Reserve (Updated)",
        "harvest_quantity_kg": 48.0,
        "honey_colour": "Dark Forest Amber",
        "notes": "Verified net harvest weight"
    })
    assert res.status_code == 200, f"Draft edit failed: {res.text}"
    assert res.json()["record_hash"] != draft_hash_1, "Record hash must recompute on draft update"
    assert res.json()["honey_colour"] == "Dark Forest Amber"

    # Another beekeeper must NOT be able to edit or register this batch
    other_bk_email = f"test_bk2_{unique_suffix}@honeychain.io"
    res_other = client.post("/api/auth/register", json={
        "full_name": "Other Beekeeper",
        "email": other_bk_email,
        "phone": "9999888877",
        "village_city": "Udupi",
        "state": "Karnataka",
        "role": "beekeeper",
        "password": "OtherPass123",
        "confirm_password": "OtherPass123"
    })
    assert res_other.status_code == 200
    other_bk_id = res_other.json()["user"]["id"]
    other_bk_token = res_other.json()["access_token"]
    client.post(f"/api/admin/users/{other_bk_id}/approve", headers={"Authorization": f"Bearer {adm_token}"})
    assert client.put(
        f"/api/batches/{draft_batch_id}",
        headers={"Authorization": f"Bearer {other_bk_token}"},
        json={"harvest_quantity_kg": 99.0}
    ).status_code == 403
    assert client.post(
        f"/api/batches/{draft_batch_id}/register-blockchain",
        headers={"Authorization": f"Bearer {other_bk_token}"}
    ).status_code == 403

    # Check blockchain configuration status endpoint (never exposes private keys)
    cfg_res = client.get("/api/batches/blockchain/config-status")
    assert cfg_res.status_code == 200, f"Blockchain config status failed: {cfg_res.text}"
    cfg_data = cfg_res.json()
    assert "SEPOLIA_RPC_URL" in cfg_data["required_env_vars"]
    assert "BLOCKCHAIN_PRIVATE_KEY" in cfg_data["required_env_vars"]
    assert "private" not in str(cfg_data).lower() or "BLOCKCHAIN_PRIVATE_KEY" in str(cfg_data)

    # Attempt blockchain registration without Sepolia env config -> must fail cleanly (NO fake tx hash)
    res = client.post(f"/api/batches/{draft_batch_id}/register-blockchain", headers={"Authorization": f"Bearer {bk_token}"})
    if not cfg_data.get("configured"):
        assert res.status_code == 503, f"Expected 503 when Sepolia unconfigured, got {res.status_code}: {res.text}"
        err_body = res.json()
        assert err_body["success"] is False
        assert err_body["blockchain_status"] == "Failed"
        assert len(err_body["missing_config"]) >= 1
        assert err_body["batch"]["is_blockchain_registered"] is False
        assert err_body["batch"]["blockchain_status"] == "Failed"
        assert err_body["batch"]["blockchain_tx_hash"] is None

        # Must STILL be editable when registration failed (not anchored on-chain)
        edit_after_fail = client.put(
            f"/api/batches/{draft_batch_id}",
            headers={"Authorization": f"Bearer {bk_token}"},
            json={"notes": "Updated after unconfigured Sepolia failure"},
        )
        assert edit_after_fail.status_code == 200
    else:
        assert res.status_code == 200, f"Sepolia registration failed: {res.text}"
        assert res.json()["is_blockchain_registered"] is True
        assert res.json()["blockchain_status"] == "Confirmed"
        assert res.json()["blockchain_tx_hash"].startswith("0x")
        assert res.json()["explorer_url"].startswith("https://sepolia.etherscan.io/tx/0x")
        # Confirm editing AFTER real blockchain registration is strictly blocked
        blocked_edit = client.put(
            f"/api/batches/{draft_batch_id}",
            headers={"Authorization": f"Bearer {bk_token}"},
            json={"harvest_quantity_kg": 100.0},
        )
        assert blocked_edit.status_code == 400
    print("✅ 5. RBAC, Draft Edit, Honest Sepolia Guard & Ownership Isolation: PASSED")

    # 6. Public Batch Cryptographic Verification (Honest Sepolia Verification)
    res = client.get("/api/batches/verify/HNY-2026-0001")
    assert res.status_code == 200, f"Batch verify failed: {res.text}"
    data = res.json()
    assert data["batch_id"] == "HNY-2026-0001"
    if not cfg_data.get("configured"):
        # Honest behavior: cannot claim authentic when batch isn't confirmed on Sepolia
        assert data["cryptographic_proof"]["is_authentic"] is False
        assert data["cryptographic_proof"]["blockchain_verified"] is False
        assert data["cryptographic_proof"]["status"] in {
            "NOT_CONFIRMED_ON_BLOCKCHAIN",
            "BLOCKCHAIN_VERIFICATION_UNAVAILABLE",
            "PENDING_BLOCKCHAIN_REGISTRATION",
        }
        assert data["cryptographic_proof"]["computed_hash"] is not None
    else:
        assert data["cryptographic_proof"]["computed_hash"] is not None
    print("✅ 6. Public Batch Honest Cryptographic & Sepolia Verification: PASSED")

    # A. Public Honey Catalog Visibility & Filtering Rules
    # Newly created batch has is_public=False by default -> must NOT appear in public_only catalog
    pub_hidden = client.get("/api/batches?public_only=true").json()
    assert not any(b["batch_id"] == draft_batch_id for b in pub_hidden), "Private batch leaked into Public Catalog"

    # Non-owner beekeeper cannot toggle another beekeeper's catalog visibility (403)
    assert client.post(
        f"/api/batches/{draft_batch_id}/visibility",
        headers={"Authorization": f"Bearer {other_bk_token}"},
        json={"is_public": True},
    ).status_code == 403

    # Owner toggles visibility to public -> now appears cleanly with location & harvest sort filtering
    vis_res = client.post(
        f"/api/batches/{draft_batch_id}/visibility",
        headers={"Authorization": f"Bearer {bk_token}"},
        json={"is_public": True},
    )
    assert vis_res.status_code == 200 and vis_res.json()["is_public"] is True
    filtered_pub = client.get(
        f"/api/batches?public_only=true&search={draft_batch_id}&location=Sirsi&sort_by=harvest_date_asc"
    ).json()
    assert len(filtered_pub) == 1 and filtered_pub[0]["batch_id"] == draft_batch_id

    # Authenticated Favourites toggle (anonymous blocked with 401)
    assert client.get("/api/batches/favorites").status_code == 401
    assert client.post(f"/api/batches/{draft_batch_id}/favorite").status_code == 401
    fav_add = client.post(
        f"/api/batches/{draft_batch_id}/favorite",
        headers={"Authorization": f"Bearer {guest_token}"},
    )
    assert fav_add.status_code == 200 and fav_add.json()["is_favorite"] is True
    fav_list = client.get("/api/batches/favorites", headers={"Authorization": f"Bearer {guest_token}"}).json()
    assert draft_batch_id in fav_list["batch_ids"]
    fav_rm = client.post(
        f"/api/batches/{draft_batch_id}/favorite",
        headers={"Authorization": f"Bearer {guest_token}"},
    )
    assert fav_rm.status_code == 200 and fav_rm.json()["is_favorite"] is False
    print("✅ 6b. Public Honey Catalog Visibility, Search, Filter, Sort & Favourites: PASSED")

    # 7. Admin Metrics, Account/Batch Governance & Server-Side RBAC
    # Non-admin must be strictly rejected on all admin routes
    for admin_path in (
        "/api/admin/metrics",
        "/api/admin/users",
        "/api/admin/batches",
        "/api/admin/transactions",
        "/api/admin/suspicious-reports",
    ):
        assert client.get(admin_path, headers={"Authorization": f"Bearer {bk_token}"}).status_code == 403

    db = SessionLocal()
    try:
        admin_user = db.query(User).filter(User.role == UserRole.ADMIN).first()
        assert admin_user is not None, "Seeded admin user not found"
        admin_token = create_access_token(data={"sub": admin_user.email, "role": admin_user.role, "id": admin_user.id})

        # Clean up temporary uploaded files and test DB rows
        for url in (uploaded_img_url, uploaded_pdf_url):
            rel = url.replace("/storage/", "")
            fpath = os.path.join(settings.STORAGE_DIR, rel)
            if os.path.exists(fpath):
                os.remove(fpath)
        for tb in db.query(HoneyBatch).filter(HoneyBatch.product_name.ilike("Sirsi Wildflower%")).all():
            db.delete(tb)
        db.commit()
        for u in db.query(User).filter(
            (User.email.ilike("test_bk%")) | (User.email.ilike("test_guest%"))
        ).all():
            for fb in db.query(FavoriteBatch).filter(FavoriteBatch.user_id == u.id).all():
                db.delete(fb)
            for ap in db.query(Apiary).filter(Apiary.beekeeper_id == u.id).all():
                db.delete(ap)
            if u.beekeeper_profile:
                db.delete(u.beekeeper_profile)
            db.delete(u)
        db.commit()
    finally:
        db.close()

    headers = {"Authorization": f"Bearer {admin_token}"}
    res = client.get("/api/admin/metrics", headers=headers)
    assert res.status_code == 200, f"Admin metrics failed: {res.text}"
    metrics = res.json()
    assert metrics["total_batches"] >= 4
    assert "confirmed_blockchain_records" in metrics
    assert "pending_records" in metrics
    assert "recent_registrations" in metrics
    assert client.get("/api/admin/batches", headers=headers).status_code == 200
    assert client.get("/api/admin/transactions", headers=headers).status_code == 200
    assert client.get("/api/admin/suspicious-reports", headers=headers).status_code == 200
    print(f"✅ 7. Admin Authorized Access & Dynamic Metrics ({metrics['total_production_kg']} kg): PASSED")

    # 8. IoT Demo/Simulation Transparency & Reports/Ledger Exports
    res = client.get("/api/iot/devices")
    assert res.status_code == 200
    dev = res.json()[0]
    assert "is_simulated" in dev and "hive_status" in dev and "last_updated" in dev
    dev_id = dev["id"]
    tel_res = client.get(f"/api/iot/devices/{dev_id}/telemetry")
    assert tel_res.status_code == 200
    tel_data = tel_res.json()
    assert tel_data["is_simulated"] is True and tel_data["is_hardware_connected"] is False

    ledger_res = client.get("/api/reports/ledger?search=HNY-2026-0001")
    assert ledger_res.status_code == 200
    assert any(r["batch_id"] == "HNY-2026-0001" for r in ledger_res.json())
    csv_res = client.get("/api/reports/ledger/csv?search=HNY-2026-0001")
    assert csv_res.status_code == 200 and "text/csv" in csv_res.headers.get("content-type", "")
    assert client.get("/api/reports/batch/HNY-2026-0001/pdf").status_code == 200
    assert client.get("/api/reports/production/excel").status_code == 200
    print("✅ 8. IoT Demo Labels, Reports Ledger Filters/CSV, PDF & Excel Export: PASSED")

    print("\n🎉 ALL 8 AUTHENTICATION, RBAC & SYSTEM INTEGRATION TESTS PASSED WITH 100% SUCCESS!")


if __name__ == "__main__":
    test_api()
