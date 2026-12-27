/**
 * Zip entry-mode checks, as real behaviour rather than a grep for the word "symlink".
 *
 * These exist because the original check was ((externalAttr >> 16) & 0xf0) === 0xa0, which
 * masks the permission bits instead of the file-type bits. A plain 0644 file has mode 0x81A4,
 * and 0x81A4 & 0xF0 is 0xA0 - so every ordinary file in a Chrome extension was rejected as a
 * symlink and no extension could be installed. The same mask let a real symlink (0xA1FF, whose
 * low nibble pair is 0xF0) straight through, so the control failed open as well as shut.
 *
 * The suite had a test for this already. It asserted the string "symlink" appeared in the
 * function, which a wrong bitmask passes happily. Hence behaviour, both directions.
 */
"use strict";
const assert = require("assert");
const path = require("path");
const { isSymlinkMode, S_IFLNK, S_IFMT } = require(path.join(__dirname, "..", "src", "lib", "zip-safety.js"));

const attrOf = (mode) => mode * 0x10000;   // unix mode lives in the high 16 bits

// 1-5. Ordinary files must install. 0644 is the mask bug's victim.
for (const [mode, label] of [[0o100644, "0644 file"], [0o100755, "0755 file"],
  [0o100600, "0600 file"], [0o100664, "0664 file"], [0o100444, "0444 file"]]) {
  assert.strictEqual(isSymlinkMode(attrOf(mode)), false, label + " must not be treated as a symlink");
}

// 6-7. Directories are not symlinks.
assert.strictEqual(isSymlinkMode(attrOf(0o040755)), false, "0755 directory must not be a symlink");
assert.strictEqual(isSymlinkMode(attrOf(0o040700)), false, "0700 directory must not be a symlink");

// 8-10. Real symlinks must still be caught, whatever their permission bits.
for (const mode of [0o120777, 0o120755, 0o120644]) {
  assert.strictEqual(isSymlinkMode(attrOf(mode)), true,
    "symlink mode 0" + mode.toString(8) + " must be blocked");
}

// 11. The high bit must not break the test. readUInt32LE returns values above 2^31, and a
// signed >> would sign-extend them.
assert.strictEqual(isSymlinkMode(0xA1FF0000), true, "symlink with the top bit set must be blocked");
assert.strictEqual(isSymlinkMode(0x81A40000), false, "0644 file with the top bit set must install");

// 12. Zips written on Windows leave the unix mode at 0; those entries are not symlinks.
assert.strictEqual(isSymlinkMode(0x00000020), false, "a DOS-attribute-only entry is not a symlink");
assert.strictEqual(isSymlinkMode(0), false, "a zero external attribute is not a symlink");

// 13. The constants are the real POSIX ones, so the next reader can check them against stat.h.
assert.strictEqual(S_IFMT, 0xF000, "S_IFMT is the file-type mask");
assert.strictEqual(S_IFLNK, 0xA000, "S_IFLNK is the symlink file type");

// 14. The exact regression: the old mask on a 0644 file.
const oldMask = (a) => ((a >> 16) & 0xf0) === 0xa0;
assert.ok(oldMask(attrOf(0o100644)), "sanity: the old mask did reject 0644 files");
assert.ok(!oldMask(attrOf(0o120777)), "sanity: the old mask did let real symlinks through");
assert.strictEqual(isSymlinkMode(attrOf(0o100644)), false, "the fix must install 0644 files");
assert.strictEqual(isSymlinkMode(attrOf(0o120777)), true, "the fix must block real symlinks");

console.log("zip-safety: 0644 files install, real symlinks blocked, both directions verified");
