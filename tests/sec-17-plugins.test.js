"use strict";
// SEC-17: no web contents may turn the plugin machinery on.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const src = path.join(__dirname, "..", "src");
const on = fs.readdirSync(src, { recursive: true })
  .filter(f => /\.c?js$/.test(f))
  .filter(f => /\bplugins\s*:\s*(?!false\b)\S/.test(fs.readFileSync(path.join(src, f), "utf8")));
assert.deepStrictEqual(on, []);
console.log("SEC-17 plugins-off check passed");
