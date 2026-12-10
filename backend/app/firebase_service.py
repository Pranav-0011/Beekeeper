import base64
import datetime
import json
import os
import re
from typing import Any, Dict, Optional

import firebase_admin
import requests
from firebase_admin import auth as fb_auth, credentials, db as fb_db
from sqlalchemy import event
from sqlalchemy.orm import Session

from app.config import ROOT_DIR, settings

SENSITIVE_USER_FIELDS = {
    "hashed_password",
    "reset_code_hash",
    "reset_code_expires_at",
    "email_verification_token_hash",
    "email_verification_expires_at",
}

TABLE_TO_RTDB_COLLECTION = {
    "users": "users",
    "beekeeper_profiles": "beekeeper_profiles",
    "apiaries": "apiaries",
    "beehives": "beehives",
    "hive_inspections": "inspections",
    "hive_treatments": "treatments",
    "apiary_tasks": "tasks",
    "apiary_finances": "finances",
    "honey_batches": "batches",
    "processing_records": "processing_records",
    "packaging_records": "packaging_records",
    "quality_reports": "quality_reports",
    "supply_chain_events": "supply_chain_events",
    "blockchain_transactions": "blockchain_transactions",
    "qr_codes": "qr_codes",
    "distribution_records": "distributions",
    "iot_devices": "iot_devices",
    "notifications": "notifications",
    "favorite_batches": "favorites",
    "suspicious_reports": "suspicious_reports",
}


def sanitize_rtdb_key(raw: str) -> str:
    """Replaces characters disallowed in Firebase Realtime Database keys (., #, $, [, ], /)."""
    return re.sub(r"[.#$\[\]/]", "_", str(raw or "").strip().lower())


def _json_safe_value(val: Any) -> Any:
    if val is None:
        return None
    if isinstance(val, datetime.datetime):
        return val.isoformat()
    if isinstance(val, datetime.date):
        return val.isoformat()
    if isinstance(val, (str, int, float, bool)):
        return val
    if isinstance(val, (list, tuple)):
        return [_json_safe_value(v) for v in val]
    if isinstance(val, dict):
        return {str(k): _json_safe_value(v) for k, v in val.items()}
    return str(val)


def _serialize_orm_instance(obj: Any) -> Optional[tuple[str, Any]]:
    """
    Serializes a SQLAlchemy ORM model instance into (rtdb_path, dict_payload).
    Explicitly strips sensitive auth secrets before syncing to Firebase RTDB.
    """
    table = getattr(obj, "__tablename__", None)
    if not table or table not in TABLE_TO_RTDB_COLLECTION:
        return None

    collection = TABLE_TO_RTDB_COLLECTION[table]
    mapper = getattr(obj, "__mapper__", None)
    if mapper is None:
        return None

    payload: Dict[str, Any] = {}
    for col in mapper.columns:
        name = col.key
        if table == "users" and name in SENSITIVE_USER_FIELDS:
            continue
        payload[name] = _json_safe_value(getattr(obj, name, None))

    if table == "users":
        key = getattr(obj, "firebase_uid", None) or f"local_{getattr(obj, 'id', 'unknown')}"
        payload["account_id"] = f"HC-{int(obj.id):04d}" if getattr(obj, "id", None) is not None else None
        payload["synced_at"] = datetime.datetime.utcnow().isoformat()
        return f"{collection}/{key}", payload

    if table == "honey_batches" and getattr(obj, "batch_id", None):
        key = sanitize_rtdb_key(obj.batch_id)
        return f"{collection}/{key}", payload

    if table == "iot_devices" and getattr(obj, "device_id", None):
        key = sanitize_rtdb_key(obj.device_id)
        return f"{collection}/{key}", payload

    record_id = getattr(obj, "id", None)
    if record_id is None:
        return None
    return f"{collection}/{record_id}", payload


