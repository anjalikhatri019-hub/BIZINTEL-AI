"""Hosted behavior, limits, and optional real PostgreSQL persistence checks."""
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from fastapi.testclient import TestClient
from backend import accounts, cloud_guard, main, settings, storage

ENTRY = {"name": "Cloud test", "kind": "report", "sheet": {
    "name": "Sales", "headers": ["Value"], "rows": [[25]]}, "config": {"value": 0}}


class CloudBehavior(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.old_db = accounts.DB
        accounts.DB = Path(self.tmp.name) / "test.sqlite3"
        self.addCleanup(setattr, accounts, "DB", self.old_db)
        self.flags = patch.multiple(settings, CLOUD=True, DATABASE_URL="postgresql://test.invalid/test",
            PUBLIC_URL="https://localhost", MAX_DOCUMENTS=50,
            DOCUMENT_BYTES=2*1024*1024, BACKUP_BYTES=10*1024*1024,
            ACCOUNT_BYTES=10*1024*1024, SITE_BYTES=100*1024*1024,
            MAX_ROWS=25000, MAX_CELLS=500000)
        self.flags.start(); self.addCleanup(self.flags.stop)
        # Exercise cloud routes with an isolated transactional store; PostgreSQL
        # compatibility itself is checked below against TEST_DATABASE_URL.
        real_connect = storage.connect
        def isolated():
            with patch.object(settings, "CLOUD", False), patch.object(settings, "DATABASE_URL", ""):
                manager = real_connect(accounts.DB)
                db = manager.__enter__()
            try:
                yield db
            except BaseException as exc:
                manager.__exit__(type(exc), exc, exc.__traceback__)
                raise
            else:
                manager.__exit__(None, None, None)
        from contextlib import contextmanager
        self.connection = patch.object(accounts, "connection", contextmanager(isolated))
        self.connection.start(); self.addCleanup(self.connection.stop)
        self.cap = patch.object(accounts, "MAX_BYTES", 2*1024*1024)
        self.cap.start(); self.addCleanup(self.cap.stop)
        self.api_caps = patch.multiple(main, MAX_FILE_SIZE=5*1024*1024, MAX_BYTES=2*1024*1024)
        self.api_caps.start(); self.addCleanup(self.api_caps.stop)
        cloud_guard.rates.entries.clear(); cloud_guard.active_writes = 0
        self.client = TestClient(main.app, base_url="https://localhost",
                                 headers={"X-Bizintel": "1", "Origin": "https://localhost"})
        self.addCleanup(self.client.close)

    def signup(self, client=None, email="a@example.invalid"):
        return (client or self.client).post("/api/signup", json={"name": "Test", "email": email,
            "password": "synthetic-test-password"})

    def test_open_signup_cookie_login_and_logout(self):
        self.assertEqual(self.client.post("/api/signup", json={"email":"a@example.invalid"}).status_code, 400)
        response = self.signup()
        self.assertEqual(response.status_code, 200, response.text)
        self.assertIn("Secure", response.headers["set-cookie"])
        self.assertIn("HttpOnly", response.headers["set-cookie"])
        self.assertIn("SameSite=strict", response.headers["set-cookie"])
        self.assertTrue(any(cookie.path == "/" for cookie in self.client.cookies.jar))
        # A real browser cookie jar must send the session outside /api too.
        with patch.object(main, "run_job", return_value={"sheets": []}):
            uploaded = self.client.post("/upload/inspect", files={"file": ("a.csv", b"A,B\n1,2")})
        self.assertEqual(uploaded.status_code, 200, uploaded.text)
        self.assertEqual(uploaded.headers["cache-control"], "private, no-store")
        self.assertEqual(self.client.post("/api/logout").status_code, 200)
        self.assertEqual(self.client.post("/upload/inspect", files={"file": ("a.csv", b"A,B\n1,2")}).status_code, 401)
        self.assertIsNone(self.client.get("/api/vault").json()["user"])
        self.assertEqual(self.client.post("/api/login", json={"email":"a@example.invalid", "password":"synthetic-test-password"}).status_code,200)

    def test_origin_connectors_and_upload_auth(self):
        self.assertEqual(self.client.get("/api/vault", headers={"Origin":"https://evil.invalid"}).status_code,403)
        self.assertEqual(self.client.post("/api/device/ping",json={}).status_code,404)
        self.assertEqual(self.client.post("/upload/inspect",files={"file":("a.csv",b"A,B\n1,2")}).status_code,401)
        self.assertEqual(self.client.post("/api/export",json={}).status_code,401)
        self.assertEqual(self.client.get("/health",headers={"Host":"evil.invalid"}).status_code,400)

    def test_quotas_and_atomic_restore(self):
        self.signup()
        first=self.client.post("/api/vault",json=ENTRY)
        self.assertEqual(first.status_code,201,first.text)
        with patch.object(settings,"ACCOUNT_BYTES",1):
            self.assertEqual(self.client.post("/api/vault",json=ENTRY).status_code,409)
            self.assertEqual(self.client.post("/api/backup",json={"format":"bizintel-reports","version":1,"items":[ENTRY]}).status_code,409)
        with patch.object(settings,"SITE_BYTES",1):
            self.assertEqual(self.client.post("/api/vault",json=ENTRY).status_code,409)
        self.assertEqual(len(self.client.get("/api/vault").json()["items"]),1)
        oversized={**ENTRY,"sheet":{"headers":["Value"],"rows":[["x"*2100000]]}}
        self.assertEqual(self.client.post("/api/backup",json={"format":"bizintel-reports","version":1,"items":[ENTRY,oversized]}).status_code,413)
        self.assertEqual(len(self.client.get("/api/vault").json()["items"]),1)

    def test_owner_isolation_and_rate_limits(self):
        self.signup()
        item=self.client.post("/api/vault",json=ENTRY).json()["id"]
        other=TestClient(main.app,base_url="https://localhost",headers={"X-Bizintel":"1"})
        self.addCleanup(other.close)
        self.signup(other,"other@example.invalid")
        self.assertEqual(other.get("/api/vault",params={"id":item}).status_code,404)
        self.assertEqual(other.delete("/api/vault",params={"id":item}).status_code,404)
        cloud_guard.rates.entries.clear()
        for _ in range(10): self.client.post("/api/login",json={})
        r=self.client.post("/api/login",json={})
        self.assertEqual(r.status_code,429)
        self.assertEqual(r.headers["retry-after"],"60")

    def test_request_size_and_admission(self):
        self.assertEqual(self.client.post("/upload/inspect",content=b"x",headers={"Content-Length":str(6*1024*1024)}).status_code,413)
        self.assertEqual(self.client.post("/api/vault",content=b"x",headers={"Content-Length":str(3*1024*1024)}).status_code,413)
        cloud_guard.active_writes=1
        try:
            r=self.client.post("/api/login",json={})
            self.assertEqual(r.status_code,429)
            self.assertEqual(r.headers["retry-after"],"3")
        finally: cloud_guard.active_writes=0

    def test_postgres_requires_tls_and_disables_prepared_statements(self):
        with patch("psycopg.connect") as connect:
            storage.postgres_connection()
        self.assertEqual(connect.call_args.kwargs["sslmode"],"require")
        self.assertIsNone(connect.call_args.kwargs["prepare_threshold"])

    def test_storage_errors_are_safe(self):
        with patch.object(accounts,"connection",side_effect=storage.StorageUnavailable("Saved reports are temporarily unavailable.")):
            r=self.client.get("/api/vault")
        self.assertEqual(r.status_code,503)
        self.assertNotIn("postgresql://",r.text)

    def test_configuration_fails_closed(self):
        settings.validate()
        with patch.object(settings,"DATABASE_URL",""):
            with self.assertRaises(RuntimeError): settings.validate()
            with self.assertRaises(storage.StorageUnavailable):
                with storage.connect(accounts.DB): pass
        with patch.object(settings,"PUBLIC_URL","http://example.invalid"):
            with self.assertRaises(RuntimeError): settings.validate()

    def test_open_signup_keeps_account_limit_and_existing_login(self):
        self.assertEqual(self.signup().status_code, 200)
        with patch.object(settings, "MAX_ACCOUNTS", 1):
            response = self.signup(email="second@example.invalid")
            self.assertEqual(response.status_code, 409)
            self.assertIn("account limit", response.json()["error"])
            self.assertEqual(self.client.post("/api/login", json={
                "email": "a@example.invalid", "password": "synthetic-test-password"
            }).status_code, 200)


@unittest.skipUnless(os.environ.get("TEST_DATABASE_URL"), "Set TEST_DATABASE_URL to a disposable PostgreSQL database")
class PostgresPersistence(unittest.TestCase):
    def test_accounts_restart_isolation_backup_and_schema(self):
        import psycopg
        url=os.environ["TEST_DATABASE_URL"]
        # Never clear an arbitrary production database supplied accidentally.
        from psycopg.conninfo import conninfo_to_dict
        self.assertTrue(conninfo_to_dict(url).get("dbname", "").endswith("_test"))
        with patch.multiple(settings,DATABASE_URL=url,CLOUD=False):
            storage.initialize()
            with storage.postgres_connection() as db:
                db.execute("TRUNCATE bizintel.documents,bizintel.sessions,bizintel.accounts")
            first=TestClient(main.app,base_url="http://localhost",headers={"X-Bizintel":"1"})
            self.addCleanup(first.close)
            credentials={"name":"PG","email":"pg@example.invalid","password":"synthetic-pg-password"}
            self.assertEqual(first.post("/api/signup",json=credentials).status_code,200)
            item=first.post("/api/vault",json=ENTRY)
            self.assertEqual(item.status_code,201,item.text)
            saved=item.json()["id"]
            first.close()
            storage.initialize()  # A new process repeats this without losing data.
            second=TestClient(main.app,base_url="http://localhost",headers={"X-Bizintel":"1"})
            self.addCleanup(second.close)
            self.assertEqual(second.post("/api/login",json=credentials).status_code,200)
            self.assertEqual(second.get("/api/vault",params={"id":saved}).json(),ENTRY)
            backup=second.get("/api/backup").json()
            self.assertEqual(second.post("/api/backup",json=backup).status_code,201)
            duplicate=second.post("/api/signup",json=credentials)
            self.assertEqual(duplicate.status_code,409,duplicate.text)
            other=TestClient(main.app,base_url="http://localhost",headers={"X-Bizintel":"1"})
            self.addCleanup(other.close)
            self.assertEqual(other.post("/api/signup",json={**credentials,"email":"other@example.invalid"}).status_code,200)
            self.assertEqual(other.get("/api/vault",params={"id":saved}).status_code,404)
            self.assertEqual(other.delete("/api/vault",params={"id":saved}).status_code,404)
            self.assertEqual(second.delete("/api/vault",params={"id":saved}).status_code,200)
            with accounts.connection() as db:
                self.assertGreater(db.usage(),0)
                self.assertEqual(db.execute("SELECT count(*) AS total FROM pg_tables WHERE schemaname='bizintel' AND rowsecurity").fetchone()["total"],3)


if __name__ == "__main__":
    unittest.main()
