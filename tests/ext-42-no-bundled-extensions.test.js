/**
 * Argon ships no third-party extensions.
 *
 * Issue #42 built a bundling mechanism: a manifest pinning uBlock Origin, Bitwarden and
 * KeePassXC-Browser by version and SHA-256, a fetch script, and a build gate that refused to
 * ship a download whose hash did not match. The pinning was good work, and this test used to
 * check it.
 *
 * It is gone now, on the owner's instruction, and the reason is worth recording. Blocking is
 * native, so a bundled uBlock Origin would have run a second engine over every request that
 * the built-in one had already filtered. The mechanism shipped nothing in practice either -
 * the fetch was opt-in and the folder held only its manifest - so what remained was a loaded
 * gun pointing at a problem that no longer existed.
 *
 * The invariant this file now guards is stronger than the one it replaced: not "a bundled
 * binary must be pinned" but "there are no bundled binaries". Nothing third-party is inside
 * the installer and nothing is fetched on anyone's behalf. If bundling ever comes back,
 * several of these assertions fail at once and whoever brings it back has to argue for it -
 * and re-add hash pinning, since the machinery that did it is no longer here.
 */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));

// 1-3. The mechanism and its artefacts are gone.
for (const gone of ["bundled-extensions", "scripts/fetch-bundled-extensions.js",
  "scripts/bundle-manifest.js", "scripts/check-bundles.cjs"]) {
  assert.ok(!fs.existsSync(path.join(root, gone)),
    gone + " is back; bundling a third-party extension needs hash pinning and a reason");
}

// 4. Nothing in the installer's file list ships one.
const globs = (pkg.build && pkg.build.files) || [];
for (const g of globs) {
  assert.ok(!/bundled-extensions/.test(g),
    "the installer would ship bundled extensions again: " + g);
}

// 5-6. No npm script fetches or verifies them.
for (const [name, cmd] of Object.entries(pkg.scripts || {})) {
  assert.ok(!/fetch-bundled|check-bundles|bundle-manifest/.test(cmd),
    "npm script " + name + " still drives the bundling mechanism");
}

// 7. Nothing is installed on the user's behalf at runtime either, which is the same
// promise from the other direction.
const extMgr = require(path.join(root, "src", "services", "extensions-manager.js"));
assert.strictEqual(extMgr.PREINSTALLED_EXTENSIONS.length, 0,
  "nothing may be auto-installed; the user chooses their own extensions");
assert.ok(Object.isFrozen(extMgr.PREINSTALLED_EXTENSIONS),
  "the empty list must be frozen so it cannot be filled in at runtime");

// 8. The main process no longer looks for a bundled copy on disk.
const main = fs.readFileSync(path.join(root, "src", "main.js"), "utf8");
assert.ok(!/resolveBundledExtDir|bundled-extensions/.test(main),
  "main.js still resolves bundled extension directories");

// 9. Installing by hand must still work, or this became a removal of the feature rather
// than of the bundle.
assert.ok(/stageCrxFile|installExtensionFromStore|openChromeWebStore|installChromeStoreExtension/.test(main),
  "a user-initiated install path must remain");

// 10. The notices file must not claim to bundle what is no longer bundled.
const notices = fs.readFileSync(path.join(root, "THIRD_PARTY_NOTICES.md"), "utf8");
assert.ok(!/bundled-extensions\/manifest\.json/.test(notices),
  "THIRD_PARTY_NOTICES.md still describes the bundling mechanism");

console.log("EXT-42: no bundled extensions, nothing auto-installed, manual install intact");
