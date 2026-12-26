"use strict";
// Issue #44: sign in once and stay signed in, without Argon ever handling a password.
const assert = require("node:assert");
const crypto = require("node:crypto");
const ga = require("../src/services/google-account");

// ── PKCE, so no client secret is needed for a desktop app ─────────────────
const pkce = ga.createPkce();
assert.strictEqual(pkce.method, "S256");
assert.ok(pkce.verifier.length >= 43 && pkce.verifier.length <= 128, "verifier length " + pkce.verifier.length);
assert.match(pkce.verifier, /^[A-Za-z0-9\-._~]+$/, "the verifier must be url-safe with no padding");
assert.strictEqual(pkce.challenge, crypto.createHash("sha256").update(pkce.verifier).digest("base64url"));
assert.match(pkce.challenge, /^[A-Za-z0-9\-_]+$/);
assert.notStrictEqual(ga.createPkce().verifier, pkce.verifier, "every run must be different");

// Only the scopes the issue allows, and a loopback redirect.
const url = new URL(ga.buildAuthUrl({ clientId: "abc.apps.googleusercontent.com", redirectUri: "http://127.0.0.1:51789/cb", pkce }));
assert.strictEqual(url.origin + url.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
assert.strictEqual(url.searchParams.get("scope"), "openid email profile");
assert.strictEqual(url.searchParams.get("code_challenge_method"), "S256");
assert.strictEqual(url.searchParams.get("code_challenge"), pkce.challenge);
assert.strictEqual(url.searchParams.get("response_type"), "code");
assert.match(url.searchParams.get("redirect_uri"), /^http:\/\/127\.0\.0\.1:\d+\//, "the redirect must be loopback");
assert.ok(url.searchParams.get("state"), "a state value is required");
assert.strictEqual(url.searchParams.has("client_secret"), false, "a desktop client must never send a secret");
assert.throws(() => ga.buildAuthUrl({ clientId: "", redirectUri: "http://127.0.0.1:1/cb", pkce }), /client id/i);
assert.throws(() => ga.buildAuthUrl({ clientId: "abc", redirectUri: "https://example.com/cb", pkce }), /loopback/i);

// ── cookie persistence: Chromium drops session cookies on quit ────────────
const now = Date.UTC(2026, 0, 1) / 1000;
const store = [
  { name: "SID", domain: ".google.com", path: "/", secure: true, httpOnly: true, session: true },
  { name: "__Secure-1PSID", domain: ".google.co.in", path: "/", secure: true, httpOnly: true, session: true },
  { name: "SAPISID", domain: ".google.com", path: "/", secure: true, session: false, expirationDate: now + 999 },
  { name: "LOGIN_INFO", domain: ".youtube.com", path: "/", secure: true, session: true },
  { name: "sessionid", domain: ".example.com", path: "/", secure: true, session: true },
  { name: "theme", domain: ".google.com", path: "/", secure: false, session: true }
];
const plan = ga.planCookiePersistence(store, { now, days: 180 });
assert.deepStrictEqual(plan.map(p => p.name).sort(), ["LOGIN_INFO", "SID", "__Secure-1PSID"],
  "only session-scoped Google auth cookies are rewritten");
for (const p of plan) {
  assert.strictEqual(p.expirationDate, now + 180 * 86400, p.name + " needs a far expiry");
  assert.match(p.url, /^https:\/\//, "a cookie is rewritten through an https url");
  assert.strictEqual(p.secure, true);
}
assert.ok(!plan.some(p => p.domain === ".example.com"), "another site's cookies are left alone");
assert.ok(!plan.some(p => p.name === "SAPISID"), "an already-persistent cookie is left alone");
assert.ok(!plan.some(p => p.name === "theme"), "a non-auth cookie is left alone");
assert.deepStrictEqual(ga.planCookiePersistence([], { now }), []);

// ── sign-out is the only thing that clears them ───────────────────────────
const out = ga.planSignOut(store);
assert.deepStrictEqual(out.map(c => c.name).sort(), ["LOGIN_INFO", "SAPISID", "SID", "__Secure-1PSID"],
  "sign-out removes every Google cookie, persistent ones included");
assert.ok(!out.some(c => c.name === "sessionid"), "sign-out must not touch other sites");
assert.ok(out.every(c => /^https:\/\//.test(c.url)), "removal needs a url too");

// ── the refresh token is never written in the clear ───────────────────────
const written = [];
// A fake that really transforms, so the check below can tell plaintext from ciphertext.
const good = { isEncryptionAvailable: () => true, encryptString: s => Buffer.from(s.split("").reverse().join(""), "utf8") };
const res = ga.storeRefreshToken("tok-123", { safeStorage: good, write: (buf) => written.push(buf) });
assert.strictEqual(res.ok, true);
assert.strictEqual(written.length, 1);
assert.ok(Buffer.isBuffer(written[0]));
assert.strictEqual(written[0].toString("utf8"), "321-kot", "exactly what safeStorage returned is written");
assert.ok(!written[0].toString("utf8").includes("tok-123"), "the token must not appear in what is written");

const refused = ga.storeRefreshToken("tok-123", { safeStorage: { isEncryptionAvailable: () => false }, write: () => written.push("nope") });
assert.strictEqual(refused.ok, false);
assert.match(refused.error, /encryption/i);
assert.strictEqual(written.length, 1, "nothing may be written when encryption is unavailable");
assert.strictEqual(ga.storeRefreshToken("", { safeStorage: good, write: () => written.push("nope") }).ok, false);
assert.strictEqual(written.length, 1);

// ── per-profile isolation: one partition each, never shared ───────────────
assert.strictEqual(ga.partitionForProfile("work"), "persist:argon-p-work-shared");
assert.notStrictEqual(ga.partitionForProfile("work"), ga.partitionForProfile("personal"));
assert.throws(() => ga.partitionForProfile(""), /profile/i);
assert.strictEqual(ga.tokenFileFor("work", "/base"), require("node:path").join("/base", "google-work.bin"));
assert.notStrictEqual(ga.tokenFileFor("work", "/base"), ga.tokenFileFor("personal", "/base"));
assert.throws(() => ga.tokenFileFor("../escape", "/base"), /profile/i);

console.log("GOOGLE-44 account checks passed");
