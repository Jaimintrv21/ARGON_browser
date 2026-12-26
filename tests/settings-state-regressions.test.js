const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const tp = require("../src/services/tracking-protection");

const ROOT = path.resolve(__dirname, "..");
const main = fs.readFileSync(path.join(ROOT, "src/main.js"), "utf8");
const chromeJs = fs.readFileSync(path.join(ROOT, "src/chrome.js"), "utf8");
const chromeCss = fs.readFileSync(path.join(ROOT, "src/chrome.css"), "utf8");
const chromeHtml = fs.readFileSync(path.join(ROOT, "src/chrome.html"), "utf8");
const tokens = fs.readFileSync(path.join(ROOT, "src/design-system/tokens.css"), "utf8");

console.log("\n=== Argon Browser v0.9.3 Regression Tests ===\n");

// Bug 1: Transient fields moved from buildPersistPayload() to publicState()
const bppBlock = main.slice(main.indexOf("function buildPersistPayload()"), main.indexOf("function syncFileNameForProfile("));
const psBlock = main.slice(main.indexOf("function publicState()"), main.indexOf("function broadcastState("));
for (const key of ["systemWallpaper", "preinstallStatus", "lastPdfDownload"]) {
  assert.ok(!bppBlock.includes(`${key}:`), `${key} must not be in buildPersistPayload()`);
  assert.ok(psBlock.includes(`${key}:`), `${key} must be returned by publicState()`);
}
assert.ok(psBlock.includes("preinstallStatus: currentPreinstallStatus"), "preinstallStatus must come from currentPreinstallStatus");
console.log("  [PASS] Bug 1: publicState() returns systemWallpaper, preinstallStatus, lastPdfDownload");

// Bug 2: Real 0-40px blur sliders, refraction hidden when unsupported, --glass-* Onyx tokens, -webkit-backdrop-filter & a11y fallbacks
assert.ok(chromeJs.includes("lgBlurPx: 0") && chromeJs.includes("frPx = 10;") && !chromeJs.includes("renderTranslucentControls"), "Both blur presets are fixed");
assert.ok(!chromeCss.includes("url(#liquid-glass);") && !chromeCss.includes("filter: url(#argon-frost-noise)") && chromeJs.includes('sbEl.dataset.refractFallback = "true"'), "Keep SVG filters off the persistent sidebar");
assert.ok(chromeCss.includes("-webkit-backdrop-filter: blur(var(--glass-blur, var(--sidebar-blur)))"), "Missing -webkit-backdrop-filter bound to --glass-blur");
assert.ok(chromeCss.includes("@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))"), "Missing backdrop-filter unsupported fallback");
assert.ok(tokens.includes("@media (prefers-reduced-transparency: reduce)") && tokens.includes("@media (prefers-contrast: more)"), "Missing accessibility fallbacks");
assert.ok(tokens.includes("--glass-blur: var(--user-lg-blur, var(--lg-blur));") && tokens.includes("--glass-sat: 140%;") && tokens.includes("--glass-tint: #0a0c14;") && tokens.includes("--glass-opacity: var(--lg-opacity, 0.14);") && tokens.includes("--glass-radius: 24px;") && tokens.includes("--glass-highlight: 0.24;") && tokens.includes("--glass-border: 0.14;") && tokens.includes("--glass-shadow: 0.36;") && tokens.includes("--glass-text: #ffffff;") && tokens.includes("--glass-sheen: 0.55;"), "Onyx preset tokens mismatch");
assert.ok(chromeJs.includes("Clean Translucent") && !chromeJs.includes('["translucent", "Translucent"'), "Sidebar mode must be named Clean Translucent");
console.log("  [PASS] Bug 2: Onyx --glass-* tokens, fixed translucent blur, refraction guard, -webkit-backdrop-filter & a11y");

// Bug 5: Deduped dock entries & hideable Customize Dock (still reachable from Settings)
assert.ok(!chromeJs.includes('set.add("customize")') && !chromeJs.includes('current.add("customize")') && !chromeJs.includes('cb.disabled = item.id === "customize"'), "Customize Dock must be hideable");
assert.ok(chromeJs.includes('["customizeDock", "Customize Dock & Sidebar Style"'), "Customize Dock must remain reachable from Settings");
assert.ok(chromeJs.includes("seenStoreIds") && chromeJs.includes('"VeePN"'), "Extensions must dedupe by id/storeId and label VeePN cleanly");
console.log("  [PASS] Bug 5: Deduped dock entries & hideable Customize Dock");

