"use strict";
// CLEAN-05: stale notes, one-off publish scripts, unused targets and old screenshots stay gone.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");

for (const gone of ["FIX_LOG.md", "docs/v095-verification.md", "publish-to-github.bat", "publish-to-github.ps1",
  "docs/screenshots/argon-v0.6.0-main.png", "docs/screenshots/argon-v0.6.0-pdf-sanai.png", "docs/screenshots/argon-v0.6.0-settings-shortcuts.png"]) {
  assert.ok(!fs.existsSync(path.join(root, gone)), "still present: " + gone);
}
const { build } = require("../package.json");
assert.ok(!build.mac && !build.linux, "unused build targets");
const link = fs.readFileSync(path.join(root, "docs/archive/v095-verification.md"), "utf8").match(/\]\(([^)]+)\)/)[1];
assert.ok(fs.existsSync(path.join(root, "docs/archive", link)), "broken link " + link);
console.log("CLEAN-05 stale file checks passed");
