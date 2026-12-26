"use strict";
// Issue #59 (SEC-24): state was written straight onto the live file, so a crash mid-write left
// truncated JSON and the loader silently fell back to defaults - losing the user's tabs,
// bookmarks and settings. And failures were invisible: 70 empty catch blocks in src/main.js.
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const aj = require("../src/lib/atomic-json");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "argon-atomic-"));
const file = path.join(dir, "argon-state.json");
const clean = () => { for (const f of fs.readdirSync(dir)) fs.rmSync(path.join(dir, f), { force: true }); };

// ── writing is atomic: the live file is never the thing being written ─────
const seen = [];
const spyFs = {
  ...fs,
  writeFileSync: (p, d) => { seen.push(["write", path.basename(p)]); return fs.writeFileSync(p, d); },
  renameSync: (a, b) => { seen.push(["rename", path.basename(a), path.basename(b)]); return fs.renameSync(a, b); },
  fsyncSync: (fd) => { seen.push(["fsync"]); return fs.fsyncSync(fd); }
};
assert.strictEqual(aj.writeJsonAtomic(file, { tabs: [1, 2] }, { fs: spyFs }).ok, true);
assert.ok(seen.some(s => s[0] === "write" && /\.tmp$/.test(s[1])), "must write to a temp file, not the live one");
assert.ok(!seen.some(s => s[0] === "write" && s[1] === "argon-state.json"), "the live file must never be written directly");
assert.ok(seen.some(s => s[0] === "fsync"), "must fsync before rename, or a crash can still truncate");
assert.ok(seen.some(s => s[0] === "rename" && s[2] === "argon-state.json"), "must rename into place");
assert.deepStrictEqual(JSON.parse(fs.readFileSync(file, "utf8")), { tabs: [1, 2] });
assert.ok(!fs.existsSync(file + ".tmp"), "no temp file may be left behind");

// A second write keeps exactly one backup of the previous good file.
assert.strictEqual(aj.writeJsonAtomic(file, { tabs: [3] }).ok, true);
assert.ok(fs.existsSync(file + ".bak"), "the previous good file must be kept as .bak");
assert.deepStrictEqual(JSON.parse(fs.readFileSync(file + ".bak", "utf8")), { tabs: [1, 2] });
assert.deepStrictEqual(JSON.parse(fs.readFileSync(file, "utf8")), { tabs: [3] });

// ── a crash mid-write must not lose data ─────────────────────────────────
// Simulate it: the live file is truncated, the backup is intact.
fs.writeFileSync(file, '{"tabs":[3],"his');
let r = aj.readJsonWithBackup(file);
assert.strictEqual(r.ok, true);
assert.strictEqual(r.source, "backup", "a truncated file must be recovered from the backup");
assert.deepStrictEqual(r.data, { tabs: [1, 2] });
assert.ok(fs.existsSync(file), "a corrupt file must never be deleted: it is the user's data");

// Reading a healthy file uses it, not the backup.
assert.strictEqual(aj.writeJsonAtomic(file, { tabs: [9] }).ok, true);
r = aj.readJsonWithBackup(file);
assert.strictEqual(r.source, "main");
assert.deepStrictEqual(r.data, { tabs: [9] });

// Both broken: report it, and still destroy nothing.
fs.writeFileSync(file, "{ broken");
fs.writeFileSync(file + ".bak", "also broken");
r = aj.readJsonWithBackup(file);
assert.strictEqual(r.ok, false);
assert.strictEqual(r.source, "none");
assert.match(r.error, /could not be read|parse/i);
assert.ok(fs.existsSync(file) && fs.existsSync(file + ".bak"), "nothing may be deleted when both are broken");

// Nothing there at all is not an error, just empty.
clean();
r = aj.readJsonWithBackup(file);
assert.strictEqual(r.ok, false);
assert.strictEqual(r.source, "none");
assert.strictEqual(r.missing, true, "a first run must be distinguishable from corruption");

// A failed write reports instead of pretending.
const failing = { ...fs, writeFileSync: () => { throw new Error("ENOSPC: no space left on device"); } };
const bad = aj.writeJsonAtomic(file, { a: 1 }, { fs: failing });
assert.strictEqual(bad.ok, false);
assert.match(bad.error, /ENOSPC/);

// ── logError must never leak a secret ────────────────────────────────────
const lines = [];
const log = aj.makeLogger((line) => lines.push(line));
log("sync", new Error("failed for token=abcd1234secret"));
assert.strictEqual(lines.length, 1);
assert.match(lines[0], /\[sync\]/, "the scope must be recorded, so the failure is findable");
assert.ok(!lines[0].includes("abcd1234secret"), "a token must never reach the log: " + lines[0]);
assert.match(lines[0], /\[redacted\]/);
for (const secret of [
  "password=hunter2", "authorization: Bearer xyz.123", "refresh_token=\"zzz\"",
  "api_key: sk-abc123", "cookie: SID=qqq", "C:\\Users\\jaimi\\AppData\\argon-state.json"
]) {
  lines.length = 0;
  log("test", new Error("boom " + secret));
  const out = lines[0];
  for (const leak of ["hunter2", "xyz.123", "zzz", "sk-abc123", "qqq", "jaimi"]) {
    assert.ok(!out.includes(leak), secret + " leaked as " + leak + " in: " + out);
  }
}
// A non-Error must not crash the logger.
for (const junk of [null, undefined, "plain string", { message: "obj" }, 42]) {
  lines.length = 0;
  assert.doesNotThrow(() => log("test", junk));
  assert.strictEqual(lines.length, 1);
}

// ── main.js must actually use all of it ──────────────────────────────────
const main = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");
assert.match(main, /require\("\.\/lib\/atomic-json"\)/, "main must use the atomic writer");
for (const target of ["PROFILES_FILE", "DATA_FILE"]) {
  const re = new RegExp("fs\\.writeFileSync\\(" + target);
  assert.ok(!re.test(main), target + " must not be written with a plain writeFileSync any more");
}
assert.match(main, /writeJsonAtomic\(PROFILES_FILE/, "the profile registry must be written atomically");
assert.match(main, /writeJsonAtomic\(DATA_FILE/, "the state file must be written atomically");

// The persistence paths must no longer swallow failures silently.
const persist = main.slice(main.indexOf("function savePersisted"), main.indexOf("function savePersisted") + 2600);
assert.ok(!/catch \(e\) \{\}/.test(persist), "savePersisted must not have an empty catch");
assert.match(persist, /logError\(/, "savePersisted must report what failed");

// Every function that persists, syncs or installs must report rather than swallow. These are
// the paths the issue names; a bare catch here is how the original bug stayed invisible.
const EMPTY_CATCH = /catch \(?[A-Za-z]*\)? ?\{ ?\}/;
for (const name of [
  "saveProfileRegistry", "loadProfileRegistry", "savePersisted", "loadPersisted",
  "startSyncWatcher", "cancelStagedExtension"
]) {
  const at = main.indexOf("function " + name);
  assert.ok(at > 0, "could not find " + name);
  const body = main.slice(at, main.indexOf("\nfunction ", at + 1));
  assert.ok(!EMPTY_CATCH.test(body), name + " still swallows a failure silently");
}

fs.rmSync(dir, { recursive: true, force: true });
console.log("SEC-59 atomic state checks passed");
