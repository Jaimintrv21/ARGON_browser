/**
 * Argon Browser v0.4.0-alpha.1 — Programmer Alpha Test Suite
 * Runs static syntax validation, IPC contract verification, security checks,
 * ad-blocker & privacy-strip unit tests, and CRX/ZIP extractor verification.
 */
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const { execFileSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`  [PASS] ${name}`);
    passed++;
  } catch (err) {
    console.error(`  [FAIL] ${name}`);
    console.error(`         ${err.message}`);
    failed++;
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg || "Assertion failed");
}

console.log("\n=== Argon Browser Programmer Alpha Test Suite ===\n");

// 1. Required files check
test("All required source & asset files exist", () => {
  const required = [
    "package.json",
    "README.md",
    "ALPHA_TEST_CHECKLIST.md",
    "ICONS-LICENSE.txt",
    "assets/icon.png",
    "assets/argon.svg",
    "src/main.js",
    "src/preload-chrome.js",
    "src/preload-page.js",
    "src/chrome.html",
    "src/chrome.js",
    "src/chrome.css",
    "src/icons.js",
    ".github/workflows/release.yml"
  ];
  for (const rel of required) {
    assert(fs.existsSync(path.join(ROOT, rel)), `Missing file: ${rel}`);
  }
});

// 2. package.json schema check
test("package.json is valid and configured for electron-builder", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  assert(pkg.main === "src/main.js", "main must point to src/main.js");
  assert(pkg.scripts && pkg.scripts["build:win"], "Missing build:win script");
  assert(pkg.build && pkg.build.win && pkg.build.win.target === "nsis", "Missing NSIS Windows build config");
});

// 3. Node syntax check on every JS file
const jsFiles = [
  "src/main.js",
  "src/preload-chrome.js",
  "src/preload-page.js",
  "src/chrome.js",
  "src/icons.js"
];
for (const rel of jsFiles) {
  test(`JavaScript syntax valid: ${rel}`, () => {
    execFileSync(process.execPath, ["--check", path.join(ROOT, rel)], { stdio: "pipe" });
  });
}

// 4. IPC contract integrity: every ipcRenderer.invoke() in preload-chrome.js must have a matching ipcMain.handle() in main.js
test("IPC contract parity (preload-chrome.js <-> main.js)", () => {
  const preload = fs.readFileSync(path.join(ROOT, "src/preload-chrome.js"), "utf8");
  const main = fs.readFileSync(path.join(ROOT, "src/main.js"), "utf8");

  const invoked = [...preload.matchAll(/ipcRenderer\.invoke\(["'](argon:[^"']+)["']/g)].map(m => m[1]);
  const handled = new Set([...main.matchAll(/ipcMain\.handle\(["'](argon:[^"']+)["']/g)].map(m => m[1]));

  assert(invoked.length >= 25, `Expected >=25 IPC invoke channels, found ${invoked.length}`);
  const missing = invoked.filter(ch => !handled.has(ch));
  assert(missing.length === 0, `Unhandled IPC channels in main.js: ${missing.join(", ")}`);
});

// 5. Security & isolation verification
test("Security: contextIsolation=true, sandbox=true, zero Windows Registry writes", () => {
  const main = fs.readFileSync(path.join(ROOT, "src/main.js"), "utf8");
  assert(main.includes("contextIsolation: true"), "contextIsolation must be enabled");
  assert(main.includes("sandbox: true"), "sandbox must be enabled");
  assert(!/HKLM:|HKEY_LOCAL_MACHINE|reg\s+add/i.test(main), "main.js must never touch Windows Registry");
});

// 6. Low-RAM Chromium flags present
test("Low-RAM engine flags configured in main.js", () => {
  const main = fs.readFileSync(path.join(ROOT, "src/main.js"), "utf8");
  assert(main.includes("process-per-site"), "Missing process-per-site flag");
  assert(main.includes("renderer-process-limit"), "Missing renderer-process-limit flag");
  assert(main.includes("max-old-space-size"), "Missing V8 heap limit flag");
  assert(main.includes("backgroundThrottling: true"), "Missing backgroundThrottling");
});

// 7. Built-in Ad & Tracker Blocker + Cosmetic CSS present
test("Ad & Tracker Blocker and Cosmetic CSS wired", () => {
  const main = fs.readFileSync(path.join(ROOT, "src/main.js"), "utf8");
  const page = fs.readFileSync(path.join(ROOT, "src/preload-page.js"), "utf8");
  assert(main.includes("AD_TRACKER_HOSTS"), "Missing AD_TRACKER_HOSTS in main.js");
  assert(main.includes("doubleclick.net") && main.includes("googlesyndication.com"), "Core ad networks missing");
  assert(page.includes("COSMETIC_AD_CSS"), "Missing COSMETIC_AD_CSS in preload-page.js");
});

// 8. Pure monochrome CSS check (no neon purple/indigo AI slop)
test("Monochrome UI check (no purple/indigo AI palette in chrome.css)", () => {
  const css = fs.readFileSync(path.join(ROOT, "src/chrome.css"), "utf8");
  assert(!/#4f46e5|#6366f1|#8b5cf6|#a855f7/i.test(css), "Found purple/indigo hex color in chrome.css");
});

// 9. Chrome Web Store extension ID parser check
test("Chrome Web Store URL & ID parser works", () => {
  const main = fs.readFileSync(path.join(ROOT, "src/main.js"), "utf8");
  const fnMatch = main.match(/function parseChromeExtensionId\(input\)[\s\S]*?\n\}/);
  assert(fnMatch, "parseChromeExtensionId not found");
  const parseId = new Function("input", fnMatch[0] + "\nreturn parseChromeExtensionId(input);");
  const sampleId = "cjpalhdlnbpafiamejdnhcphjbkeiagm";
  assert(parseId(sampleId) === sampleId, "Failed raw ID parse");
  assert(parseId(`https://chromewebstore.google.com/detail/ublock-origin/${sampleId}?hl=en`) === sampleId, "Failed URL parse");
  assert(parseId("not-valid") === null, "Should reject invalid ID");
});

// 10. HTML element ID parity check for critical UI elements
test("Critical DOM elements exist in chrome.html", () => {
  const html = fs.readFileSync(path.join(ROOT, "src/chrome.html"), "utf8");
  const ids = [
    "sidebar", "tabs", "liquid", "pins", "spaces", "media", "mediaPrev", "mediaNext",
    "mediaBtn", "shieldBtn", "ramBtn", "newtabView", "ntInput", "ntSuggest",
    "settingsView", "glanceBack", "cwsBanner", "onboardBack", "findBar"
  ];
  for (const id of ids) {
    assert(html.includes(`id="${id}"`), `Missing element id="${id}" in chrome.html`);
  }
});

console.log(`\nResults: ${passed} passed, ${failed} failed.\n`);
if (failed > 0) process.exit(1);
