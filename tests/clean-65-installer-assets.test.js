"use strict";
// Issue #65 (CLEAN-04): the installer packed assets/**/*, so documentation art and a brand kit
// the app never loads were shipped to every user. This lists the file set the installer would
// actually contain and fails on anything that is not on the allow-list, so a convenient
// "assets/**/*" cannot creep back in.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const globs = (pkg.build && pkg.build.files) || [];

// A broad glob over assets is the bug this issue is about.
for (const g of globs) {
  assert.ok(!/^assets\/\*\*/.test(g),
    "package.json build.files must not pack all of assets/, it packed docs art to every user: " + g);
}

function walk(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, acc); else acc.push(path.relative(root, p).replace(/\\/g, "/"));
  }
  return acc;
}

// What the globs actually select out of assets/.
const assetFiles = walk(path.join(root, "assets"));
const toRe = g => new RegExp("^" + g.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*\*\/\*/g, ".*").replace(/\*\*/g, ".*").replace(/\*/g, "[^/]*") + "$");
const assetGlobs = globs.filter(g => g.startsWith("assets")).map(toRe);
const packed = assetFiles.filter(f => assetGlobs.some(re => re.test(f)));

// Exactly what the app loads: the window and installer icons, the favicon the chrome uses, and
// the icon fonts. Anything else in this list is shipped to users for no reason.
const ALLOWED = [
  "assets/icon.ico",
  "assets/icon.png",
  "assets/icon-1024.png",
  "assets/favicon.ico",
  "assets/argon-favicon.svg"
];
// assets/filters/*.txt are the ad-blocking rule lists. They are admitted here only because
// the app genuinely reads them at runtime; the check below fails if that loader ever goes
// away, so this stays an allow-list of loaded files rather than a hole in one.
const filterLoader = fs.readFileSync(path.join(root, "src", "services", "adblock-engine.js"), "utf8");
assert.ok(/assets["\s,]+.{0,4}filters/.test(filterLoader),
  "assets/filters is allow-listed because adblock-engine.js reads it; it no longer does");
const loaded = (f) => ALLOWED.includes(f) || f.startsWith("assets/fonts/") || /^assets\/filters\/[\w.-]+\.txt$/.test(f);
const extra = packed.filter(f => !loaded(f));
assert.deepStrictEqual(extra, [], "the installer would ship files the app never loads: " + extra.join(", "));

// Nothing documentation-only may sit in assets/ at all, or the next broad glob ships it again.
const docsOnly = assetFiles.filter(f => /^assets\/(brand|readme)\//.test(f) ||
  /^assets\/(banner|divider|ram|argon|argon-light|argon-mono|argon-horizontal-[a-z]+)\.svg$/.test(f));
assert.deepStrictEqual(docsOnly, [],
  "documentation art must live under docs/, not assets/: " + docsOnly.join(", "));

// Every file left in assets/ must be one the app loads, so the folder itself is the allow-list.
const stray = assetFiles.filter(f => !loaded(f));
assert.deepStrictEqual(stray, [], "assets/ must hold only what the app loads, found: " + stray.join(", "));

// The icon fonts dominate the install, so the figure is recorded rather than guessed at.
const fontBytes = assetFiles.filter(f => f.startsWith("assets/fonts/"))
  .reduce((n, f) => n + fs.statSync(path.join(root, f)).size, 0);
const fontMB = fontBytes / 1048576;
assert.ok(fontMB > 1, "expected the icon fonts to still be here");
assert.ok(fontMB < 14, "the icon fonts grew past 14 MB (" + fontMB.toFixed(2) + " MB); they are the install's biggest asset cost");

// A font file ships if and only if a @font-face loads it. All three styles are here because the
// Icon style setting offers all three and the app must work offline (#55), so a style cannot be
// dropped from the install without dropping it from the setting too.
const css = fs.readFileSync(path.join(root, "src", "chrome.css"), "utf8");
const referenced = new Set([...css.matchAll(/url\(["']?([^"')]+\.woff2)["']?\)/g)]
  .map(m => path.posix.normalize(path.posix.join("src", m[1]))));
const onDisk = assetFiles.filter(f => f.endsWith(".woff2"));
for (const file of onDisk) {
  assert.ok(referenced.has(file), file + " ships but no @font-face loads it");
}
for (const ref of referenced) {
  assert.ok(fs.existsSync(path.join(root, ref)), "chrome.css loads a font that is not here: " + ref);
}
assert.strictEqual(onDisk.length, 3, "expected the three Material Symbols styles, found " + onDisk.length);

// README images must still resolve after the move.
const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
for (const m of readme.matchAll(/<img[^>]+src="([^"]+)"|\]\((\.\/)?(assets|docs)\/([^)]+)\)/g)) {
  const src = m[1] || ((m[3] || "") + "/" + (m[4] || ""));
  if (!src || /^https?:/i.test(src)) continue;
  assert.ok(fs.existsSync(path.join(root, src.replace(/^\.\//, ""))), "broken README path: " + src);
}

console.log("CLEAN-65 installer asset checks passed");
