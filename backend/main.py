"""Run locally with python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000."""
from pathlib import Path
import mimetypes
from fastapi import FastAPI, File, Form, HTTPException, UploadFile, Request
import json
import asyncio
from contextlib import asynccontextmanager
from . import settings, storage, cloud_guard
from . import accounts
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware
from fastapi.middleware.cors import CORSMiddleware

if __package__:
    from . import integrations
    from .accounts import router, error, MAX_BYTES
    from .data_processor import DataError, TABLE_TYPES, profile_data
    from .workbooks import inspect_workbook
    from .import_jobs import run_job
    from .report_export import router as export_router
else:
    import integrations
    from accounts import router, error, MAX_BYTES
    from data_processor import DataError, TABLE_TYPES, profile_data
    from backend.workbooks import inspect_workbook
    from backend.import_jobs import run_job
    from backend.report_export import router as export_router

@asynccontextmanager
async def lifespan(app):
    await asyncio.to_thread(storage.initialize)
    yield


app = FastAPI(
    title="BIZINTEL AI API",
    description="Business Intelligence and Predictive Analytics Platform",
    version="2.1.0",
    lifespan=lifespan,
    docs_url=None if settings.CLOUD else "/docs",
    redoc_url=None if settings.CLOUD else "/redoc",
)


@app.exception_handler(storage.StorageUnavailable)
async def unavailable(request, exc):
    return error(str(exc), 503)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.origins(),
    allow_credentials=True,
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["*"],
)

ALLOWED_EXTENSIONS = TABLE_TYPES | {".pdf", ".json", ".xml"}
MAX_FILE_SIZE = settings.UPLOAD_BYTES


@app.get("/status")
def home():
    return {
        "message": "Welcome to BIZINTEL AI",
        "status": "Backend is running successfully",
    }


@app.get("/health")
def health_check():
    return {"status": "healthy", "application": "BIZINTEL AI", "version": "2.1.0",
            "mode": "cloud" if settings.CLOUD else "local"}


@app.post("/upload/inspect")
async def inspect_file(request: Request, file: UploadFile = File(...)):
    contents = await file.read(MAX_FILE_SIZE + 1)
    if not contents or len(contents) > MAX_FILE_SIZE:
        raise HTTPException(400, f"Choose a nonempty file up to {MAX_FILE_SIZE // 1024 // 1024} MiB.")
    return await run_job(request, "inspect", contents, Path(file.filename or "").suffix.lower())


@app.post("/upload/process")
async def process_file(request: Request, file: UploadFile = File(...), selection: str = Form("")):
    contents = await file.read(MAX_FILE_SIZE + 1)
    if not contents or len(contents) > MAX_FILE_SIZE:
        raise HTTPException(400, f"Choose a nonempty file up to {MAX_FILE_SIZE // 1024 // 1024} MiB.")
    return await run_job(request, "parse", contents, Path(file.filename or "").suffix.lower(), selection)


# A normal def lets FastAPI run the blocking pandas work in its worker thread pool.
@app.post("/upload")
def upload_file(file: UploadFile = File(...), selection: str = Form("")):
    filename = file.filename or ""
    extension = "." + filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if extension not in ALLOWED_EXTENSIONS:
        raise HTTPException(400, "Unsupported file format.")
    contents = file.file.read(MAX_FILE_SIZE + 1)
    if len(contents) > MAX_FILE_SIZE:
        raise HTTPException(413, "File exceeds the upload size limit.")
    if not contents:
        raise HTTPException(400, "The uploaded file is empty.")

    # Preserve the fields used in Step 16. PDF, JSON and XML still get a receipt.
    profile = None
    if extension in TABLE_TYPES:
        try:
            if selection:
                choices = json.loads(selection)
                if not isinstance(choices, list) or not 1 <= len(choices) <= 12:
                    raise DataError("Select between one and twelve worksheets.")
                tables, errors = [], []
                for choice in choices:
                    if not isinstance(choice, dict) or not isinstance(choice.get("name"), str):
                        raise DataError("Invalid worksheet selection.")
                    try:
                        result = profile_data(contents, extension,
                                              None if extension == ".csv" else choice["name"],
                                              choice.get("header", 1))
                        tables.extend(result["tables"])
                    except DataError as exc:
                        errors.append(choice["name"] + ": " + str(exc))
                if not tables:
                    raise DataError("; ".join(errors))
                return {"tables": tables, "warnings": errors, "status": "success"}
            profile = profile_data(contents, extension)
        except DataError as exc:
            raise HTTPException(422, detail=str(exc)) from exc
        except (ValueError, TypeError) as exc:
            raise HTTPException(422, detail="Invalid import selection.") from exc

    tables = profile.pop("tables", []) if profile else []
    return {
        "tables": tables,
        "message": "File received successfully",
        "filename": filename,
        "file_type": extension,
        "file_size_bytes": len(contents),
        "status": "success",
        "profile": profile,
        "analysis_status": "profiled" if profile else "receipt_only",
    }

