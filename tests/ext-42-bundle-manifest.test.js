"use strict";
// Issue #42: a bundled extension is a third-party binary. It is pinned by version and
// SHA-256, and the build fails rather than shipping something that does not match.
const assert = require("node:assert");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const bundle = require("../scripts/bundle-manifest");

const root = path.join(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "bundled-extensions", "manifest.json"), "utf8"));

// ── the committed manifest says what it ships, for every built-in ─────────
assert.ok(Array.isArray(manifest.extensions) && manifest.extensions.length >= 3,
  "the manifest must pin uBlock Origin, Bitwarden and KeePassXC-Browser");
const byId = new Map(manifest.extensions.map(e => [e.id, e]));
for (const id of ["ublock-origin", "bitwarden", "keepassxc-browser"]) {
  const entry = byId.get(id);
  assert.ok(entry, "missing manifest entry: " + id);
  assert.match(entry.version, /^\d+\.\d+/, id + " needs a pinned version");
  assert.match(entry.url, /^https:\/\//, id + " needs an https source");
  assert.ok(entry.license, id + " needs its license recorded");
  assert.strictEqual(typeof entry.sha256, "string", id + " needs a sha256 field");
}
// uBlock Origin must be the full MV2 build from the official repository, not Lite.
const ubo = byId.get("ublock-origin");
assert.match(ubo.url, /^https:\/\/github\.com\/gorhill\/uBlock\/releases\/download\//, "uBO must come from the official release");
assert.ok(!/lite/i.test(ubo.url) && !/lite/i.test(ubo.name), "uBlock Origin Lite is not what this issue asks for");

// ── verification: the hash decides, and an unpinned entry fails the build ─
const payload = Buffer.from("pretend extension zip", "utf8");
const good = crypto.createHash("sha256").update(payload).digest("hex");

assert.deepStrictEqual(bundle.verifyDownload({ id: "x", sha256: good }, payload), { ok: true, sha256: good });

const wrong = bundle.verifyDownload({ id: "x", sha256: "0".repeat(64) }, payload);
assert.strictEqual(wrong.ok, false);
assert.match(wrong.error, /sha256/i);
assert.ok(wrong.error.includes(good), "the error must show what was actually downloaded");

for (const unpinned of ["", null, undefined]) {
  const res = bundle.verifyDownload({ id: "x", sha256: unpinned }, payload);
  assert.strictEqual(res.ok, false, "an unpinned entry must not pass: " + JSON.stringify(unpinned));
  assert.match(res.error, /not pinned/i);
  assert.strictEqual(res.sha256, good, "it must still report the hash, so a human can pin it");
}

// Case and whitespace in a pinned hash must not decide whether a build ships.
assert.strictEqual(bundle.verifyDownload({ id: "x", sha256: "  " + good.toUpperCase() + " " }, payload).ok, true);

// ── a record run reports hashes without silently pinning them ─────────────
const recorded = bundle.recordHashes([{ id: "a", sha256: "" }, { id: "b", sha256: good }], { a: payload, b: payload });
assert.deepStrictEqual(recorded, [
  { id: "a", sha256: good, changed: true },
  { id: "b", sha256: good, changed: false }
], "recording must say which pins a human still has to review");

// ── the notices file names every bundled package ──────────────────────────
const notices = fs.readFileSync(path.join(root, "THIRD_PARTY_NOTICES.md"), "utf8");
for (const entry of manifest.extensions) {
  assert.ok(notices.includes(entry.name), "THIRD_PARTY_NOTICES.md must name " + entry.name);
  assert.ok(notices.includes(entry.license), "THIRD_PARTY_NOTICES.md must record the license of " + entry.name);
}

console.log("EXT-42 bundle manifest checks passed");
