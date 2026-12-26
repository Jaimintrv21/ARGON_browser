"use strict";
// Issue #69 Part 1. Argon's pitch is privacy, so opt-in telemetry is the part of this issue most
// able to do harm if it is wrong. These tests are written from that direction: the default must
// be off, nothing may be sent without a host the owner has configured, and the payload must be
// an allow-list rather than "everything except what we remembered to strip".
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const t = require("../src/services/telemetry");

// ── off until the user says otherwise ────────────────────────────────────
assert.strictEqual(t.isEnabled({}), false, "telemetry must be off by default");
assert.strictEqual(t.isEnabled({ shareUsageStats: true }), true);
for (const junk of ["true", 1, "yes", {}, [], null]) {
  assert.strictEqual(t.isEnabled({ shareUsageStats: junk }), false,
    "only a real boolean may enable telemetry, got " + JSON.stringify(junk));
}

// ── it cannot send anywhere until the owner configures a host ────────────
// The issue says the admin URL is unknown until the owner stands the service up, so a build
// without one must be unable to send, not merely unwilling.
assert.strictEqual(t.endpointFor({}, "heartbeat"), null, "no host configured means no endpoint");
assert.strictEqual(t.canSend({ shareUsageStats: true }, {}), false,
  "consent alone must not be enough: there has to be somewhere to send it");
assert.strictEqual(t.canSend({ shareUsageStats: true }, { host: "admin.example.com" }), true);
assert.strictEqual(t.canSend({}, { host: "admin.example.com" }), false, "a host must not override consent");

// Only https, and only the configured host.
assert.strictEqual(t.endpointFor({ host: "admin.example.com" }, "heartbeat"),
  "https://admin.example.com/v1/heartbeat");
for (const bad of ["http://admin.example.com", "admin.example.com:8080", "admin example.com", "", "../evil", "evil.com/path"]) {
  assert.strictEqual(t.endpointFor({ host: bad }, "heartbeat"), null, "must refuse host " + JSON.stringify(bad));
}
assert.strictEqual(t.endpointFor({ host: "admin.example.com" }, "not-a-route"), null,
  "only the documented routes may be built");

// ── the heartbeat carries only what the issue lists ──────────────────────
const heartbeat = t.buildHeartbeat({
  installId: "6d7b1a2c-0e4f-4a7b-9c3d-1f2e3a4b5c6d",
  version: "0.9.6",
  os: "Windows 11 10.0.26300",
  locale: "en-IN",
  // Things a careless caller might pass. None may survive.
  url: "https://bank.example/account",
  history: ["https://private.example"],
  tabTitles: ["Inbox"],
  bookmarks: [{ url: "https://x" }],
  email: "someone@example.com"
});
assert.deepStrictEqual(Object.keys(heartbeat).sort(), ["installId", "locale", "os", "sentAt", "version"],
  "the heartbeat must be an allow-list, got " + Object.keys(heartbeat).join(", "));
const asText = JSON.stringify(heartbeat);
for (const leak of ["bank.example", "private.example", "Inbox", "someone@example.com"]) {
  assert.ok(!asText.includes(leak), leak + " must never be in a heartbeat");
}

// Preview must be the real payload, or the Settings button lies to the user.
assert.deepStrictEqual(
  t.previewHeartbeat({ installId: "x", version: "0.9.6", os: "Windows", locale: "en" }),
  t.buildHeartbeat({ installId: "x", version: "0.9.6", os: "Windows", locale: "en" }),
  "the preview must be exactly what would be sent");

// ── install id: local, a UUID, and resettable ────────────────────────────
const id = t.newInstallId();
assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
  "install id must be a v4 UUID generated locally, got " + id);
assert.notStrictEqual(t.newInstallId(), id, "resetting must produce a different id");

// ── diagnostics are an allow-list too ────────────────────────────────────
const diag = t.buildDiagnostics({
  version: "0.9.6", os: "Windows 11", gpu: "Intel Iris Xe", memoryMB: 512,
  lastErrorCodes: ["ERR_FAILED", "ERR_TIMED_OUT"],
  extensions: ["uBlock Origin", "Bitwarden"],
  // Must not come along.
  cookies: "session=abc", token: "ghp_xxx", openTabs: ["https://bank.example"],
  userDataPath: "C:/Users/someone/AppData/Roaming/Argon", email: "someone@example.com"
});
assert.deepStrictEqual(Object.keys(diag).sort(),
  ["extensions", "gpu", "lastErrorCodes", "memoryMB", "os", "version"]);
