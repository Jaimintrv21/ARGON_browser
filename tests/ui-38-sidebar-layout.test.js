"use strict";
// Issue #38: one source of truth for the sidebar's mode and width.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const sb = require("../src/lib/sidebar-layout");

const root = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");
const main = read("src/main.js");
const chromeJs = read("src/chrome.js");
const chromeCss = read("src/chrome.css");

const base = { layout: "sidebar", tabDisplay: "both", sidebarWidth: 268, roundedCard: true,
  cardPadding: 8, cornerRadius: 14, bookmarksMode: "off", sidebarSide: "left", onboarded: true };
const S = extra => ({ ...base, ...extra });

// ── mode is derived in exactly one place ──────────────────────────────────
assert.strictEqual(sb.sidebarMode(S()), "expanded");
assert.strictEqual(sb.sidebarMode(S({ layout: "top" })), "top");
assert.strictEqual(sb.sidebarMode(S({ layout: "icons" })), "compact");
for (const tabDisplay of ["letter", "favicon"]) {
  assert.strictEqual(sb.sidebarMode(S({ tabDisplay })), "compact", tabDisplay + " is compact");
}
assert.strictEqual(sb.sidebarMode(S(), { fullscreen: true }), "hidden");
assert.strictEqual(sb.sidebarMode(S({ layout: "icons" }), { fullscreen: true }), "hidden");
// Hover reveal works in every compact variant, and only when the setting is on.
for (const extra of [{ layout: "icons" }, { tabDisplay: "letter" }, { tabDisplay: "favicon" }]) {
  assert.strictEqual(sb.sidebarMode(S({ ...extra, sidebarAutoHide: true }), { revealed: true }), "expanded", JSON.stringify(extra));
  assert.strictEqual(sb.sidebarMode(S(extra), { revealed: true }), "compact", "reveal needs the setting");
}

// ── width comes from the mode, never from the layout name ─────────────────
assert.strictEqual(sb.sidebarWidth("compact", S({ layout: "icons" }), 1340), sb.RAIL_W);
assert.strictEqual(sb.sidebarWidth("compact", S({ tabDisplay: "letter" }), 1340), sb.RAIL_W);
assert.strictEqual(sb.sidebarWidth("top", S(), 1340), 0);
assert.strictEqual(sb.sidebarWidth("hidden", S(), 1340), 0);
assert.strictEqual(sb.expandedWidth(S({ sidebarWidth: 380 }), 1340), 380);
assert.strictEqual(sb.expandedWidth(S({ sidebarWidth: 380 }), 820), 340, "clamped to the window");
assert.strictEqual(sb.expandedWidth(S({ sidebarWidth: 9000 }), 1920), sb.EXPANDED_MAX);
assert.strictEqual(sb.expandedWidth(S({ sidebarWidth: 10 }), 1920), sb.EXPANDED_MIN);
for (const bad of [undefined, null, "", NaN, 0, -5, "wide"]) {
  assert.strictEqual(sb.expandedWidth(S({ sidebarWidth: bad }), 1920), sb.EXPANDED_DEFAULT, "default for " + JSON.stringify(bad));
}
// Bounds must survive an unknown window width and the JSON trip to the renderer.
for (const bad of [undefined, null, NaN, 0, "wide"]) {
  const b = sb.expandedBounds(bad);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(b)), { min: sb.EXPANDED_MIN, max: sb.EXPANDED_MAX }, "bounds for " + JSON.stringify(bad));
  assert.strictEqual(sb.expandedWidth(S({ sidebarWidth: 300 }), bad), 300, "width for " + JSON.stringify(bad));
}
assert.deepStrictEqual(sb.expandedBounds(820), { min: sb.EXPANDED_MIN, max: 340 });

// The resizer exists only where it can be dragged.
assert.strictEqual(sb.sidebarLayout(S(), 1340).resizer, sb.RESIZER_W);
for (const extra of [{ layout: "icons" }, { tabDisplay: "letter" }, { layout: "top" }]) {
  assert.strictEqual(sb.sidebarLayout(S(extra), 1340).resizer, 0, JSON.stringify(extra));
}

