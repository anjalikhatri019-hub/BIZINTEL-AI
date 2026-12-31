"""Container entry point; no localhost browser or connector pairing secrets."""
import os
from pathlib import Path
import uvicorn
from backend import settings

if __name__ == "__main__":
    settings.validate()
    if not settings.CLOUD:
        raise SystemExit("Use Start-BIZINTEL.cmd locally, or set BIZINTEL_MODE=cloud for this entry point.")
    if not (Path(__file__).parent / "out" / "index.html").exists():
        raise SystemExit("The built website is missing. Deploy using the included Dockerfile.")
    uvicorn.run("backend.main:app", host="0.0.0.0", port=int(os.environ.get("PORT", "10000")),
                workers=1, proxy_headers=True, forwarded_allow_ips="*", access_log=False,
                limit_concurrency=24, timeout_keep_alive=5)
