@echo off
cd /d "%~dp0"
where node >nul 2>nul
if %errorlevel% neq 0 (
  echo Node.js is required. Download LTS from https://nodejs.org/
  pause
  exit /b 1
)
call npm test
pause
