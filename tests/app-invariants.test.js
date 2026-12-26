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

console.log("\n=== Argon Browser v0.9.2 Fix Pass v4 Test Suite ===\n");

[
  "src/main.js",
  "src/preload-chrome.js",
  "src/preload-page.js",
  "src/design-system/components.js",
  "src/chrome.js",
  "src/icons.js",
  "src/services/extensions-manager.js",
  "src/services/passkeys.js",
  "src/services/password-managers.js",
  "src/services/biometrics.js",
  "src/services/tracking-protection.js",
  "src/services/e2ee-sync.js",
  "src/services/mcp-server.js",
  "src/services/handoff.js",
  "scripts/check-design-tokens.js",
  "scripts/sync-material-symbols.js",
  "scripts/fetch-bundled-extensions.js"
].forEach(rel => {
  test(`Syntax valid: ${rel}`, () => execFileSync(process.execPath, ["--check", path.join(ROOT, rel)], { stdio: "pipe" }));
});

test("IPC parity (preload-chrome.js <-> main.js)", () => {
  const preload = fs.readFileSync(path.join(ROOT, "src/preload-chrome.js"), "utf8");
  const main = fs.readFileSync(path.join(ROOT, "src/main.js"), "utf8");
  const invoked = [...preload.matchAll(/ipcRenderer\.invoke\(["'](argon:[^"']+)["']/g)].map(m => m[1]);
  const handled = new Set([...main.matchAll(/(?:ipcMain\.handle|secureHandle)\(["'](argon:[^"']+)["']/g)].map(m => m[1]));
  const missing = invoked.filter(ch => !handled.has(ch));
  assert(missing.length === 0, "Missing IPC handlers: " + missing.join(", "));
});

test("Security & Isolation invariants", () => {
  const main = fs.readFileSync(path.join(ROOT, "src/main.js"), "utf8");
  const mcp = fs.readFileSync(path.join(ROOT, "src/services/mcp-server.js"), "utf8");
  assert(main.includes("contextIsolation: true") && main.includes("sandbox: true"), "Missing renderer isolation");
  assert(!/reg\s+add|regedit/i.test(main), "No unsolicited Windows Registry edits allowed");
  assert(mcp.includes('listen(this.port, "127.0.0.1"'), "MCP server must bind loopback only");
  assert(!mcp.includes("0.0.0.0"), "MCP server must never bind external wildcard interfaces");
});

test("v0.9.2 Fix Pass v4 (Loops 1–7 invariants)", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  const main = fs.readFileSync(path.join(ROOT, "src/main.js"), "utf8");
  const html = fs.readFileSync(path.join(ROOT, "src/chrome.html"), "utf8");
  const css = fs.readFileSync(path.join(ROOT, "src/chrome.css"), "utf8");
  const tokens = fs.readFileSync(path.join(ROOT, "src/design-system/tokens.css"), "utf8");
  const js = fs.readFileSync(path.join(ROOT, "src/chrome.js"), "utf8");
  const icons = fs.readFileSync(path.join(ROOT, "src/icons.js"), "utf8");

  // Loop 1: Ambient Backdrop default + Glass tokens
  assert(main.includes('ambientBackdrop: "pc-wallpaper"') && main.includes("readSystemWallpaperDataUrl") && html.includes('data-ambient="pc-wallpaper"'), "PC Wallpaper backdrop must be default with OS Acrylic fallback");

  // Loop 2: Anchored popups + unified dock grid (no cramped #extInstalledRow)
  assert(main.includes("computeAnchoredPopupBounds") && !html.includes('id="extInstalledRow"'), "Popups must anchor cleanly & extensions must share unified dock grid");

  // Loop 3: Pre-installed extensions (uBO Lite, Bitwarden, KeePassXC, VeePN) + idempotency + KeePassXC guidance
  assert(main.includes("ensurePreinstalledExtensions") && main.includes("preinstalledRemoved") && js.includes("kpxc-guide-card"), "Missing pre-installed extension manager or KeePassXC guidance");

  // Loop 4: Native Chromium PDF tabs + drag-and-drop + attachment banner
  assert(main.includes("async function loadPdfIntoViewer") && html.includes('id="pdfDropOverlay"') && html.includes('id="pdfDlBanner"'), "Missing native PDF Viewer wiring");

  // Loop 5: Self-hosted Material Symbols + searchable icon picker + settings controls
  assert(pkg.dependencies["material-symbols"] && css.includes("font-display: block;") && !/fonts\.googleapis\.com/i.test(css + html), "Material Symbols must be self-hosted (zero CDN)");
  assert(icons.includes("searchMaterialIcons") && html.includes('id="iconPickerBack"') && js.includes('"iconStyle"'), "Missing icon picker or appearance controls");

  // Loop 6: AppUserModelId, Tray, asarUnpack, NSIS icons, hybrid ICO
  assert(main.includes("app.isPackaged ? \"com.argon.browser\" : process.execPath") && main.includes("loadAppIconNativeImage") && main.includes("ensureSystemTray"), "Missing dev/packaged AppUserModelId or nativeImage icon loader");
  assert(html.includes('id="ambientWallImg"') && html.includes('id="profileListRow"') && html.includes('id="profileUploadAvatarBtn"'), "Missing ambientWallImg, profileListRow, or photo/GIF upload control");
  assert(main.includes("argon:pickProfileAvatar") && main.includes("lgBlur: 0") && main.includes("translucentFrost: 25"), "Missing v0.9.4 frost default or profile photo/GIF IPC");
  assert(pkg.build.asarUnpack.includes("assets/icon.ico") && pkg.build.nsis.installerIcon === "assets/icon.ico", "Missing electron-builder NSIS/asarUnpack icon config");

  // Loop 7: Leftover Design System text removed from Appearance; no Design System page or About palette
  assert(!js.includes("Design System radius scale") && !js.includes('"Design System": []') && !js.includes("brand-swatches"), "Leftover Design System/palette UI found");
});

test("Assets & README links verified", () => {
  const readme = fs.readFileSync(path.join(ROOT, "README.md"), "utf8");
  // Issue #65 moved documentation-only art to docs/; assets/ now holds only what the app loads
  // and what the installer packs. tests/clean-65-installer-assets.test.js guards that split.
  ["assets/icon-1024.png", "assets/icon.png", "assets/icon.ico", "assets/favicon.ico", "assets/argon-favicon.svg",
   "docs/brand/argon.svg", "docs/brand/banner.svg", "docs/brand/divider.svg", "docs/brand/ram.svg"].forEach(rel => {
    assert(fs.existsSync(path.join(ROOT, rel)), `Missing asset: ${rel}`);
  });
  const imgRefs = [...readme.matchAll(/<img[^>]+src="([^"]+)"/g)].map(m => m[1]);
  for (const src of imgRefs) {
    if (/^https?:\/\//i.test(src)) continue;
    assert(fs.existsSync(path.join(ROOT, src)), `Broken image path in README.md: ${src}`);
  }
});

test("F9 separate PDF views and detect scans with watermarks", () => {
  const read = f => fs.readFileSync(path.join(ROOT, f), "utf8");
  const ui = read("src/chrome.js"), css = read("src/chrome.css"), host = read("src/main.js");
  assert(css.includes(".pdf-sanai[hidden]") && read("src/services/pdf-convert.cjs").includes("repeatedLines"));
});

test("F8 keep essential dock entries pinned", () => {
  const read = f => fs.readFileSync(path.join(ROOT, f), "utf8");
  const ui = read("src/chrome.js"), css = read("src/chrome.css"), host = read("src/main.js");
  assert(ui.includes("cb.disabled = true") && host.includes("...REQUIRED_DOCK"));
});

test("F4 fix Translucent at full transparency and 10px blur", () => {
  const read = f => fs.readFileSync(path.join(ROOT, f), "utf8");
  const ui = read("src/chrome.js"), css = read("src/chrome.css"), host = read("src/main.js");
  assert(!ui.includes("renderTranslucentControls") && ui.includes("const tr = 100, frPx = 10;"));
});

test("F6 synchronize compact labels and native sidebar bounds", () => {
  const read = f => fs.readFileSync(path.join(ROOT, f), "utf8");
  const ui = read("src/chrome.js"), css = read("src/chrome.css"), host = read("src/main.js");
  assert(host.includes(`require("./lib/sidebar-layout")`) && ui.includes("dataset.sidebarMode =") && ui.includes("dataset.tabDisplay =") && ui.indexOf("tabDisplay === \"letter\"",ui.indexOf("function visual(")) < ui.indexOf("if (t.isPrivate)",ui.indexOf("function visual(")));
});

test("F5 center rail controls and allow small windows to scroll", () => {
  const read = f => fs.readFileSync(path.join(ROOT, f), "utf8");
  const ui = read("src/chrome.js"), css = read("src/chrome.css"), host = read("src/main.js");
  assert(css.includes("--rail-target: 44px") && css.includes("scrollbar-width: none")
    && /& \.tabs:not\(\[hidden\]\)[^}]*overflow-y: auto/.test(css)
    && /& \.foot-dock:not\(\[hidden\]\)[^}]*overflow-y: auto/.test(css));
});

