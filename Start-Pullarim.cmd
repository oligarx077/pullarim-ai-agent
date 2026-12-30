@echo off
setlocal
cd /d "%~dp0" || exit /b 1
if /i "%~1"=="--check" (
    node.exe worker\run.mjs --check
) else (
    node.exe worker\run.mjs
)
set "code=%errorlevel%"
if not "%code%"=="0" if "%~1"=="" pause
exit /b %code%
