"""SQLite locally, PostgreSQL on hosting. Application tables live outside public."""
from contextlib import contextmanager
import sqlite3
from . import settings

SCHEMA = """
CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
    salt BLOB NOT NULL, verifier BLOB NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (
    digest BLOB PRIMARY KEY, owner TEXT REFERENCES accounts(id), expiry BIGINT);
CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY, owner TEXT REFERENCES accounts(id), name TEXT,
    kind TEXT, created TEXT, nrows INTEGER, data TEXT);
CREATE INDEX IF NOT EXISTS by_owner ON documents(owner,created);
CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expiry);
"""


class StorageUnavailable(Exception):
    pass


class IntegrityConflict(Exception):
    pass


class Database:
    def __init__(self, raw, postgres=False):
        self.raw, self.postgres = raw, postgres

    def execute(self, query, params=()):
        try:
            return self.raw.execute(query.replace("?", "%s") if self.postgres else query, params)
        except sqlite3.IntegrityError as exc:
            raise IntegrityConflict() from exc
        except Exception as exc:
            if self.postgres:
                import psycopg
                if isinstance(exc, psycopg.IntegrityError):
                    raise IntegrityConflict() from None
            raise

    def lock_writes(self):
        # Global quota decisions and inserts must share one transaction.
        if self.postgres:
            self.execute("SELECT pg_advisory_xact_lock(20481230)")
        else:
            self.execute("BEGIN IMMEDIATE")

    def usage(self, owner=None):
        length = "octet_length(data)" if self.postgres else "length(CAST(data AS BLOB))"
        where = " WHERE owner=?" if owner else ""
        return self.execute("SELECT coalesce(sum(" + length + "),0) AS total FROM documents" + where,
                            (owner,) if owner else ()).fetchone()["total"]


def postgres_connection():
    import psycopg
    from psycopg.rows import dict_row
    return psycopg.connect(settings.DATABASE_URL, row_factory=dict_row, connect_timeout=8,
                           sslmode="require" if settings.CLOUD else "prefer", prepare_threshold=None)


def initialize():
    settings.validate()
    if not settings.DATABASE_URL:
        return
    try:
        with postgres_connection() as db:
            db.execute("SELECT pg_advisory_xact_lock(20481230)")
            db.execute("CREATE SCHEMA IF NOT EXISTS bizintel")
            db.execute("REVOKE ALL ON SCHEMA bizintel FROM PUBLIC")
            db.execute("SET LOCAL search_path TO bizintel")
            for statement in SCHEMA.replace("BLOB", "BYTEA").split(";"):
                if statement.strip():
                    db.execute(statement)
            db.execute("REVOKE ALL ON ALL TABLES IN SCHEMA bizintel FROM PUBLIC")
            for table in ("accounts", "sessions", "documents"):
                db.execute("ALTER TABLE " + table + " ENABLE ROW LEVEL SECURITY")
    except Exception:
        raise StorageUnavailable("Cannot initialize cloud storage. Check the database connection settings and project status.") from None


@contextmanager
def connect(path):
    if settings.CLOUD and not settings.DATABASE_URL:
        raise StorageUnavailable("Cloud storage has not been configured.")
    if settings.DATABASE_URL:
        try:
            with postgres_connection() as db:
                db.execute("SET LOCAL search_path TO bizintel")
                db.execute("SET LOCAL statement_timeout = '10s'")
                db.execute("SET LOCAL lock_timeout = '5s'")
                yield Database(db, True)
        except (IntegrityConflict, StorageUnavailable):
            raise
        except Exception:
            raise StorageUnavailable("Saved reports are temporarily unavailable. Please retry shortly.") from None
    else:
        path.parent.mkdir(parents=True, exist_ok=True)
        db = sqlite3.connect(path, timeout=10)
        db.row_factory = sqlite3.Row
        try:
            db.execute("PRAGMA foreign_keys=ON")
            db.executescript(SCHEMA)
            with db:
                yield Database(db)
        finally:
            db.close()
