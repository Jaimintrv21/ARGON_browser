"use strict";
// Issue #43: Google sign-in on a country domain must not be treated as cross-site, the
// real video stream must never be blocked, and YouTube needs scriptlets, not host rules.
const assert = require("node:assert");
const tp = require("../src/services/tracking-protection");
const { AD_URL_PATTERNS } = require("../src/services/blocklists");
const yt = require("../src/services/youtube-scriptlets");

// ── (e) country domains are the same vendor, so sign-in keeps its cookies ─
const signIn = "https://accounts.google.co.in/signin/v2/identifier";
for (const [req, ref] of [
  ["https://accounts.google.com/o/oauth2/auth", "https://www.google.com/"],
  ["https://accounts.google.co.in/ServiceLogin", signIn],
  ["https://www.google.co.in/", signIn],
  ["https://ssl.gstatic.com/accounts/ui/logo.png", signIn],
  ["https://accounts.google.com/CheckCookie", signIn],
  ["https://www.google.de/search", "https://accounts.google.co.uk/"],
  ["https://www.google.com.au/", "https://accounts.google.com.br/"],
  ["https://youtube.com/watch", "https://www.google.co.in/"]
]) {
  assert.strictEqual(tp.isSameVendorEcosystem(req, ref), true, `${req} <- ${ref} must be one vendor`);
}

// It must not become a hole: a lookalike host is not Google, and ad hosts stay excluded.
for (const [req, ref] of [
  ["https://notgoogle.com/x", signIn],
  ["https://google.com.evil.example/x", signIn],
  ["https://google.co.in.evil.example/x", signIn],
  ["https://example.com/x", signIn],
  ["https://doubleclick.net/x", signIn],
  ["https://pagead2.googlesyndication.com/x", signIn],
  ["https://adservice.google.co.in/x", signIn],
  ["https://google-analytics.com/collect", signIn]
]) {
  assert.strictEqual(tp.isSameVendorEcosystem(req, ref), false, `${req} <- ${ref} must not be one vendor`);
}

// ── (d) the real video is never an ad pattern ────────────────────────────
const real = "https://rr3---sn-abc.googlevideo.com/videoplayback?expire=1&id=2&itag=140&mime=audio%2Fmp4";
assert.ok(!AD_URL_PATTERNS.some(re => re.test(real)), "the real video stream must never match an ad pattern");
const adTier = "https://rr3---sn-abc.googlevideo.com/videoplayback?expire=1&ctier=L&id=2";
assert.ok(AD_URL_PATTERNS.some(re => re.test(adTier)), "the ad-tier stream should still match");

// ── (c) scriptlets, scoped to YouTube and its player payloads ────────────
for (const host of ["youtube.com", "www.youtube.com", "music.youtube.com", "m.youtube.com", "youtube-nocookie.com", "www.youtube-nocookie.com"]) {
  assert.strictEqual(yt.needsScriptlets(host), true, host + " must get scriptlets");
}
for (const host of ["", "example.com", "notyoutube.com", "youtube.com.evil.example", "google.com", "youtubeeducation.com"]) {
  assert.strictEqual(yt.needsScriptlets(host), false, host + " must not");
}

// The player response is pruned, the video itself is left alone.
assert.deepStrictEqual(yt.PRUNE_PATHS.slice().sort(), ["adPlacements", "adSlots", "playerAds"].sort());
for (const url of ["https://www.youtube.com/youtubei/v1/player?key=x", "https://www.youtube.com/youtubei/v1/next?key=x"]) {
  assert.strictEqual(yt.isPlayerEndpoint(url), true, url);
}
for (const url of ["https://www.youtube.com/youtubei/v1/search", real, "https://www.youtube.com/watch?v=1"]) {
  assert.strictEqual(yt.isPlayerEndpoint(url), false, url);
}

// Pruning removes only the ad fields, and leaves the stream data untouched.
const payload = {
  adPlacements: [{ a: 1 }], playerAds: [{ b: 2 }], adSlots: [{ c: 3 }],
  streamingData: { formats: [{ itag: 140 }] },
  playabilityStatus: { status: "OK" }
};
const pruned = yt.prunePlayerResponse(payload);
assert.deepStrictEqual(Object.keys(pruned).sort(), ["playabilityStatus", "streamingData"]);
assert.deepStrictEqual(pruned.streamingData, { formats: [{ itag: 140 }] }, "the video must survive pruning");
assert.deepStrictEqual(payload.adPlacements, [{ a: 1 }], "the input must not be mutated");
assert.deepStrictEqual(yt.prunePlayerResponse(null), null);
assert.deepStrictEqual(yt.prunePlayerResponse({ streamingData: 1 }), { streamingData: 1 });

// Nested player responses, as the /next endpoint returns them.
const nested = yt.prunePlayerResponse({ playerResponse: { adPlacements: [1], streamingData: 2 }, other: 3 });
assert.deepStrictEqual(nested, { playerResponse: { streamingData: 2 }, other: 3 }, "nested player responses are pruned too");

// The scriptlet source must be inert text here, and must not phone anywhere.
const src = yt.scriptletSource();
assert.strictEqual(typeof src, "string");
assert.ok(src.length > 0);
assert.ok(!/https?:\/\//.test(src), "a scriptlet must not reach the network");

console.log("ADS-43 YouTube and vendor checks passed");
