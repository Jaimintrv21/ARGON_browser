"use strict";
// Issue #52. R7 sleep policy, R9 a second pressure trigger from Argon's own metrics rather
// than only free system RAM, R10 heavy modules loaded on demand, R11 bounded buffers.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const mp = require("../src/lib/memory-pressure");

const main = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");
const GB = 1024 ** 3;

// ── R9: Argon's own footprint is a trigger, not just free system RAM ─────
// A machine with plenty free can still have Argon well over its budget, and that was invisible.
const roomy = { freeBytes: 8 * GB, totalBytes: 16 * GB };
assert.strictEqual(mp.assess({ ...roomy, privateKB: 300 * 1024, budgetMB: 1500 }).level, "none");
const overBudget = mp.assess({ ...roomy, privateKB: 2000 * 1024, budgetMB: 1500 });
assert.strictEqual(overBudget.level, "high", "over its own budget counts as pressure even on a roomy machine");
assert.match(overBudget.reasons.join(" "), /budget/i, "the reason must say which trigger fired");

// The original free-RAM trigger still has to work, budget or no budget.
const tight = mp.assess({ freeBytes: 0.5 * GB, totalBytes: 16 * GB, privateKB: 100 * 1024, budgetMB: 1500 });
assert.strictEqual(tight.level, "high");
assert.match(tight.reasons.join(" "), /free/i);
// The old rule was min(1 GiB, 8% of total), so a small machine uses the percentage.
assert.strictEqual(mp.assess({ freeBytes: 0.1 * GB, totalBytes: 2 * GB, privateKB: 0, budgetMB: 0 }).level, "high");
// 8% of 2 GiB is 164 MB, so 300 MB free on a small machine is not pressure under that rule.
assert.strictEqual(mp.assess({ freeBytes: 0.3 * GB, totalBytes: 2 * GB, privateKB: 0, budgetMB: 0 }).level, "none");
assert.strictEqual(mp.assess({ freeBytes: 1.5 * GB, totalBytes: 16 * GB, privateKB: 0, budgetMB: 0 }).level, "none");

// A budget of 0 or nonsense means no budget trigger, never a divide by zero or constant pressure.
for (const budgetMB of [0, -1, null, undefined, "lots", NaN]) {
  assert.strictEqual(mp.assess({ ...roomy, privateKB: 9e9, budgetMB }).level, "none",
    "an unset budget must not fire: " + String(budgetMB));
}
// Missing metrics must not invent pressure.
assert.strictEqual(mp.assess({}).level, "none");
assert.strictEqual(mp.assess().level, "none");

// ── R7: the sleep timer, and what pressure does to it ────────────────────
// Default is a comfortable 10-15 minutes; pressure cuts it to 1-3.
const DEF = mp.DEFAULT_SLEEP_MINUTES;
assert.ok(DEF >= 10 && DEF <= 15, "the default sleep timer must be 10-15 minutes, is " + DEF);
assert.strictEqual(mp.sleepMinutesFor({ sleepMinutes: DEF }, "none"), DEF);
const underPressure = mp.sleepMinutesFor({ sleepMinutes: DEF }, "high");
assert.ok(underPressure >= 1 && underPressure <= 3, "pressure must shorten to 1-3 minutes, got " + underPressure);
assert.strictEqual(mp.sleepMinutesFor({ sleepMinutes: DEF, lowRamMode: true }, "none"), 3,
  "low RAM mode keeps its 3 minute timer");
// Never longer than the user asked for.
assert.strictEqual(mp.sleepMinutesFor({ sleepMinutes: 2 }, "none"), 2);
assert.strictEqual(mp.sleepMinutesFor({ sleepMinutes: 2 }, "high"), 1);
// 0 means the user turned sleeping off, and pressure must not override that.
assert.strictEqual(mp.sleepMinutesFor({ sleepMinutes: 0 }, "high"), 0,
  "turning sleep off is the user's choice, pressure does not undo it");

// ── R11: logs and buffers are bounded ────────────────────────────────────
// Both of these were already capped, which the test found rather than assumed. They are
// asserted here so they stay capped: an uncapped per-tab log or fetch buffer is a slow leak.
assert.strictEqual(mp.MAX_TRACKER_LOG_PER_TAB, 25, "must match the cap the tracker actually enforces");
const { TrackingProtectionTracker } = require("../src/services/tracking-protection");
const tracker = new TrackingProtectionTracker();
for (let i = 0; i < mp.MAX_TRACKER_LOG_PER_TAB + 250; i++) {
  tracker.recordBlock(1, { domain: "ads" + i + ".example", category: "ads", rule: "r" });
}
const log = tracker.getTabLog(1);
assert.strictEqual(log.length, mp.MAX_TRACKER_LOG_PER_TAB, "per-tab tracker log grew to " + log.length);
assert.ok(log[0].domain.includes(String(mp.MAX_TRACKER_LOG_PER_TAB + 249)), "the newest entry must be kept");
assert.ok(!log.some(e => e.domain === "ads0.example"), "the oldest must be dropped");
// A tab that closes must release its log entirely, not just cap it.
tracker.clearTab(1);
assert.deepStrictEqual(tracker.getTabLog(1), [], "closing a tab must free its log");

// The in-memory fetch aborts mid-stream rather than trusting Content-Length, which is better
// than a check on the declared size: a lying server cannot make it buffer past the cap.
assert.strictEqual(mp.MAX_FETCH_BYTES, 64 * 1024 * 1024, "must match MAX_DOWNLOAD_BYTES in main.js");
assert.ok(main.includes("const MAX_DOWNLOAD_BYTES = 64 * 1024 * 1024"),
  "main.js must still cap a buffered download at 64 MB");
const dl = main.slice(main.indexOf("const chunks = []"), main.indexOf("const chunks = []") + 400);
assert.ok(dl.includes("totalSize += c.length"), "the fetch must count what it has actually received");
assert.match(dl, /totalSize > maxBytes/, "and stop at the cap");
assert.ok(dl.includes("req.destroy()"), "and drop the connection rather than keep reading");

// ── R10: heavy modules are not loaded at startup ─────────────────────────
// They are real dependencies, so the guard is that nothing requires them at module scope.
for (const mod of ["pdfjs-dist", "tesseract.js", "docx", "@napi-rs/canvas"]) {
  const re = new RegExp("^(const|let|var|import)[^\\n]*require\\(\"" + mod.replace(/[/.]/g, "\\$&") + "\"", "m");
  assert.ok(!re.test(main), mod + " must not be required at the top of main.js: it would load on every start");
}
const worker = fs.readFileSync(path.join(__dirname, "..", "src", "services", "pdf-worker.js"), "utf8");
assert.ok(worker.indexOf("require(\"@napi-rs/canvas\")") > worker.indexOf("function createPdfWorker"),
  "the native canvas module must be loaded inside createPdfWorker, not at import time");

// ── main.js must use the policy ──────────────────────────────────────────
assert.match(main, /require\("\.\/lib\/memory-pressure"\)/);
assert.match(main, /memoryBudgetMB/, "the budget must be a setting the user can change");
const tick = main.slice(main.indexOf("lastLifecycleTick = now;"), main.indexOf("lastLifecycleTick = now;") + 1400);
assert.match(tick, /assess\(/, "the lifecycle sweep must use the combined assessment");
assert.match(tick, /sleepMinutesFor\(/, "and the shared sleep policy");
assert.ok(!/os\.freemem\(\) < Math\.min/.test(tick), "the old inline free-RAM rule must be gone, not duplicated");

console.log("PERF-52 memory pressure checks passed");
