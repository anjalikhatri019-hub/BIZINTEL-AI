"""Run in the Python environment with python -m unittest discover -s tests."""
import json
import re
import tempfile
import unittest
from pathlib import Path

from fastapi.testclient import TestClient
from backend import accounts
from backend.main import app

ROOT = Path(__file__).resolve().parents[1]


def browser():
    return TestClient(app, base_url="http://127.0.0.1:3000", headers={"X-Bizintel": "1"})


class LocalTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.old_db = accounts.DB
        accounts.DB = Path(self.tmp.name) / "only-testing.sqlite3"
        self.client = browser()

    def tearDown(self):
        self.client.close()
        accounts.DB = self.old_db
        self.tmp.cleanup()

    def test_page_and_assets(self):
        self.assertEqual(self.client.get("/health").json()["status"], "healthy")
        page = self.client.get("/")
        self.assertEqual(page.status_code, 200)
        self.assertIn("Upload your data and get insights", page.text)
        assets = re.findall('(?:href|src)="(/_next/[^"]+)"', page.text)
        self.assertTrue(assets)
        for path in set(assets):
            self.assertEqual(self.client.get(path).status_code, 200, path)
        for filename, content_type in [("pdf.min.mjs", "javascript"), ("pdf.worker.min.mjs", "javascript"),
                                        ("reader.js", "javascript"), ("xlsx.js", "javascript"),
                                        ("sql-wasm.wasm", "wasm")]:
            self.assertIn(content_type, self.client.get("/common/" + filename).headers["content-type"])
        self.assertNotEqual(self.client.get("/backend/accounts.py").status_code, 200)

    def test_home_and_workspace_routes(self):
        home = self.client.get("/").text
        self.assertIn("Turn your data into", home)
        self.assertNotIn("Explore dashboard", home)
        self.assertNotIn("Total revenue", home)
        for route, title in [("dashboard", "Dashboard"), ("data-studio", "Data Studio"),
                             ("forecasts", "Forecasts"), ("reports", "Reports")]:
            response = self.client.get("/" + route)
            self.assertEqual(response.status_code, 200, route)
            self.assertIn(title + " | BIZINTEL AI", response.text)
            self.assertNotIn("Turn your data into", response.text)
        self.assertIn("Add your first dataset", self.client.get("/dashboard/").text)
        self.assertNotIn("Total revenue", self.client.get("/dashboard/").text)
        studio = self.client.get("/data-studio/").text
        self.assertIn("Cleaning the data", studio)
        self.assertIn("Preparing the data", studio)
        self.assertIn("Inspecting the data", studio)
        self.assertNotIn("Retail sales", studio)

    def test_local_models_and_ocr_assets(self):
        import gzip
        for path in ["model/engine.mjs","model/wllama.mjs","ocr/worker.min.js",
                     "ocr/tesseract.min.js","ocr/tesseract-core-lstm.wasm.js",
                     "ocr/tesseract-core-simd-lstm.wasm.js"]:
            r=self.client.get("/"+path)
            self.assertEqual(r.status_code,200,path)
            self.assertIn("javascript",r.headers["content-type"])
        core=self.client.get("/model/wllama.wasm")
        self.assertEqual(core.content[:4],b"\x00asm")
        self.assertIn("wasm",core.headers["content-type"])
        for lang in ["eng","hin"]:
            data=self.client.get("/ocr/"+lang+".traineddata.gz")
            self.assertGreater(len(gzip.decompress(data.content)),1000000)
        self.assertEqual(self.client.get("/ocr/example.pdf").content,(ROOT/"samples"/"Scan.pdf").read_bytes())

    def upload(self, name):
        response = self.client.post("/upload", files={"file": (name, (ROOT/"samples"/name).read_bytes())})
        self.assertEqual(response.status_code, 200, response.text[:180])
        return response.json()

    def test_spreadsheets(self):
        for name in ["BIZINTEL_Test_Sales.xlsx", "BIZINTEL_Test_Sales.xls"]:
            payload = self.upload(name)
            self.assertEqual(payload["profile"]["sales_inr"], 211259.95)
            t = payload["tables"][0]
            self.assertEqual((len(t["rows"]), len(t["headers"])), (100, 9))
            idx = t["headers"].index("Sales (INR)")
            self.assertAlmostEqual(sum(float(row[idx]) for row in t["rows"]), 211259.95)
        csv = self.upload("Practice.csv")
        self.assertEqual(csv["profile"]["missing_values"], 1)
        self.assertEqual(csv["profile"]["duplicate_rows"], 1)
        self.assertEqual(len(csv["tables"][0]["rows"]), 5)

    def test_bad_input(self):
        for name, data in [("empty.csv", b""), ("bad.xlsx", b"bad"), ("other.exe", b"x"),
                           ("blank.csv", b"Name,Sales\n"), ("duplicates.csv", b"X,X\n1,2")]:
            self.assertGreaterEqual(self.client.post("/upload", files={"file": (name, data)}).status_code, 400)
        self.assertEqual(self.client.get("/api/vault", headers={"X-Bizintel": ""}).status_code, 403)

    def test_saving_and_access(self):
        a, b = self.client, browser()
        user = {"email": "test@example.invalid", "name": "Test A", "password": "test-only-example"}
        self.assertIsNone(a.get("/api/vault").json()["user"])
        self.assertEqual(a.post("/api/vault", json={}).status_code, 401)
        self.assertEqual(a.post("/api/signup", json=user).status_code, 200)
        self.assertEqual(b.post("/api/signup", json=user).status_code, 409)
        sample = self.upload("Practice.csv")["tables"][0]
        doc = {"name":"Test report", "kind":"report","sheet":{**sample, "name":"Practice.csv"},
               "config":{"date":-1,"value":4,"group":1,"cost":-1,"order":0,"filter":"","unit":"₹","time":"all"}}
        resp = a.post("/api/vault", json=doc)
        self.assertEqual(resp.status_code, 201)
        path = "/api/vault?id=" + resp.json()["id"]
        self.assertEqual(a.get(path).json(), doc)
        self.assertEqual(b.post("/api/signup", json={**user, "email": "b@example.invalid"}).status_code, 200)
        self.assertEqual(b.get("/api/vault").json()["items"], [])
        self.assertEqual(b.get(path).status_code, 404)
        self.assertEqual(b.delete(path).status_code, 404)
        self.assertEqual(a.post("/api/logout", json={}).status_code, 200)
        self.assertEqual(a.get(path).status_code, 401)
        self.assertEqual(a.post("/api/login", json={**user,"password":"wrong-password"}).status_code,401)
        self.assertEqual(a.post("/api/login", json=user).status_code, 200)
        self.assertEqual(a.get(path).json(), doc)
        self.assertEqual(a.get("/api/vault").json()["items"][0]["rows"],5)
        self.assertEqual(a.delete(path).status_code,200)
        self.assertEqual(a.get(path).status_code,404)
        b.close()


if __name__ == "__main__":
    unittest.main()
