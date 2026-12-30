"""Install this extracted copy's Python dependencies without changing global packages."""
import os
from pathlib import Path
import struct
import subprocess
import sys
import venv


def main():
    root = Path(__file__).resolve().parent
    if sys.version_info[:2] != (3, 11) or struct.calcsize("P") != 8:
        raise RuntimeError("Use 64-bit Python 3.11. See START-HERE.txt for installation steps.")
    if not (root / "out" / "index.html").is_file():
        raise RuntimeError("The built website is missing. Extract the entire release ZIP first.")
    for name in ("temp", "cache/pip", "logs"):
        (root / name).mkdir(parents=True, exist_ok=True)
    env = os.environ.copy()
    env.update(TEMP=str(root / "temp"), TMP=str(root / "temp"),
               PIP_CACHE_DIR=str(root / "cache" / "pip"), PYTHONUNBUFFERED="1")
    os.environ.update({key: env[key] for key in ("TEMP", "TMP", "PIP_CACHE_DIR")})
    environment = root / "backend" / "venv"
    python = environment / "Scripts" / "python.exe"
    if not python.exists():
        print("Creating this copy's Python environment...", flush=True)
        venv.EnvBuilder(with_pip=True).create(environment)
    print("Installing the release's pinned dependencies. Internet is needed on first setup...", flush=True)
    subprocess.run([str(python), "-m", "pip", "install", "--disable-pip-version-check",
                    "-r", str(root / "backend" / "requirements.lock.txt")],
                   cwd=root, env=env, check=True)
    subprocess.run([str(python), "-m", "pip", "check"], cwd=root, env=env, check=True)
    subprocess.run([str(python), "-c",
                    "import fastapi, uvicorn, pandas, openpyxl, xlrd, reportlab; import backend.main"],
                   cwd=root, env=env, check=True)
    print("\nSetup complete. Double-click Start-BIZINTEL.cmd to open the website.")


if __name__ == "__main__":
    try:
        main()
    except (OSError, RuntimeError, subprocess.CalledProcessError) as error:
        print("\nSetup could not finish: " + str(error), file=sys.stderr)
        print("Check START-HERE.txt. Fix the error, then run Setup-BIZINTEL.cmd again.", file=sys.stderr)
        sys.exit(1)
