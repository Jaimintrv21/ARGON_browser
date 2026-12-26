"use strict";
// Writes dist/SHA256SUMS.txt for the artifacts that are actually published.
//
// Issue #74. This exists as a script rather than a PowerShell one-liner because it is called from
// two places - build-exe.bat and .github/workflows/release.yml - and a long inline command with
// $_ and $(...) in it has to be re-quoted differently for each, which is how the first version
// ended up hashing the wrong files.
//
// Top level of dist/ only: dist/win-unpacked/ holds Argon.exe and elevate.exe, which are build
// internals and are not uploaded. Hashing those would put entries in the file that no user can
// check against anything they downloaded.
//
// This is not a signature. It proves only that the bytes did not change in transit; it says
// nothing about who built the file.

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PUBLISHED = new Set([".exe", ".blockmap"]);

function sha256(file) {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(file));
  return hash.digest("hex");
}

function main() {
  const dist = path.join(__dirname, "..", "dist");
  if (!fs.existsSync(dist)) {
    console.error("no dist/ directory - build first");
    process.exit(1);
  }

  const files = fs.readdirSync(dist, { withFileTypes: true })
    .filter(e => e.isFile() && PUBLISHED.has(path.extname(e.name).toLowerCase()))
    .map(e => e.name)
    .sort();

  if (!files.length) {
    console.error("no .exe or .blockmap found in dist/ - nothing to checksum");
    process.exit(1);
  }

  // Two spaces between hash and name is the sha256sum format, so `sha256sum -c` can read it.
  const lines = files.map(name => sha256(path.join(dist, name)) + "  " + name);
  const out = path.join(dist, "SHA256SUMS.txt");
  fs.writeFileSync(out, lines.join("\n") + "\n", "ascii");

  for (const line of lines) console.log(line);
  console.log("\nwrote " + path.relative(process.cwd(), out));
}

if (require.main === module) main();
module.exports = { sha256, main, PUBLISHED };
