"use strict";
// Issue #51. R8: restoring tabs must create one renderer, not thirty. R12: site isolation is
// never traded for memory. R6: the per-page config is computed once per host, not on every
// navigation.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const cache = require("../src/lib/page-config-cache");

const main = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");

// ── R8: thirty restored tabs, one renderer ───────────────────────────────
// Runs the real tail of createTab, which is what decides whether a view is built.
const begin = main.indexOf("  state.tabs.push(tab);");
const end = main.indexOf("  return tab;\n}", begin) >= 0
  ? main.indexOf("  return tab;\n}", begin)
  : main.indexOf("  return tab;\r\n}", begin);
assert.ok(begin > 0 && end > begin, "could not find the tail of createTab");
const tail = main.slice(begin, end);
assert.match(tail, /createViewForTab\(tab\)/, "the extracted code must be the part that creates views");

function runCreateTail({ url, active }) {
  const made = [];
  const ctx = vm.createContext({
    state: ctx0.state, tab: { id: ctx0.nextId++, url }, url, opts: { active },
    isInternalUrl: u => /^argon:\/\//.test(u),
    createViewForTab: t => made.push(t.id),
    layoutViews: () => {}, broadcastState: () => {},
    lastWebTabId: null, id: ctx0.nextId
  });
  vm.runInContext(tail, ctx);
  return made;
}
const ctx0 = { state: { tabs: [], activeTabId: null }, nextId: 1 };

let renderers = 0;
// A restore puts every tab back inactive except the one that was active.
for (let i = 0; i < 30; i++) renderers += runCreateTail({ url: "https://example.org/" + i, active: false }).length;
assert.strictEqual(renderers, 0, "restored background tabs must not create renderers, created " + renderers);
assert.strictEqual(ctx0.state.tabs.length, 30);
assert.ok(ctx0.state.tabs.every(t => t.sleeping === true), "every restored background tab must start asleep");

const activeMade = runCreateTail({ url: "https://example.org/active", active: true });
assert.strictEqual(activeMade.length, 1, "the active tab is the one renderer");
assert.strictEqual(renderers + activeMade.length, 1, "restoring 30 tabs must create exactly one renderer");

// Internal pages never get a renderer at all, restored or not.
assert.strictEqual(runCreateTail({ url: "argon://newtab", active: true }).length, 0);
assert.strictEqual(runCreateTail({ url: "argon://settings", active: true }).length, 0);

// ── R12: site isolation is not for sale ──────────────────────────────────
for (const [what, re] of [
  ["process-per-site", /process-per-site/],
  ["a renderer process limit", /renderer-process-limit/],
  ["disabling site isolation", /disable-site-isolation|disable-features[^)]*SitePerProcess/],
  ["single-process", /appendSwitch\(\s*["']single-process/]
]) {
  assert.ok(!re.test(main), "src/main.js must not use " + what + ": issue #51 R12 forbids trading isolation for RAM");
}

// ── R6: the page config is computed once per host ─────────────────────────
let computes = 0;
const c = cache.createPageConfigCache({ compute: host => { computes++; return { host, selectors: [] }; }, max: 3 });
const first = c.get("example.com");
assert.strictEqual(computes, 1);
assert.deepStrictEqual(c.get("example.com"), first, "a second navigation to the same host must not recompute");
assert.strictEqual(computes, 1);
c.get("other.com");
assert.strictEqual(computes, 2, "a different host is computed separately");

// Changing anything the config depends on must drop the cached answer.
c.invalidate("example.com");
c.get("example.com");
assert.strictEqual(computes, 3, "invalidating a host must force a recompute");
c.invalidateAll();
c.get("other.com");
assert.strictEqual(computes, 4, "a settings change must drop every host");

// Bounded, so hundreds of hosts cannot grow the main process without limit (R11).
for (const h of ["a.com", "b.com", "c.com", "d.com", "e.com"]) c.get(h);
assert.ok(c.size <= 3, "the cache must stay bounded, size was " + c.size);
// The oldest is the one dropped, so a tab the user keeps returning to stays cached.
const before = computes;
c.get("e.com");
assert.strictEqual(computes, before, "the most recent host must still be cached");

// A compute that throws must not poison the cache.
const bad = cache.createPageConfigCache({ compute: () => { throw new Error("no policy"); } });
assert.deepStrictEqual(bad.get("x.com"), null, "a failed compute returns null rather than throwing");
assert.strictEqual(bad.size, 0, "and nothing is cached");

// ── main.js must use the cache and invalidate it ─────────────────────────
assert.match(main, /require\("\.\/lib\/page-config-cache"\)/, "main must use the cache");
const handler = main.slice(main.indexOf('secureHandle("argon:getPageConfig"'), main.indexOf('secureHandle("argon:getPageConfig"') + 700);
assert.match(handler, /pageConfigCache\.get\(/, "the handler must read through the cache");
assert.match(main, /pageConfigCache\.invalidateAll\(\)/, "settings changes must drop the cache, or it would serve stale policy");

// Every place that changes what the config depends on must drop it, or a user who turns off
// the ad blocker would keep getting the old answer until they restart.
for (const [what, needle] of [
  ["a single setting", "pageConfigCache.invalidateAll(); applySettingEffects"],
  ["hiding an element", "pageConfigCache.invalidate(host)"],
  ["a per-site privacy change", "pageConfigCache.invalidate(clean)"]
]) {
  assert.ok(main.includes(needle), what + " must invalidate the cache");
}
assert.strictEqual((main.match(/pageConfigCache\.invalidateAll\(\)/g) || []).length >= 3, true,
  "batch saves and presets rewrite settings wholesale and must drop the cache too");

console.log("PERF-51 restore and preload checks passed");
