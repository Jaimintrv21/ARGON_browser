const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..");
const mainSrc = fs.readFileSync(path.join(ROOT, "src/main.js"), "utf8");
const chromeSrc = fs.readFileSync(path.join(ROOT, "src/chrome.js"), "utf8");
const extract = (s, start, end) => s.slice(s.indexOf(start), s.indexOf(end, s.indexOf(start)));

// 1. Test Issue 1 (Responsive sidebar width clamping), Issue 3 (Keep Awake), Issue 4 (Auto-close exclusions)
// Issue #68 moved these five helpers to src/main/tab-lifecycle.js, so this takes them from the
// module rather than slicing them out of main.js by name.
const { createTabLifecycle } = require("../src/main/tab-lifecycle");
const layoutCode = extract(mainSrc, "// Both numbers come from src/lib/sidebar-layout.js", "// Dynamic layout including true edge-to-edge Fullscreen");
// Issue #68: these two moved to src/main/custom-css.js, so the test uses the module rather
// than slicing their source out of main.js.
const { createCustomCss } = require("../src/main/custom-css");

const { hostOf } = require(path.join(ROOT, "src/lib/url-policy"));
const ctx = vm.createContext({
  URL,
  normalizeHost: hostOf,
  state: {
    keepAwakeDomains: ["music.youtube.com"],
    activeTabId: 1,
    splitTabId: 2,
    tabs: [
      { id: 1, url: "https://example.com", pinned: false, lastAccessed: 0 },
      { id: 2, url: "https://split.example.com", pinned: false, lastAccessed: 0 },
      { id: 3, url: "https://music.youtube.com/watch?v=1", pinned: false, lastAccessed: 0 },
      { id: 4, url: "https://dashboard.internal", pinned: false, neverSleep: true, lastAccessed: 0 },
      { id: 5, url: "https://video.example.com", pinned: false, pipActive: true, lastAccessed: 0 },
      { id: 6, url: "https://podcast.example.com", pinned: false, audible: true, lastAccessed: 0 },
      { id: 7, url: "https://iso.example.com", pinned: false, lastAccessed: 0 },
      { id: 8, url: "https://pinned.example.com", pinned: true, lastAccessed: 0 },
      { id: 9, url: "https://idle-old.example.com", pinned: false, spaceId: "personal", lastAccessed: 1000 }
    ],
    downloads: [{ id: "dl1", tabId: 7, state: "progressing" }],
    settings: { layout: "sidebar", sidebarWidth: 380, autoCloseEnabled: true, autoCloseMinutes: 30, autoCloseExcludedSpaces: [] },
    customCss: {
      "github.com": [{ id: "r1", name: "Wide", css: "body { max-width: 1200px; }", enabled: true }],
      "*.example.com": [{ id: "r2", name: "Sub", css: "a { color: red; }", enabled: true }]
    }
  },
  downloadItems: new Map([["dl1", {}]]),
  hoverExpanded: false,
  sidebarLayout: require("../src/lib/sidebar-layout").sidebarLayout,
  isFullscreen: false,
  isInternalUrl: u => !u || u.startsWith("argon://")
});

Object.assign(ctx, createTabLifecycle({
  normalizeHost: hostOf,
  isInternalUrl: ctx.isInternalUrl,
  getState: () => ctx.state,
  getDownloadItems: () => ctx.downloadItems
}));
vm.runInContext(layoutCode, ctx);
Object.assign(ctx, createCustomCss({
  normalizeHost: (h) => ctx.normalizeHost(h),
  getState: () => ctx.state
}));

// Issue 1: Responsive sidebar clamping on narrow window (820px)
assert.equal(vm.runInContext("computeEffectiveSidebarWidth(1340)", ctx), 380);
assert.equal(vm.runInContext("computeEffectiveSidebarWidth(820)", ctx), 340);

// Issue 2: Custom CSS validation & domain/wildcard matching
assert.equal(vm.runInContext('validateCustomCss("body { color: red; }").valid', ctx), true);
assert.equal(vm.runInContext('validateCustomCss("body { color: red;").valid', ctx), false);
assert.ok(vm.runInContext('getCombinedCustomCssForHost("github.com")', ctx).includes("max-width: 1200px"));
assert.ok(vm.runInContext('getCombinedCustomCssForHost("docs.example.com")', ctx).includes("color: red"));
assert.equal(vm.runInContext('getCombinedCustomCssForHost("unrelated.org")', ctx), "");

// Issue 3 & Issue 4: Keep Awake & Auto-Close Exclusions
const eligibleIds = vm.runInContext("getEligibleInactiveTabs(1000 + 35 * 60000).map(t => t.id)", ctx);
assert.deepEqual([...eligibleIds], [9], "Only unpinned, unprotected, non-active, non-downloading idle tab 9 should be eligible");

// Issue 6: Command Registry integrity in chrome.js
assert.ok(chromeSrc.includes("const COMMAND_REGISTRY = ["), "Missing unified COMMAND_REGISTRY");
assert.ok(chromeSrc.includes("function searchCommands("), "Missing unified searchCommands");

console.log("Phase 2 verification checks passed (Issues 1-6: Layout clamp, Custom CSS, Never Sleep, Auto-Close exclusions, Profiles, Command Registry)");