// Bug 6: NaN-safe cardPadding & setBorderRadius() (0 in fullscreen)
assert.ok(main.includes("Number.isFinite(rawPad)") && main.includes("setBorderRadius(0)") && main.includes("setBorderRadius(viewRadius)"), "layoutViews must guard NaN cardPadding & call setBorderRadius()");
assert.ok(!main.includes("Number(S.cardPadding) ?? 8"), "Old NaN-prone Number(S.cardPadding) ?? 8 must be removed");
console.log("  [PASS] Bug 6: NaN-safe cardPadding & setBorderRadius()");

// Bug 7: rAF resize + data-resizing + setOverlayOpen(true/false) on mousedown/mouseup/blur
assert.ok(chromeJs.includes("requestAnimationFrame(applyFrame)") && chromeJs.includes('document.body.dataset.resizing = "true"') && chromeJs.includes("window.argon.setOverlayOpen(true)") && chromeJs.includes("window.argon.setOverlayOpen(false)") && chromeJs.includes('window.addEventListener("blur", finishResize)'), "Resizer must use rAF, data-resizing, and setOverlayOpen on drag/mouseup/blur");
console.log("  [PASS] Bug 7: rAF-throttled sidebar resize detaches WebContentsView");

// Bug 8: Cross-origin favicon cleared on did-navigate + active unpinned tab preserved + simplified TABS header
assert.ok(main.includes("if (prevOrigin !== nextOrigin) tab.favicon = \"\";"), "Cross-origin did-navigate must clear stale favicon");
assert.ok(chromeJs.includes("if (activeTabObj && !activeTabObj.pinned && !spaceTabs.some(t => t.id === activeTabObj.id))"), "Active unpinned tab must stay in spaceTabs");
assert.ok(!chromeHtml.includes('id="tabCountBadge"') && !chromeHtml.includes('id="tabsAddBtn"'), "TABS header must be simplified");
console.log("  [PASS] Bug 8: Favicon reset, active tab retention & simplified TABS header");

// Bug 9: jnn-pa.googleapis.com removed + isSameVendorEcosystem() + Shield "Allow this site"
assert.ok(!main.includes('"jnn-pa.googleapis.com"'), "jnn-pa.googleapis.com must be removed from AD_TRACKER_HOSTS");
assert.equal(tp.isSameVendorEcosystem("https://accounts.google.com/ListAccounts", "https://www.youtube.com/"), true);
assert.equal(tp.isSameVendorEcosystem("https://rr1---sn-x.googlevideo.com/videoplayback", "https://www.youtube.com/watch?v=1"), true);
assert.equal(tp.isSameVendorEcosystem("https://www.youtube.com/", "https://googleads.g.doubleclick.net/"), false);
assert.equal(tp.isSameVendorEcosystem("https://doubleclick.net/pixel", "https://www.youtube.com/"), false);
assert.equal(tp.isSameVendorEcosystem("https://adservice.google.com/adsid/google/ui", "https://www.youtube.com/"), false);
assert.equal(tp.isSameVendorEcosystem("https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js", "https://www.youtube.com/"), false);
assert.equal(tp.isSameVendorEcosystem("https://ads.youtube.com/x", "https://www.youtube.com/"), false);
assert.equal(tp.isSameVendorEcosystem("https://imasdk.googleapis.com/js/sdkloader/ima3.js", "https://www.youtube.com/"), false);
assert.equal(tp.isSameVendorEcosystem("https://tracker.example/x", "https://www.youtube.com/"), false);
assert.ok(main.includes("!trackingSvc.isSameVendorEcosystem(details.url, ref)"), "main.js must respect isSameVendorEcosystem()");
assert.ok(chromeJs.includes('"Allow this site"'), "Shield modal must expose one-click Allow this site button");
console.log("  [PASS] Bug 9: jnn-pa unblocked, isSameVendorEcosystem() tested & Shield Allow button");

console.log("\nAll v0.9.3 regression checks passed!\n");
