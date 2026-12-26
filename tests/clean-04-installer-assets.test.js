"use strict";
// CLEAN-04: the installer packs only the assets the app loads.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const { files } = require("../package.json").build;

const ALLOWED = ["assets/icon.ico", "assets/icon.png", "assets/icon-1024.png",
  "assets/favicon.ico", "assets/argon-favicon.svg", "assets/fonts/**/*"];
const packed = files.filter(f => f.startsWith("assets"));
assert.deepStrictEqual(packed.filter(f => !ALLOWED.includes(f)), [], "not on the allow-list");

// Everything the sources name under ../assets must still be packed.
const src = path.join(root, "src");
for (const f of fs.readdirSync(src, { recursive: true }).filter(f => /\.(c?js|html|css)$/.test(f))) {
  for (const [, asset] of fs.readFileSync(path.join(src, f), "utf8").matchAll(/["']\.\.\/(assets\/[\w./-]+)["']/g)) {
    assert.ok(packed.includes(asset) || (asset.startsWith("assets/fonts/") && packed.includes("assets/fonts/**/*")), f + " loads unpacked " + asset);
  }
}
for (const p of packed.filter(f => !f.includes("*"))) assert.ok(fs.existsSync(path.join(root, p)), "missing " + p);
console.log("CLEAN-04 installer asset checks passed");
