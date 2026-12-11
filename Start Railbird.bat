@echo off
rem Double-click this file to start Railbird (Windows).
rem A window opens: keep it open while you work, close it to stop.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   Railbird needs Node.js, which is not installed on this computer yet.
  echo   Your browser will open the download page: install the LTS version,
  echo   then double-click "Start Railbird" again.
  echo.
  start "" "https://nodejs.org/en/download"
  pause
  exit /b 1
)
node scripts\launch.mjs
pause