# Browsers must call account routes through this site.
@app.middleware("http")
async def local_api(request: Request, call_next):
    path = request.url.path
    if settings.CLOUD:
        if path == "/upload":
            return error("Use the website's import preview to upload files.", 404)
        if path.startswith("/api/device/"):
            return error("Live software connections are available in the Windows edition. Upload a file export here.", 404)
        protected = path.startswith(("/api/", "/upload"))
        if protected:
            origin = request.headers.get("origin")
            if origin and origin not in settings.origins():
                return error("Open BIZINTEL AI on its configured website address.", 403)
            if request.headers.get("sec-fetch-site") == "cross-site":
                return error("Cross-site requests are not allowed.", 403)
            if request.method in ("POST", "PUT", "PATCH"):
                cap = (MAX_FILE_SIZE + 65536 if path.startswith("/upload") else
                       settings.BACKUP_BYTES if path == "/api/backup" else
                       MAX_BYTES if path in ("/api/vault", "/api/export") else 4096)
                length = request.headers.get("content-length", "")
                if not length.isdigit() or int(length) > cap:
                    return error("Request exceeds this site's size limit.", 413)
            client = request.client.host if request.client else "unknown"
            group = "auth" if path in ("/api/signup", "/api/login") else "api"
            if not cloud_guard.rates.allow((client, group), 10 if group == "auth" else 90):
                response = error("Too many requests. Wait a minute and retry.", 429)
                response.headers["Retry-After"] = "60"
                return response
        if path.startswith("/upload") or path == "/api/export":
            def signed_in():
                with accounts.connection() as db:
                    return bool(accounts.actor(request, db))
            try:
                if not await asyncio.to_thread(signed_in):
                    return error("Sign in before importing a spreadsheet or exporting a PDF.", 401)
            except storage.StorageUnavailable as exc:
                return error(str(exc), 503)
    if request.url.path.startswith("/api/device/"):
        origin=request.headers.get("origin")
        if request.method=="OPTIONS" and origin==integrations.SITE:
            return integrations.JSONResponse({}, headers={
                "Access-Control-Allow-Origin": integrations.SITE,
                "Access-Control-Allow-Methods": "POST",
                "Access-Control-Allow-Headers": "Content-Type, X-Bizintel, X-Device-Key",
                "Access-Control-Allow-Private-Network": "true",
                "Vary": "Origin",
            })
        if request.method=="POST":
            length=request.headers.get("content-length","")
            if not length.isdigit() or int(length)>100000:
                response=error("Request too large.",413)
            elif not integrations.permitted(request):
                response=error("Use the current pairing code from Start-BIZINTEL.cmd.",403)
            else:
                response=await call_next(request)
            if origin==integrations.SITE:
                response.headers["Access-Control-Allow-Origin"]=integrations.SITE
                response.headers["Vary"]="Origin"
            return response
    if request.url.path.startswith("/api/"):
        if request.headers.get("x-bizintel") != "1" or request.headers.get("sec-fetch-site") == "cross-site":
            return error("Open the BIZINTEL AI website first.", 403)
        if request.method == "POST":
            cap = settings.BACKUP_BYTES if path == "/api/backup" else MAX_BYTES if path in ("/api/vault", "/api/export") else 4096
            length = request.headers.get("content-length", "")
            if not length.isdigit() or int(length) > cap:
                return error("Request too large or missing its length.", 413)
    guarded = settings.CLOUD and request.method in ("POST", "DELETE")
    if guarded and cloud_guard.active_writes:
        response = error("The free server is handling another request. Please retry shortly.", 429)
        response.headers["Retry-After"] = "3"
        return response
    if guarded:
        cloud_guard.active_writes += 1
    try:
        response = await call_next(request)
    finally:
        if guarded:
            cloud_guard.active_writes -= 1
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "same-origin"
    if settings.CLOUD:
        if path.startswith(("/api/", "/upload")) or path == "/health":
            response.headers["Cache-Control"] = "private, no-store"
            response.headers["Netlify-CDN-Cache-Control"] = "no-store"
        response.headers["Strict-Transport-Security"] = "max-age=31536000"
        response.headers["X-Frame-Options"] = "DENY"
    return response


app.add_middleware(TrustedHostMiddleware, allowed_hosts=settings.hosts())
app.include_router(router)
app.include_router(export_router)
app.include_router(integrations.router)
# Windows installations can associate JavaScript files with an incorrect MIME type.
for extension in [".mjs", ".js"]:
    mimetypes.add_type("text/javascript", extension)
mimetypes.add_type("application/wasm", ".wasm")
mimetypes.add_type("text/css", ".css")
web = Path(__file__).resolve().parents[1] / "out"
if (web / "index.html").exists():
    app.mount("/", StaticFiles(directory=web, html=True), name="web")
