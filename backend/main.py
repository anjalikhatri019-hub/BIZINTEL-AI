"""Run from backend with python -m uvicorn main:app --host 127.0.0.1 --port 8000."""
from pathlib import Path
import mimetypes
from fastapi import FastAPI, File, Form, HTTPException, UploadFile, Request
import json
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

app = FastAPI(
    title="BIZINTEL AI API",
    description="Business Intelligence and Predictive Analytics Platform",
    version="1.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["*"],
)

ALLOWED_EXTENSIONS = TABLE_TYPES | {".pdf", ".json", ".xml"}
MAX_FILE_SIZE = 20 * 1024 * 1024


@app.get("/status")
def home():
    return {
        "message": "Welcome to BIZINTEL AI",
        "status": "Backend is running successfully",
    }


@app.get("/health")
def health_check():
    return {"status": "healthy", "application": "BIZINTEL AI", "version": "2.0.0"}


@app.post("/upload/inspect")
async def inspect_file(request: Request, file: UploadFile = File(...)):
    contents = await file.read(MAX_FILE_SIZE + 1)
    if not contents or len(contents) > MAX_FILE_SIZE:
        raise HTTPException(400, "Choose a nonempty file up to 20 MiB.")
    return await run_job(request, "inspect", contents, Path(file.filename or "").suffix.lower())


@app.post("/upload/process")
async def process_file(request: Request, file: UploadFile = File(...), selection: str = Form("")):
    contents = await file.read(MAX_FILE_SIZE + 1)
    if not contents or len(contents) > MAX_FILE_SIZE:
        raise HTTPException(400, "Choose a nonempty file up to 20 MiB.")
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
        raise HTTPException(413, "File exceeds the 20 MiB upload limit.")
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
            return error("Open the local BIZINTEL AI website first.", 403)
        if request.method == "POST":
            cap = MAX_BYTES if request.url.path in ("/api/vault", "/api/backup", "/api/export") else 4096
            length = request.headers.get("content-length", "")
            if not length.isdigit() or int(length) > cap:
                return error("Request too large or missing its length.", 413)
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "same-origin"
    return response


app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost"])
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
