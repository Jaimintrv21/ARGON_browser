"use strict";
// Issue #55 (T-05): the onboarding stage is the first thing a new user sees, before they have
// agreed to anything. It must not reach the network: no remote font, image, script or call.
// Nothing here trusts a comment saying so; it reads what the page actually references.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const SRC = path.join(__dirname, "..", "src");
const read = p => fs.readFileSync(path.join(SRC, p), "utf8");

const html = read("chrome.html");
const sheets = ["chrome.css", "design-system/tokens.css", "design-system/components.css"];

// xmlns is a namespace name, never fetched, so it is the one allowed https string.
const stripNamespaces = s => s.replace(/xmlns(:\w+)?="[^"]*"/g, "");

// ── every resource the page pulls in must be local ───────────────────────
const refs = [...stripNamespaces(html).matchAll(/\b(?:src|href)="([^"]*)"/g)].map(m => m[1]);
assert.ok(refs.length >= 8, "expected the page to reference its scripts and styles, found " + refs.length);
for (const ref of refs) {
  assert.ok(!/^(https?:)?\/\//i.test(ref), "remote resource in chrome.html: " + ref);
  assert.ok(!/^(data:text\/html|javascript:)/i.test(ref), "unsafe resource in chrome.html: " + ref);
}

// ── no remote url() in any stylesheet the stage uses, fonts included ─────
for (const sheet of sheets) {
  const css = read(sheet);
  for (const m of css.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) {
    const target = m[1].trim();
    if (/^data:/i.test(target)) continue;
    assert.ok(!/^(https?:)?\/\//i.test(target), "remote url() in " + sheet + ": " + target);
  }
  for (const m of css.matchAll(/@import[^;]+;/g)) {
    assert.ok(!/https?:/i.test(m[0]), "remote @import in " + sheet + ": " + m[0]);
  }
}

// Self-hosted fonts must really be in the repo, or the page would fall back to a CDN build.
const fontFiles = [...read("chrome.css").matchAll(/src:\s*url\("([^"]+\.woff2)"\)/g)].map(m => m[1]);
assert.ok(fontFiles.length >= 1, "expected self-hosted fonts");
for (const rel of fontFiles) {
  assert.ok(fs.existsSync(path.join(SRC, rel)), "font is referenced but not shipped: " + rel);
}

// ── the onboarding code itself must make no call ─────────────────────────
const js = read("chrome.js");
// The brand mark is an inline SVG, whose xmlns is a namespace name and never fetched.
const ob = stripNamespaces(js.slice(js.indexOf("let obBusy ="), js.indexOf("/* Drawer Panel */")));
assert.ok(ob.length > 500, "could not find the onboarding section");
for (const [label, re] of [
  ["fetch(", /\bfetch\s*\(/],
  ["XMLHttpRequest", /XMLHttpRequest/],
  ["WebSocket", /\bnew\s+WebSocket\b/],
  ["EventSource", /\bnew\s+EventSource\b/],
  ["sendBeacon", /sendBeacon/],
  ["an absolute url", /["'`]https?:\/\//]
]) {
  assert.ok(!re.test(ob), "the onboarding section must not use " + label);
}

// The stage's own background must be a token, not a remote image.
const stage = read("chrome.css").slice(read("chrome.css").indexOf(".onboard-stage {"));
assert.match(stage.slice(0, 400), /background:\s*var\(--onboard-stage-bg\)/, "the stage background must be a local token");

// ── and it has to be checked in the real app, in CI ──────────────────────
const harness = fs.readFileSync(path.join(__dirname, "integration", "launch.js"), "utf8");
assert.match(harness, /onboarding.*network|network.*onboarding/is,
  "the integration harness must also check the stage makes no request (issue #55 asks for CI)");

console.log("SEC-55 onboarding local-only checks passed");
