@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"

set "EXPECTED_VERSION=0.9.7"

echo ================================================
echo  Argon %EXPECTED_VERSION% - Windows installer build
echo ================================================
echo.

:: ---- Node ----------------------------------------------------------------
where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [X] Node.js is required. Download LTS from https://nodejs.org/
  pause
  exit /b 1
)
for /f "delims=" %%v in ('node -p "process.versions.node"') do set "NODEV=%%v"
echo [1/7] Node v!NODEV!

:: ---- Version must match, or the file name lies about what is inside -------
for /f "delims=" %%v in ('node -p "require('./package.json').version"') do set "PKGV=%%v"
if not "!PKGV!"=="%EXPECTED_VERSION%" (
  echo [X] package.json says !PKGV!, this script builds %EXPECTED_VERSION%.
  echo     Bump "version" in package.json, or edit EXPECTED_VERSION above.
  echo     Nothing was built.
  pause
  exit /b 1
)
echo [2/7] Version !PKGV! matches

:: ---- Dependencies --------------------------------------------------------
:: npm ci installs exactly what package-lock.json pins, so two builds of the
:: same commit ship the same dependencies. Falls back to npm install only if
:: there is no lock file to go from.
if exist "package-lock.json" (
  echo [3/7] Installing dependencies with npm ci...
  call npm ci
) else (
  echo [3/7] No package-lock.json found, falling back to npm install...
  call npm install
)
if %errorlevel% neq 0 (
  echo [X] Dependency install failed. Nothing was built.
  pause
  exit /b 1
)

:: ---- Icons and bundled extensions ----------------------------------------
echo [4/7] Syncing icon font...
call npm run sync:icons
if %errorlevel% neq 0 (
  echo [X] Icon sync failed. Nothing was built.
  pause
  exit /b 1
)

echo [5/7] Fetching bundled extensions...
call npm run fetch:extensions
if %errorlevel% neq 0 (
  echo [!] Extension fetch failed. The build can continue without them,
  echo     but the installer will ship with no bundled extensions.
  echo     Press Ctrl+C to stop, or any key to carry on.
  pause >nul
)

:: ---- Gates ---------------------------------------------------------------
:: A release must not be cut from a tree that fails its own tests. Pass
:: SKIP_TESTS=1 only when you already ran them in this checkout.
if "%SKIP_TESTS%"=="1" (
  echo [6/7] SKIP_TESTS=1 - tests skipped, this build is unverified
) else (
  echo [6/7] Running tests and token lint...
  call npm test
  if !errorlevel! neq 0 (
    echo.
    echo [X] Tests failed. Nothing was built.
    echo     Fix them, or re-run with SKIP_TESTS=1 if you know why.
    pause
    exit /b 1
  )
)

:: ---- Build ---------------------------------------------------------------
echo [7/7] Building Argon-Setup-%EXPECTED_VERSION%.exe...
call npm run build:win
if %errorlevel% neq 0 (
  echo [X] electron-builder failed. See the output above.
  pause
  exit /b 1
)

set "SETUP=dist\Argon-Setup-%EXPECTED_VERSION%.exe"
if not exist "!SETUP!" (
  echo [X] Build reported success but !SETUP! is missing.
  pause
  exit /b 1
)

:: ---- Checksums -----------------------------------------------------------
:: Same file the release workflow publishes, so a user can check the download
:: they got is the one this machine built. This is NOT a signature: it says
:: nothing about who built it, only that the bytes were not altered in transit.
echo.
:: Prove the thing that was just built actually opens. The test suite runs from source and
:: cannot catch a packaging failure; a blank-window build passed every test once already.
echo Checking the packaged app opens...
call npm run smoke:packaged
if %errorlevel% neq 0 (
  echo [X] The packaged app did not render. Not writing checksums.
  pause
  exit /b 1
)

echo Writing dist\SHA256SUMS.txt...
call npm run checksums

for %%s in ("!SETUP!") do set "SIZEMB=%%~zs"
set /a SIZEMB=!SIZEMB!/1048576

echo.
echo ================================================
echo  Done.
echo ================================================
echo  Installer : !SETUP!  (!SIZEMB! MB)
echo  Checksums : dist\SHA256SUMS.txt
echo.
echo  NOTE: this installer is NOT code-signed, so Windows
echo  SmartScreen will warn about an unknown publisher.
echo  That is expected. See docs\windows-trust.md.
echo ================================================
echo.
type dist\SHA256SUMS.txt
echo.
explorer "%~dp0dist"
pause
endlocal