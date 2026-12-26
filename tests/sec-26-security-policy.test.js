"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

const policy = read("SECURITY.md");
for (const section of ["Supported versions", "Reporting a vulnerability", "Response times", "Disclosure"]) {
  assert.ok(policy.includes("## " + section), "missing section: " + section);
}
assert.match(policy, /github\.com\/Jaimintrv21\/ARGON_browser\/security\/advisories\/new/);
assert.match(read("README.md"), /\]\(SECURITY\.md\)/);
console.log("SEC-26 security policy checks passed");
