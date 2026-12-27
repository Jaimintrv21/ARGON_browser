/**
 * End-to-end check on the real extractor: a normal extension archive must install.
 *
 * The reported symptom was "Dangerous zip: symlink entry blocked — LICENSE.txt" on every
 * install. tests/zip-safety.test.js covers the mode check in isolation; this one builds an
 * actual zip whose entries carry 0644 - the permission the broken mask misread as a symlink -
 * and runs main.js's own extractCrxOrZip over the bytes, so the whole path is exercised rather
 * than the helper alone.
 *
 * The function is not exported (main.js requires Electron), so its source is sliced out and
 * evaluated with the same dependencies it has in the app. If that slice ever stops matching,
 * the test fails loudly rather than quietly checking nothing.
 */
"use strict";
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const zlib = require("zlib");

const ROOT = path.join(__dirname, "..");
const src = fs.readFileSync(path.join(ROOT, "src", "main.js"), "utf8");

// --- lift the real function out of main.js -----------------------------------------------
const startMarker = "const RESERVED_NAMES = new Set(";
const endMarker = "\nfunction parseChromeExtensionId";
const a = src.indexOf(startMarker), b = src.indexOf(endMarker);
assert.ok(a !== -1 && b > a, "could not slice extractCrxOrZip out of main.js");
const body = src.slice(a, b);
assert.ok(/function extractCrxOrZip/.test(body), "the slice must contain extractCrxOrZip");
assert.ok(/zipSafety\.isSymlinkMode/.test(body), "the slice must contain the symlink check");

const caps = ["MAX_ZIP_ENTRIES", "MAX_ZIP_FILE_BYTES", "MAX_ZIP_TOTAL_BYTES", "MAX_ZIP_RATIO"];
const capDecls = caps.map(name => {
  const m = src.match(new RegExp("const " + name + "\\s*=\\s*([^;]+);"));
  assert.ok(m, "main.js no longer defines " + name);
  return "const " + name + " = " + m[1] + ";";
}).join("\n");

const zipSafety = require(path.join(ROOT, "src", "lib", "zip-safety.js"));
const extractCrxOrZip = new Function("fs", "path", "zlib", "zipSafety",
  capDecls + "\n" + body + "\nreturn extractCrxOrZip;")(fs, path, zlib, zipSafety);

// --- build a real zip, with real unix modes ------------------------------------------------
function buildZip(entries) {
  const locals = [], central = [];
  let offset = 0;
  for (const e of entries) {
    const nameBuf = Buffer.from(e.name, "utf8");
    const data = Buffer.from(e.data, "utf8");
    const deflated = zlib.deflateRawSync(data);
    const crc = zlib.crc32 ? zlib.crc32(data) : require("zlib").crc32(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0, 6);
    lh.writeUInt16LE(8, 8); lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(deflated.length, 18); lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    locals.push(lh, nameBuf, deflated);

    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(8, 10); ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(deflated.length, 20); ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt32LE(e.mode * 0x10000, 38);   // unix mode in the high 16 bits
    ch.writeUInt32LE(offset, 42);
    central.push(ch, nameBuf);
    offset += lh.length + nameBuf.length + deflated.length;
  }
  const localBuf = Buffer.concat(locals), centralBuf = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8); eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12); eocd.writeUInt32LE(localBuf.length, 16);
  return Buffer.concat([localBuf, centralBuf, eocd]);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "argon-zip-"));

// 1. The exact archive shape that failed: a manifest plus a 0644 LICENSE.txt.
const good = buildZip([
  { name: "manifest.json", data: '{"manifest_version":3,"name":"T","version":"1.0"}', mode: 0o100644 },
  { name: "LICENSE.txt", data: "MIT", mode: 0o100644 },
  { name: "background.js", data: "console.log(1);", mode: 0o100755 }
]);
const outDir = path.join(tmp, "good");
assert.doesNotThrow(() => extractCrxOrZip(good, outDir),
  "a normal extension archive with 0644 files must install");
assert.ok(fs.existsSync(path.join(outDir, "manifest.json")), "manifest.json must be written");
assert.strictEqual(fs.readFileSync(path.join(outDir, "LICENSE.txt"), "utf8"), "MIT",
  "LICENSE.txt must be written, with its contents intact");

// 2. A real symlink entry must still be refused.
const evil = buildZip([
  { name: "manifest.json", data: '{"manifest_version":3,"name":"T","version":"1.0"}', mode: 0o100644 },
  { name: "link", data: "/etc/passwd", mode: 0o120777 }
]);
assert.throws(() => extractCrxOrZip(evil, path.join(tmp, "evil")), /symlink entry blocked/,
  "an archive containing a symlink must still be refused");

// 3. Traversal is still refused, so the rewrite did not loosen anything else.
const traversal = buildZip([{ name: "../escape.txt", data: "x", mode: 0o100644 }]);
assert.throws(() => extractCrxOrZip(traversal, path.join(tmp, "trav")),
  /traversal|Dangerous zip/, "path traversal must still be refused");

fs.rmSync(tmp, { recursive: true, force: true });
console.log("extension zip install: 0644 archive installs, symlink and traversal still refused");