class FirebaseService:
    def __init__(self):
        self._app: Optional[firebase_admin.App] = None
        self._init_error: Optional[str] = None
        self._last_sync_at: Optional[str] = None
        self._last_sync_error: Optional[str] = None
        self._listeners_registered = False

    def _resolve_credential_source(self) -> Optional[credentials.Certificate]:
        raw_json = (os.getenv("FIREBASE_CREDENTIALS_JSON") or settings.FIREBASE_CREDENTIALS_JSON or "").strip()
        if raw_json:
            try:
                decoded = raw_json if raw_json.startswith("{") else base64.b64decode(raw_json).decode("utf-8")
                info = json.loads(decoded)
                return credentials.Certificate(info)
            except Exception as exc:
                self._init_error = f"Invalid FIREBASE_CREDENTIALS_JSON: {exc}"
                return None

        cred_path = (os.getenv("FIREBASE_CREDENTIALS_PATH") or settings.FIREBASE_CREDENTIALS_PATH or "").strip()
        if not cred_path:
            self._init_error = "FIREBASE_CREDENTIALS_PATH is not configured."
            return None

        if not os.path.isabs(cred_path):
            cred_path = os.path.abspath(os.path.join(ROOT_DIR, cred_path))

        if not os.path.exists(cred_path):
            self._init_error = f"Firebase service account file not found at configured path."
            return None

        return credentials.Certificate(cred_path)

    def _get_database_url(self) -> str:
        return (os.getenv("FIREBASE_DATABASE_URL") or settings.FIREBASE_DATABASE_URL or "").strip()

    def _get_web_api_key(self) -> str:
        return (os.getenv("FIREBASE_WEB_API_KEY") or settings.FIREBASE_WEB_API_KEY or "").strip()

    def ensure_initialized(self) -> bool:
        if self._app is not None:
            return True
        db_url = self._get_database_url()
        if not db_url:
            self._init_error = "FIREBASE_DATABASE_URL is not configured."
            return False

        cred = self._resolve_credential_source()
        if cred is None:
            return False

        try:
            try:
                self._app = firebase_admin.get_app("honeychain")
            except ValueError:
                self._app = firebase_admin.initialize_app(
                    cred,
                    {"databaseURL": db_url},
                    name="honeychain",
                )
            self._init_error = None
            return True
        except Exception as exc:
            self._init_error = f"Failed to initialize Firebase Admin SDK: {exc}"
            return False

    def is_configured(self) -> bool:
        return self.ensure_initialized()

    # ---------------- Firebase Authentication ----------------

    def create_user(
        self,
        email: str,
        password: str,
        full_name: str,
        role: str,
        user_id: Optional[int] = None,
    ) -> dict:
        if not self.ensure_initialized():
            raise RuntimeError(self._init_error or "Firebase Admin SDK is not initialized.")

        fb_user = fb_auth.create_user(
            email=email,
            password=password,
            display_name=full_name,
            email_verified=False,
            disabled=False,
            app=self._app,
        )
        claims = {"role": role}
        if user_id is not None:
            claims["user_id"] = user_id
            claims["account_id"] = f"HC-{int(user_id):04d}"
        try:
            fb_auth.set_custom_user_claims(fb_user.uid, claims, app=self._app)
        except Exception:
            pass
        return {
            "uid": fb_user.uid,
            "email": fb_user.email,
            "display_name": fb_user.display_name,
        }

    def get_user_by_email(self, email: str) -> Optional[Any]:
        if not self.ensure_initialized():
            return None
        try:
            return fb_auth.get_user_by_email(email, app=self._app)
        except Exception:
            return None

    def set_user_claims(self, uid: str, claims: dict) -> None:
        if not self.ensure_initialized() or not uid:
            return
        try:
            fb_auth.set_custom_user_claims(uid, claims, app=self._app)
        except Exception:
            pass

    def update_user_profile(
        self,
        uid: str,
        display_name: Optional[str] = None,
        email_verified: Optional[bool] = None,
        password: Optional[str] = None,
        disabled: Optional[bool] = None,
        photo_url: Optional[str] = None,
    ) -> None:
        if not self.ensure_initialized() or not uid:
            return
        kwargs: Dict[str, Any] = {}
        if display_name is not None:
            kwargs["display_name"] = display_name
        if email_verified is not None:
            kwargs["email_verified"] = email_verified
        if password is not None:
            kwargs["password"] = password
        if disabled is not None:
            kwargs["disabled"] = disabled
        if photo_url and photo_url.startswith(("http://", "https://")):
            kwargs["photo_url"] = photo_url
        if kwargs:
            fb_auth.update_user(uid, app=self._app, **kwargs)

    def create_custom_token(self, uid: str, claims: Optional[dict] = None) -> Optional[str]:
        if not self.ensure_initialized() or not uid:
            return None
        try:
            raw = fb_auth.create_custom_token(uid, developer_claims=claims, app=self._app)
            return raw.decode("utf-8") if isinstance(raw, (bytes, bytearray)) else str(raw)
        except Exception:
            return None

    def verify_id_token(self, id_token: str) -> dict:
        if not self.ensure_initialized():
            raise RuntimeError(self._init_error or "Firebase Admin SDK is not initialized.")
        return fb_auth.verify_id_token(id_token, app=self._app)

    def sign_in_with_password(self, email: str, password: str) -> dict:
        """
        Authenticates email & password directly against Firebase Auth REST Identity Toolkit.
        Returns Firebase ID token, refresh token, and localId (uid).
        """
        api_key = self._get_web_api_key()
        if not api_key:
            raise RuntimeError("FIREBASE_WEB_API_KEY is not configured.")

        url = f"https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key={api_key}"
        resp = requests.post(
            url,
            json={"email": email, "password": password, "returnSecureToken": True},
            timeout=12,
        )
        data = resp.json()
        if resp.status_code != 200:
            err_msg = (data.get("error") or {}).get("message") or "FIREBASE_AUTH_FAILED"
            raise ValueError(err_msg)
        return {
            "uid": data.get("localId"),
            "email": data.get("email"),
            "display_name": data.get("displayName"),
            "id_token": data.get("idToken"),
            "refresh_token": data.get("refreshToken"),
            "expires_in": data.get("expiresIn"),
        }

    def send_password_reset_email(self, email: str) -> bool:
        api_key = self._get_web_api_key()
        if not api_key:
            return False
        try:
            url = f"https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key={api_key}"
            resp = requests.post(
                url,
                json={"requestType": "PASSWORD_RESET", "email": email},
                timeout=10,
            )
            return resp.status_code == 200
        except Exception:
            return False

    # ---------------- Firebase Realtime Database (RTDB) ----------------

    def rtdb_get(self, path: str) -> Any:
        if not self.ensure_initialized():
            raise RuntimeError(self._init_error or "Firebase RTDB not initialized.")
        clean_path = path.lstrip("/") or "/"
        return fb_db.reference(clean_path, app=self._app).get()

    def rtdb_set(self, path: str, data: Any) -> None:
        if not self.ensure_initialized():
            return
        clean_path = path.lstrip("/")
        fb_db.reference(clean_path, app=self._app).set(_json_safe_value(data))
        self._last_sync_at = datetime.datetime.utcnow().isoformat()
        self._last_sync_error = None

    def rtdb_update(self, path: str, updates: Dict[str, Any]) -> None:
        if not self.ensure_initialized() or not updates:
            return
        clean_path = path.lstrip("/") or "/"
        safe_updates = {k.lstrip("/"): _json_safe_value(v) for k, v in updates.items()}
        fb_db.reference(clean_path, app=self._app).update(safe_updates)
        self._last_sync_at = datetime.datetime.utcnow().isoformat()
        self._last_sync_error = None

    def rtdb_delete(self, path: str) -> None:
        if not self.ensure_initialized():
            return
        clean_path = path.lstrip("/")
        fb_db.reference(clean_path, app=self._app).delete()
        self._last_sync_at = datetime.datetime.utcnow().isoformat()
        self._last_sync_error = None

    def sync_user_record(self, user: Any) -> None:
        if not self.ensure_initialized() or user is None:
            return
        serialized = _serialize_orm_instance(user)
        if not serialized:
            return
        path, payload = serialized
        updates: Dict[str, Any] = {path: payload}
        if getattr(user, "email", None):
            email_key = sanitize_rtdb_key(user.email)
            updates[f"user_index/{email_key}"] = {
                "uid": getattr(user, "firebase_uid", None) or f"local_{user.id}",
                "user_id": user.id,
                "account_id": f"HC-{int(user.id):04d}",
                "role": user.role,
                "is_approved": bool(user.is_approved),
                "is_active": bool(user.is_active),
            }
        # Remove temporary local_<id> node if user now has a real firebase_uid
        if getattr(user, "firebase_uid", None) and getattr(user, "id", None) is not None:
            updates[f"users/local_{user.id}"] = None
        self.rtdb_update("/", updates)

    def sync_all_from_db(self, db_session: Session, force: bool = False) -> dict:
        """
        Mirrors existing relational records (users, apiaries, beehives, inspections, treatments,
        tasks, finances, honey batches, quality reports, distributions, notifications) into Firebase RTDB.
        """
        if not self.ensure_initialized():
            return {"synced": False, "error": self._init_error}

        try:
            if not force:
                existing_flag = self.rtdb_get("meta/initial_sync_at")
                if existing_flag:
                    return {"synced": False, "already_synced_at": existing_flag}
        except Exception:
            pass

        from app.models import (
            Apiary,
            ApiaryFinance,
            ApiaryTask,
            Beehive,
            BeekeeperProfile,
            BlockchainTransaction,
            DistributionRecord,
            FavoriteBatch,
            HiveInspection,
            HiveTreatment,
            HoneyBatch,
            IoTDevice,
            Notification,
            PackagingRecord,
            ProcessingRecord,
            QRCode,
            QualityReport,
            SupplyChainEvent,
            SuspiciousReport,
            User,
        )

        updates: Dict[str, Any] = {}
        counts: Dict[str, int] = {}

        model_list = [
            User,
            BeekeeperProfile,
            Apiary,
            Beehive,
            HiveInspection,
            HiveTreatment,
            ApiaryTask,
            ApiaryFinance,
            HoneyBatch,
            ProcessingRecord,
            PackagingRecord,
            QualityReport,
            SupplyChainEvent,
            BlockchainTransaction,
            QRCode,
            DistributionRecord,
            IoTDevice,
            Notification,
            FavoriteBatch,
            SuspiciousReport,
        ]

        # Reconcile users with Firebase Auth UID if missing locally
        users = db_session.query(User).all()
        user_updates = False
        for u in users:
            if not u.firebase_uid:
                fb_u = self.get_user_by_email(u.email)
                if fb_u:
                    u.firebase_uid = fb_u.uid
                    user_updates = True
        if user_updates:
            db_session.commit()

        for model_cls in model_list:
            rows = db_session.query(model_cls).all()
            counts[model_cls.__tablename__] = len(rows)
            for row in rows:
                res = _serialize_orm_instance(row)
                if res:
                    path, payload = res
                    updates[path] = payload
                if model_cls is User:
                    email_key = sanitize_rtdb_key(row.email)
                    updates[f"user_index/{email_key}"] = {
                        "uid": row.firebase_uid or f"local_{row.id}",
                        "user_id": row.id,
                        "account_id": f"HC-{int(row.id):04d}",
                        "role": row.role,
                        "is_approved": bool(row.is_approved),
                        "is_active": bool(row.is_active),
                    }

        now_iso = datetime.datetime.utcnow().isoformat()
        updates["meta/project_id"] = os.getenv("FIREBASE_PROJECT_ID") or settings.FIREBASE_PROJECT_ID
        updates["meta/platform"] = "Honey Chain - HiveTrace"
        updates["meta/initial_sync_at"] = now_iso
        updates["meta/last_sync_at"] = now_iso

        self.rtdb_update("/", updates)
        return {"synced": True, "synced_at": now_iso, "counts": counts}

    def register_sqlalchemy_listeners(self) -> None:
        if self._listeners_registered:
            return

        @event.listens_for(Session, "after_flush")
        def _collect_pending_rtdb_changes(session: Session, flush_context: Any) -> None:
            pending = session.info.setdefault("_rtdb_pending", {"updates": {}})
            for obj in list(session.new) + list(session.dirty):
                if getattr(obj, "__tablename__", None) in TABLE_TO_RTDB_COLLECTION:
                    try:
                        res = _serialize_orm_instance(obj)
                        if res:
                            path, payload = res
                            pending["updates"][path] = payload
                            if getattr(obj, "__tablename__", None) == "users" and getattr(obj, "email", None):
                                email_key = sanitize_rtdb_key(obj.email)
                                pending["updates"][f"user_index/{email_key}"] = {
                                    "uid": getattr(obj, "firebase_uid", None) or f"local_{obj.id}",
                                    "user_id": obj.id,
                                    "account_id": f"HC-{int(obj.id):04d}" if getattr(obj, "id", None) is not None else None,
                                    "role": obj.role,
                                    "is_approved": bool(obj.is_approved),
                                    "is_active": bool(obj.is_active),
                                }
                    except Exception:
                        continue
            for obj in list(session.deleted):
                try:
                    res = _serialize_orm_instance(obj)
                    if res:
                        pending["updates"][res[0]] = None
                        if getattr(obj, "__tablename__", None) == "users" and getattr(obj, "email", None):
                            pending["updates"][f"user_index/{sanitize_rtdb_key(obj.email)}"] = None
                except Exception:
                    continue

        @event.listens_for(Session, "after_commit")
        def _flush_rtdb_changes(session: Session) -> None:
            pending = session.info.pop("_rtdb_pending", None)
            if not pending or not pending.get("updates") or not self.ensure_initialized():
                return

            updates = dict(pending["updates"])
            updates["meta/last_sync_at"] = datetime.datetime.utcnow().isoformat()
            try:
                self.rtdb_update("/", updates)
            except Exception as exc:
                self._last_sync_error = str(exc)
                print(f"[Firebase RTDB Sync Warning] {exc}")

        @event.listens_for(Session, "after_rollback")
        def _clear_pending_rtdb_changes(session: Session) -> None:
            session.info.pop("_rtdb_pending", None)

        self._listeners_registered = True

    def get_status(self, verify_live: bool = False) -> dict:
        configured = self.ensure_initialized()
        rtdb_reachable = False
        rtdb_error = None
        if configured and verify_live:
            try:
                self.rtdb_get("meta/last_sync_at")
                rtdb_reachable = True
            except Exception as exc:
                rtdb_error = str(exc)
        return {
            "configured": configured,
            "project_id": os.getenv("FIREBASE_PROJECT_ID") or settings.FIREBASE_PROJECT_ID or None,
            "database_url": self._get_database_url() or None,
            "auth_enabled": configured and bool(self._get_web_api_key()),
            "rtdb_reachable": rtdb_reachable if verify_live else configured,
            "init_error": self._init_error,
            "rtdb_error": rtdb_error,
            "last_sync_at": self._last_sync_at,
            "last_sync_error": self._last_sync_error,
        }


firebase_service = FirebaseService()
