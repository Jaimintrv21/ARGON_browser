const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const extMgr = require("../src/services/extensions-manager");

console.log("\n=== Argon Browser v0.8.1 Extension & Web App Manager Tests ===\n");

// User-Agent & Client Hints
const uaWin = extMgr.buildChromeUserAgent("134.0.6998.44", "win32");
assert.ok(uaWin.includes("Chrome/134.0.6998.44") && !/electron/i.test(uaWin), "UA must look like Chrome, not Electron");
const ch = extMgr.buildChromeClientHints("134.0.6998.44");
assert.ok(ch["Sec-CH-UA"].includes('"Google Chrome";v="134"'), "Sec-CH-UA must include Google Chrome brand");
assert.equal(extMgr.isChromeWebStoreHost("https://chromewebstore.google.com/detail/foo/ddkjiahejlhfcafbddmgiahcphecmpfh"), true);
assert.equal(extMgr.isChromeWebStoreHost("https://example.com"), false);

// CRX download URL builder
const crxUrl = extMgr.buildCrxDownloadUrl("ddkjiahejlhfcafbddmgiahcphecmpfh", "134.0.6998.44", "win32", "x64");
assert.ok(crxUrl.includes("os=win") && crxUrl.includes("arch=x86-64") && crxUrl.includes("prod=chromium") && crxUrl.includes("prodversion=134.0.6998.44") && crxUrl.includes("installsource%3Dondemand"), "Invalid CRX download URL");

// Version comparisons & redirect header parsing
assert.equal(extMgr.compareVersions("2.10.0", "2.9.5"), 1);
assert.equal(extMgr.compareVersions("1.0.0", "1.0.0"), 0);
assert.equal(extMgr.compareVersions("1.2", "1.2.1"), -1);
assert.equal(extMgr.parseVersionFromCrxFilenameOrHeader("https://clients2.googleusercontent.com/crx/blobs/abc/ext_2026_1_4.crx", ""), "2026.1.4");

// Permission summary (checks hostPermissions bugfix!)
const summary = extMgr.summarizeHumanPermissions(["tabs", "storage"], ["<all_urls>", "https://github.com/*"]);
assert.ok(summary.some(s => /open tabs/i.test(s)), "Missing tabs permission label");
assert.ok(summary.some(s => /all websites/i.test(s)), "Missing <all_urls> host permission label");
assert.ok(summary.some(s => s.includes("https://github.com/*")), "Missing specific host permission");

// Manifest parsing + __MSG_ locale resolution + icon base64
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "argon-ext-test-"));
try {
  fs.mkdirSync(path.join(tmp, "_locales", "en"), { recursive: true });
  fs.writeFileSync(path.join(tmp, "_locales", "en", "messages.json"), JSON.stringify({ extName: { message: "Sample Blocker" } }));
  fs.writeFileSync(path.join(tmp, "icon.png"), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  fs.writeFileSync(path.join(tmp, "manifest.json"), JSON.stringify({
    manifest_version: 3,
    name: "__MSG_extName__",
    description: "Test extension",
    version: "1.2.3",
    default_locale: "en",
    permissions: ["storage", "activeTab"],
    host_permissions: ["https://example.com/*"],
    action: { default_popup: "/popup.html", default_icon: "icon.png" },
    options_ui: { page: "options.html" },
    background: { service_worker: "sw.js" }
  }));
  const info = extMgr.inspectExtensionManifest(tmp);
  assert.equal(info.ok, true);
  assert.equal(info.name, "Sample Blocker");
  assert.equal(info.manifestVersion, 3);
  assert.equal(info.popup, "popup.html");
  assert.equal(info.optionsPage, "options.html");
  assert.equal(info.hasBackground, true);
  assert.ok(info.iconDataUrl.startsWith("data:image/png;base64,"));
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

// Web App entry validation
const appEntry = extMgr.normalizeWebAppEntry({ name: "GitHub", url: "https://github.com/explore" });
assert.equal(appEntry.origin, "https://github.com");
assert.throws(() => extMgr.normalizeWebAppEntry({ name: "Bad", url: "javascript:alert(1)" }));

// Honest API limit list includes in-memory private session note
assert.ok(extMgr.ELECTRON_UNSUPPORTED_CHROME_APIS.some(x => /private sessions/i.test(x)));


// Loop 2A: Anchored popup bounds (Full Sidebar Left/Right, Compact Rail, Top Tabs, 125%/150% workArea clamping)
const bLeft = extMgr.computeAnchoredPopupBounds({
  contentBounds: { x: 100, y: 100, width: 1280, height: 800 },
  workArea: { x: 0, y: 0, width: 1536, height: 864 }, // e.g. 1920x1080 at 125% scaling
  anchor: { left: 20, top: 700, width: 72, height: 46, sidebarWidth: 268 },
  popupWidth: 360,
  popupHeight: 480,
  layout: "sidebar",
  sidebarSide: "left"
});
assert.equal(bLeft.x, 120);
assert.equal(bLeft.y, 800 - 480 - 8); // directly above the clicked icon!

const bRail = extMgr.computeAnchoredPopupBounds({
  contentBounds: { x: 0, y: 0, width: 1024, height: 700 },
  workArea: { x: 0, y: 0, width: 1024, height: 700 },
  anchor: { left: 8, top: 600, width: 40, height: 40, sidebarWidth: 64 },
  popupWidth: 360,
  popupHeight: 480,
  layout: "icons",
  sidebarSide: "left"
});
assert.equal(bRail.x, 56); // directly beside compact rail icon!
assert.ok(bRail.y >= 8 && bRail.y + bRail.height <= 700 - 8);

// Never exceeds Chromium 800x600 popup limit
const bCap = extMgr.computeAnchoredPopupBounds({
  contentBounds: { x: 0, y: 0, width: 1920, height: 1080 },
  workArea: { x: 0, y: 0, width: 1920, height: 1080 },
  anchor: { left: 20, top: 900, width: 70, height: 46, sidebarWidth: 268 },
  popupWidth: 1200,
  popupHeight: 900
});
assert.equal(bCap.width, 800);
assert.equal(bCap.height, 600);

// Nothing is auto-installed any more. This used to pin four Web Store IDs that Argon fetched
// on first launch; the downloads happened at runtime, so an offline machine got a dock full of
// entries that could not work, and one of the four was a proprietary VPN the user never chose.
// Ad blocking is native now, so the blocker extension is redundant too.
const pre = extMgr.PREINSTALLED_EXTENSIONS;
assert.equal(pre.length, 0, "nothing may be installed on the user's behalf");
assert.ok(Object.isFrozen(pre), "the empty list must be frozen so nothing can push onto it");

// Loop 6B: DPR-aware icon picker
const picked2x = extMgr.pickBestIconForDpr({ iconsBySize: { "16": "a", "32": "b", "48": "c", "128": "d" } }, 20, 1.5);
assert.equal(picked2x, "b"); // 20 * 1.5 = 30 -> picks 32px!

console.log("Extension & Web App manager unit tests passed!");
