#!/usr/bin/env node
/**
 * CI gate: ensures the pinned Electron major is within the supported window.
 * Allowed: latest stable major and latest-1 (the two most recent stable majors).
 *
 * Usage:  node scripts/check-electron-version.js
 * Exit 0  → within window
 * Exit 1  → outside window (needs upgrade)
 *
 * The script queries the npm registry for the latest stable Electron version
 * to determine the current window dynamically.
 */

const { execSync } = require("child_process");
const path = require("path");
const fs = require("fs");

const ROOT = path.resolve(__dirname, "..");
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));

/* ---- read pinned major from package.json ---- */
const electronSpec = (pkg.devDependencies || {}).electron;
if (!electronSpec) {
  console.error("ERROR: electron is not listed in devDependencies");
  process.exit(1);
}

// Strip range prefixes (^, ~, >=, etc.) and grab the major number
const pinnedMajor = parseInt(electronSpec.replace(/^[^\d]*/, ""), 10);
if (Number.isNaN(pinnedMajor)) {
  console.error(`ERROR: cannot parse major from electron spec "${electronSpec}"`);
  process.exit(1);
}

/* ---- resolve the latest stable major from the installed version or npm ---- */
let latestMajor;
try {
  // First try: read the installed version from node_modules
  const installedPkg = path.join(ROOT, "node_modules", "electron", "package.json");
  if (fs.existsSync(installedPkg)) {
    const installedVersion = JSON.parse(fs.readFileSync(installedPkg, "utf8")).version;
    // The installed version reflects what npm resolved — but it may be behind
    // if someone hasn't run npm ci. Fall through to npm view for authority.
  }
  // Authority: query npm for the latest stable tag
  const raw = execSync("npm view electron version", { encoding: "utf8", timeout: 15000 }).trim();
  latestMajor = parseInt(raw.split(".")[0], 10);
} catch {
  // Offline / CI without network: fall back to a hardcoded floor.
  // This floor is updated each time we upgrade Electron.
  // As of Dec 2026 the latest stable is v45.
  latestMajor = 45;
  console.warn(`WARN: could not query npm; using fallback latest major = ${latestMajor}`);
}

/* ---- check ---- */
const allowed = [latestMajor, latestMajor - 1];
const ok = allowed.includes(pinnedMajor);

console.log(`Electron version check:`);
console.log(`  Pinned major : ${pinnedMajor} (from "${electronSpec}")`);
console.log(`  Latest major : ${latestMajor}`);
console.log(`  Allowed      : ${allowed.join(", ")}`);
console.log(`  Status       : ${ok ? "PASS ✓" : "FAIL ✗ — upgrade required"}`);

process.exit(ok ? 0 : 1);
