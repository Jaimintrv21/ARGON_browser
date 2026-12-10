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

console.log("\n=== Argon Browser v0.6.2 Verification Suite ===\n");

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

test("Sidebar Theme On & color palette completely removed", () => {
  const html = fs.readFileSync(path.join(ROOT, "src/chrome.html"), "utf8");
  const css = fs.readFileSync(path.join(ROOT, "src/chrome.css"), "utf8");
  const js = fs.readFileSync(path.join(ROOT, "src/chrome.js"), "utf8");
  assert(!html.includes("sbThemeBar") && !html.includes("Theme On"), "Theme On control still in chrome.html");
  assert(!css.includes("sb-theme-bar"), "sb-theme-bar still in chrome.css");
  assert(!js.includes("renderSidebarThemeBar"), "renderSidebarThemeBar still in chrome.js");
});

test("VS Code Frost styling removed & 3 sidebar modes present", () => {
  const css = fs.readFileSync(path.join(ROOT, "src/chrome.css"), "utf8");
  const main = fs.readFileSync(path.join(ROOT, "src/main.js"), "utf8");
  assert(!css.includes('data-theme="vscode"'), "VS Code theme CSS still present");
  assert(css.includes('data-glass="liquid"') && css.includes('data-glass="translucent"') && css.includes('data-glass="solid"'), "Missing one of the 3 sidebar appearance modes");
  assert(main.includes('g === "solid"') && main.includes('backgroundMaterial'), "Missing window material switching");
});

test("Ad blocker, cookie consent auto-reject, and YouTube ad handling present", () => {
  const main = fs.readFileSync(path.join(ROOT, "src/main.js"), "utf8");
  const page = fs.readFileSync(path.join(ROOT, "src/preload-page.js"), "utf8");
  assert(main.includes("blockThirdPartyCookies") && main.includes("onHeadersReceived"), "Missing 3rd-party cookie blocking");
  assert(page.includes("startCookieConsentRejector") && page.includes("KNOWN_REJECT_SELECTORS"), "Missing cookie consent auto-rejector");
  assert(page.includes("initYouTubeExperience") && page.includes("ytp-skip-ad-button"), "Missing YouTube ad skipper");
});

console.log(`\nResults: ${passed} passed, ${failed} failed.\n`);
if (failed > 0) process.exit(1);
