@echo off
cd /d "%~dp0"
where node >nul 2>nul
if %errorlevel% neq 0 (
  echo Node.js is required. Download LTS from https://nodejs.org/
  pause
  exit /b 1
)
if not exist "node_modules" (
  echo Installing dependencies...
  call npm install
)
echo Building Argon-Setup-0.9.0.exe...
call npm run sync:icons
call npm run fetch:extensions
call npm run build:win
echo.
echo Done! Your installer is in the "dist" folder.
explorer "%~dp0dist"
pause
