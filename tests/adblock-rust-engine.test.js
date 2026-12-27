/**
 * Native ad blocking on Brave's adblock-rust (the adblock-rs bindings).
 *
 * The point of these checks is not that the engine blocks things - Brave tests that. It is that
 * Argon's wiring around it cannot fail open, cannot fail loudly, and cannot silently stop using
 * the engine without someone noticing.
 */
"use strict";
const assert = require("assert");
const path = require("path");
const fs = require("fs");

const ROOT = path.join(__dirname, "..");
const eng = require(path.join(ROOT, "src", "services", "adblock-engine.js"));
const tp = require(path.join(ROOT, "src", "services", "tracking-protection.js"));

let pass = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); pass++; };

// ── the right package ─────────────────────────────────────────────────────
// `adblock-rust` on npm is NOT Brave's - it is an unrelated third-party upload. Brave ships
// `adblock-rs`. Depending on the wrong one would be a supply-chain problem, not a typo.
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
ok(pkg.dependencies["adblock-rs"], "package.json must depend on adblock-rs");
ok(!pkg.dependencies["adblock-rust"] && !pkg.dependencies["adblock-rust-wasm"],
  "adblock-rust / adblock-rust-wasm on npm are not Brave's packages and must never be deps");
const engineSrc = fs.readFileSync(path.join(ROOT, "src", "services", "adblock-engine.js"), "utf8");
ok(/require\("adblock-rs"\)/.test(engineSrc), "the engine must import adblock-rs");

// ── only this module may know the engine exists ───────────────────────────
for (const rel of ["src/main.js", "src/chrome.js", "src/services/tracking-protection.js"]) {
  const body = fs.readFileSync(path.join(ROOT, rel), "utf8");
  ok(!/require\(["']adblock-rs["']\)/.test(body),
    rel + " must not import adblock-rs directly; go through services/adblock-engine.js");
}

// ── it must degrade, never throw ──────────────────────────────────────────
// A browser whose network stack throws on every request is worse than one that blocks less.
const broken = eng.createAdblockEngine({ hosts: ["!!! not a host !!!", "", null] });
ok(broken && typeof broken.check === "function", "a bad rule set must still return an engine object");
assert.doesNotThrow(() => broken.check("not a url", "also not a url", "script"),
  "check() must never throw, whatever it is handed");
pass++;

// ── the result field is should_block, not matched ─────────────────────────
// `matched` reads right and is always undefined, which would allow every ad on the web.
ok(/res\.should_block/.test(engineSrc), "check() must read should_block");
ok(!/res\.matched/.test(engineSrc), "res.matched is always undefined - that would fail open");
// The 4th argument is an HTTP method now; a boolean there warns on every single request.
ok(/toRequestType\(electronResourceType\), ""\)/.test(engineSrc),
  "pass \"\" as the HTTP method, not a debug boolean");

// ── resource types are translated, not passed through ─────────────────────
assert.strictEqual(eng.toRequestType("xhr"), "xmlhttprequest");
assert.strictEqual(eng.toRequestType("subFrame"), "subdocument");
assert.strictEqual(eng.toRequestType("mainFrame"), "document");
assert.strictEqual(eng.toRequestType("nonsense"), "other", "an unknown type must become other");
pass += 4;

// ── hostnames become anchored domain rules ────────────────────────────────
assert.deepStrictEqual(eng.hostsToRules(["doubleclick.net"]), ["||doubleclick.net^"]);
assert.deepStrictEqual(eng.hostsToRules(["bad host", "a/b", ""]), [], "malformed hosts are dropped");
pass += 2;

// ── adopting the engine can only block more, never less ───────────────────
// classifyRequest must fall through to the hostname lists when the engine says "allow", so a
// gap in the filter rules can never un-block something the old matcher caught.
const tpSrc = fs.readFileSync(path.join(ROOT, "src", "services", "tracking-protection.js"), "utf8");
const fn = tpSrc.slice(tpSrc.indexOf("function classifyRequest("));
const body = fn.slice(0, fn.indexOf("\n}"));
ok(/if \(hit && hit\.blocked\)/.test(body), "the engine's verdict is only honoured when it blocks");
// The lists must be consulted BEFORE the engine and keep the last word on what they recognise,
// so every pre-existing verdict and category survives untouched.
const listsAt = body.indexOf("classifyBlockedResource(");
const engineAt = body.indexOf("getNativeEngine()");
ok(listsAt !== -1 && engineAt !== -1 && listsAt < engineAt,
  "the hostname lists must run before the engine, so the engine can only add blocks");
ok(/if \(base && base\.blocked\) return base;/.test(body),
  "a list hit must return untouched, preserving the category the UI reads");

// ── the blocking the old matcher did still happens ────────────────────────
for (const url of [
  "https://doubleclick.net/ad.js",
  "https://ads.googlesyndication.com/x.js",
  "https://scorecardresearch.com/beacon.gif"
]) {
  const cls = tp.classifyRequest(url, [], [], false, "https://news.example", "script");
  ok(cls && cls.blocked, "must still block " + url);
}
// ...and ordinary first-party code is still allowed.
const allowed = tp.classifyRequest("https://cdn.example.com/app.js", [], [], false,
  "https://news.example", "script");
ok(allowed && !allowed.blocked, "ordinary site assets must not be blocked");

// ── report which engine actually ran ──────────────────────────────────────
// If the addon silently stops loading, the suite should say so rather than quietly passing on
// the fallback for ever. This is information, not a failure: CI without a Rust toolchain is a
// legitimate state, and the fallback is the thing being proved to still work.
const live = tp.getNativeEngine();
console.log(live
  ? "  engine: adblock-rust (native addon loaded)"
  : "  engine: built-in hostname lists (native addon not loaded: " + eng.nativeLoadError() + ")");

console.log(`\n${pass} adblock engine checks passed`);
