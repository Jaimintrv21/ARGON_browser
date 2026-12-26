"use strict";
// SEC-18: tar <= 8.0.1 has archive-escape advisories; no locked copy may be that old.
const assert = require("node:assert");
const lock = require("../package-lock.json");

const old = Object.entries(lock.packages)
  .filter(([name]) => /(^|\/)node_modules\/tar$/.test(name))
  .filter(([, p]) => {
    const [major, minor, patch] = p.version.split(".").map(Number);
    return major < 8 || (major === 8 && minor === 0 && patch < 2);
  })
  .map(([name, p]) => name + "@" + p.version);
assert.deepStrictEqual(old, []);
console.log("SEC-18 build dependency checks passed");