test("F1 parallelize extension registration and bound popup waits", () => {
  const read = f => fs.readFileSync(path.join(ROOT, f), "utf8");
  const ui = read("src/chrome.js"), css = read("src/chrome.css"), host = read("src/main.js");
  assert(host.includes("Promise.allSettled([...profile.extensionPaths]") && host.includes("Retry opening") && !host.includes("}, 420);"));
});

test("F7 schedule signed built-in extension updates per profile", () => {
  const read = f => fs.readFileSync(path.join(ROOT, f), "utf8");
  const ui = read("src/chrome.js"), css = read("src/chrome.css"), host = read("src/main.js");
  assert(host.includes("scheduleBuiltinUpdates(ctx)") && ui.includes("Auto-update extensions") && host.includes("verifyCrx3"));
});

test("F3 anchor wallpaper and sidebar tint to display coordinates", () => {
  const read = f => fs.readFileSync(path.join(ROOT, f), "utf8");
  const ui = read("src/chrome.js"), css = read("src/chrome.css"), host = read("src/main.js");
  assert(host.includes("WallpaperStyle") && ui.includes("positionWallpaper") && ui.includes("getImageData"));
});

test("F2 choose or create a profile before onboarding preferences", () => {
  const read = f => fs.readFileSync(path.join(ROOT, f), "utf8");
  const ui = read("src/chrome.js"), css = read("src/chrome.css"), host = read("src/main.js");
  assert(ui.includes("Choose your profile") && host.includes("argon:setupProfile") && host.includes("&& state.settings.onboarded"));
});

test("F10 report the packaged version and document feedback checks", () => {
  const read = f => fs.readFileSync(path.join(ROOT, f), "utf8");
  const ui = read("src/chrome.js"), css = read("src/chrome.css"), host = read("src/main.js");
  // This used to pin the literal "version": "0.9.6", so every release bump failed it for no
  // reason. The invariant worth keeping is that the app reports its *packaged* version through
  // app.getVersion() and window.argon.appVersion rather than a string typed into the UI, so the
  // version is read from the manifest and the UI is checked for hardcoded ones instead.
  const version = JSON.parse(read("package.json")).version;
  assert(/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(version), "package.json version must be semver: " + version);
  assert(!new RegExp('["\'`]' + version.replace(/\./g, "\\.") + '["\'`]').test(ui),
    "chrome.js hardcodes the version " + version + " instead of reading window.argon.appVersion");
  assert(!/\d+\.\d+\.\d+ preview/.test(ui), "chrome.js carries a stale preview version string");
  assert(host.includes("app.getVersion()") && ui.includes("window.argon.appVersion"));
});

console.log(`\nResults: ${passed} passed, ${failed} failed.\n`);
if (failed > 0) process.exit(1);
