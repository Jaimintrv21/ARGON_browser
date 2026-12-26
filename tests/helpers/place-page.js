"use strict";
// Runs the real layoutViews() out of src/main.js against fake Electron objects and
// returns the bounds it gave the page view. Shared by the sidebar and chrome-shell tests.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const sb = require("../../src/lib/sidebar-layout");

const main = fs.readFileSync(path.join(__dirname, "..", "..", "src", "main.js"), "utf8");
const body = main.slice(main.indexOf("function layoutViews()"), main.indexOf("function cycleSpaceTab("));

module.exports = function placePage({ winW, winH = 900, settings, fullscreen = false, revealed = false }) {
  const seen = [];
  const view = { setBounds: b => seen.push(b), setBorderRadius: () => {} };
  const mainWin = { isDestroyed: () => false, getContentSize: () => [winW, winH],
    contentView: { addChildView() {}, removeChildView() {} } };
  const state = { settings, tabs: [{ id: 1, url: "https://example.com/" }], activeTabId: 1,
    splitTabId: null, splitRatios: {}, currentSpace: "" };
  const run = new Function("mainWin", "state", "views", "attachedSet", "isFullscreen", "hoverExpanded",
    "overlayOpen", "glanceView", "isInternalUrl", "sidebarLayout", "topInset", "TOP_BAR_H",
    body + "; return layoutViews;")(
    mainWin, state, new Map([[1, view]]), new Set(), fullscreen, revealed, false, null,
    u => /^argon:/.test(u), sb.sidebarLayout, sb.topInset, sb.TOP_BAR_H);
  run();
  assert.strictEqual(seen.length, 1, "exactly one page view placed");
  return seen[0];
};
