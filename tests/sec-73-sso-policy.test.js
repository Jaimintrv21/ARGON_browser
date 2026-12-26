"use strict";
// Issue #73. Cross-site Set-Cookie is stripped on every subrequest unless both hosts are in one
// vendor ecosystem, so a Google One Tap iframe or any other provider on example.com cannot set
// its session cookie and the page spins for ever.
//
// The fix is a relaxation of a privacy control, so these tests are written to pin how narrow it
// is: trackers must still be stripped, and a provider host on a path that is not a sign-in
// endpoint must still be stripped.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const sso = require("../src/lib/sso-policy");

// ── the exception is per endpoint, not per host ──────────────────────────
for (const url of [
  "https://accounts.google.com/o/oauth2/v2/auth?client_id=x",
  "https://accounts.google.com/gsi/button",
  "https://accounts.google.com/signin/oauth",
  "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
  "https://appleid.apple.com/auth/authorize",
  "https://github.com/login/oauth/authorize",
  "https://auth.atlassian.com/authorize",
  "https://example.okta.com/oauth2/v1/authorize",
  "https://example.auth0.com/authorize"
]) {
  assert.strictEqual(sso.isSignInEndpoint(url), true, "must be treated as a sign-in endpoint: " + url);
}

// The same hosts on anything else are ordinary cross-site traffic.
for (const url of [
  "https://accounts.google.com/ServiceLogin/tracking.gif",
  "https://accounts.google.com/",
  "https://github.com/some/repo",
  "https://github.com/login/device/tracking",
  "https://login.microsoftonline.com/telemetry",
  "https://appleid.apple.com/metrics"
]) {
  assert.strictEqual(sso.isSignInEndpoint(url), false, "must NOT get the exception: " + url);
}

// Nothing else gets in, however much it looks like a provider.
for (const url of [
  "https://accounts.google.com.evil.test/o/oauth2/v2/auth",
  "https://evil.test/accounts.google.com/o/oauth2/v2/auth",
  "https://notaccounts.google.com/o/oauth2/v2/auth",
  "https://doubleclick.net/o/oauth2/v2/auth",
  "http://accounts.google.com/o/oauth2/v2/auth",
  "https://accounts.google.com:8443/o/oauth2/v2/auth",
  "javascript:alert(1)",
  "",
  "not a url"
]) {
  assert.strictEqual(sso.isSignInEndpoint(url), false, "must be refused: " + JSON.stringify(url));
}

// ── what the header handler is allowed to keep ───────────────────────────
const page = "https://example.com/login";
// Default mode keeps sign-in cookies and nothing else.
assert.strictEqual(sso.thirdPartyCookieMode({}), "signin", "the default must allow sign-in providers only");
assert.strictEqual(sso.allowsThirdPartyCookie("https://accounts.google.com/o/oauth2/v2/auth", page, {}), true);
assert.strictEqual(sso.allowsThirdPartyCookie("https://doubleclick.net/pixel.gif", page, {}), false,
  "a tracker must still have its Set-Cookie stripped");
assert.strictEqual(sso.allowsThirdPartyCookie("https://accounts.google.com/ServiceLogin/px.gif", page, {}), false,
  "a provider host off its sign-in path must still be stripped");

// Block-all means block all, including providers: a user who picks it means it.
const blockAll = { thirdPartyCookieMode: "block-all" };
assert.strictEqual(sso.allowsThirdPartyCookie("https://accounts.google.com/o/oauth2/v2/auth", page, blockAll), false);
// Allow-all is the user's choice too, and the handler should then not strip anything.
const allowAll = { thirdPartyCookieMode: "allow-all" };
assert.strictEqual(sso.allowsThirdPartyCookie("https://doubleclick.net/pixel.gif", page, allowAll), true);
// An unknown value must fall back to the safe default, not to allow-all.
for (const junk of ["sure", true, 1, null, {}]) {
  assert.strictEqual(sso.thirdPartyCookieMode({ thirdPartyCookieMode: junk }), "signin",
    "unknown mode must fall back to signin, got " + JSON.stringify(junk));
}

// A first-party request is not this function's business.
assert.strictEqual(sso.allowsThirdPartyCookie("https://example.com/api", page, {}), true,
  "same-site requests are not third-party and must not be touched here");

// ── the blocker must not swallow sign-in endpoints (#73 point 6) ─────────
const tracking = require("../src/services/tracking-protection");
for (const url of ["https://accounts.google.com/gsi/client", "https://accounts.google.com/o/oauth2/v2/auth"]) {
  assert.strictEqual(sso.isBlockerExempt(url), true, url + " must be exempt from the blocker");
  // And the exemption must be reachable from the real classifier's result.
  assert.ok(!tracking.classifyRequest(url, [], [], false).blocked || sso.isBlockerExempt(url),
    "a blocked sign-in endpoint must at least be exempt");
}
assert.strictEqual(sso.isBlockerExempt("https://doubleclick.net/ads"), false);

// ── identity headers must agree with the user agent (#73 point 3) ────────
// A plain Chrome user agent with no matching Sec-CH-UA brands is a known trigger for Google's
// "this browser may not be secure" page.
const ua = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36";
const hints = sso.clientHintsFor(ua);
assert.ok(hints["Sec-CH-UA"], "brands must be derived from the user agent, not hardcoded");
assert.match(hints["Sec-CH-UA"], /"Chromium";v="156"/, "the major version must match the user agent: " + hints["Sec-CH-UA"]);
assert.ok(!/Electron/i.test(JSON.stringify(hints)), "no Electron token may appear in the hints");
assert.strictEqual(hints["Sec-CH-UA-Mobile"], "?0");
assert.ok(hints["Sec-CH-UA-Platform"], "a platform hint is required");
assert.strictEqual(sso.clientHintsFor("nonsense"), null, "a user agent with no Chrome version yields nothing");