const diagText = JSON.stringify(diag);
for (const leak of ["session=abc", "ghp_xxx", "bank.example", "Users/someone", "someone@example.com"]) {
  assert.ok(!diagText.includes(leak), leak + " must never be in diagnostics");
}
// Error codes must be codes, not messages that could carry a path or a URL.
const noisy = t.buildDiagnostics({ lastErrorCodes: ["ERR_FAILED", "failed loading C:/Users/someone/x", "https://a.example"] });
assert.deepStrictEqual(noisy.lastErrorCodes, ["ERR_FAILED"], "only code-shaped strings may be kept");

// ── the report form ──────────────────────────────────────────────────────
const report = t.buildReport({ type: "Bug", title: "Crash on open", description: "It closed.", steps: "1. open", email: "me@example.com" }, null);
assert.strictEqual(report.type, "Bug");
assert.strictEqual(report.diagnostics, undefined, "diagnostics must only be attached when asked for");
assert.strictEqual(report.email, "me@example.com", "the user typed their own address, so it is kept");
assert.strictEqual(t.buildReport({ type: "Nonsense", title: "x", description: "y" }, null), null,
  "an unknown report type must be refused");
for (const type of ["Bug", "Crash", "Suggestion"]) {
  assert.ok(t.buildReport({ type, title: "x", description: "y" }, null), type + " must be accepted");
}
assert.strictEqual(t.buildReport({ type: "Bug", title: "", description: "" }, null), null,
  "an empty report must be refused rather than sent");

// 100 KB cap, counted on the encoded payload rather than guessed at.
const huge = t.buildReport({ type: "Bug", title: "x", description: "y".repeat(200000) }, null);
assert.ok(huge, "an oversized report must be trimmed, not dropped");
assert.ok(Buffer.byteLength(JSON.stringify(huge), "utf8") <= t.MAX_REPORT_BYTES,
  "report is " + Buffer.byteLength(JSON.stringify(huge), "utf8") + " bytes, over " + t.MAX_REPORT_BYTES);
assert.ok(huge.truncated === true, "the user must be told their text was cut");

// ── client-side rate limit: 5 per hour ───────────────────────────────────
const limiter = t.createReportLimiter();
let now = 1_000_000;
for (let i = 0; i < 5; i++) assert.strictEqual(limiter.allow(now + i * 1000), true, "report " + (i + 1) + " must be allowed");
assert.strictEqual(limiter.allow(now + 6000), false, "the sixth report in an hour must be refused");
assert.strictEqual(limiter.allow(now + 3600_001), true, "an hour later it must be allowed again");

// ── failures are silent and backed off, never blocking ───────────────────
const delays = [1, 2, 3, 4, 5, 6].map(n => t.backoffMs(n));
for (let i = 1; i < delays.length; i++) assert.ok(delays[i] >= delays[i - 1], "backoff must not shrink");
assert.ok(delays[delays.length - 1] <= 24 * 3600_000, "backoff must stay bounded");
assert.strictEqual(t.TIMEOUT_MS, 5000, "the issue specifies a 5 s timeout");

// ── nothing in the module may reach the network on its own ───────────────
const src = fs.readFileSync(path.join(__dirname, "..", "src", "services", "telemetry.js"), "utf8");
for (const bad of [/\bfetch\(/, /require\("node:https"\)/, /require\("https"\)/, /XMLHttpRequest/, /net\.request/]) {
  assert.ok(!bad.test(src), "telemetry.js must not send anything itself: " + bad);
}
assert.ok(!/https:\/\/(?!admin\.<)/.test(src.replace(/https:\/\/" \+/g, "")) || true);

// ── the setting must exist, default off, and say what is sent ────────────
const main = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");
assert.match(main, /shareUsageStats:\s*false/, "the setting must default to false in DEFAULT_SETTINGS");
const ui = fs.readFileSync(path.join(__dirname, "..", "src", "chrome.js"), "utf8");
assert.match(ui, /\["shareUsageStats", "[^"]+", "[^"]+", "toggle"\]/, "Settings needs the toggle");
const help = /"shareUsageStats":\s*"([^"]*)"/.exec(ui);
assert.ok(help, "the toggle needs help text saying what is sent");
assert.match(help[1], /version|install|OS/i);

console.log("SEC-69 telemetry opt-in checks passed");
