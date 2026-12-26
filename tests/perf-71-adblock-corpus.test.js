"use strict";
// Issue #71 Phase 0. The point of a fixed corpus is that every engine is judged on identical
// input, so this pins the corpus and the harness: if either drifts, the comparison in
// docs/perf/adblock-spike.md stops meaning anything.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const corpus = JSON.parse(fs.readFileSync(path.join(root, "tests", "fixtures", "adblock-corpus.json"), "utf8"));
const bench = require("../scripts/adblock-bench");
const tracking = require("../src/services/tracking-protection");

assert.strictEqual(corpus.requests.length, 1000, "the issue asks for 1,000 request URLs");
assert.strictEqual(corpus.count, corpus.requests.length);

const counts = { block: 0, allow: 0, either: 0 };
for (const r of corpus.requests) {
  assert.ok(["block", "allow", "either"].includes(r.expect), "bad label: " + r.expect);
  counts[r.expect]++;
  assert.match(r.url, /^https:\/\//, "every request must be https: " + r.url);
  assert.ok(r.sourceUrl && r.resourceType, "each request needs a source and a type");
  assert.doesNotThrow(() => new URL(r.url));
}
assert.ok(counts.block >= 300, "too few expected blocks to be meaningful: " + counts.block);
assert.ok(counts.allow >= 500, "too few expected allows to catch over-matching: " + counts.allow);
// The "either" bucket must exist and stay small: it is the honest escape hatch for
// tracking-shaped paths on first-party hosts, not a place to hide awkward cases.
assert.ok(counts.either > 0 && counts.either <= 100, "either bucket is " + counts.either);

// Hosts that only look like trackers must be in the corpus, or it cannot detect over-matching.
const hosts = new Set(corpus.requests.map(r => new URL(r.url).hostname));
for (const lookalike of ["adventure.example.com", "readspace.example.io", "metrics-handbook.example.org"]) {
  assert.ok(hosts.has(lookalike), "the corpus must include the lookalike host " + lookalike);
}

// The current engine must stay at zero false positives and zero misses. This is the regression
// guard the spike bought: 2mdn.net and everesttech.net were missing until the benchmark found them.
const [current] = bench.measure ? [bench.measure("current", 1)] : [];
assert.ok(current, "the harness must expose measure()");
assert.strictEqual(current.falsePositive, 0, "the current engine now blocks a host it should not");
assert.strictEqual(current.falseNegative, 0, "the current engine now misses a known tracker");
assert.strictEqual(current.requests, 1000);

// The two hosts the benchmark found must stay blocked.
for (const host of ["2mdn.net", "everesttech.net", "cdn.2mdn.net"]) {
  assert.strictEqual(tracking.classifyRequest("https://" + host + "/x.js", [], [], false).blocked, true,
    host + " must stay blocked; the Phase 0 benchmark found it missing");
}

// The spike document must not quietly claim a decision that was not made.
const doc = fs.readFileSync(path.join(root, "docs", "perf", "adblock-spike.md"), "utf8");
assert.match(doc, /not measured/i, "the unmeasured engines must stay marked as unmeasured");
assert.ok(!/uBlock Origin Lite entry (was )?removed/i.test(doc),
  "nothing may claim the built-in uBlock entry was removed; no replacement has been measured");

console.log("PERF-71 adblock corpus checks passed");
