"use strict";
// Issue #49. R4 (plugins: false) was already done by #33/SEC-17, so this covers R3: a Low RAM
// mode that turns BackForwardCache off, with the default decided by measurement.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const ram = require("../src/lib/ram-mode");

// Default: BackForwardCache stays on, because the measurement did not justify losing it.
const on = ram.featureFlags({});
assert.ok(on.enable.includes("BackForwardCache"), "BackForwardCache is on by default");
assert.deepStrictEqual(on.disable, [], "nothing is disabled by default");
for (const f of ["LazyImageLoading", "LazyFrameLoading"]) {
  assert.ok(on.enable.includes(f), f + " stays on in both modes");
}

// Low RAM mode: off, and off properly — not merely left out of the enable list, because
// Chromium may enable it by default.
const low = ram.featureFlags({ backForwardCache: false });
assert.ok(!low.enable.includes("BackForwardCache"), "back/forward cache off must not ask for BackForwardCache");
assert.ok(low.disable.includes("BackForwardCache"), "back/forward cache off must disable it explicitly");
for (const f of ["LazyImageLoading", "LazyFrameLoading"]) {
  assert.ok(low.enable.includes(f), f + " is a saving, so it stays on in back/forward cache off");
}

// Only an explicit true turns it on: a missing or junk settings file must not change behaviour.
for (const bad of [null, undefined, {}, { backForwardCache: true }, { backForwardCache: 0 }, { backForwardCache: "" }]) {
  assert.ok(ram.featureFlags(bad).enable.includes("BackForwardCache"), "default for " + JSON.stringify(bad));
}
for (const truthy of [{ backForwardCache: false }]) {
  assert.ok(ram.featureFlags(truthy).disable.includes("BackForwardCache"));
}

// Reading the setting before the app is ready must never throw, whatever is on disk.
// On is the default, so only an explicit false turns it off; a corrupt file must not.
const dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "argon-ram-"));
const file = path.join(dir, "argon-state.json");
assert.strictEqual(ram.readBackForwardCache([path.join(dir, "missing.json")]), true, "no file means on");
fs.writeFileSync(file, "{ not json");
assert.strictEqual(ram.readBackForwardCache([file]), true, "corrupt json means on, not a crash");
fs.writeFileSync(file, JSON.stringify({ settings: { backForwardCache: false } }));
assert.strictEqual(ram.readBackForwardCache([file]), false, "an explicit false is honoured");
fs.writeFileSync(file, JSON.stringify({ settings: {} }));
assert.strictEqual(ram.readBackForwardCache([file]), true, "a settings block without the key means on");
fs.writeFileSync(file, JSON.stringify({ settings: { backForwardCache: true } }));
assert.strictEqual(ram.readBackForwardCache([file]), true);
// The first existing file wins, as the pre-read already works.
const legacy = path.join(dir, "legacy.json");
fs.writeFileSync(legacy, JSON.stringify({ settings: { backForwardCache: false } }));
fs.writeFileSync(file, JSON.stringify({ settings: {} }));
assert.strictEqual(ram.readBackForwardCache([file, legacy]), true, "the first existing file decides, not the legacy one");
assert.strictEqual(ram.readBackForwardCache([legacy, file]), false, "and in the other order the legacy one decides");
fs.rmSync(dir, { recursive: true, force: true });

// The Settings screen must actually offer it, or the setting cannot be reached.
const ui = fs.readFileSync(path.join(__dirname, "..", "src", "chrome.js"), "utf8");
assert.match(ui, /\["backForwardCache", "[^"]+", "[^"]+", "toggle"\]/, "Settings needs a backForwardCache toggle");

// ── main.js must actually use it, and the setting must exist ──────────────
const main = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");
const has = (re, why) => assert.ok(re.test(main), why);
has(/require\("\.\/lib\/ram-mode"\)/, "main must use the shared flag logic");
has(/backForwardCache:\s*true/, "backForwardCache must default to true in DEFAULT_SETTINGS");
// The old hard-coded enable-features line must be gone, or the setting would do nothing.
assert.ok(!/appendSwitch\("enable-features",\s*"BackForwardCache,LazyImageLoading,LazyFrameLoading"\)/.test(main),
  "the hard-coded feature list must be replaced by the computed one");
// The setting is pre-read, and every computed switch is applied: both the name and the value
// come from featureSwitches, so main can enable and disable without naming either here.
has(/ramMode\.readBackForwardCache\(/, "main must pre-read the setting before the app is ready");
const flagAt = main.indexOf("ramMode.featureSwitches");
const flagBlock = main.slice(Math.max(0, flagAt - 120), flagAt + 200);
assert.match(flagBlock, /for \(const \[name, value\]/, "main must apply each computed switch");
assert.match(flagBlock, /appendSwitch\(name, value\)/, "main must pass the computed name and value through");

// ── R4 regression guard: plugins stay off everywhere ─────────────────────
const srcDir = path.join(__dirname, "..", "src");
const pluginOn = fs.readdirSync(srcDir, { recursive: true })
  .filter(f => /\.c?js$/.test(f))
  .filter(f => /\bplugins\s*:\s*(?!false\b)\S/.test(fs.readFileSync(path.join(srcDir, f), "utf8")));
assert.deepStrictEqual(pluginOn, [], "no web contents may turn plugins back on (R4, already fixed by SEC-17)");

console.log("PERF-49 back/forward cache off checks passed");
