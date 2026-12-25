/**
 * SEC-01 regression test — Electron / Chromium version must stay current.
 *
 * Checks:
 *  1. The devDependency spec targets a supported major (latest or latest-1).
 *  2. The CI gate script (scripts/check-electron-version.js) exists and exits 0.
 *  3. A Dependabot or Renovate config exists to keep Electron up to date.
 */

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
let passed = 0, failed = 0;

function test(name, fn) {
  try { fn(); passed++; console.log(`  PASS  ${name}`); }
  catch (e) { failed++; console.error(`  FAIL  ${name}\n        ${e.message}`); }
}

console.log("\n=== SEC-01  Electron version currency ===\n");

/* --- 1. Pinned major is within the supported window --- */
test("electron devDependency targets a supported major (latest or latest-1)", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  const spec = (pkg.devDependencies || {}).electron;
  assert(spec, "electron missing from devDependencies");
  const major = parseInt(spec.replace(/^[^\d]*/, ""), 10);
  assert(!Number.isNaN(major), `cannot parse major from "${spec}"`);
  // As of Dec 2026 the latest stable Electron is v45; allowed = 44, 45.
  // The CI script resolves this dynamically, but the test uses a floor so it
  // catches stale pins even without network.
  const LATEST = 45;
  const allowed = [LATEST, LATEST - 1];
  assert(
    allowed.includes(major),
    `Electron major ${major} is outside the supported window [${allowed}]. ` +
    `Upgrade to ^${LATEST}.0.0 (or at minimum ^${LATEST - 1}.0.0).`
  );
});

/* --- 2. CI gate script exists and passes --- */
test("scripts/check-electron-version.js exists and exits 0", () => {
  const script = path.join(ROOT, "scripts", "check-electron-version.js");
  assert(fs.existsSync(script), "CI gate script missing");
  // Run it — should exit 0 when Electron is current
  execFileSync(process.execPath, [script], { cwd: ROOT, stdio: "pipe" });
});

/* --- 3. Automated dependency update config exists --- */
test("Dependabot or Renovate config exists for automated Electron updates", () => {
  const dependabot = path.join(ROOT, ".github", "dependabot.yml");
  const renovate = path.join(ROOT, "renovate.json");
  const renovate5 = path.join(ROOT, ".renovaterc.json");
  const renovateRc = path.join(ROOT, ".renovaterc");
  const hasConfig = [dependabot, renovate, renovate5, renovateRc].some(f => fs.existsSync(f));
  assert(hasConfig, "No Dependabot (.github/dependabot.yml) or Renovate config found");

  // If Dependabot, check it covers npm
  if (fs.existsSync(dependabot)) {
    const content = fs.readFileSync(dependabot, "utf8");
    assert(content.includes("npm") || content.includes("package-ecosystem"),
      "dependabot.yml exists but doesn't appear to cover npm");
  }
});

console.log(`\nResults: ${passed} passed, ${failed} failed.\n`);
if (failed > 0) process.exit(1);
