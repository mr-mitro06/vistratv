@echo off
setlocal EnableExtensions EnableDelayedExpansion

cd /d "%~dp0"
set "APP_DIR=%~dp0"
if "%APP_DIR:~-1%"=="\" set "APP_DIR=%APP_DIR:~0,-1%"
set "PORT=4173"
set "APP_URL=http://localhost:%PORT%"
set "HEALTH_URL=http://127.0.0.1:%PORT%/api/health"
set "PID_FILE=%APP_DIR%\.vistra.pid"
set "PROFILE_DIR=%APP_DIR%\.browser-profile"

echo ==================================================
echo   VISTRA TV - Your World. Your Television.
echo ==================================================
echo.

:: 1. Check Node.js
where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js is not installed or not in PATH.
  echo Please install Node.js 20+ from https://nodejs.org/ and try again.
  pause
  exit /b 1
)

:: 2. Install dependencies only if missing
if not exist "%APP_DIR%\node_modules" (
  echo [1/4] Installing application dependencies...
  call npm install
  if errorlevel 1 (
    echo [ERROR] Failed to install dependencies.
    pause
    exit /b 1
  )
)

:: 3. Build production bundle only if missing
if not exist "%APP_DIR%\dist\client\index.html" (
  echo [2/4] Building VISTRA TV frontend...
  call npm run build:client
  if errorlevel 1 (
    echo [ERROR] Frontend build failed.
    pause
    exit /b 1
  )
)

if not exist "%APP_DIR%\dist\server\index.js" (
  echo [2/4] Building VISTRA TV server...
  call npm run build:server
  if errorlevel 1 (
    echo [ERROR] Server build failed.
    pause
    exit /b 1
  )
)

:: 4. Check if VISTRA TV server is already running
powershell -NoProfile -Command "try { $r = Invoke-RestMethod -Uri '%HEALTH_URL%' -TimeoutSec 2; if ($r.app -eq 'VISTRA TV') { exit 0 } else { exit 1 } } catch { exit 1 }"
if %errorlevel%==0 (
  echo [3/4] VISTRA TV server is already running on port %PORT%.
  goto :wait_ready
)

:: Guard against another service occupying port 4173
powershell -NoProfile -Command "try { $c = Test-NetConnection -ComputerName 127.0.0.1 -Port %PORT% -WarningAction SilentlyContinue; if ($c.TcpTestSucceeded) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>nul
if %errorlevel%==0 (
  echo [ERROR] Port %PORT% is currently in use by another application.
  echo Close the conflicting process or run stop.bat if an older instance is active.
  pause
  exit /b 1
)

echo [3/4] Starting VISTRA TV local server...
powershell -NoProfile -Command "$p = Start-Process -FilePath 'node' -ArgumentList 'dist/server/index.js','--vistra-tv' -WorkingDirectory '%APP_DIR%' -WindowStyle Hidden -PassThru; Set-Content -Path '%PID_FILE%' -Value $p.Id"
if errorlevel 1 (
  echo [ERROR] Failed to start VISTRA TV local server.
  pause
  exit /b 1
)

:wait_ready
echo Waiting for local server to be ready...
set /a TRIES=0
:poll_loop
powershell -NoProfile -Command "try { $r = Invoke-RestMethod -Uri '%HEALTH_URL%' -TimeoutSec 2; if ($r.app -eq 'VISTRA TV') { exit 0 } else { exit 1 } } catch { exit 1 }"
if %errorlevel%==0 goto :server_ready
set /a TRIES+=1
if %TRIES% GEQ 30 (
  echo [ERROR] Local server did not respond in time.
  pause
  exit /b 1
)
timeout /t 1 /nobreak >nul
goto :poll_loop

:server_ready
echo [4/4] Checking VISTRA TV display window...
if not exist "%PROFILE_DIR%" mkdir "%PROFILE_DIR%"

:: Prevent opening multiple browser windows belonging to VISTRA TV
powershell -NoProfile -Command "$existing = Get-CimInstance Win32_Process | Where-Object { ($_.Name -eq 'msedge.exe' -or $_.Name -eq 'chrome.exe') -and $_.CommandLine -like '*%PROFILE_DIR%*' }; if ($existing) { exit 0 } else { exit 1 }"
if %errorlevel%==0 (
  echo VISTRA TV window is already open.
  exit /b 0
)

:: Prefer Microsoft Edge in fullscreen kiosk mode, fallback to Chrome
set "EDGE_EXE="
if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" set "EDGE_EXE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not defined EDGE_EXE if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" set "EDGE_EXE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
if not defined EDGE_EXE (
  for /f "delims=" %%I in ('where msedge 2^>nul') do if not defined EDGE_EXE set "EDGE_EXE=%%I"
)

if defined EDGE_EXE (
  echo Launching Microsoft Edge in Kiosk Fullscreen mode...
  start "" "%EDGE_EXE%" --kiosk "%APP_URL%" --edge-kiosk-type=fullscreen --user-data-dir="%PROFILE_DIR%" --no-first-run --no-default-browser-check --autoplay-policy=no-user-gesture-required
  exit /b 0
)

set "CHROME_EXE="
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "CHROME_EXE=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not defined CHROME_EXE if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "CHROME_EXE=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not defined CHROME_EXE (
  for /f "delims=" %%I in ('where chrome 2^>nul') do if not defined CHROME_EXE set "CHROME_EXE=%%I"
)

if defined CHROME_EXE (
  echo Launching Google Chrome in Kiosk Fullscreen mode...
  start "" "%CHROME_EXE%" --kiosk "%APP_URL%" --user-data-dir="%PROFILE_DIR%" --no-first-run --no-default-browser-check --autoplay-policy=no-user-gesture-required
  exit /b 0
)

echo Microsoft Edge and Chrome not found; opening in default browser...
start "" "%APP_URL%"
exit /b 0
