"use strict";
// Issue #71 Phase 0: "decide with numbers, no guessing". This measures a blocking engine against
// the fixed corpus in tests/fixtures/adblock-corpus.json and prints the table the spike needs.
//
// It measures the engine Argon has today. The Rust (adblock-rust via napi-rs) and JS
// (@ghostery/adblocker) candidates are not measured here: neither is installed, and this machine
// has no Rust toolchain. Add an entry to ENGINES when one is available and run this again, so
// every engine is judged on the same requests on the same machine.
//
//   node scripts/adblock-bench.js [--json out.json] [--rounds 5]

const fs = require("node:fs");
const path = require("node:path");

const corpusPath = path.join(__dirname, "..", "tests", "fixtures", "adblock-corpus.json");
const corpus = JSON.parse(fs.readFileSync(corpusPath, "utf8"));

const tracking = require("../src/services/tracking-protection");

const ENGINES = {
  // The blocker in the app today: host and pattern classification, no filter-list engine.
  current: {
    label: "current (tracking-protection.js)",
    load() { return { check: url => tracking.classifyRequest(url, [], [], false) }; },
    verdict: res => (res && res.blocked ? "block" : "allow")
  }
};

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p / 100 * sorted.length) - 1));
  return sorted[i];
}

function measure(name, rounds) {
  const spec = ENGINES[name];
  const beforeLoad = process.memoryUsage().heapUsed;
  const t0 = process.hrtime.bigint();
  const engine = spec.load();
  const loadMs = Number(process.hrtime.bigint() - t0) / 1e6;
  const afterLoad = process.memoryUsage().heapUsed;

  const times = [];
  let blocked = 0, allowed = 0, falsePositive = 0, falseNegative = 0, judgement = 0;
  for (let r = 0; r < rounds; r++) {
    for (const req of corpus.requests) {
      const s = process.hrtime.bigint();
      const verdict = spec.verdict(engine.check(req.url, req.sourceUrl, req.resourceType));
      times.push(Number(process.hrtime.bigint() - s) / 1e3); // microseconds
      if (r === 0) {
        if (verdict === "block") blocked++; else allowed++;
        // "either" is a tracking-shaped path on a first-party host. Blocking it is a judgement
        // call, not a mistake, so it is counted on its own rather than against the engine.
        if (req.expect === "either") { if (verdict === "block") judgement++; continue; }
        if (verdict === "block" && req.expect === "allow") falsePositive++;
        if (verdict === "allow" && req.expect === "block") falseNegative++;
      }
    }
  }
  times.sort((a, b) => a - b);
  const expectedBlock = corpus.requests.filter(r => r.expect === "block").length;
  return {
    engine: spec.label,
    requests: corpus.requests.length,
    rounds,
    loadMs: Math.round(loadMs * 100) / 100,
    heapAfterLoadKB: Math.round((afterLoad - beforeLoad) / 1024),
    p50us: Math.round(percentile(times, 50) * 100) / 100,
    p99us: Math.round(percentile(times, 99) * 100) / 100,
    blocked,
    allowed,
    falsePositive,
    falseNegative,
    judgementCalls: judgement,
    caughtOfExpected: expectedBlock ? Math.round((expectedBlock - falseNegative) / expectedBlock * 1000) / 10 : 0
  };
}

function main(argv) {
  const rounds = Number((argv[argv.indexOf("--rounds") + 1] || 5)) || 5;
  const jsonAt = argv.indexOf("--json");
  const results = Object.keys(ENGINES).map(name => measure(name, rounds));

  for (const r of results) {
    console.log("\n" + r.engine);
    console.log("  requests        " + r.requests + " x " + r.rounds + " rounds");
    console.log("  load            " + r.loadMs + " ms, heap +" + r.heapAfterLoadKB + " KB");
    console.log("  per request     p50 " + r.p50us + " us, p99 " + r.p99us + " us");
    console.log("  verdicts        " + r.blocked + " block, " + r.allowed + " allow");
    console.log("  vs corpus       " + r.caughtOfExpected + "% of expected blocks caught, " +
      r.falsePositive + " false positives, " + r.falseNegative + " missed");
    console.log("  judgement       " + r.judgementCalls + " tracking-shaped first-party paths blocked (not scored)");
  }
  console.log("\nNot measured: adblock-rust via napi-rs, and @ghostery/adblocker. Neither is");
  console.log("installed and there is no Rust toolchain here, so the comparison the issue asks");
  console.log("for cannot be completed yet. The corpus and this harness are what they plug into.");

  if (jsonAt !== -1 && argv[jsonAt + 1]) {
    fs.writeFileSync(argv[jsonAt + 1], JSON.stringify({ corpus: path.basename(corpusPath), results }, null, 2));
    console.log("\nwrote " + argv[jsonAt + 1]);
  }
  return results;
}

if (require.main === module) main(process.argv.slice(2));
module.exports = { ENGINES, measure, main };
