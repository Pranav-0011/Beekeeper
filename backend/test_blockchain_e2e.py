"""
End-to-End Blockchain Registration & Error Handling Verification Suite.
Spins up an ephemeral local Hardhat EVM node, deploys HoneyTraceability.sol,
and tests the complete Python -> ethersBridge.js -> Solidity EVM -> SQLite DB -> verifyBatch() lifecycle,
alongside invalid contract, zero-ETH wallet, RPC failure, and duplicate-batch guards.
"""
import json
import os
import subprocess
import sys
import time
import urllib.request

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BLOCKCHAIN_DIR = os.path.join(ROOT_DIR, "blockchain")
sys.path.insert(0, os.path.join(ROOT_DIR, "backend"))

# Hardhat deterministic Account #0 test key (publicly known Hardhat dev key #0, local node only)
HARDHAT_DEV_KEY_0 = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"
# Fresh unfunded random private key (never funded on local node)
UNFUNDED_KEY = "0x" + "11" * 32
LOCAL_RPC = "http://127.0.0.1:8545"


def wait_for_rpc(url: str, timeout: float = 20.0):
    deadline = time.time() + timeout
    payload = json.dumps({"jsonrpc": "2.0", "method": "eth_blockNumber", "params": [], "id": 1}).encode()
    while time.time() < deadline:
        try:
            req = urllib.request.Request(url, data=payload, headers={"Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=2) as resp:
                if resp.status == 200:
                    return
        except Exception:
            time.sleep(0.4)
    raise RuntimeError("Local Hardhat EVM node did not become ready in time.")


def run_e2e():
    print("Starting ephemeral local Hardhat EVM node for E2E verification...")
    npx_cmd = "npx.cmd" if os.name == "nt" else "npx"
    node_proc = subprocess.Popen(
        [npx_cmd, "hardhat", "node", "--port", "8545"],
        cwd=BLOCKCHAIN_DIR,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    deployed_meta_path = os.path.join(BLOCKCHAIN_DIR, "deployedContract.json")
    had_deployed_before = os.path.exists(deployed_meta_path)

    try:
        wait_for_rpc(LOCAL_RPC, timeout=25.0)
        print("Local Hardhat EVM node ready on http://127.0.0.1:8545")

        dep = subprocess.run(
            [npx_cmd, "hardhat", "run", "scripts/deploy.js", "--network", "localhost"],
            cwd=BLOCKCHAIN_DIR,
            capture_output=True,
            text=True,
        )
        if dep.returncode != 0:
            raise RuntimeError(f"Deploy failed ({dep.returncode}):\nSTDOUT: {dep.stdout}\nSTDERR: {dep.stderr}")
        with open(deployed_meta_path, "r", encoding="utf-8") as fp:
            deployed_info = json.load(fp)
        contract_address = deployed_info["address"]
        print(f"Deployed HoneyTraceability locally to: {contract_address}")

        # Configure process env for real EVM testing
        os.environ["SEPOLIA_RPC_URL"] = LOCAL_RPC
        os.environ["WEB3_RPC_URL"] = LOCAL_RPC
        os.environ["CONTRACT_ADDRESS"] = contract_address
        os.environ["BLOCKCHAIN_PRIVATE_KEY"] = HARDHAT_DEV_KEY_0

        from fastapi.testclient import TestClient
        from app.main import app
        from app.database import SessionLocal
        from app.models import HoneyBatch, SupplyChainEvent, Apiary, User
        from app.blockchain import blockchain_service

        client = TestClient(app)

        # 1. Config status check with live RPC + deployed contract
        status_res = client.get("/api/batches/blockchain/config-status")
        assert status_res.status_code == 200
        status_data = status_res.json()
        assert status_data["configured"] is True, f"Expected configured=True, got: {status_data}"
        assert status_data["contract_address"] == contract_address
        print("✅ 1. Live EVM Config Status & Contract Bytecode Check: PASSED")

        # 2. Register a test beekeeper & create a draft batch
        suffix = int(time.time())
        email = f"e2e_bk_{suffix}@honeychain.io"
        reg_user = client.post("/api/auth/register", json={
            "full_name": "E2E Blockchain Beekeeper",
            "email": email,
            "phone": "9876543210",
            "village_city": "Sirsi",
            "state": "Karnataka",
            "role": "beekeeper",
            "farm_name": "E2E Test Apiary",
            "password": "E2ePassword123!",
            "confirm_password": "E2ePassword123!",
        })
        assert reg_user.status_code == 200
        bk_user_id = reg_user.json()["user"]["id"]
        token = reg_user.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        # Approve newly registered beekeeper via Admin API before batch operations
        from app.auth import create_access_token
        from app.models import UserRole
        db_adm = SessionLocal()
        try:
            adm_user = db_adm.query(User).filter(User.role == UserRole.ADMIN).first()
            adm_token = create_access_token(data={"sub": adm_user.email, "role": adm_user.role, "id": adm_user.id})
        finally:
            db_adm.close()
        app_res = client.post(
            f"/api/admin/users/{bk_user_id}/approve",
            headers={"Authorization": f"Bearer {adm_token}"},
        )
        assert app_res.status_code == 200, app_res.text

        batch_id = f"HNY-E2E-{suffix}"
        create_res = client.post("/api/batches", headers=headers, json={
            "batch_id": batch_id,
            "product_name": "E2E Tested Acacia Honey",
            "honey_variety": "Acacia",
            "harvest_date": "2026-12-01",
            "harvest_location": "Sirsi Reserve",
            "harvest_quantity_kg": 30.5,
            "register_on_blockchain": False,
            "is_public": True,
        })
        assert create_res.status_code == 200, create_res.text

        # 3. Error case tests via BlockchainService & HTTP endpoint
        # 3a. Invalid Contract Address
        os.environ["CONTRACT_ADDRESS"] = "0xINVALID"
        bad_addr_res = client.post(f"/api/batches/{batch_id}/register-blockchain", headers=headers)
        assert bad_addr_res.status_code == 503
        assert bad_addr_res.json()["error_code"] == "INVALID_CONTRACT_ADDRESS"
        assert bad_addr_res.json()["batch"]["is_blockchain_registered"] is False

        # 3b. Address with zero contract bytecode deployed
        os.environ["CONTRACT_ADDRESS"] = "0x000000000000000000000000000000000000dEaD"
        no_code_res = client.post(f"/api/batches/{batch_id}/register-blockchain", headers=headers)
        assert no_code_res.status_code == 503
        assert no_code_res.json()["error_code"] == "CONTRACT_NOT_DEPLOYED"

        # 3c. Unfunded signer wallet -> INSUFFICIENT_SEPOLIA_ETH
        os.environ["CONTRACT_ADDRESS"] = contract_address
        os.environ["BLOCKCHAIN_PRIVATE_KEY"] = UNFUNDED_KEY
        no_eth_res = client.post(f"/api/batches/{batch_id}/register-blockchain", headers=headers)
        assert no_eth_res.status_code == 502
        assert no_eth_res.json()["error_code"] == "INSUFFICIENT_SEPOLIA_ETH"
        assert no_eth_res.json()["batch"]["blockchain_status"] == "Failed"
        assert no_eth_res.json()["batch"]["is_blockchain_registered"] is False

        # 3d. RPC Connection Failure
        os.environ["BLOCKCHAIN_PRIVATE_KEY"] = HARDHAT_DEV_KEY_0
        os.environ["SEPOLIA_RPC_URL"] = "http://127.0.0.1:19999"
        os.environ["WEB3_RPC_URL"] = "http://127.0.0.1:19999"
        rpc_err_res = client.post(f"/api/batches/{batch_id}/register-blockchain", headers=headers)
        assert rpc_err_res.status_code == 502
        assert rpc_err_res.json()["error_code"] == "RPC_CONNECTION_FAILED"
        print("✅ 2. Error Classification (Invalid Address, Undeployed Contract, 0 ETH, RPC Failure): PASSED")

        # 4. Real Successful Blockchain Batch Registration
        os.environ["SEPOLIA_RPC_URL"] = LOCAL_RPC
        os.environ["WEB3_RPC_URL"] = LOCAL_RPC
        ok_res = client.post(f"/api/batches/{batch_id}/register-blockchain", headers=headers)
        assert ok_res.status_code == 200, f"Expected 200 OK, got {ok_res.status_code}: {ok_res.text}"
        ok_body = ok_res.json()
        assert ok_body["is_blockchain_registered"] is True
        assert ok_body["blockchain_status"] == "Confirmed"
        assert ok_body["blockchain_tx_hash"].startswith("0x")
        assert ok_body["block_number"] >= 1
        assert ok_body["smart_contract_address"] == contract_address
        print(f"✅ 3. Real EVM Batch Registration & DB Receipt Save (Tx: {ok_body['blockchain_tx_hash'][:18]}...): PASSED")

        # 5. Live On-Chain Verification (verifyBatch())
        ver_res = client.get(f"/api/batches/verify/{batch_id}")
        assert ver_res.status_code == 200
        proof = ver_res.json()["cryptographic_proof"]
        assert proof["is_authentic"] is True
        assert proof["blockchain_verified"] is True
        assert proof["match"] is True
        assert proof["status"] == "CONFIRMED_ON_SEPOLIA"
        print("✅ 4. Live Smart Contract Hash Verification (verifyBatch()): PASSED")

        # 6. Duplicate Batch Registration Guard on Smart Contract
        dup_chain = blockchain_service.register_batch_on_chain(
            batch_id=batch_id,
            record_hash=ok_body["record_hash"],
            beekeeper_name="Duplicate Caller",
            apiary_code="API-DUP",
            honey_variety="Acacia",
            harvest_quantity_kg=30.5,
        )
        assert dup_chain["success"] is False
        assert dup_chain["error_code"] == "DUPLICATE_BATCH_ID"
        print("✅ 5. Smart Contract Duplicate Batch ID Prevention: PASSED")

        # 7. Append On-Chain Lifecycle Event (addBatchEvent())
        ev_res = client.post(f"/api/batches/{batch_id}/events", headers=headers, json={
            "event_type": "Quality Tested",
            "description": "Moisture 16.5%, verified cleanly",
            "location": "Sirsi Lab",
        })
        assert ev_res.status_code == 200, ev_res.text
        assert ev_res.json()["success"] is True
        assert ev_res.json()["blockchain_status"] == "Confirmed"
        assert ev_res.json()["transaction_hash"].startswith("0x")
        print("✅ 6. On-Chain Lifecycle Event (addBatchEvent()): PASSED")

        # Cleanup test DB rows & QR image
        db = SessionLocal()
        try:
            b_row = db.query(HoneyBatch).filter(HoneyBatch.batch_id == batch_id).first()
            if b_row:
                db.delete(b_row)
            u_row = db.query(User).filter(User.email == email).first()
            if u_row:
                for ap in db.query(Apiary).filter(Apiary.beekeeper_id == u_row.id).all():
                    db.delete(ap)
                if u_row.beekeeper_profile:
                    db.delete(u_row.beekeeper_profile)
                db.delete(u_row)
            db.commit()
        finally:
            db.close()

        qr_file = os.path.join(ROOT_DIR, "backend", "storage", "qrcodes", f"qr_{batch_id}.png")
        if os.path.exists(qr_file):
            os.remove(qr_file)

        print("\n🎉 COMPLETE END-TO-END BLOCKCHAIN REGISTRATION & VERIFICATION SUITE PASSED!")
    finally:
        node_proc.terminate()
        try:
            node_proc.wait(timeout=5)
        except Exception:
            node_proc.kill()
        if not had_deployed_before and os.path.exists(deployed_meta_path):
            os.remove(deployed_meta_path)


if __name__ == "__main__":
    run_e2e()
