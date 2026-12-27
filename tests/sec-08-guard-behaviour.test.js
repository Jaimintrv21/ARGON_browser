"use strict";
// SEC-08: runs the real guard functions from main.js instead of pattern-matching them.
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const net = require("net");
const dns = require("dns");

const main = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");
const guard = main.slice(main.indexOf("const MAX_RESPONSE_BYTES"), main.indexOf("/* ── end SEC-08 guard"));
// isBlockedIP moved to src/lib/ssrf-guard.js, where it is tested by address
// (tests/ssrf-guard.test.js). It is injected here so this file still exercises the real
// function that main.js calls, rather than a copy that could drift from it.
const { isBlockedIP } = require("../src/lib/ssrf-guard");
const { safeLookup, validateFetchUrl } =
  new Function("net", "dns", "URL", "isBlockedIP",
    guard + "return { safeLookup, validateFetchUrl };")(net, dns, URL, isBlockedIP);

const look = (host, opts) => new Promise(resolve => safeLookup(host, opts, (err, address) => resolve({ err, address })));

(async () => {
  for (const ip of ["127.0.0.1", "10.0.0.1", "169.254.169.254", "100.64.0.1", "192.168.1.1", "0.0.0.0",
    "::1", "::", "::ffff:127.0.0.1", "::ffff:7f00:1", "fd00::1", "fe90::1"]) {
    assert.strictEqual(isBlockedIP(ip), true, ip + " must be blocked");
  }
  for (const ip of ["8.8.8.8", "93.184.216.34", "2606:4700::1111"]) assert.strictEqual(isBlockedIP(ip), false, ip + " is public");

  // Node asks for { all: true } when connecting, so the guard must handle the array answer.
  for (const opts of [{ all: true }, {}]) {
    const { err } = await look("localhost", opts);
    assert.match(String(err && err.message), /Blocked IP/);
  }
  for (const url of ["https://[::1]/", "https://[::ffff:127.0.0.1]/", "https://127.1/", "http://example.com/"]) {
    await assert.rejects(validateFetchUrl(url), url);
  }
  console.log("SEC-08 guard behaviour checks passed");
})().catch(err => { console.error(err); process.exit(1); });
