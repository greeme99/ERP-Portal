@echo off
chcp 65001 > nul
setlocal EnableDelayedExpansion
title 그린전자 Standard ERP Portal - 서버 종료 및 메모리 상주 클리어 (Stop)
cd /d "%~dp0"

echo ============================================================================
echo  [그린전자 Standard ERP Portal] 서버 종료 및 메모리 상주 프로세스 클리어
echo ============================================================================
echo.

set "KILLED_COUNT=0"

:: 1. 저장된 PID 파일 기준 종료
if exist "erp-portal\data\server.pid" (
    set /p SAVED_PID=<"erp-portal\data\server.pid"
    if defined SAVED_PID (
        echo [1/4] 저장된 서버 PID^(!SAVED_PID!^) 프로세스 종료 중...
        taskkill /F /T /PID !SAVED_PID! > nul 2>&1
        if !errorlevel! equ 0 set /a KILLED_COUNT+=1
    )
    del /f /q "erp-portal\data\server.pid" > nul 2>&1
) else (
    echo [1/4] PID 파일 확인 완료.
)

:: 2. 창 타이틀(ERP_PORTAL_SQLITE_SERVER) 및 포트(8080, 5177, 5180) 리스닝 프로세스 강제 종료
echo [2/4] 포트^(8080 / 5177 / 5180^) 점유 및 백그라운드 상주 서버 종료 중...
taskkill /F /T /FI "WINDOWTITLE eq ERP_PORTAL_SQLITE_SERVER*" > nul 2>&1

for %%P in (8080 5177 5180 5181) do (
    for /f "tokens=5" %%a in ('netstat -ano ^| findstr /R /C:":%%P .*LISTENING"') do (
        if not "%%a"=="0" (
            echo       - 포트 %%P 상주 프로세스^(PID: %%a^) 종료 및 메모리 해제
            taskkill /F /T /PID %%a > nul 2>&1
            set /a KILLED_COUNT+=1
        )
    )
)

:: 3. erp-portal 관련 잔여 node.exe 프로세스 정밀 클리어
echo [3/4] 잔여 ERP Node.js 백그라운드 프로세스 메모리 스캔 및 정리 중...
powershell -NoProfile -Command ^
  "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -match 'erp-portal' } | ForEach-Object { Write-Host ('      - 잔여 Node 프로세스 종료 (PID: ' + $_.ProcessId + ')'); Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"

:: 4. SQLite WAL 공유메모리(-shm / -wal) 체크포인트 플러시 및 OS 워킹셋 메모리 정리
echo [4/4] SQLite WAL 버퍼 디스크 플러시 및 시스템 상주 메모리 클리어 중...
if exist "erp-portal\data\erp.db" (
    node -e "import('node:sqlite').then(({DatabaseSync})=>{try{const db=new DatabaseSync('erp-portal/data/erp.db');db.exec('PRAGMA wal_checkpoint(TRUNCATE);');db.close();console.log('      - SQLite WAL 공유메모리(erp.db-wal/shm) 클리어 완료');}catch(e){}})" 2>nul
)
powershell -NoProfile -Command "[System.GC]::Collect(); [System.GC]::WaitForPendingFinalizers()" > nul 2>&1

echo.
echo ============================================================================
netstat -ano | findstr /R /C:":8080 .*LISTENING" > nul 2>&1
if %errorlevel% neq 0 (
    echo  ✅ [정상 완료] ERP 서버가 완전히 종료되었으며 8080 포트 및 상주 메모리가 클리어되었습니다.
) else (
    echo  ⚠️ [확인 필요] 8080 포트에 아직 응답 중인 프로세스가 있습니다. 관리자 권한으로 다시 실행해 주세요.
)
echo ============================================================================
timeout /t 3 > nul
exit /b 0
