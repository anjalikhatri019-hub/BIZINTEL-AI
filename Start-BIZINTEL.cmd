@echo off
setlocal
cd /d "%~dp0"
title BIZINTEL AI
set "VENV_PY=%~dp0backend\venv\Scripts\python.exe"
set "TEMP=%~dp0temp"
set "TMP=%TEMP%"
set "PIP_CACHE_DIR=%~dp0cache\pip"
set "PYTHONUNBUFFERED=1"
if not exist "%VENV_PY%" (
  call "%~dp0Setup-BIZINTEL.cmd"
  if errorlevel 1 exit /b 1
)
if not exist "%TEMP%" mkdir "%TEMP%"
rem Start this extracted copy, even if another copy is using port 3000.
"%VENV_PY%" "%~dp0run.py" %*
if errorlevel 1 (
  echo BIZINTEL AI could not start. Review the error above.
  if not defined BIZINTEL_NO_PAUSE pause
  exit /b 1
)

