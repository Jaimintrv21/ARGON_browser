/**
 * The Python renderer tests lift DEFAULT_SETTINGS and makeFreshState out of main.js as source
 * text and evaluate them in a bare browser page, with no module loader. So the moment main.js
 * makes those definitions reference another module, that bridge throws on its first line - and
 * because the bridge is one script, window.argon never gets assigned either. The visible
 * symptom is a baffling "cannot read appVersion of undefined", which points at renderer code
 * that is perfectly fine.
 *
 * That is exactly how #52 turned main red: DEFAULT_SETTINGS gained
 * sleepMinutes: memoryPressure.DEFAULT_SLEEP_MINUTES, and nothing in `npm test` noticed,
 * because only the Python job evaluates that text and it needs a Playwright browser to run.
 *
 * This reproduces the extraction in plain Node so the break is caught by the suite everyone
 * runs, on every PR, in a second. If it fails: either stop referencing the module from those
 * definitions, or add a stub for it to tests/renderer-smoke.py - and to STUBBED below.
 */
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const main = fs.readFileSync(path.join(ROOT, "src", "main.js"), "utf8");
const layout = fs.readFileSync(path.join(ROOT, "src", "lib", "sidebar-layout.js"), "utf8");
const smoke = fs.readFileSync(path.join(ROOT, "tests", "renderer-smoke.py"), "utf8");

// Same slices tests/renderer-smoke.py takes.
const defaults = main.slice(main.indexOf("const DEFAULT_SPACES"), main.indexOf("const STRIP_PARAMS"));
const state = main.slice(main.indexOf("function makeFreshState")).split("\n}")[0] + "\n}";
assert.ok(defaults.length > 0 && state.length > 0,
  "renderer-smoke.py slices main.js by these markers; they must still exist");

// Same constants it injects from sidebar-layout.js.
const needed = [...new Set(defaults.match(/\b(EXPANDED_[A-Z]+|TOP_BAR_H|RAIL_W|TITLE_STRIP_H)\b/g) || [])].sort();
const consts = needed.map(n => {
  const m = layout.match(new RegExp(n + " = (\\d+)"));
  assert.ok(m, "sidebar-layout.js no longer defines " + n);
  return "const " + n + "=" + m[1] + ";";
}).join("");

// The modules the harness stubs. Keep in step with the bridge in renderer-smoke.py.
const STUBBED = ["passkeysSvc", "biometricsSvc", "mcpSvc", "handoffSvc", "e2eeSyncSvc", "memoryPressure"];
for (const name of STUBBED) {
  assert.ok(new RegExp("\\b" + name + "\\s*=").test(smoke),
    "renderer-smoke.py must stub " + name + ", or its bridge throws before window.argon is set");
}
const stub = "const passkeysSvc={},biometricsSvc={},mcpSvc={},handoffSvc={},e2eeSyncSvc={ALLOWED_CATEGORIES:[]};" +
  "const memoryPressure={DEFAULT_SLEEP_MINUTES:15,assess:()=>({level:\"normal\"}),sleepMinutesFor:()=>15};";

let fresh;
assert.doesNotThrow(() => {
  fresh = new Function(consts + stub + defaults + state + "; return makeFreshState();")();
}, "main.js DEFAULT_SETTINGS/makeFreshState no longer evaluate standalone - the renderer tests will fail");

assert.ok(fresh && fresh.settings, "makeFreshState must return a state with settings");

// A stub that drifts from the real default is worse than no stub: it makes the harness agree
// with itself and disagree with the app.
const real = require(path.join(ROOT, "src", "lib", "memory-pressure.js"));
assert.strictEqual(fresh.settings.sleepMinutes, real.DEFAULT_SLEEP_MINUTES,
  "the memoryPressure stub in renderer-smoke.py has drifted from src/lib/memory-pressure.js");

console.log("renderer bridge evaluates standalone; " + needed.length + " layout consts, " +
  STUBBED.length + " stubbed modules, sleepMinutes=" + fresh.settings.sleepMinutes);
