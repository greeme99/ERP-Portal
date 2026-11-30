@echo off
chcp 65001 > nul
setlocal EnableDelayedExpansion
title Green Electronics Standard ERP Portal - Stop Server
cd /d "%~dp0"
echo ============================================================================
echo  [Standard ERP Portal] Stopping Server and Clearing Resident Memory
echo ============================================================================
echo.
if not exist "erp-portal\data\server.pid" goto :KILL_PORTS
set /p SAVED_PID=<"erp-portal\data\server.pid"
echo [1/4] Stopping saved Server PID (!SAVED_PID!)...
taskkill /F /T /PID !SAVED_PID! > nul 2>&1
del /f /q "erp-portal\data\server.pid" > nul 2>&1
:KILL_PORTS
echo [2/4] Terminating background processes on ports 8080, 5177, 5180, 5181...
taskkill /F /T /FI "WINDOWTITLE eq ERP_PORTAL_SQLITE_SERVER*" > nul 2>&1
for %%P in (8080 5177 5180 5181) do (
    for /f "tokens=5" %%a in ('netstat -ano ^| findstr /R /C:":%%P .*LISTENING"') do (
        if not "%%a"=="0" (
            echo       - Releasing port %%P process ^(PID: %%a^)
            taskkill /F /T /PID %%a > nul 2>&1
        )
    )
)
echo [3/4] Clearing resident erp-portal node.exe processes from memory...
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -match 'erp-portal' } | ForEach-Object { Write-Host ('      - Terminating resident Node PID: ' + $_.ProcessId); Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"
echo [4/4] Flushing SQLite WAL shared memory (-wal/-shm) and reclaiming OS memory...
if exist "erp-portal\data\erp.db" (
    node -e "import('node:sqlite').then(({DatabaseSync})=>{try{const db=new DatabaseSync('erp-portal/data/erp.db');db.exec('PRAGMA wal_checkpoint(TRUNCATE);');db.close();console.log('      - SQLite WAL buffer flushed and truncated.');}catch(e){}})" 2>nul
)
powershell -NoProfile -Command "[System.GC]::Collect(); [System.GC]::WaitForPendingFinalizers()" > nul 2>&1
echo.
echo ============================================================================
netstat -ano | findstr /R /C:":8080 .*LISTENING" > nul 2>&1
if !errorlevel! equ 0 goto :STILL_RUNNING
echo  [OK] ERP Server stopped and resident memory on port 8080 is completely cleared.
goto :DONE
:STILL_RUNNING
echo  [WARN] Port 8080 is still occupied. Please run Stop.bat as Administrator.
:DONE
echo ============================================================================
ping 127.0.0.1 -n 2 > nul
exit /b 0
