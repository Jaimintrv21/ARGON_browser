"use strict";
// Issue #58 (SEC-23): savePersisted wrote the whole persisted payload as readable JSON into
// state.settings.syncFolder, which users point at Dropbox or OneDrive. An end-to-end encrypted
// sync already exists, so the plain path is a weaker duplicate of it.
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const policy = require("../src/lib/sync-policy");

// ── plain sync is off unless the user explicitly asks for it ─────────────
const folder = "/tmp/dropbox";
assert.strictEqual(policy.shouldWritePlain({ syncFolder: folder }), false,
  "a sync folder alone must not produce a plain file any more");
assert.strictEqual(policy.shouldWritePlain({ syncFolder: folder, allowUnencryptedSync: true }), true,
  "an explicit opt-in is honoured");
for (const bad of [{}, { allowUnencryptedSync: true }, { syncFolder: "", allowUnencryptedSync: true }]) {
  assert.strictEqual(policy.shouldWritePlain(bad), false, "no folder means nothing to write: " + JSON.stringify(bad));
}
// Only a real true, so a stray string or 1 in a settings file does not turn it on.
for (const junk of ["true", 1, "yes", {}]) {
  assert.strictEqual(policy.shouldWritePlain({ syncFolder: folder, allowUnencryptedSync: junk }), false,
    "only a boolean true may enable unencrypted sync, got " + JSON.stringify(junk));
}

// ── nothing sensitive may go into a plain file, whatever the settings ────
const payload = {
  bookmarks: [{ title: "Bank", url: "https://bank.example" }],
  spaces: [{ id: "a", name: "Work" }],
  settings: {
    syncFolder: folder, theme: "dark", syncCustomCss: true,
    googleRefreshToken: "1//abc", mcpToken: "secret-token", customCss: { "x.com": "body{}" }
  },
  customCss: { "example.com": "body { color: red }" },
  // This is the one the issue does not mention: buildPersistPayload includes syncMeta, and
  // toSyncable spreads the payload, so wrapped key material was going into the cloud folder.
  syncMeta: { enabled: true, localMskWrapped: "AQAAAN...", localPrivateKeyWrapped: "AQAAAO...", deviceId: "d1" },
  history: [{ url: "https://private.example" }],
  downloads: [{ path: "C:/Users/someone/Downloads/x.pdf" }]
};

const plain = policy.sanitizePlainPayload(payload);
const asText = JSON.stringify(plain);
for (const [what, needle] of [
  ["customCss", "color: red"],
  ["a wrapped master key", "AQAAAN"],
  ["a wrapped private key", "AQAAAO"],
  ["a refresh token", "1//abc"],
  ["an mcp token", "secret-token"],
  ["history", "private.example"],
  ["a download path", "Downloads/x.pdf"]
]) {
  assert.ok(!asText.includes(needle), what + " must never reach a plain sync file");
}
assert.strictEqual(plain.syncMeta, undefined, "sync key material must not be in the file at all");
assert.strictEqual(plain.customCss, undefined);
assert.strictEqual(plain.history, undefined);
assert.strictEqual(plain.downloads, undefined);
// What sync is actually for must survive.
assert.deepStrictEqual(plain.bookmarks, payload.bookmarks);
assert.deepStrictEqual(plain.spaces, payload.spaces);
assert.strictEqual(plain.settings.theme, "dark");
assert.strictEqual(plain.settings.googleRefreshToken, undefined, "no token may ride along in settings");
assert.strictEqual(plain.settings.customCss, undefined);
assert.ok(typeof plain.updatedAt === "number" || plain.updatedAt === undefined);
// Sanitising must not mutate what the caller passed.
assert.deepStrictEqual(payload.syncMeta.localMskWrapped, "AQAAAN...");

// ── migrating an existing plain file ─────────────────────────────────────
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "argon-sync-"));
fs.writeFileSync(path.join(dir, "argon-sync.json"), JSON.stringify({ bookmarks: [] }));
fs.writeFileSync(path.join(dir, "argon-sync-work.json"), JSON.stringify({ bookmarks: [] }));
fs.writeFileSync(path.join(dir, "argon-e2ee-default.enc.json"), "{}");
fs.writeFileSync(path.join(dir, "unrelated.json"), "{}");

