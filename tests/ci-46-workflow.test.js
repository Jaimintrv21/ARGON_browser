"use strict";
// Issue #46: the loop keeps producing items that can only be proven by running the real app
// on Windows. This test pins that CI exists and actually runs those gates, so a dropped job
// is a failing test rather than a silently unverified claim.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const ciPath = path.join(ROOT, ".github", "workflows", "ci.yml");
assert.ok(fs.existsSync(ciPath), "a CI workflow must exist at .github/workflows/ci.yml");
const ci = fs.readFileSync(ciPath, "utf8");

// It has to run on both, because the Windows runner is the evidence for the app itself.
for (const runner of ["windows-latest", "ubuntu-latest"]) {
  assert.ok(ci.includes(runner), "CI must run on " + runner);
}

// Every gate the issue names, each identified by the command CI actually runs.
const GATES = [
  ["token lint", /npm run (-s )?lint:tokens|check-design-tokens\.js/],
  ["unit tests", /npm test|tests\/run\.js/],
  ["renderer tests", /renderer-smoke\.py/],
  ["electron support window", /check-electron-version\.js/],
  ["fuse check", /sec-11-electron-fuses\.test\.js|npm run (-s )?test:fuses/],
  ["npm audit", /npm audit/],
  ["memory bench", /mem-bench\.js|npm run (-s )?mem:bench/],
  ["electron integration", /tests\/integration|npm run (-s )?test:integration/]
];
for (const [name, re] of GATES) {
  assert.match(ci, re, "CI must run the " + name + " gate");
}

// The integration job has to drive the real app, not stub it.
const harness = path.join(ROOT, "tests", "integration", "launch.js");
assert.ok(fs.existsSync(harness), "an Electron integration harness must exist at tests/integration/launch.js");
const src = fs.readFileSync(harness, "utf8");
assert.match(src, /_electron/, "the harness must launch the real Electron app");
assert.match(src, /firstWindow|windows\(\)/, "the harness must wait for a real window");
assert.match(src, /close\(\)/, "the harness must shut the app down again");

// A failing gate must fail the build. No job may swallow its own result.
assert.ok(!/continue-on-error:\s*true/.test(ci.replace(/#.*$/gm, "")),
  "no CI job may continue on error: that would hide a failing gate");

// The audit gate must not be a no-op: it has to fail on something.
assert.match(ci, /npm audit[^\n]*--audit-level/, "the audit gate must set an audit level so it can fail");

// package.json must expose the scripts CI calls, so a developer runs the same thing locally.
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
for (const s of ["test", "lint:tokens", "test:integration", "mem:bench"]) {
  assert.ok(pkg.scripts && pkg.scripts[s], "package.json needs a " + s + " script");
}

// The renderer harness evaluates a slice of main.js source with no module loader, so any
// constant main.js imports and uses in that slice has to be supplied. CI found this the hard
// way: issue #38 put EXPANDED_DEFAULT into DEFAULT_SETTINGS and the renderer job started
// throwing. This keeps it caught in npm test, without needing Python.
const mainText = fs.readFileSync(path.join(ROOT, "src", "main.js"), "utf8");
const slice = mainText.slice(mainText.indexOf("const DEFAULT_SPACES"), mainText.indexOf("const STRIP_PARAMS"));
const layoutText = fs.readFileSync(path.join(ROOT, "src", "lib", "sidebar-layout.js"), "utf8");
const smoke = fs.readFileSync(path.join(ROOT, "tests", "renderer-smoke.py"), "utf8");
const imported = [...new Set((slice.match(/\b(EXPANDED_[A-Z]+|TOP_BAR_H|RAIL_W|TITLE_STRIP_H)\b/g) || []))];
for (const name of imported) {
  assert.match(layoutText, new RegExp(name + " = \\d+"),
    name + " is used in the harness slice but sidebar-layout.js no longer defines it as a number");
}
if (imported.length) {
  assert.match(smoke, /needed = sorted\(set\(re\.findall/,
    "renderer-smoke.py must supply the constants main.js imports into that slice");
}

console.log("CI-46 workflow checks passed");
