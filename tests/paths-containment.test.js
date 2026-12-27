/**
 * isInsideDir decides whether Argon will open a downloaded file (SEC-04). It is pure and
 * already lives in its own module - and until now nothing required it. The only coverage was
 * tests/sec-04-open-download-path.test.js grepping main.js for one of four function names.
 *
 * The prefix trap is the reason this function exists: "/home/u/Downloads-evil/payload"
 * starts with "/home/u/Downloads", so a naive startsWith() treats it as inside the downloads
 * folder. Both platforms are checked here because the Windows branch is a separate code path
 * that the CI host never executes.
 */
"use strict";
const assert = require("assert");
const path = require("path");
const { isInsideDir } = require(path.join(__dirname, "..", "src", "main", "paths.js"));

const posix = path.posix, win32 = path.win32;
const onPosix = (f, d) => isInsideDir(f, d, { path: posix, platform: "linux" });
const onWin = (f, d) => isInsideDir(f, d, { path: win32, platform: "win32" });

const DL = "/home/u/Downloads";
// 1-4. Inside.
assert.strictEqual(onPosix(DL + "/a.pdf", DL), true, "a direct child is inside");
assert.strictEqual(onPosix(DL + "/sub/deep/f.bin", DL), true, "a nested file is inside");
assert.strictEqual(onPosix(DL, DL), true, "the directory itself counts as inside");
assert.strictEqual(onPosix(DL + "/", DL), true, "a trailing separator must not change the answer");

// 5-9. Outside. The first two are the trap.
assert.strictEqual(onPosix("/home/u/Downloads-evil/payload", DL), false,
  "a sibling that merely starts with the same characters is NOT inside");
assert.strictEqual(onPosix("/home/u/Downloadsevil", DL), false,
  "neither is one with no separator at all");
assert.strictEqual(onPosix(DL + "/../secret", DL), false, "..  must not escape");
assert.strictEqual(onPosix("/etc/passwd", DL), false, "an unrelated path is outside");
assert.strictEqual(onPosix("/home/u", DL), false, "the parent is not inside the child");

// 10-13. Windows is a separate branch, and CI never runs it.
const W = "C:\\Users\\u\\Downloads";
assert.strictEqual(onWin(W + "\\a.pdf", W), true, "a child is inside on Windows");
assert.strictEqual(onWin("c:\\users\\U\\downloads\\A.PDF", W), true,
  "Windows paths compare case-insensitively");
assert.strictEqual(onWin("C:\\Users\\u\\Downloads-evil\\x", W), false,
  "the prefix trap must be closed on Windows too");
assert.strictEqual(onWin(W + "\\..\\secret", W), false, ".. must not escape on Windows");

// 14. Case must still matter on posix, where two such directories can coexist.
assert.strictEqual(onPosix("/home/u/downloads/a.pdf", DL), false,
  "posix paths are case-sensitive; /downloads is not /Downloads");

console.log("paths containment: prefix trap closed on both platforms, .. cannot escape");
