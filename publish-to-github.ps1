# Publishes Argon Browser v0.4.0-alpha.1 to https://github.com/Jaimintrv21/ARGON_browser.git
# and pushes tag v0.4.0-alpha.1 to trigger the automatic Windows .exe GitHub Release.
param(
  [string]$RepoUrl = "https://github.com/Jaimintrv21/ARGON_browser.git",
  [string]$Tag = "v0.4.0-alpha.1"
)
$ErrorActionPreference = "Stop"

if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
  throw "Git is not installed. Download Git from https://git-scm.com/download/win"
}
if (Get-Command node -ErrorAction SilentlyContinue) {
  Write-Host "Running Programmer Alpha Tests before pushing..." -ForegroundColor Cyan
  node tests/alpha-test.js
  if ($LASTEXITCODE -ne 0) { throw "Alpha tests failed. Aborting push." }
}

if (-not (Test-Path ".git")) {
  git init
  git branch -M main
}

$existing = git remote 2>$null
if ($existing -contains "origin") {
  git remote set-url origin $RepoUrl
} else {
  git remote add origin $RepoUrl
}

git add .
git commit -m "Release Argon Browser $Tag (Standalone Chromium, Ad Blocker, Liquid Glass, Alpha Tests)" 2>$null

Write-Host "Pushing code to $RepoUrl (main)..." -ForegroundColor Cyan
git push -u origin main --force-with-lease

Write-Host "Creating and pushing release tag $Tag..." -ForegroundColor Cyan
git tag -f $Tag
git push origin $Tag --force

Write-Host ""
Write-Host "Done! GitHub Actions is now building Argon-Setup-0.4.0-alpha.1.exe automatically." -ForegroundColor Green
Write-Host "Watch progress: https://github.com/Jaimintrv21/ARGON_browser/actions"
Write-Host "Release page:   https://github.com/Jaimintrv21/ARGON_browser/releases"
