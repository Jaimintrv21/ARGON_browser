@echo off
cd /d "%~dp0"
where node >nul 2>nul
if %errorlevel% neq 0 (
  echo Node.js is required. Download LTS from https://nodejs.org/ and run this again.
  pause
  exit /b 1
)
if not exist "node_modules" (
  echo Installing Chromium runtime (runs once)...
  call npm install
)
call npm start
