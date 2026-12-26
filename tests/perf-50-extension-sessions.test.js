"use strict";
// Issue #50 R5: built-in extensions were loaded into the shared session and into every isolated
// space's session, whether or not that space had a single tab open. Each load is a background
// context, so an unused workspace was paying for extensions nobody was using.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const es = require("../src/lib/extension-sessions");

const spaces = [
  { id: "work", isolated: true },
  { id: "bank", isolated: true },
  { id: "empty", isolated: true },
  { id: "normal", isolated: false }
];
const tabs = [
  { id: 1, spaceId: "work", url: "https://example.com" },
  { id: 2, spaceId: "normal", url: "https://example.org" },
  { id: 3, spaceId: "bank", url: "argon://newtab" }
];

// Only isolated spaces with a real tab need their own copy.
assert.deepStrictEqual(es.spacesNeedingExtensions({ spaces, tabs }).map(s => s.id), ["work", "bank"],
  "an isolated space with no tab must not get extensions loaded into it");
assert.deepStrictEqual(es.spacesNeedingExtensions({ spaces, tabs: [] }), [],
  "with no tabs open, no isolated session needs anything");
// A non-isolated space shares the main session, so it must never appear.
assert.ok(!es.spacesNeedingExtensions({ spaces, tabs }).some(s => s.id === "normal"));
// Missing or odd input must not throw during startup.
for (const bad of [{}, { spaces: null, tabs: null }, undefined]) {
  assert.deepStrictEqual(es.spacesNeedingExtensions(bad), [], "bad input: " + JSON.stringify(bad));
}
// A tab pointing at a space that no longer exists must not invent one.
assert.deepStrictEqual(es.spacesNeedingExtensions({ spaces, tabs: [{ id: 9, spaceId: "gone" }] }), []);

// Partition names must match what main.js uses, or extensions would land in a session nobody reads.
assert.strictEqual(es.partitionForSpace("default", { id: "work", isolated: true }),
  "persist:argon-p-default-space-work");
assert.strictEqual(es.partitionForSpace("default", { id: "normal", isolated: false }),
  "persist:argon-p-default-shared");
assert.strictEqual(es.partitionForSpace("default", null), "persist:argon-p-default-shared");

async function main() {
  // ── the first tab in an isolated space must trigger the load ─────────────
  let loadedInto = [];
  const loader = es.createLazyLoader({
    loadInto: part => { loadedInto.push(part); return Promise.resolve(); },
    profileId: "default"
  });
  await loader.ensureSpaceLoaded({ id: "work", isolated: true });
  assert.deepStrictEqual(loadedInto, ["persist:argon-p-default-space-work"]);
  // Opening a second tab in the same space must not load it again.
  await loader.ensureSpaceLoaded({ id: "work", isolated: true });
  assert.strictEqual(loadedInto.length, 1, "a space must only be loaded once");
  // A non-isolated space shares the main session and needs no load of its own.
  await loader.ensureSpaceLoaded({ id: "normal", isolated: false });
  assert.strictEqual(loadedInto.length, 1);
  // Forgetting a space (deleted, or its last tab closed and the session torn down) lets it reload.
  loader.forgetSpace("work");
  await loader.ensureSpaceLoaded({ id: "work", isolated: true });
  assert.strictEqual(loadedInto.length, 2);
  // A failing load must not be remembered as done, or the space would silently stay unprotected.
  const failing = es.createLazyLoader({ loadInto: () => Promise.reject(new Error("no disk")), profileId: "default" });
  await assert.rejects(() => failing.ensureSpaceLoaded({ id: "work", isolated: true }));
  assert.strictEqual(failing.isLoaded("work"), false, "a failed load must be retried next time");

  // ── main.js must use it ──────────────────────────────────────────────────
  const main = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");
  assert.match(main, /require\("\.\/lib\/extension-sessions"\)/);
  const fanout = main.slice(main.indexOf("function isolatedExtensionSessions"), main.indexOf("function isolatedExtensionSessions") + 800);
  assert.match(fanout, /spacesNeedingExtensions\(/,
    "the fan-out must skip isolated spaces with no tab open");

  // Password managers rely on MV3 event pages, which sleep when idle. Nothing may force them awake.
  for (const bad of [/persistent:\s*true/, /setBackgroundThrottling\(false\)[^\n]*extension/i]) {
    assert.ok(!bad.test(main), "nothing may keep an extension background context permanently awake");
  }

  console.log("PERF-50 extension session checks passed");
}

main().catch(err => { console.error(err); process.exit(1); });
