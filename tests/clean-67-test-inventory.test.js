"use strict";
// Issue #67 (CLEAN-06): three Python tests were not run by anything, so nothing guarded them,
// and files named after a release hid what they covered. This asserts the inventory stays
// honest: every test file is reachable from a runner, and nothing is named after a version.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const workflow = fs.readFileSync(path.join(root, ".github", "workflows", "ci.yml"), "utf8");
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const all = fs.readdirSync(__dirname, { recursive: true }).map(f => String(f).replace(/\\/g, "/"));

// Every Python test must actually be run by CI. This is the whole point of the issue: a test
// nobody runs is not a test, it is a file.
const pythons = all.filter(f => f.endsWith(".py"));
assert.ok(pythons.length >= 3, "expected the Python tests to still be here, found " + pythons.length);
const unrun = pythons.filter(f => !workflow.includes("tests/" + f));
assert.deepStrictEqual(unrun, [], "these Python tests are not run by CI: " + unrun.join(", "));

// Every JS test must be discoverable by the one runner, which means ending in .test.js.
const strayJs = all.filter(f => f.endsWith(".js") && !f.endsWith(".test.js") && f !== "run.js" && !f.startsWith("helpers/") && !f.startsWith("integration/"));
assert.deepStrictEqual(strayJs, [], "these JS tests end in something the runner does not discover: " + strayJs.join(", "));

// npm test must stay a single runner rather than growing back into a chain of commands.
assert.match(pkg.scripts.test, /node tests\/run\.js/);
assert.ok(!/&&\s*node tests\/[a-z0-9-]+\.test\.js/i.test(pkg.scripts.test),
  "npm test must not name individual test files again");

// No test may be named after a release: the name should say what it covers.
const versionNamed = all.filter(f => /(^|\/)(phase\d|v\d{3}|feedback-)/i.test(f));
assert.deepStrictEqual(versionNamed, [], "these test files are named after a release: " + versionNamed.join(", "));

// The two browser tests that cover the same subject as a JS test must not have drifted into
// copies of it: the point of keeping both is that one drives a real Chromium.
const py = fs.readFileSync(path.join(__dirname, "sidebar-url-browser.py"), "utf8");
assert.match(py, /isComposing/, "the browser test must keep the IME case the fake DOM cannot do");
assert.match(py, /selectionStart/, "and the real selection behaviour");

// A test must not pin the app version by hand, or it silently rots at the next release.
for (const f of pythons) {
  const text = fs.readFileSync(path.join(__dirname, f), "utf8");
  const pinned = text.match(/["']\d+\.\d+\.\d+["']/g) || [];
  assert.deepStrictEqual(pinned, [], f + " hardcodes a version: " + pinned.join(", ") + " - read it from package.json");
}

console.log("CLEAN-67 test inventory checks passed");
