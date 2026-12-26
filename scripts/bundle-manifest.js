"use strict";
// Issue #42: bundled extensions are third-party binaries. Nothing ships unless its
// SHA-256 matches the pin committed in bundled-extensions/manifest.json.
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const MANIFEST_PATH = path.join(__dirname, "..", "bundled-extensions", "manifest.json");

function readManifest(file = MANIFEST_PATH) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function sha256(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

/**
 * Check one download against its pin. An entry with no pin is a failure, not a pass:
 * an unpinned bundle is an unreviewed binary. The real hash is always reported so a
 * human can record it.
 */
function verifyDownload(entry, buf) {
  const actual = sha256(buf);
  const pinned = String((entry && entry.sha256) || "").trim().toLowerCase();
  if (!pinned) {
    return { ok: false, sha256: actual, error: `${entry && entry.id}: sha256 is not pinned (downloaded ${actual})` };
  }
  if (pinned !== actual) {
    return { ok: false, sha256: actual, error: `${entry && entry.id}: sha256 mismatch, expected ${pinned} but downloaded ${actual}` };
  }
  return { ok: true, sha256: actual };
}

/**
 * What the pins would become for these downloads, and which ones a human still has to
 * review. This reports; it never writes the manifest.
 */
function recordHashes(entries, buffers) {
  return entries.map(entry => {
    const actual = sha256(buffers[entry.id]);
    return { id: entry.id, sha256: actual, changed: String(entry.sha256 || "").trim().toLowerCase() !== actual };
  });
}

module.exports = { MANIFEST_PATH, readManifest, sha256, verifyDownload, recordHashes };
