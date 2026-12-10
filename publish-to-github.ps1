# Argon Browser v0.6.0 - Build .exe and Push to GitHub Release
param(
  [string]$RepoUrl = "https://github.com/Jaimintrv21/ARGON_browser.git",
  [string]$Tag = "v0.5.1-Alpha",
  [switch]$SkipLocalBuild
)
$ErrorActionPreference = "Stop"

Write-Host "============================================================" -ForegroundColor White
Write-Host "   ARGON BROWSER ${Tag} - Build .exe and Push to GitHub" -ForegroundColor White
Write-Host "============================================================" -ForegroundColor White

if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
  throw "Git is not installed. Download Git from https://git-scm.com/download/win"
}

$exePath = Join-Path $PSScriptRoot "dist\Argon-Setup-0.6.0.exe"

# Step 1: Run Alpha Tests
if (Get-Command node -ErrorAction SilentlyContinue) {
  Write-Host "`n[1/5] Running Programmer Alpha Tests..." -ForegroundColor Cyan
  node tests/alpha-test.js
  if ($LASTEXITCODE -ne 0) { throw "Alpha tests failed. Aborting push." }

  # Step 2: Build Windows .exe locally (unless -SkipLocalBuild is passed)
  if (-not $SkipLocalBuild) {
    Write-Host "`n[2/5] Building Argon-Setup-0.6.0.exe..." -ForegroundColor Cyan
    if (-not (Test-Path "node_modules")) {
      Write-Host "  Installing Electron and electron-builder (first time)..." -ForegroundColor DarkGray
      npm install
    }
    npm run build:win
    if (Test-Path $exePath) {
      Write-Host "  Built: $exePath" -ForegroundColor Green
    }
  } else {
    Write-Host "`n[2/5] Skipping local .exe build (GitHub Actions will build it)..." -ForegroundColor DarkGray
  }
} else {
  Write-Host "`n[1-2/5] Node.js not found locally - GitHub Actions will run tests and build the .exe." -ForegroundColor Yellow
}

# Step 3: Commit code, README.md, new UI screenshots, and RELEASE_NOTES.md
Write-Host "`n[3/5] Committing code, README.md, UI screenshots, and RELEASE_NOTES.md..." -ForegroundColor Cyan
if (-not (Test-Path ".git")) {
  git init
  git branch -M main
}
if ((git remote 2>$null) -contains "origin") {
  git remote set-url origin $RepoUrl
} else {
  git remote add origin $RepoUrl
}

git add .
git commit -m "Release Argon Browser ${Tag}: new UI screenshots, README, PDF SAN AI viewer, ad blocker, and fixes" 2>$null

# Step 4: Push main branch and version tag
Write-Host "`n[4/5] Pushing code and tag ${Tag} to ${RepoUrl}..." -ForegroundColor Cyan
git push -u origin main --force-with-lease
git tag -f $Tag
git push origin $Tag --force

# Step 5: Upload .exe directly via GitHub CLI (if available) or let GitHub Actions build it
Write-Host "`n[5/5] Publishing GitHub Release ${Tag} with Argon-Setup-0.6.0.exe..." -ForegroundColor Cyan
if ((Get-Command gh -ErrorAction SilentlyContinue) -and (Test-Path $exePath)) {
  gh release view $Tag 2>$null | Out-Null
  if ($LASTEXITCODE -eq 0) {
    gh release edit $Tag --title "Argon Browser ${Tag}" --notes-file "RELEASE_NOTES.md"
    gh release upload $Tag $exePath --clobber
  } else {
    gh release create $Tag $exePath --title "Argon Browser ${Tag}" --notes-file "RELEASE_NOTES.md"
  }
  Write-Host "  Uploaded Argon-Setup-0.6.0.exe directly to GitHub Releases!" -ForegroundColor Green
} else {
  Write-Host "  Tag ${Tag} pushed! GitHub Actions is building and attaching Argon-Setup-0.6.0.exe automatically." -ForegroundColor Green
  if (Test-Path $exePath) {
    Write-Host "  Your local copy is also ready at: $exePath" -ForegroundColor Green
  }
}

Write-Host ""
Write-Host "Repository: https://github.com/Jaimintrv21/ARGON_browser" -ForegroundColor White
Write-Host "Actions:    https://github.com/Jaimintrv21/ARGON_browser/actions" -ForegroundColor White
Write-Host "Releases:   https://github.com/Jaimintrv21/ARGON_browser/releases" -ForegroundColor White
