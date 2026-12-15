@echo off
setlocal EnableExtensions

cd /d "%~dp0"
set "APP_DIR=%~dp0"
if "%APP_DIR:~-1%"=="\" set "APP_DIR=%APP_DIR:~0,-1%"
set "PID_FILE=%APP_DIR%\.vistra.pid"
set "PROFILE_DIR=%APP_DIR%\.browser-profile"

echo Stopping VISTRA TV...

:: 1. Stop only browser processes launched with VISTRA TV's dedicated profile directory
powershell -NoProfile -Command "$procs = Get-CimInstance Win32_Process | Where-Object { ($_.Name -eq 'msedge.exe' -or $_.Name -eq 'chrome.exe') -and $_.CommandLine -like '*%PROFILE_DIR%*' }; foreach ($p in $procs) { try { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue } catch {} }"

:: 2. Stop recorded server PID cleanly if it belongs to node.exe
if exist "%PID_FILE%" (
  set /p SERVER_PID=<"%PID_FILE%"
  if defined SERVER_PID (
    powershell -NoProfile -Command "try { $p = Get-Process -Id %SERVER_PID% -ErrorAction SilentlyContinue; if ($p -and $p.ProcessName -eq 'node') { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue } } catch {}"
  )
  del /f /q "%PID_FILE%" >nul 2>nul
)

:: 3. Also clean up any VISTRA TV node server started by start.bat
powershell -NoProfile -Command "$nodes = Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'node.exe' -and $_.CommandLine -like '*--vistra-tv*' }; foreach ($n in $nodes) { try { Stop-Process -Id $n.ProcessId -Force -ErrorAction SilentlyContinue } catch {} }"

echo VISTRA TV stopped cleanly.
exit /b 0
