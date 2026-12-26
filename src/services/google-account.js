"use strict";
// Issue #44: sign in to Google once and stay signed in, without Argon ever seeing a
// password. Sign-in happens on Google's own pages inside the profile's persistent
// partition; identity comes from OAuth with PKCE, so there is no client secret to ship.
// Everything here is pure or takes its dependencies as arguments, so it is testable.
const crypto = require("node:crypto");
const path = require("node:path");

const AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
// Identity only. No Gmail, Photos or Drive scope: those are pinned web tiles in the same
// partition, so they open already signed in, and Argon reads none of their data.
const SCOPES = "openid email profile";

// The cookies Google uses to keep a session. Anything else is left alone.
const AUTH_COOKIE_NAMES = Object.freeze([
  "SID", "HSID", "SSID", "APISID", "SAPISID", "LSID", "NID", "LOGIN_INFO",
  "__Secure-1PSID", "__Secure-3PSID", "__Secure-1PSIDTS", "__Secure-3PSIDTS",
  "__Secure-1PAPISID", "__Secure-3PAPISID", "__Host-1PLSID", "__Host-3PLSID"
]);

// Google properties whose session cookies belong to the same sign-in, country domains
// included (see issue #43). Anchored at both ends so a lookalike host does not match.
const GOOGLE_COOKIE_DOMAIN = /^\.?((.+\.)?google\.[a-z]{2,3}(\.[a-z]{2})?|(.+\.)?youtube\.com)$/;

function isGoogleAuthCookie(cookie) {
  if (!cookie || !cookie.name || !cookie.domain) return false;
  if (!AUTH_COOKIE_NAMES.includes(cookie.name)) return false;
  if (!cookie.secure) return false;
  return GOOGLE_COOKIE_DOMAIN.test(String(cookie.domain).toLowerCase());
}

function cookieUrl(cookie) {
  const host = String(cookie.domain || "").replace(/^\./, "");
  return "https://" + host + (cookie.path || "/");
}

/** A url-safe PKCE verifier and its S256 challenge. */
function createPkce(randomBytes = crypto.randomBytes) {
  const verifier = randomBytes(48).toString("base64url");
  return { verifier, challenge: crypto.createHash("sha256").update(verifier).digest("base64url"), method: "S256" };
}

function buildAuthUrl({ clientId, redirectUri, pkce, state = crypto.randomBytes(16).toString("base64url") }) {
  // The client id is the user's own Google Cloud desktop client: this repository cannot
  // ship one, so Settings asks for it.
  if (!clientId) throw new Error("A Google OAuth client id is required");
  if (!/^http:\/\/(127\.0\.0\.1|\[::1\]|localhost)(:\d+)?\//.test(String(redirectUri || ""))) {
    throw new Error("The redirect must be a loopback address");
  }
  const url = new URL(AUTH_ENDPOINT);
  for (const [k, v] of Object.entries({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: SCOPES,
    code_challenge: pkce.challenge,
    code_challenge_method: pkce.method,
    state,
    access_type: "offline",
    prompt: "consent"
  })) url.searchParams.set(k, v);
  return url.toString();
}

/**
 * Chromium drops cookies with no expiry when the app quits, which signs the user out every
 * time. This returns the Google auth cookies that need rewriting with a real expiry.
 */
function planCookiePersistence(cookies, { now = Math.floor(Date.now() / 1000), days = 180 } = {}) {
  const expirationDate = now + days * 86400;
  return (cookies || [])
    .filter(c => isGoogleAuthCookie(c) && (c.session || !c.expirationDate))
    .map(c => ({
      url: cookieUrl(c),
      name: c.name,
      domain: c.domain,
      path: c.path || "/",
      secure: true,
      httpOnly: !!c.httpOnly,
      sameSite: c.sameSite,
      expirationDate
    }));
}

/** Every Google session cookie, to be removed. Only sign-out may do this. */
function planSignOut(cookies) {
  return (cookies || []).filter(isGoogleAuthCookie).map(c => ({ url: cookieUrl(c), name: c.name }));
}

/** Encrypt the refresh token before it touches disk, and refuse if that is not possible. */
function storeRefreshToken(token, { safeStorage, write }) {
  if (!token) return { ok: false, error: "No refresh token to store" };
  if (!safeStorage || !safeStorage.isEncryptionAvailable()) {
    return { ok: false, error: "OS encryption is unavailable, so the refresh token was not stored" };
  }
  write(safeStorage.encryptString(token));
  return { ok: true };
}

function assertProfileId(profileId) {
  if (!profileId || !/^[A-Za-z0-9_-]+$/.test(String(profileId))) {
    throw new Error("A profile id must be given, and may only hold letters, digits, - and _");
  }
  return String(profileId);
}

/** Profile A's Google session must never be visible in profile B. */
function partitionForProfile(profileId) {
  return "persist:argon-p-" + assertProfileId(profileId) + "-shared";
}

function tokenFileFor(profileId, dir) {
  return path.join(dir, "google-" + assertProfileId(profileId) + ".bin");
}

module.exports = {
  AUTH_ENDPOINT, SCOPES, AUTH_COOKIE_NAMES,
  isGoogleAuthCookie, createPkce, buildAuthUrl,
  planCookiePersistence, planSignOut, storeRefreshToken,
  partitionForProfile, tokenFileFor
};
