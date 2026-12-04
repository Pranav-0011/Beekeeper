import datetime
import hashlib
import json
import os
import subprocess
from typing import Any, Dict, List, Optional

from app.config import settings

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
BRIDGE_SCRIPT = os.path.join(ROOT_DIR, "blockchain", "ethersBridge.js")
ENV_PATH = os.path.join(ROOT_DIR, ".env")


def _load_dotenv_file() -> Dict[str, str]:
    """Reads key=value pairs from root .env if present (without overriding existing process env)."""
    loaded: Dict[str, str] = {}
    if not os.path.exists(ENV_PATH):
        return loaded
    try:
        with open(ENV_PATH, "r", encoding="utf-8") as fp:
            for line in fp:
                line = line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                k, v = line.split("=", 1)
                loaded[k.strip()] = v.strip().strip('"').strip("'")
    except Exception:
        pass
    return loaded


class BlockchainService:
    """
    Real Ethereum Sepolia integration powered by Solidity + ethers.js (blockchain/ethersBridge.js).
    Never fabricates fake transaction hashes or falsely marks unverified records as verified.
    """

    def __init__(self):
        self.bridge_script = BRIDGE_SCRIPT

    def _get_env_with_blockchain(self) -> Dict[str, str]:
        env = os.environ.copy()
        file_vars = _load_dotenv_file()
        for k, v in file_vars.items():
            if not env.get(k):
                env[k] = v
        # Normalize SEPOLIA_RPC_URL / WEB3_RPC_URL aliases
        rpc = (env.get("SEPOLIA_RPC_URL") or env.get("WEB3_RPC_URL") or "").strip()
        if rpc:
            env["SEPOLIA_RPC_URL"] = rpc
            env["WEB3_RPC_URL"] = rpc
        return env

    def _call_bridge(self, payload: Dict[str, Any], timeout: int = 90) -> Dict[str, Any]:
        if not os.path.exists(self.bridge_script):
            return {
                "success": False,
                "configured": False,
                "blockchain_status": "Failed",
                "error": "ethersBridge.js script not found in blockchain/ directory.",
            }

        env = self._get_env_with_blockchain()
        try:
            proc = subprocess.run(
                ["node", self.bridge_script],
                input=json.dumps(payload),
                capture_output=True,
                text=True,
                env=env,
                timeout=timeout,
            )
            stdout = (proc.stdout or "").strip()
            if not stdout:
                stderr = (proc.stderr or "").strip()
                return {
                    "success": False,
                    "configured": False,
                    "blockchain_status": "Failed",
                    "error": stderr or "Empty response from ethers.js blockchain bridge.",
                }
            # Take last JSON line in case dotenv or ethers logs to stdout
            last_line = stdout.splitlines()[-1]
            return json.loads(last_line)
        except subprocess.TimeoutExpired:
            return {
                "success": False,
                "blockchain_status": "Failed",
                "error": "Ethereum Sepolia transaction timed out awaiting confirmation.",
            }
        except Exception as exc:
            return {
                "success": False,
                "blockchain_status": "Failed",
                "error": f"Blockchain bridge invocation error: {exc}",
            }

    def get_configuration_status(self) -> Dict[str, Any]:
        """Checks live Sepolia RPC, Contract Address, and Signer configuration via ethers.js."""
        res = self._call_bridge({"action": "status"}, timeout=20)
        res.setdefault("required_env_vars", [
            "SEPOLIA_RPC_URL",
            "CONTRACT_ADDRESS",
            "BLOCKCHAIN_PRIVATE_KEY",
        ])
        return res

    @staticmethod
    def compute_canonical_hash(data: Dict[str, Any]) -> str:
        """
        Calculates deterministic SHA-256 hash of canonical batch fields.
        Sorted keys ensure identical inputs always produce the exact same digest.
        """
        canonical_dict = {
            "batch_id": str(data.get("batch_id", "")).strip(),
            "beekeeper_id": str(data.get("beekeeper_id", "")).strip(),
            "apiary_id": str(data.get("apiary_id", "")).strip(),
            "honey_variety": str(data.get("honey_variety", "")).strip().lower(),
            "harvest_date": str(data.get("harvest_date", "")).strip(),
            "harvest_quantity_kg": float(data.get("harvest_quantity_kg", 0.0)),
        }
        canonical_str = json.dumps(canonical_dict, sort_keys=True, separators=(",", ":"))
        return hashlib.sha256(canonical_str.encode("utf-8")).hexdigest()

    @staticmethod
    def get_sepolia_explorer_url(tx_hash: Optional[str]) -> Optional[str]:
        if not tx_hash or not tx_hash.startswith("0x"):
            return None
        return f"https://sepolia.etherscan.io/tx/{tx_hash}"

    def register_batch_on_chain(
        self,
        batch_id: str,
        record_hash: str,
        beekeeper_name: str,
        apiary_code: str,
        honey_variety: str,
        harvest_quantity_kg: float,
        beekeeper_wallet: Optional[str] = None,
        harvest_timestamp: Optional[int] = None,
    ) -> Dict[str, Any]:
        """
        Submits registerBatch() to HoneyTraceability on Ethereum Sepolia via ethers.js and waits for confirmation.
        Does NOT fabricate fake transactions if configuration is missing.
        """
        res = self._call_bridge(
            {
                "action": "registerBatch",
                "batch_id": batch_id,
                "record_hash": record_hash,
                "beekeeper_wallet": beekeeper_wallet or "",
                "beekeeper_name": beekeeper_name,
                "apiary_id": apiary_code,
                "honey_variety": honey_variety,
                "harvest_timestamp": harvest_timestamp or int(datetime.datetime.utcnow().timestamp()),
                "harvest_quantity_kg": harvest_quantity_kg,
            },
            timeout=90,
        )
        return res

    def add_batch_event_on_chain(
        self,
        batch_id: str,
        event_type: str,
        description: str,
        actor_name: str,
        location: str,
        metadata_hash: str,
    ) -> Dict[str, Any]:
        """
        Submits addBatchEvent() (Harvested, Processed, Quality Tested, Packaged, Dispatched)
        to HoneyTraceability on Ethereum Sepolia via ethers.js.
        """
        return self._call_bridge(
            {
                "action": "addBatchEvent",
                "batch_id": batch_id,
                "event_type": event_type,
                "description": description,
                "actor_name": actor_name,
                "location": location,
                "metadata_hash": metadata_hash,
            },
            timeout=90,
        )

    def verify_batch_on_chain(self, batch_id: str, computed_hash: str) -> Dict[str, Any]:
        """
        Queries verifyBatch() directly from the deployed Ethereum Sepolia smart contract via ethers.js.
        """
        return self._call_bridge(
            {
                "action": "verifyBatch",
                "batch_id": batch_id,
                "computed_hash": computed_hash,
            },
            timeout=25,
        )

    def get_batch_from_chain(self, batch_id: str) -> Dict[str, Any]:
        """Queries getBatch() and getBatchEvents() directly from Ethereum Sepolia."""
        return self._call_bridge({"action": "getBatch", "batch_id": batch_id}, timeout=25)

    @staticmethod
    def map_stage_to_contract_event(stage: str) -> str:
        mapping = {
            "Harvested": "Harvested",
            "Processing": "Processed",
            "Processed": "Processed",
            "Quality Testing": "Quality Tested",
            "Quality Tested": "Quality Tested",
            "Packaged": "Packaged",
            "Distributed": "Dispatched",
            "Dispatched": "Dispatched",
            "Approved": "Approved",
            "Delivered": "Delivered",
        }
        return mapping.get(stage, "Processed")

    def record_stage_transition_on_chain(
        self,
        batch_id: str,
        stage: str,
        event_title: str,
        actor_name: str,
        actor_role: str,
        location: str,
        metadata_hash: str,
    ) -> Dict[str, Any]:
        """
        Submits a supply-chain stage transition as addBatchEvent() on Ethereum Sepolia via ethers.js.
        Returns real transaction details on confirmation, or blockchain_status='Failed' with no fake hash.
        """
        contract_event_type = self.map_stage_to_contract_event(stage)
        description = f"{event_title} ({actor_role})"
        res = self.add_batch_event_on_chain(
            batch_id=batch_id,
            event_type=contract_event_type,
            description=description,
            actor_name=actor_name,
            location=location,
            metadata_hash=metadata_hash,
        )
        return res

    def verify_batch_integrity(
        self,
        batch_id: str,
        current_data: Dict[str, Any],
        on_chain_stored_hash: Optional[str],
        is_blockchain_registered: bool = False,
        blockchain_status: str = "Not Registered",
    ) -> Dict[str, Any]:
        """
        Recalculates the deterministic SHA-256 hash and queries the real Sepolia smart contract.
        Never claims blockchain verification unless confirmed on-chain AND matched by verifyBatch().
        """
        recalculated_hash = self.compute_canonical_hash(current_data)

        if not is_blockchain_registered or blockchain_status != "Confirmed":
            return {
                "batch_id": batch_id,
                "is_authentic": False,
                "blockchain_verified": False,
                "computed_hash": recalculated_hash,
                "on_chain_hash": None,
                "match": False,
                "status": "NOT_CONFIRMED_ON_BLOCKCHAIN",
                "blockchain_status": blockchain_status,
                "algorithm": "SHA-256 Canonical Digest",
                "network": "Ethereum Sepolia Testnet (Not Yet Confirmed)",
                "verification_timestamp": datetime_now_iso(),
            }

        on_chain_res = self.verify_batch_on_chain(batch_id, recalculated_hash)
        if not on_chain_res.get("success"):
            return {
                "batch_id": batch_id,
                "is_authentic": False,
                "blockchain_verified": False,
                "computed_hash": recalculated_hash,
                "on_chain_hash": on_chain_stored_hash,
                "match": False,
                "status": "BLOCKCHAIN_VERIFICATION_UNAVAILABLE",
                "blockchain_status": blockchain_status,
                "algorithm": "SHA-256 Canonical Digest",
                "network": "Ethereum Sepolia Testnet",
                "error": on_chain_res.get("error"),
                "missing_config": on_chain_res.get("missing_config", []),
                "verification_timestamp": datetime_now_iso(),
            }

        is_valid = bool(on_chain_res.get("is_valid"))
        contract_hash = on_chain_res.get("on_chain_hash") or ""
        return {
            "batch_id": batch_id,
            "is_authentic": is_valid,
            "blockchain_verified": is_valid,
            "computed_hash": recalculated_hash,
            "on_chain_hash": contract_hash,
            "match": is_valid,
            "status": "CONFIRMED_ON_SEPOLIA" if is_valid else "INTEGRITY_COMPROMISED",
            "blockchain_status": "Confirmed" if is_valid else "Failed",
            "algorithm": "SHA-256 Canonical Digest + Solidity verifyBatch()",
            "network": on_chain_res.get("network", "Ethereum Sepolia Testnet"),
            "beekeeper_wallet": on_chain_res.get("beekeeper_wallet"),
            "registration_timestamp": on_chain_res.get("registration_timestamp"),
            "verification_timestamp": datetime_now_iso(),
        }


def datetime_now_iso():
    return datetime.datetime.utcnow().isoformat() + "Z"


blockchain_service = BlockchainService()
