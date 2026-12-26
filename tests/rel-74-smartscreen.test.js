"use strict";
// Issue #74. Windows warns about Argon's installer. Signing it needs a certificate the owner has
// to buy or apply for, so this covers only what the repository itself can fix: the behaviour
// that makes antivirus heuristics fire, missing publisher identity, and the release process.
//
// This test claims nothing about whether Windows will flag a build. It cannot: reputation and
// heuristics are not ours to assert. It only pins the reasons we control.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const pkg = JSON.parse(read("package.json"));

// ── 1. no encoded PowerShell anywhere in the shipped app (#74 point 2) ───
// Base64 PowerShell launched by a new unsigned app is a classic heuristic hit.
const srcFiles = [];
(function walk(dir) {
  for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const rel = dir + "/" + e.name;
    if (e.isDirectory()) walk(rel);
    else if (/\.(js|cjs|mjs)$/.test(e.name)) srcFiles.push(rel);
  }
})("src");
assert.ok(srcFiles.length > 10, "expected to find the source files");

for (const rel of srcFiles) {
  const body = read(rel);
  // Matched as a quoted argument, so the comment explaining why it was removed does not trip it.
  assert.ok(!/["'`]-EncodedCommand["'`]/i.test(body), rel + " passes -EncodedCommand to PowerShell");
  assert.ok(!/["'`]-ExecutionPolicy["'`]|ExecutionPolicy\s+Bypass/i.test(body),
    rel + " bypasses the PowerShell execution policy");
  // The encoder itself must be gone, not merely unused.
  assert.ok(!/function encodePwshCommand/.test(body), rel + " still defines the base64 encoder");
}

// Whatever replaced it must still go through execFile with an argument array, never a shell.
const bio = read("src/services/biometrics.js");
assert.ok(/execFileAsync\("powershell\.exe", \[/.test(bio),
  "the Windows Hello check must call powershell.exe through execFile with an argument array");
assert.ok(!/\bexec\(|execSync\(/.test(bio), "biometrics must not use a shell");
assert.ok(/-NoProfile/.test(bio) && /-NonInteractive/.test(bio), "keep -NoProfile and -NonInteractive");

// ── 2. the repo's own scripts (#74 point 3) ─────────────────────────────
for (const rel of fs.readdirSync(root).filter(f => /\.(bat|cmd|ps1)$/i.test(f))) {
  assert.ok(!/ExecutionPolicy\s+Bypass/i.test(read(rel)), rel + " bypasses the execution policy");
}

// ── 3. publisher identity in the installer (#74 point 6) ────────────────
const build = pkg.build || {};
const win = build.win || {};
assert.ok(pkg.author, "package.json needs an author: it becomes the installer's publisher");
const author = typeof pkg.author === "string" ? pkg.author : pkg.author.name;
assert.ok(author && author.length > 1, "the author name must be a real publisher name");
assert.ok(build.copyright, "build.copyright must be set or the exe has no copyright field");
assert.ok(/\d{4}/.test(build.copyright), "the copyright should name a year: " + build.copyright);
assert.ok(pkg.description, "package.json needs a description: it becomes the file description");
assert.ok(pkg.license, "package.json must declare a license");
assert.ok(fs.existsSync(path.join(root, "LICENSE")), "a LICENSE file must ship with the source");

// ── 4. never pack or obfuscate (#74 point 9) ────────────────────────────
const packers = /upx|enigma|vmprotect|themida|javascript-obfuscator|bytenode/i;
const allDeps = Object.keys({ ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) });
for (const d of allDeps) assert.ok(!packers.test(d), "packers and obfuscators make it look like malware: " + d);
assert.ok(!packers.test(JSON.stringify(pkg.scripts || {})), "no packer may run in a build script");

// ── 5. a repeatable release (#74 point 8) ───────────────────────────────
const release = read(".github/workflows/release.yml");
assert.ok(/npm ci/.test(release), "the release workflow must use npm ci so a build is repeatable");
assert.ok(!/run: npm install/.test(release), "npm install in the release workflow can change what ships");

// ── 6. integrity information users can check (#74 point 7) ──────────────
assert.ok(/sha256|SHA256/.test(release), "the release must publish SHA-256 checksums");
assert.ok(/SHA256SUMS|checksums/i.test(release), "the checksums need to be uploaded as an asset");

// ── 7. the documentation must stay honest ───────────────────────────────
const doc = read("docs/windows-trust.md");
assert.ok(/not signed|unsigned/i.test(doc), "the doc must say the build is still unsigned");
for (const overclaim of [/never be flagged/i, /no warnings? (?:at all|ever)/i, /guaranteed/i,
                         /will not be detected/i, /virus-?free/i]) {
  assert.ok(!overclaim.test(doc), "docs/windows-trust.md overclaims: " + overclaim);
}
assert.ok(/SmartScreen/.test(doc), "the doc should explain the SmartScreen warning");
// The signing route is the owner's decision and must be recorded as open, not chosen here.
assert.ok(/SignPath|Trusted Signing|certificate/i.test(doc), "the doc must lay out the signing options");

console.log("REL-74 Windows trust checks passed");
