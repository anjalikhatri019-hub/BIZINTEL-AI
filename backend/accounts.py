"""Local-only accounts and reports. SQLite is stored outside the web root."""
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import time
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

router = APIRouter(prefix="/api")
COOKIE = "bizintel_session"
AGE = 7 * 24 * 60 * 60
MAX_BYTES = 20 * 1024 * 1024
DB = Path(os.environ.get("BIZINTEL_DB", Path(__file__).resolve().parent / "private" / "workspace.sqlite3"))
SCHEMA = """
CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
    salt BLOB NOT NULL, verifier BLOB NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (
    digest BLOB PRIMARY KEY, owner TEXT REFERENCES accounts(id), expiry INTEGER);
CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY, owner TEXT REFERENCES accounts(id), name TEXT,
    kind TEXT, created TEXT, nrows INTEGER, data TEXT);
CREATE INDEX IF NOT EXISTS by_owner ON documents(owner,created);
"""


@contextmanager
def connection():
    DB.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(DB, timeout=10)
    db.row_factory = sqlite3.Row
    try:
        db.execute("PRAGMA foreign_keys=ON")
        db.executescript(SCHEMA)
        with db:
            yield db
    finally:
        db.close()


def reply(data, status=200):
    return JSONResponse(data, status_code=status, headers={"Cache-Control": "private, no-store"})


def error(text, status=400):
    return reply({"error": text}, status)


def digest(request):
    token = request.cookies.get(COOKIE, "")
    return hashlib.sha256(token.encode()).digest()


def actor(request, db):
    row = db.execute(
        "SELECT a.id,a.name,a.email FROM accounts a JOIN sessions s ON a.id=s.owner "
        "WHERE s.digest=? AND s.expiry>?", (digest(request), int(time.time()))
    ).fetchone()
    return dict(row) if row else None


def password_key(password, salt):
    return hashlib.scrypt(password.encode("utf-8"), salt=salt, n=32768, r=8, p=2,
                          dklen=32, maxmem=96*1024*1024)


def issue(request, db, owner):
    session = secrets.token_urlsafe(32)
    now = int(time.time())
    db.execute("DELETE FROM sessions WHERE expiry<=? OR digest=?", (now, digest(request)))
    db.execute("INSERT INTO sessions VALUES(?,?,?)",
               (hashlib.sha256(session.encode()).digest(), owner, now+AGE))
    response = reply({"ok": True})
    response.set_cookie(COOKIE, session, max_age=AGE, httponly=True, samesite="strict", path="/api")
    return response


@router.post("/login")
@router.post("/signup")
def sign(request: Request, body: dict):
    email = str(body.get("email", "")).strip().casefold()
    password = body.get("password", "")
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email) or len(email) > 180:
        return error("Enter a valid email address.")
    if not isinstance(password, str) or not 10 <= len(password) <= 128:
        return error("Use 10 to 128 characters for your password.")
    with connection() as db:
        if request.url.path.endswith("/signup"):
            name = str(body.get("name", "")).strip()
            if not 1 <= len(name) <= 60:
                return error("Enter your name.")
            owner, salt = str(uuid.uuid4()), secrets.token_bytes(16)
            try:
                db.execute("INSERT INTO accounts VALUES(?,?,?,?,?)",
                           (owner, name, email, salt, password_key(password, salt)))
            except sqlite3.IntegrityError:
                return error("This email is already registered on this computer. Sign in instead.", 409)
        else:
            row = db.execute("SELECT * FROM accounts WHERE email=?", (email,)).fetchone()
            key = password_key(password, row["salt"] if row else secrets.token_bytes(16))
            if row is None or not hmac.compare_digest(row["verifier"], key):
                return error("The email or password was incorrect.", 401)
            owner = row["id"]
        return issue(request, db, owner)


@router.post("/logout")
def logout(request: Request):
    with connection() as db:
        db.execute("DELETE FROM sessions WHERE digest=?", (digest(request),))
    response = reply({"ok": True})
    response.delete_cookie(COOKIE, path="/api")
    return response


@router.get("/vault")
def read(request: Request, id: str = ""):
    with connection() as db:
        user = actor(request, db)
        if not user:
            return error("Sign in to open a report.", 401) if id else reply({"user": None, "items": []})
        owner = user.pop("id")
        if id:
            row = db.execute("SELECT data FROM documents WHERE id=? AND owner=?", (id, owner)).fetchone()
            return reply(json.loads(row["data"])) if row else error("File not found.", 404)
        cursor = db.execute(
            'SELECT id,name,kind,created AS "when",nrows AS "rows" FROM documents '
            'WHERE owner=? ORDER BY created DESC', (owner,)
        )
        return reply({"user": user, "items": [dict(row) for row in cursor]})


