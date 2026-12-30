@echo off
setlocal
cd /d "%~dp0"
title BIZINTEL AI - first-time setup
set "PYTHON_MANAGER_AUTOMATIC_INSTALL=0"
if defined BIZINTEL_PYTHON goto custom
py -3.11 -c "import sys; assert sys.version_info[:2] == (3,11)" >nul 2>&1
if not errorlevel 1 goto launcher
python3.11 -c "import sys; assert sys.version_info[:2] == (3,11)" >nul 2>&1
if not errorlevel 1 goto versioned
python -c "import sys; assert sys.version_info[:2] == (3,11)" >nul 2>&1
if not errorlevel 1 goto generic
echo Python 3.11 was not found. Install 64-bit Python 3.11 using START-HERE.txt.
echo Close this window and run Setup-BIZINTEL.cmd after installing Python.
set "RESULT=1"
goto finish
:custom
"%BIZINTEL_PYTHON%" "%~dp0setup_local.py"
goto result
:launcher
py -3.11 "%~dp0setup_local.py"
goto result
:versioned
python3.11 "%~dp0setup_local.py"
goto result
:generic
python "%~dp0setup_local.py"
:result
set "RESULT=%ERRORLEVEL%"
:finish
if not defined BIZINTEL_NO_PAUSE pause
exit /b %RESULT%
