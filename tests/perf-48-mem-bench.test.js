"use strict";
// Issue #48: RAM has to be measured, not asserted. R2 says the number Argon reports must be
// private bytes per process type, with working set kept as a secondary figure, because
// working set counts shared pages and overstates what a tab really costs.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const mem = require("../src/lib/mem-metrics");

// Shaped like a real app.getAppMetrics() on Windows (Electron 45 reports privateBytes in KB).
const metrics = [
  { type: "Browser", memory: { workingSetSize: 61540, peakWorkingSetSize: 61540, privateBytes: 26240 } },
  { type: "GPU", memory: { workingSetSize: 40000, peakWorkingSetSize: 41000, privateBytes: 12000 } },
  { type: "Tab", memory: { workingSetSize: 80000, peakWorkingSetSize: 80000, privateBytes: 30000 } },
  { type: "Tab", memory: { workingSetSize: 70000, peakWorkingSetSize: 70000, privateBytes: 20000 } },
  { type: "Utility", memory: { workingSetSize: 10000, peakWorkingSetSize: 10000, privateBytes: 4000 } }
];

const s = mem.summarize(metrics);
// 26240 + 12000 + 30000 + 20000 + 4000 = 92240 KB
assert.strictEqual(s.privateMB, Math.round(92240 / 1024));
assert.strictEqual(s.workingSetMB, Math.round(261540 / 1024));
assert.strictEqual(s.metric, "privateBytes", "private bytes is the metric when the platform reports it");
assert.ok(s.privateMB < s.workingSetMB, "private bytes must be the smaller, honest number");

// Per process type, so a tab's real cost is visible rather than buried in a total.
assert.deepStrictEqual(Object.keys(s.byType).sort(), ["Browser", "GPU", "Tab", "Utility"]);
assert.strictEqual(s.byType.Tab.count, 2);
assert.strictEqual(s.byType.Tab.privateMB, Math.round(50000 / 1024));
assert.strictEqual(s.byType.Tab.workingSetMB, Math.round(150000 / 1024));
assert.strictEqual(s.byType.Browser.count, 1);

// Per-tab average is what the budget table is written against.
assert.strictEqual(mem.perProcessMB(s, "Tab"), Math.round(50000 / 1024 / 2));
assert.strictEqual(mem.perProcessMB(s, "Nothing"), 0);

// Where privateBytes is missing (not Windows), it says so instead of reporting zero.
const noPrivate = mem.summarize([
  { type: "Browser", memory: { workingSetSize: 50000, peakWorkingSetSize: 50000 } },
  { type: "Tab", memory: { workingSetSize: 70000, peakWorkingSetSize: 70000 } }
]);
assert.strictEqual(noPrivate.metric, "workingSetSize");
assert.strictEqual(noPrivate.privateMB, noPrivate.workingSetMB, "with no private bytes, it falls back and says which metric it used");
assert.strictEqual(noPrivate.workingSetMB, Math.round(120000 / 1024));

// Rubbish in must not become a confident zero.
for (const bad of [null, undefined, [], [{}], [{ type: "Tab" }], [{ type: "Tab", memory: null }]]) {
  const r = mem.summarize(bad);
  assert.strictEqual(r.privateMB, 0, "empty input gives 0");
  assert.deepStrictEqual(typeof r.byType, "object");
}

// A measurement with no processes is not a measurement.
assert.strictEqual(mem.summarize([]).measured, false);
assert.strictEqual(s.measured, true);

// ── the scenarios the issue names, S0 to S7 ───────────────────────────────
const ids = mem.SCENARIOS.map(x => x.id);
assert.deepStrictEqual(ids, ["S0", "S1", "S2", "S3", "S4", "S5", "S6", "S7"]);
for (const sc of mem.SCENARIOS) {
  assert.ok(sc.title && sc.title.length > 3, sc.id + " needs a title");
  assert.strictEqual(typeof sc.steps, "number", sc.id + " needs a step count");
}
assert.match(mem.SCENARIOS.find(x => x.id === "S6").title, /leak/i, "S6 is the open/close leak run");
assert.match(mem.SCENARIOS.find(x => x.id === "S3").title, /sleep/i, "S3 is measured after the sleep tick");

// ── the harness and the baseline file must exist ──────────────────────────
const bench = path.join(__dirname, "..", "scripts", "mem-bench.js");
assert.ok(fs.existsSync(bench), "scripts/mem-bench.js must exist");
const benchSrc = fs.readFileSync(bench, "utf8");
assert.match(benchSrc, /getAppMetrics/, "the bench must read real process metrics");
assert.match(benchSrc, /mem-metrics/, "the bench must use the same summariser the UI uses");
assert.ok(!/Math\.random|fakeMetrics/.test(benchSrc), "the bench must not invent numbers");

// ── the UI must report the honest metric ──────────────────────────────────
const mainSrc = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");
const fn = mainSrc.slice(mainSrc.indexOf("function getRamUsageMB"), mainSrc.indexOf("function switchSpace"));
assert.match(fn, /mem-metrics|summarize/, "getRamUsageMB must use the shared summariser");
assert.ok(!/workingSetSize/.test(fn) || /privateBytes|summarize/.test(fn),
  "getRamUsageMB must not go back to summing working sets alone");

console.log("PERF-48 memory metric checks passed");
