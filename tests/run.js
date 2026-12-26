"use strict";
// Runs every tests/**/*.test.js in its own Node process.
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.join(__dirname, "..");
const files = fs.readdirSync(__dirname, { recursive: true }).filter(f => f.endsWith(".test.js")).sort();
const failed = [];
for (const f of files) {
  const res = spawnSync(process.execPath, [path.join(__dirname, f)], { cwd: root, stdio: "inherit", timeout: 180000 });
  if (res.status !== 0) failed.push(f);
}
console.log(`\n${files.length - failed.length} of ${files.length} test files passed`);
if (failed.length) { console.error("Failed: " + failed.join(", ")); process.exitCode = 1; }