@router.post("/vault")
def save(request: Request, body: dict):
    with connection() as db:
        user = actor(request, db)
        if not user:
            return error("Please sign in again.", 401)
        name = str(body.get("name", "")).strip()
        kind, table = body.get("kind"), body.get("sheet")
        if (not 1 <= len(name) <= 72 or kind not in ("dataset", "report")
                or not isinstance(table, dict) or not isinstance(body.get("config"), dict)):
            return error("A name, settings and table are required.")
        heads, rows = table.get("headers"), table.get("rows")
        if (not isinstance(heads, list) or not 1 <= len(heads) <= 200
                or not isinstance(rows, list) or not 1 <= len(rows) <= 100000
                or len(rows)*len(heads) > 2000000
                or any(not isinstance(row, list) or len(row) != len(heads) for row in rows)):
            return error("Choose a valid, smaller table.")
        try:
            encoded = json.dumps(body, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
        except ValueError:
            return error("Remove invalid numbers before saving.")
        if len(encoded.encode()) > MAX_BYTES:
            return error("Save a smaller table or export a CSV.", 413)
        owner = user["id"]
        if db.execute("SELECT count(*) FROM documents WHERE owner=?", (owner,)).fetchone()[0] >= 150:
            return error("Remove an older file before saving another one.", 409)
        doc_id = str(uuid.uuid4())
        db.execute("INSERT INTO documents VALUES(?,?,?,?,?,?,?)",
                   (doc_id, owner, name, kind, datetime.now(timezone.utc).isoformat(), len(rows), encoded))
        return reply({"id": doc_id}, 201)


@router.delete("/vault")
def delete(request: Request, id: str):
    with connection() as db:
        user = actor(request, db)
        if not user:
            return error("Please sign in again.", 401)
        result = db.execute("DELETE FROM documents WHERE id=? AND owner=?", (id, user["id"]))
        if not result.rowcount:
            return error("File not found.", 404)
        return reply({"ok": True})


@router.get("/backup")
def backup(request: Request):
    with connection() as db:
        user = actor(request, db)
        if not user:
            return error("Sign in to back up your saved reports.", 401)
        items = [json.loads(r["data"]) for r in db.execute(
            "SELECT data FROM documents WHERE owner=? ORDER BY created", (user["id"],))]
        payload = {"format": "bizintel-reports", "version": 1, "items": items}
        if len(json.dumps(payload).encode()) > MAX_BYTES:
            return error("This account exceeds the 20 MiB backup limit. Export individual reports instead.", 413)
        return reply(payload)


@router.post("/backup")
def restore(request: Request, body: dict):
    if body.get("format") != "bizintel-reports" or body.get("version") != 1:
        return error("Choose a BIZINTEL saved-reports backup.")
    items = body.get("items")
    if not isinstance(items, list) or not 1 <= len(items) <= 150:
        return error("The backup must contain 1 to 150 reports.")
    prepared = []
    for item in items:
        if not isinstance(item, dict):
            return error("Invalid report in backup.")
        name, kind, sheet = item.get("name"), item.get("kind"), item.get("sheet")
        if (not isinstance(name, str) or not 1 <= len(name.strip()) <= 72
                or kind not in ("dataset", "report") or not isinstance(sheet, dict)
                or not isinstance(item.get("config"), dict)):
            return error("Invalid report details in backup.")
        heads, rows = sheet.get("headers"), sheet.get("rows")
        if (not isinstance(heads, list) or not 1 <= len(heads) <= 200
                or not all(isinstance(h, str) and 0 < len(h) <= 160 for h in heads)
                or not isinstance(rows, list) or not 1 <= len(rows) <= 100000
                or len(rows) * len(heads) > 2000000
                or any(not isinstance(r, list) or len(r) != len(heads)
                       or any(v is not None and not isinstance(v, (str, int, float, bool)) for v in r) for r in rows)):
            return error("Invalid table in backup. No reports were restored.")
        try:
            encoded = json.dumps(item, ensure_ascii=False, allow_nan=False)
        except ValueError:
            return error("Backup contains invalid numbers.")
        prepared.append((name, kind, len(rows), encoded))
    with connection() as db:
        user = actor(request, db)
        if not user:
            return error("Sign in to restore saved reports.", 401)
        count = db.execute("SELECT count(*) FROM documents WHERE owner=?", (user["id"],)).fetchone()[0]
        if count + len(prepared) > 150:
            return error("Restoring would exceed 150 saved reports. No changes were made.", 409)
        for name, kind, count, encoded in prepared:
            db.execute("INSERT INTO documents VALUES(?,?,?,?,?,?,?)", (str(uuid.uuid4()), user["id"], name,
                       kind, datetime.now(timezone.utc).isoformat(), count, encoded))
        return reply({"restored": len(prepared)}, 201)
