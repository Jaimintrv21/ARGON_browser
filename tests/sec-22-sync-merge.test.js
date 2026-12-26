"use strict";
// SEC-22: runs the real mergeFromSyncFolder from main.js against hostile files on disk.
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const syncSchema = require("../src/lib/sync-schema");

const main = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");
const block = main.slice(main.indexOf("function mergeFromSyncFolder("), main.indexOf("function startSyncWatcher("));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "argon-sec22-"));
const file = path.join(dir, "argon-sync.json");

function merge(content) {
  fs.writeFileSync(file, typeof content === "string" ? content : JSON.stringify(content));
  const state = { settings: { syncFolder: dir }, bookmarks: [], spaces: [], pinFolders: [], tabGroups: [], keepAwakeDomains: [], customBlockedDomains: [] };
  const toasts = [];
  const run = new Function("fs", "path", "state", "syncFileNameForProfile", "currentProfileId", "savePersisted", "broadcastState", "toast",
    "readSyncFile", block + "return mergeFromSyncFolder;")(
    fs, path, state, () => "argon-sync.json", "default", () => {}, () => {}, m => toasts.push(m), syncSchema.readSyncFile);
  const ok = run(true);
  return { ok, state, toasts };
}

const bookmark = { url: "https://example.com/", title: "Example", addedAt: 1 };
const good = {
  bookmarks: [bookmark],
  spaces: [{ id: "s123", name: "Work", color: "#e4e4e7", emoji: "💼", isolated: true }],
  pinFolders: [{ id: "pf_1", spaceId: "s123", name: "Feeds", collapsed: false, feedUrl: "https://example.com/feed", feedItems: [{ title: "A", url: "https://example.com/a" }] }],
  tabGroups: [{ id: "tg_1", spaceId: "s123", name: "Read", color: "#a1a1aa", collapsed: true }],
  keepAwakeDomains: ["example.com"],
  customBlockedDomains: ["ads.example.com"],
  settings: { syncFolder: "C:\\elsewhere" }
};

const accepted = merge(good);
assert.strictEqual(accepted.ok, true);
for (const key of ["bookmarks", "spaces", "pinFolders", "tabGroups", "keepAwakeDomains", "customBlockedDomains"]) {
  assert.deepStrictEqual(accepted.state[key], good[key], key);
}
assert.strictEqual(accepted.state.settings.syncFolder, dir);

const rejects = (name, content) => {
  const r = merge(content);
  assert.strictEqual(r.ok, false, name);
  for (const key of ["bookmarks", "spaces", "pinFolders", "tabGroups", "keepAwakeDomains", "customBlockedDomains"]) {
    assert.deepStrictEqual(r.state[key], [], name + " changed " + key);
  }
  assert.strictEqual(r.toasts.length, 1, name + " was silent");
};
// A single bad field rejects the whole file, including its good parts.
rejects("javascript bookmark", { ...good, bookmarks: [bookmark, { url: "javascript:alert(1)", title: "x" }] });
rejects("file bookmark", { ...good, bookmarks: [{ url: "file:///c:/x", title: "x" }] });
rejects("100k bookmarks", { bookmarks: Array.from({ length: 100000 }, (_, i) => ({ url: "https://e.example/" + i })) });
rejects("bookmarks not a list", { ...good, bookmarks: {} });
rejects("number as title", { bookmarks: [{ url: "https://e.example/", title: 7 }] });
rejects("markup in space id", { ...good, spaces: [{ id: '"><img>', name: "x" }] });
rejects("css in color", { ...good, spaces: [{ id: "s1", name: "x", color: "red;} body{" }] });
rejects("bad feed url", { ...good, pinFolders: [{ id: "pf_2", name: "x", feedUrl: "file:///c:/x" }] });
rejects("domain with path", { ...good, customBlockedDomains: ["example.com/x y"] });
rejects("null entry", { ...good, tabGroups: [null] });
rejects("top-level array", []);
rejects("not json", "{");
rejects("50 MB file", '{"bookmarks":[],"pad":"' + "a".repeat(50 * 1024 * 1024) + '"}');

// What we write ourselves must pass what we read: unsyncable entries stay local.
const mine = syncSchema.toSyncable({ ...good, bookmarks: [bookmark, { url: "file:///c:/x.pdf", title: "local" }, { url: "https://e.example/", title: "t".repeat(5000) }] });
assert.strictEqual(mine.bookmarks.length, 2);
assert.strictEqual(merge(mine).ok, true);
fs.rmSync(dir, { recursive: true, force: true });
console.log("SEC-22 sync file validation checks passed");
