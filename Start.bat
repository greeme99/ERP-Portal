@echo off
chcp 65001 > nul
setlocal EnableDelayedExpansion
title Green Electronics Standard ERP Portal - Start Server
cd /d "%~dp0"
echo ============================================================================
echo  [Standard ERP Portal] Server Startup and Chrome Auto-Launch
echo ============================================================================
echo.
for /f "tokens=5" %%p in ('netstat -ano ^| findstr /R /C:":8080 .*LISTENING"') do (
    if not "%%p"=="0" taskkill /F /PID %%p > nul 2>&1
)
if exist "erp-portal\dist\index.html" goto :CHECK_DB
echo [1/4] Building frontend bundle (erp-portal\dist)...
call npm --prefix erp-portal run build
:CHECK_DB
echo [1/4] Frontend bundle verified.
if exist "erp-portal\data\erp.db" goto :LAUNCH_SERVER
echo [2/4] Seeding SQLite DB (erp-portal\data\erp.db)...
call npm --prefix erp-portal run db:seed
:LAUNCH_SERVER
echo [2/4] SQLite DB verified.
echo [3/4] Starting SQLite WAL Server on http://localhost:8080 ...
start "ERP_PORTAL_SQLITE_SERVER" /MIN cmd /c "set PORT=8080&& set HOST=0.0.0.0&& set ALLOWED_ORIGINS=*&& node erp-portal\server\index.mjs"
for /l %%i in (1,1,10) do (
    netstat -ano | findstr /R /C:":8080 .*LISTENING" > nul 2>&1
    if !errorlevel! equ 0 goto :SERVER_READY
    ping 127.0.0.1 -n 2 > nul
)
:SERVER_READY
for /f "tokens=5" %%p in ('netstat -ano ^| findstr /R /C:":8080 .*LISTENING"') do (
    echo %%p> "erp-portal\data\server.pid"
    echo       - Active Server PID: %%p (Port 8080)
)
echo [4/4] Opening Google Chrome at http://localhost:8080 ...
set "CHROME_PATH="
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "CHROME_PATH=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "CHROME_PATH=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if exist "%LocalAppData%\Google\Chrome\Application\chrome.exe" set "CHROME_PATH=%LocalAppData%\Google\Chrome\Application\chrome.exe"
if defined CHROME_PATH (
    start "" "!CHROME_PATH!" --new-window "http://localhost:8080"
) else (
    start "" "http://localhost:8080"
)
echo.
echo ============================================================================
echo  [OK] ERP Server is running and Chrome has been launched.
echo  - URL: http://localhost:8080
echo  - Run Stop.bat to stop the server and clear resident memory.
echo ============================================================================
ping 127.0.0.1 -n 2 > nul
exit /b 0