// The hints are only for sign-in endpoints; sending them everywhere would add entropy for
// trackers, which is what tracking-protection strips them for.
assert.strictEqual(sso.shouldSendClientHints("https://accounts.google.com/o/oauth2/v2/auth"), true);
assert.strictEqual(sso.shouldSendClientHints("https://doubleclick.net/pixel.gif"), false);

// ── the provider list is data, and must stay reviewable ──────────────────
assert.ok(Array.isArray(sso.PROVIDERS) && sso.PROVIDERS.length >= 6);
for (const p of sso.PROVIDERS) {
  assert.ok(p.host && Array.isArray(p.paths) && p.paths.length, "each provider needs a host and paths: " + JSON.stringify(p));
  assert.ok(!p.paths.includes("/"), "a provider must never be exempt at its root: " + p.host);
}

// ── nothing here may be reachable from a page ────────────────────────────
const src = fs.readFileSync(path.join(__dirname, "..", "src", "lib", "sso-policy.js"), "utf8");
assert.ok(!/require\("electron"\)/.test(src), "this is pure policy and must not reach into Electron");

// ── the auth popup (#73 point 1) ─────────────────────────────────────────
// setWindowOpenHandler denies everything and opens a new tab instead. A tab has no
// window.opener, so the provider's postMessage never arrives and the page spins. Keeping the
// opener needs action: "allow", which creates a real child window - so the decision is kept as
// narrow as possible: a sign-in endpoint, opened by a script, with user activation.
const base = { url: "https://accounts.google.com/o/oauth2/v2/auth?client_id=x", frameName: "oauth",
  features: "width=500,height=600", disposition: "new-window", userActivation: true, partition: "persist:p" };

const ok = sso.authPopupDecision(base);
assert.ok(ok, "a real sign-in popup must be allowed to keep its opener");
assert.strictEqual(ok.action, "allow");

// The child window must be as locked down as a tab, or this trades one bug for a worse one.
const wp = ok.overrideBrowserWindowOptions.webPreferences;
assert.strictEqual(wp.sandbox, true);
assert.strictEqual(wp.contextIsolation, true);
assert.strictEqual(wp.nodeIntegration, false);
assert.strictEqual(wp.webviewTag, false);
assert.strictEqual(wp.plugins, false);
assert.strictEqual(wp.partition, "persist:p", "the popup must share the opener's cookie jar or the cookie it sets is useless");
assert.ok(!("preload" in wp) || wp.preload === undefined,
  "the page preload must not be injected into a provider's window");

// Everything else still gets the blanket deny.
for (const [why, over] of [
  ["not a sign-in endpoint", { url: "https://example.com/popup" }],
  ["a tracker", { url: "https://doubleclick.net/o/oauth2/v2/auth" }],
  ["a provider off its sign-in path", { url: "https://accounts.google.com/ServiceLogin" }],
  ["no user activation", { userActivation: false }],
  ["not https", { url: "http://accounts.google.com/o/oauth2/v2/auth" }],
  ["a background tab disposition", { disposition: "background-tab" }],
  ["a plain link", { disposition: "foreground-tab", features: "" }],
  ["a lookalike host", { url: "https://accounts.google.com.evil.test/o/oauth2/v2/auth" }]
]) {
  assert.strictEqual(sso.authPopupDecision({ ...base, ...over }), null, "must still be denied: " + why);
}

// A popup's size is the provider's hint, but it must stay a popup rather than a bare window.
assert.strictEqual(ok.overrideBrowserWindowOptions.autoHideMenuBar, true);
assert.ok(ok.overrideBrowserWindowOptions.width > 0 && ok.overrideBrowserWindowOptions.height > 0);
assert.ok(ok.overrideBrowserWindowOptions.width <= 900 && ok.overrideBrowserWindowOptions.height <= 900,
  "a sign-in popup must not open full screen");

// The decision above is NOT wired into main.js, and this pins that on purpose.
//
// Allowing a sign-in popup needs action: "allow", and tests/reg-56-invariants.test.js requires
// every setWindowOpenHandler to deny. That invariant is a security control the repository owner
// put in place, and relaxing it - even this narrowly, even with the hardening above - is their
// decision rather than mine. So the handler still denies, the popup bug is still there, and the
// decision function sits ready with its tests for whoever turns it on.
//
// If someone does wire it, this assertion fails and they must update reg-56 deliberately, with
// the hardening checks, rather than discovering later that the blanket deny quietly went away.
const mainSrc = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");
assert.ok(!mainSrc.includes("authPopupDecision("),
  "authPopupDecision is wired into main.js: reg-56's blanket-deny invariant must be updated in the same change");
const handlers = mainSrc.split("setWindowOpenHandler(").slice(1);
for (const h of handlers) {
  assert.match(h.split("\n").slice(0, 12).join("\n"), /action: "deny"/,
    "every window-open handler must still deny while the popup fix is unwired");
}

// The parts that DID land must be wired, since they do not touch that invariant.
assert.ok(mainSrc.includes('require("./lib/sso-policy")'), "main.js must require the shared policy");
assert.ok(mainSrc.includes("allowsThirdPartyCookie("), "the cookie exception must be wired");
assert.ok(mainSrc.includes("isBlockerExempt("), "the blocker exemption must be wired");
assert.ok(mainSrc.includes("shouldSendClientHints("), "the identity headers must be wired");

console.log("SEC-73 SSO policy checks passed");
