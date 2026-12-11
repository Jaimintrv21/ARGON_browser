const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
let passed = 0, failed = 0;

function test(name, fn) {
  try { fn(); console.log(`  [PASS] ${name}`); passed++; }
  catch (err) { console.error(`  [FAIL] ${name}\n         ${err.message}`); failed++; }
}
function assert(cond, msg) { if (!cond) throw new Error(msg || "Assertion failed"); }

console.log("\n=== Argon Browser v0.6.4 Alpha & Phase 2 Test Suite ===\n");

["src/main.js", "src/preload-chrome.js", "src/preload-page.js", "src/chrome.js", "src/icons.js"].forEach(rel => {
  test(`Syntax valid: ${rel}`, () => execFileSync(process.execPath, ["--check", path.join(ROOT, rel)], { stdio: "pipe" }));
});

test("IPC parity (preload-chrome.js <-> main.js)", () => {
  const preload = fs.readFileSync(path.join(ROOT, "src/preload-chrome.js"), "utf8");
  const main = fs.readFileSync(path.join(ROOT, "src/main.js"), "utf8");
  const invoked = [...preload.matchAll(/ipcRenderer\.invoke\(["'](argon:[^"']+)["']/g)].map(m => m[1]);
  const handled = new Set([...main.matchAll(/ipcMain\.handle\(["'](argon:[^"']+)["']/g)].map(m => m[1]));
  const missing = invoked.filter(ch => !handled.has(ch));
  assert(missing.length === 0, "Missing IPC handlers: " + missing.join(", "));
});

test("v0.6.0 - v0.6.4 features verified (PDF SAN AI, Fullscreen, Ad Blocker, Sidebar Bookmarks, Phase 2 UI)", () => {
  const main = fs.readFileSync(path.join(ROOT, "src/main.js"), "utf8");
  const html = fs.readFileSync(path.join(ROOT, "src/chrome.html"), "utf8");
  const css = fs.readFileSync(path.join(ROOT, "src/chrome.css"), "utf8");
  const js = fs.readFileSync(path.join(ROOT, "src/chrome.js"), "utf8");
  assert(main.includes("enter-html-full-screen") && css.includes('data-fullscreen="true"'), "Missing dynamic fullscreen");
  assert(main.includes("AD_SUBDOMAIN_PREFIXES") && main.includes("exportSanAiPdf"), "Missing upgraded ad blocker or SAN AI PDF export");
  assert(html.includes('id="pdfView"') && html.includes('id="sbBookmarks"'), "Missing PDF viewer or Sidebar Bookmarks");
  assert(!html.includes('id="ntHints"'), "New tab hint line should be removed");
  assert(js.includes("SHORTCUT_CATEGORIES") && js.includes("https://github.com/Jaimintrv21/ARGON_browser"), "Missing redesigned shortcuts or GitHub About link");
  assert(html.includes('id="customCssBack"') && html.includes('id="profileBack"') && html.includes('id="topPins"'), "Missing Phase 2 DOM elements");
});

console.log(`\nResults: ${passed} passed, ${failed} failed.\n`);
if (failed > 0) process.exit(1);
