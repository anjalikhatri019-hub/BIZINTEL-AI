@echo off
setlocal
title BIZINTEL AI - optional local model
set "OLLAMA_HOST=127.0.0.1:11434"
set "OLLAMA_NO_CLOUD=1"
echo BIZINTEL AI can use Browser AI without Ollama.
echo This optional helper sets up a separate local Ollama model.
echo.
set "OLLAMA_EXE=%LOCALAPPDATA%\Programs\Ollama\ollama.exe"
if exist "%OLLAMA_EXE%" goto check
for %%i in (ollama.exe) do set "OLLAMA_EXE=%%~$PATH:i"
if defined OLLAMA_EXE goto check
echo Ollama was not found. The Windows installer needs several GB of free space.
choice /M "Open the official Ollama download page"
if errorlevel 2 exit /b
start "" "https://ollama.com/download/windows"
echo After installing and starting Ollama, open Setup-AI.cmd again.
pause
exit /b
:check
"%OLLAMA_EXE%" list
if errorlevel 1 goto startservice
goto selectmodel
:startservice
choice /M "Start Ollama locally in a new command window"
if errorlevel 2 exit /b
start "Ollama for BIZINTEL AI" "%OLLAMA_EXE%" serve
timeout /t 5 /nobreak >nul
"%OLLAMA_EXE%" list
if errorlevel 1 goto failed
:selectmodel
echo Use one of the listed chat models or download Qwen 2.5 1.5B.
choice /M "Download the optional Qwen 2.5 model, about 1 GB"
if errorlevel 2 goto finish
"%OLLAMA_EXE%" pull qwen2.5:1.5b
if errorlevel 1 goto failed
:finish
echo Start BIZINTEL AI and select Ask Bizintel, Ollama, Find local models.
echo Keep Ollama running while asking questions.
pause
exit /b 0
:failed
echo Check internet access, free space and the Ollama app. Then run this helper again.
pause
exit /b 1
