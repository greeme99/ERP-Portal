@echo off
chcp 65001 > nul
setlocal EnableDelayedExpansion
title 그린전자 Standard ERP Portal - 서버 구동 및 Chrome 오픈 (Start)
cd /d "%~dp0"

echo ============================================================================
echo  [그린전자 Standard ERP Portal] 서버 구동 및 Chrome 웹 브라우저 자동 실행
echo ============================================================================
echo.

:: 1. 기존 8080 포트 점유 프로세스 정리 (중복 실행 방지)
for /f "tokens=5" %%p in ('netstat -ano ^| findstr /R /C:":8080 .*LISTENING"') do (
    if not "%%p"=="0" (
        echo [정리] 기존 8080 포트 상주 프로세스^(PID: %%p^)를 종료합니다...
        taskkill /F /PID %%p > nul 2>&1
    )
)

:: 2. 프론트엔드 빌드(dist) 및 SQLite DB(erp.db) 확인
if not exist "erp-portal\dist\index.html" (
    echo [1/4] 프론트엔드 프로덕션 번들^(dist^) 빌드를 수행합니다...
    call npm --prefix erp-portal run build
) else (
    echo [1/4] 프론트엔드 빌드^(erp-portal\dist^) 확인 완료.
)

if not exist "erp-portal\data\erp.db" (
    echo [2/4] 기준정보^(MDM 12종^) 및 초기 데이터를 SQLite DB에 시딩합니다...
    call npm --prefix erp-portal run db:seed
) else (
    echo [2/4] SQLite DB^(erp-portal\data\erp.db^) 확인 완료.
)

:: 3. 백그라운드 서버 프로세스 기동 (창 타이틀: ERP_PORTAL_SQLITE_SERVER)
echo [3/4] SQLite^(WAL^) 통합 서버^(Port 8080^)를 백그라운드로 기동합니다...
set PORT=8080
set HOST=0.0.0.0
set ALLOWED_ORIGINS=*

start "ERP_PORTAL_SQLITE_SERVER" /MIN cmd /c "set PORT=8080&& set HOST=0.0.0.0&& set ALLOWED_ORIGINS=*&& node erp-portal\server\index.mjs"

:: 서버 포트(8080) 리스닝 대기 (최대 5초)
for /l %%i in (1,1,10) do (
    netstat -ano | findstr /R /C:":8080 .*LISTENING" > nul 2>&1
    if !errorlevel! equ 0 goto :SERVER_READY
    timeout /t 1 /nobreak > nul
)

:SERVER_READY
for /f "tokens=5" %%p in ('netstat -ano ^| findstr /R /C:":8080 .*LISTENING"') do (
    echo %%p> "erp-portal\data\server.pid"
    echo       - 서버 상주 PID: %%p ^(http://localhost:8080^)
)

:: 4. Google Chrome 브라우저 오픈
echo [4/4] Google Chrome 브라우저로 ERP 포탈^(http://localhost:8080^)을 오픈합니다...
set "CHROME_PATH="
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "CHROME_PATH=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "CHROME_PATH=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if exist "%LocalAppData%\Google\Chrome\Application\chrome.exe" set "CHROME_PATH=%LocalAppData%\Google\Chrome\Application\chrome.exe"

if defined CHROME_PATH (
    start "" "!CHROME_PATH!" --new-window "http://localhost:8080"
) else (
    start "" chrome "http://localhost:8080" 2>nul || start "" "http://localhost:8080"
)

echo.
echo ============================================================================
echo  ✅ 서버 구동 및 Chrome 오픈 완료!
echo  - 로컬 접속: http://localhost:8080
echo  - 서버 종료 및 메모리 클리어 시에는 Stop.bat 를 실행하세요.
echo ============================================================================
timeout /t 3 > nul
exit /b 0
