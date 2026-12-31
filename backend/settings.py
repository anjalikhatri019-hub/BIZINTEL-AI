"""Explicit local/cloud settings. Secrets are never sent to the browser."""
import os
from urllib.parse import urlsplit

CLOUD = os.environ.get("BIZINTEL_MODE", "local") == "cloud"
DATABASE_URL = os.environ.get("DATABASE_URL", "")
SIGNUP_CODE = os.environ.get("BIZINTEL_SIGNUP_CODE", "")
PUBLIC_URL = os.environ.get("BIZINTEL_PUBLIC_URL", "").rstrip("/")
RENDER_HOST = os.environ.get("RENDER_EXTERNAL_HOSTNAME", "")
if not PUBLIC_URL and RENDER_HOST:
    PUBLIC_URL = "https://" + RENDER_HOST

UPLOAD_BYTES = (5 if CLOUD else 20) * 1024 * 1024
DOCUMENT_BYTES = (2 if CLOUD else 20) * 1024 * 1024
BACKUP_BYTES = (10 if CLOUD else 20) * 1024 * 1024
MAX_ROWS = 25_000 if CLOUD else 100_000
MAX_CELLS = 500_000 if CLOUD else 2_000_000
MAX_DOCUMENTS = 50 if CLOUD else 150
ACCOUNT_BYTES = 10 * 1024 * 1024
SITE_BYTES = 100 * 1024 * 1024
MAX_ACCOUNTS = 50


def validate():
    if os.environ.get("BIZINTEL_MODE", "local") not in ("local", "cloud"):
        raise RuntimeError("BIZINTEL_MODE must be local or cloud.")
    if CLOUD:
        if not DATABASE_URL.startswith(("postgres://", "postgresql://")):
            raise RuntimeError("Cloud mode requires a PostgreSQL DATABASE_URL; local storage is disabled.")
        url = urlsplit(PUBLIC_URL)
        if url.scheme != "https" or not url.hostname or url.path or url.query or url.fragment or url.username:
            raise RuntimeError("Set BIZINTEL_PUBLIC_URL to the site's HTTPS origin, without a path.")
        if len(SIGNUP_CODE) < 16:
            raise RuntimeError("Set BIZINTEL_SIGNUP_CODE to at least 16 characters for this free-tier pilot.")


def origins():
    return [PUBLIC_URL] if CLOUD else ["http://localhost:3000", "http://127.0.0.1:3000"]


def hosts():
    return list(dict.fromkeys(v for v in ["localhost", "127.0.0.1"] +
                             ([urlsplit(PUBLIC_URL).hostname, RENDER_HOST] if CLOUD else []) if v))