const found = policy.findPlainSyncFiles(dir).map(p => path.basename(p)).sort();
assert.deepStrictEqual(found, ["argon-sync-work.json", "argon-sync.json"],
  "only Argon's own plain sync files count, never the encrypted ones or a stranger's file");

// A plain file present with no opt-in is something the user should be asked about.
let plan = policy.planPlainMigration({ folder: dir, settings: { syncFolder: dir } });
assert.strictEqual(plan.action, "offer-encrypt");
assert.strictEqual(plan.files.length, 2);
assert.match(plan.reason, /unencrypted/i);

// With the opt-in, it is their choice and nothing is offered.
plan = policy.planPlainMigration({ folder: dir, settings: { syncFolder: dir, allowUnencryptedSync: true } });
assert.strictEqual(plan.action, "none");

// The old plain file is deleted only after the encrypted one is really there.
assert.strictEqual(policy.canRemovePlain(dir, path.join(dir, "argon-sync.json")), true,
  "an encrypted file exists, so the plain one can go");
const empty = fs.mkdtempSync(path.join(os.tmpdir(), "argon-sync2-"));
fs.writeFileSync(path.join(empty, "argon-sync.json"), "{}");
assert.strictEqual(policy.canRemovePlain(empty, path.join(empty, "argon-sync.json")), false,
  "with no encrypted file, the plain one must be kept: deleting it would lose the data");
fs.rmSync(dir, { recursive: true, force: true });
fs.rmSync(empty, { recursive: true, force: true });

// ── main.js must use the policy, not its own rule ────────────────────────
const main = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");
assert.match(main, /require\("\.\/lib\/sync-policy"\)/, "main must use the shared policy");
assert.match(main, /allowUnencryptedSync:\s*false/, "the opt-in must default to false in DEFAULT_SETTINGS");
const save = main.slice(main.indexOf("function savePersisted"), main.indexOf("function mergeFromSyncFolder"));
assert.match(save, /shouldWritePlain\(/, "savePersisted must ask the policy before writing a plain file");
assert.match(save, /sanitizePlainPayload\(/, "and must sanitise what it writes");
assert.ok(!/customCss: state\.settings\.syncCustomCss \? payload\.customCss : undefined/.test(save),
  "custom CSS must no longer be put into the plain sync file");

// The Settings screen has to explain it, which is part of 'done when'.
const ui = fs.readFileSync(path.join(__dirname, "..", "src", "chrome.js"), "utf8");
assert.match(ui, /\["allowUnencryptedSync", "[^"]+", "[^"]+", "toggle"\]/, "Settings needs the opt-in");
const copy = /"allowUnencryptedSync":\s*"([^"]*)"/.exec(ui);
assert.ok(copy, "the opt-in needs help text");
assert.match(copy[1], /encrypt/i, "the help text must say what it turns off");

// The migration must exist, must ask before acting, and must not delete ahead of encryption.
const mig = main.slice(main.indexOf("async function migratePlainSyncFiles"), main.indexOf("function startSyncWatcher"));
assert.ok(mig.length > 200, "migratePlainSyncFiles must exist");
assert.match(mig, /showMessageBox/, "it must ask the user rather than act on its own");
assert.match(mig, /planPlainMigration\(/);
assert.match(mig, /canRemovePlain\(/, "it must check an encrypted file exists before removing a plain one");
const rmAt = mig.indexOf("rmSync");
const guardAt = mig.indexOf("canRemovePlain");
assert.ok(guardAt > -1 && rmAt > guardAt, "the guard must come before any removal");
assert.match(mig, /runE2EESyncCycle\(/, "it must actually encrypt before removing anything");
assert.match(main, /migratePlainSyncFiles\(\)/, "the migration must be called somewhere");

console.log("SEC-58 sync encryption checks passed");
