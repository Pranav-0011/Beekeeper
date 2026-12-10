import hashlib
import os
import sys
import tempfile
import unittest

from sqlalchemy.engine import make_url

BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.dirname(BACKEND_DIR)
sys.path.insert(0, BACKEND_DIR)

_test_storage = tempfile.TemporaryDirectory(prefix="honeychain-auth-")
_test_database_path = os.path.join(_test_storage.name, "auth-test.db").replace("\\", "/")
os.environ["DATABASE_URL"] = f"sqlite:///{_test_database_path}"

from fastapi.testclient import TestClient

from app.auth import verify_password
from app.config import _normalize_database_url
from app.database import Base, SessionLocal, engine
from app.main import app
from app.models import User


class AuthRegressionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        Base.metadata.create_all(bind=engine)
        cls.client = TestClient(app)

    @classmethod
    def tearDownClass(cls):
        cls.client.close()
        engine.dispose()
        _test_storage.cleanup()

    def test_registration_login_logout_and_beekeeper_dashboard(self):
        email = "auth-regression@example.test"
        password = "RegressionPass123!"
        registration = self.client.post(
            "/api/auth/register",
            json={
                "email": email.upper(),
                "password": password,
                "confirm_password": password,
                "full_name": "Auth Regression",
                "role": "beekeeper",
                "farm_name": "Regression Apiary",
            },
        )
        self.assertEqual(registration.status_code, 200, registration.text)
        registered = registration.json()
        self.assertEqual(registered["user"]["email"], email)
        self.assertTrue(registered["access_token"])
        self.assertFalse(registered["user"]["is_verified"])

        with SessionLocal() as db:
            user = db.query(User).filter(User.email == email).one()
            self.assertTrue(user.hashed_password.startswith("$argon2"))
            self.assertTrue(verify_password(password, user.hashed_password))

        duplicate = self.client.post(
            "/api/auth/register",
            json={
                "email": email.upper(),
                "password": password,
                "full_name": "Duplicate Account",
            },
        )
        self.assertEqual(duplicate.status_code, 400)
        self.assertIn("already exists", duplicate.json()["detail"])
        with SessionLocal() as db:
            self.assertEqual(db.query(User).filter(User.email == email).count(), 1)

        bad_login = self.client.post(
            "/api/auth/login",
            json={"email": email, "password": "IncorrectPass123!"},
        )
        self.assertEqual(bad_login.status_code, 401)

        login = self.client.post(
            "/api/auth/login",
            json={"email": email.upper(), "password": password},
        )
        self.assertEqual(login.status_code, 200, login.text)
        login_data = login.json()
        self.assertEqual(login_data["token_type"], "bearer")
        self.assertTrue(login_data["access_token"])

        headers = {"Authorization": f"Bearer {login_data['access_token']}"}
        profile = self.client.get("/api/auth/me", headers=headers)
        self.assertEqual(profile.status_code, 200, profile.text)
        self.assertEqual(profile.json()["email"], email)

        notifications = self.client.get("/api/notifications", headers=headers)
        self.assertEqual(notifications.status_code, 200, notifications.text)
        self.assertIsInstance(notifications.json(), list)

        self.assertEqual(self.client.get("/api/beekeeping/apiaries").status_code, 401)
        self.assertEqual(self.client.get("/api/beekeeping/apiaries", headers=headers).status_code, 403)
        with SessionLocal() as db:
            user = db.query(User).filter(User.email == email).one()
            user.is_approved = True
            db.commit()

        dashboard = self.client.get("/api/beekeeping/apiaries", headers=headers)
        self.assertEqual(dashboard.status_code, 200, dashboard.text)

        logout = self.client.post("/api/auth/logout", headers=headers)
        self.assertEqual(logout.status_code, 200, logout.text)
        self.assertEqual(self.client.get("/api/auth/me").status_code, 401)

    def test_existing_legacy_sha256_password_is_verified_and_upgraded(self):
        email = "legacy-regression@example.test"
        password = "LegacyPass123!"
        salt = "honeychain_secure_salt_2026"
        legacy_hash = hashlib.sha256((password + salt).encode("utf-8")).hexdigest()

        with SessionLocal() as db:
            db.add(
                User(
                    email=email,
                    hashed_password=legacy_hash,
                    full_name="Legacy Regression",
                    role="customer",
                    is_active=True,
                    is_approved=True,
                    is_verified=True,
                )
            )
            db.commit()

        login = self.client.post(
            "/api/auth/login",
            json={"email": email, "password": password},
        )
        self.assertEqual(login.status_code, 200, login.text)

        with SessionLocal() as db:
            user = db.query(User).filter(User.email == email).one()
            self.assertTrue(user.hashed_password.startswith("$argon2"))
            self.assertTrue(verify_password(password, user.hashed_password))

    def test_relative_sqlite_path_is_stable_across_launch_directories(self):
        original_directory = os.getcwd()
        try:
            os.chdir(ROOT_DIR)
            root_launch_url = _normalize_database_url("sqlite:///./honeychain.db")
            os.chdir(BACKEND_DIR)
            backend_launch_url = _normalize_database_url("sqlite:///./honeychain.db")
        finally:
            os.chdir(original_directory)

        self.assertEqual(root_launch_url, backend_launch_url)
        database_path = make_url(root_launch_url).database
        self.assertEqual(os.path.normcase(database_path), os.path.normcase(os.path.join(ROOT_DIR, "honeychain.db")))


if __name__ == "__main__":
    unittest.main()