// ── the real layoutViews places the page view from those numbers ──────────
const body = main.slice(main.indexOf("function layoutViews()"), main.indexOf("function cycleSpaceTab("));
function placePage({ winW, winH = 900, settings, fullscreen = false, revealed = false }) {
  const seen = [];
  const view = { setBounds: b => seen.push(b), setBorderRadius: () => {} };
  const mainWin = { isDestroyed: () => false, getContentSize: () => [winW, winH],
    contentView: { addChildView() {}, removeChildView() {} } };
  const state = { settings, tabs: [{ id: 1, url: "https://example.com/" }], activeTabId: 1,
    splitTabId: null, splitRatios: {}, currentSpace: "" };
  const run = new Function("mainWin", "state", "views", "attachedSet", "isFullscreen", "hoverExpanded",
    "overlayOpen", "glanceView", "isInternalUrl", "sidebarLayout", "TOP_BAR_H", body + "; return layoutViews;")(
    mainWin, state, new Map([[1, view]]), new Set(), fullscreen, revealed, false, null,
    u => /^argon:/.test(u), sb.sidebarLayout, sb.TOP_BAR_H);
  run();
  assert.strictEqual(seen.length, 1, "exactly one page view placed");
  return seen[0];
}

for (const winW of [900, 1340, 1920]) {
  const pad = 8;
  const expanded = placePage({ winW, settings: S() });
  const width = sb.expandedWidth(S(), winW);
  assert.deepStrictEqual(expanded, { x: width + sb.RESIZER_W + pad, y: pad,
    width: winW - width - sb.RESIZER_W - pad * 2, height: 900 - pad * 2 }, "expanded at " + winW);

  // Compact leaves exactly the rail plus padding, with no phantom resizer gap.
  for (const extra of [{ layout: "icons" }, { tabDisplay: "letter" }, { tabDisplay: "favicon" }]) {
    const compact = placePage({ winW, settings: S(extra) });
    assert.deepStrictEqual(compact, { x: sb.RAIL_W + pad, y: pad,
      width: winW - sb.RAIL_W - pad * 2, height: 900 - pad * 2 }, `compact ${JSON.stringify(extra)} at ${winW}`);
  }

  const top = placePage({ winW, settings: S({ layout: "top" }) });
  assert.deepStrictEqual(top, { x: pad, y: sb.TOP_BAR_H + pad,
    width: winW - pad * 2, height: 900 - sb.TOP_BAR_H - pad * 2 }, "top at " + winW);

  assert.deepStrictEqual(placePage({ winW, settings: S(), fullscreen: true }),
    { x: 0, y: 0, width: winW, height: 900 }, "fullscreen at " + winW);
}

// Switching modes must not leave the page overlapping the sidebar at any width.
for (const winW of [900, 1340, 1920]) {
  for (const extra of [{}, { layout: "icons" }, { layout: "top" }, { tabDisplay: "letter" }, { sidebarWidth: 420 }]) {
    const settings = S(extra);
    const { width, resizer } = sb.sidebarLayout(settings, winW);
    const box = placePage({ winW, settings });
    assert.ok(box.x >= width + resizer, `page overlaps the sidebar: ${JSON.stringify(extra)} at ${winW}`);
    assert.ok(box.x + box.width <= winW, `page runs past the window: ${JSON.stringify(extra)} at ${winW}`);
  }
}

// ── the old duplicated definitions are gone ───────────────────────────────
const compound = 'body:is([data-layout="icons"]:not([data-hover-expanded="true"]),[data-layout="sidebar"]:is([data-tab-display="letter"],[data-tab-display="favicon"]))';
assert.strictEqual(chromeCss.split(compound).length - 1, 0, "the copy-pasted compact selector is still in chrome.css");
assert.ok(chromeCss.includes('body[data-sidebar-mode="compact"]'), "chrome.css must key compact off one attribute");
assert.ok(chromeCss.includes("var(--sb-w"), "the sidebar width must come from --sb-w");
assert.doesNotMatch(chromeJs, /\$\("sidebar"\)\.style\.width/, "the renderer must not set an inline sidebar width");
assert.doesNotMatch(chromeJs, /\b(64|80)px"/, "stale rail widths left in chrome.js");
assert.doesNotMatch(chromeJs, /56px/, "the command palette still names the old rail width");
for (const n of ["244", "268", "420", "180"]) {
  assert.ok(!new RegExp(`Math\\.(max|min)\\([^)]*${n}`).test(main), `main.js still hard-codes ${n}`);
}
assert.ok(main.includes("sidebarMode:") && main.includes("sidebarWidth:"), "state must carry mode and width");
console.log("UI-38 sidebar single-source checks passed");
