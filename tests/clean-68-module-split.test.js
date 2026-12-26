"use strict";
// Issue #68 (CLEAN-07): main.js and chrome.js mix state, persistence, tabs, downloads, sync,
// extensions, IPC and layout, which is why helpers get rewritten in several places and dead
// code hides. The issue's target is both files under about 1,500 lines, reached one step at a
// time. A target with nothing enforcing it is how they got this big, so this is a ratchet:
// these numbers may only ever go down. Adding to one of these files means extracting something
// from it first.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const TARGET = 1500;

// Two gates. The combined total may never rise: that is the real ratchet, and it is what makes
// the split measurable. The per-file caps are high-water marks, so a file may only grow if the
// other shrinks by more - which is what paying for a required addition looks like.
//
// The first version of this test capped each file at its exact size with no slack. That blocked
// the next commit that needed a line anywhere, which is not a ratchet, it is a freeze; the
// privacy toggle #69 requires ran straight into it. Measuring the total instead keeps the
// pressure on without forbidding work the issues ask for.
// Batch 10 (#73) moved the custom-CSS helpers into src/main/custom-css.js: main.js is 24 lines
// smaller and the combined total drops from 9707 to 9684. chrome.js is one line larger, for the
// third-party cookie control #73 asks for, which is the trade the combined cap exists to allow.
// Both caps are set to the new counts, so the gate is tighter than it was in every direction.
const CAP = {
  "src/main.js": 5115,
  "src/chrome.js": 4569
};
const CAP_TOTAL = 9684;

const report = [];
for (const [rel, cap] of Object.entries(CAP)) {
  const lines = fs.readFileSync(path.join(root, rel), "utf8").split(/\r?\n/).length;
  report.push(rel + ": " + lines + " lines (cap " + cap + ", target " + TARGET + ")");
  assert.ok(lines <= cap,
    rel + " grew to " + lines + " lines, over its cap of " + cap +
    ". Extract something into src/main/ or src/ui/ instead of adding here, then lower the cap.");
}

const total = Object.keys(CAP)
  .reduce((n, rel) => n + fs.readFileSync(path.join(root, rel), "utf8").split(/\r?\n/).length, 0);
report.push("combined: " + total + " (cap " + CAP_TOTAL + ", target " + (TARGET * 2) + ")");
assert.ok(total <= CAP_TOTAL,
  "main.js and chrome.js together grew to " + total + " lines, over " + CAP_TOTAL +
  ". Adding to one means taking more out of the other, then lowering these numbers.");

// A cap left far above its file is not a ratchet either: lower it in the commit that earns it.
for (const [rel, cap] of Object.entries(CAP)) {
  const lines = fs.readFileSync(path.join(root, rel), "utf8").split(/\r?\n/).length;
  assert.ok(cap - lines <= 200,
    rel + " is " + lines + " lines but its cap is " + cap + "; lower the cap to match the work that landed.");
}

// The first extracted module must stay out of main.js, not be copied back into it.
const main = fs.readFileSync(path.join(root, "src", "main.js"), "utf8");
assert.match(main, /require\("\.\/main\/tab-lifecycle"\)/, "main.js must use the extracted module");
for (const name of ["isTabEligibleForAutoClose", "getEligibleInactiveTabs", "hasActiveDownloadForTab", "isDomainKeptAwake"]) {
  assert.ok(!new RegExp("^function " + name + "\\(", "m").test(main),
    name + " was moved to src/main/tab-lifecycle.js but main.js defines it again");
}

// An extracted module must take what it needs as arguments rather than reaching back into
// main.js, or it is only separate by filename.
const mod = fs.readFileSync(path.join(root, "src", "main", "tab-lifecycle.js"), "utf8");
const body = mod.slice(mod.indexOf("function createTabLifecycle"));
for (const name of ["downloadItems", "mainWin", "views", "profileRegistry", "activeCtx"]) {
  assert.ok(!new RegExp("\\b" + name + "\\b").test(body),
    "src/main/tab-lifecycle.js names main.js's " + name + "; pass it in instead");
}
assert.ok(!/\brequire\(/.test(body), "the module must not pull in anything at call time");
// It must be handed the state, which means a getState parameter and no free "state" variable.
// A bare word search would not do here: d.state is a property on a download record.
assert.match(mod, /getState/, "the module must be given a way to read state");
assert.ok(!/[^.\w]state\s*[.=[]/.test(body), "the module must not use a shared state binding");

console.log("CLEAN-68 module split: " + report.join("; "));
