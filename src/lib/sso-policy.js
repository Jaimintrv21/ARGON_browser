"use strict";
// Issue #73: "Sign in with Google" and friends do not complete in Argon.
//
// Two of the causes are here. Cross-site Set-Cookie is stripped on every subrequest unless both
// hosts are in one vendor ecosystem, so a provider iframe on example.com cannot set its session
// cookie. And the Chrome-style Sec-CH-UA brand headers are only sent to Chrome Web Store hosts
// while high-entropy hints are stripped everywhere, which disagrees with the plain Chrome user
// agent and is a known trigger for Google's "this browser or app may not be secure" page.
//
// This is a deliberate relaxation of a privacy control, so it is written to be as narrow as it
// can be: the exception is per *endpoint*, never per host. accounts.google.com gets it on its
// OAuth and One Tap paths and nowhere else, so a tracking pixel on the same host is still
// stripped. Trackers are untouched by any of this.

// Host and the path prefixes that are actually part of a sign-in flow. Keep this reviewable:
// one line per provider, no wildcards, and never the host root.
const PROVIDERS = Object.freeze([
  { host: "accounts.google.com", paths: ["/o/oauth2/", "/gsi/", "/signin/oauth", "/o/federated"] },
  { host: "oauth2.googleapis.com", paths: ["/token", "/revoke"] },
  { host: "login.microsoftonline.com", paths: ["/common/oauth2/", "/organizations/oauth2/", "/consumers/oauth2/", "/oauth2/"] },
  { host: "login.live.com", paths: ["/oauth20_", "/ppsecure/"] },
  { host: "appleid.apple.com", paths: ["/auth/"] },
  { host: "github.com", paths: ["/login/oauth/"] },
  { host: "auth.atlassian.com", paths: ["/authorize", "/oauth/", "/login"] },
  { host: "accounts.atlassian.com", paths: ["/authorize", "/login"] }
].map(Object.freeze));

// Okta and Auth0 give every customer their own subdomain, so they cannot be listed by host.
// The suffix plus a sign-in path is as narrow as these can be made.
const TENANT_SUFFIXES = Object.freeze([".okta.com", ".oktapreview.com", ".auth0.com"]);
const TENANT_PATHS = Object.freeze(["/oauth2/", "/authorize", "/login/callback", "/v1/authorize"]);

const MODES = Object.freeze(["signin", "block-all", "allow-all"]);

function parse(url) {
  try {
    const u = new URL(String(url));
    // https only, and the default port only: a provider on an odd port is not the provider.
    if (u.protocol !== "https:" || u.port !== "") return null;
    return u;
  } catch (err) {
    return null;
  }
}

/** True only for a URL that is part of a sign-in flow at a known provider. */
function isSignInEndpoint(url) {
  const u = parse(url);
  if (!u) return false;
  const host = u.hostname.toLowerCase();
  const path = u.pathname;

  for (const p of PROVIDERS) {
    if (host === p.host && p.paths.some(prefix => path.startsWith(prefix))) return true;
  }
  if (TENANT_SUFFIXES.some(s => host.endsWith(s)) && TENANT_PATHS.some(prefix => path.startsWith(prefix))) {
    return true;
  }
  return false;
}

/** "signin" (default), "block-all" or "allow-all". Anything unrecognised means the default. */
function thirdPartyCookieMode(settings) {
  const mode = (settings || {}).thirdPartyCookieMode;
  return MODES.includes(mode) ? mode : "signin";
}

function sameSite(aUrl, bUrl) {
  const a = parse(aUrl), b = parse(bUrl);
  if (!a || !b) return false;
  const reg = h => h.split(".").slice(-2).join(".");
  return reg(a.hostname) === reg(b.hostname);
}

/**
 * Whether a cross-site response may keep its Set-Cookie. Same-site requests are not this
 * function's business and are always allowed through.
 */
function allowsThirdPartyCookie(url, pageUrl, settings) {
  if (sameSite(url, pageUrl)) return true;
  const mode = thirdPartyCookieMode(settings);
  if (mode === "allow-all") return true;
  if (mode === "block-all") return false;
  return isSignInEndpoint(url);
}

/** Issue #73 point 6: a blocker must not hide or block the sign-in endpoints themselves. */
function isBlockerExempt(url) {
  return isSignInEndpoint(url);
}

/**
 * Chrome-style brand headers derived from the user agent, so the two cannot disagree. Returns
 * null when the user agent carries no Chrome major version to derive them from.
 */
function clientHintsFor(userAgent, platform = process.platform) {
  const m = /Chrome\/(\d+)\./.exec(String(userAgent || ""));
  if (!m) return null;
  const v = m[1];
  const platformName = platform === "darwin" ? "macOS" : platform === "linux" ? "Linux" : "Windows";
  return {
    // The "Not;A=Brand" entry is the GREASE value Chrome itself sends.
    "Sec-CH-UA": `"Chromium";v="${v}", "Google Chrome";v="${v}", "Not;A=Brand";v="99"`,
    "Sec-CH-UA-Mobile": "?0",
    "Sec-CH-UA-Platform": `"${platformName}"`
  };
}

/**
 * Only sign-in endpoints get the hints. Sending them everywhere would hand trackers the entropy
 * that tracking-protection.js strips them to avoid.
 */
function shouldSendClientHints(url) {
  return isSignInEndpoint(url);
}

// Dispositions Chromium reports for a scripted window.open with popup features. A link, a
// middle-click or a background tab is not an auth popup and keeps the blanket deny.
const POPUP_DISPOSITIONS = Object.freeze(["new-window", "other"]);

const MAX_POPUP = 900;
const DEFAULT_POPUP = { width: 500, height: 600 };

function featureSize(features) {
  const out = { ...DEFAULT_POPUP };
  for (const part of String(features || "").split(",")) {
    const [k, v] = part.split("=").map(s => (s || "").trim().toLowerCase());
    const n = Number(v);
    if (!Number.isFinite(n) || n <= 0) continue;
    if (k === "width" || k === "innerwidth") out.width = Math.min(MAX_POPUP, Math.round(n));
    if (k === "height" || k === "innerheight") out.height = Math.min(MAX_POPUP, Math.round(n));
  }
  return out;
}

/**
 * Issue #73 point 1. setWindowOpenHandler denies every window and opens a tab instead, and a tab
 * has no window.opener, so the provider's postMessage never reaches the page and it spins.
 *
 * Keeping the opener needs action: "allow", which creates a real child window, so this is
 * deliberately the narrowest decision that fixes the bug: a sign-in endpoint from the reviewed
 * list, opened by a script with user activation and popup features. Everything else returns null
 * and the caller keeps denying. The child window gets the same hardening a tab gets and the
 * opener's partition, because a popup in another jar cannot set the cookie the page needs.
 *
 * Returns null to deny, or a setWindowOpenHandler result to allow.
 */
function authPopupDecision({ url, disposition, features, userActivation, partition } = {}) {
  if (userActivation !== true) return null;
  if (!POPUP_DISPOSITIONS.includes(disposition)) return null;
  if (!String(features || "").trim()) return null;
  if (!isSignInEndpoint(url)) return null;

  const { width, height } = featureSize(features);
  return {
    action: "allow",
    outlivesOpener: false,
    overrideBrowserWindowOptions: {
      width,
      height,
      autoHideMenuBar: true,
      minimizable: false,
      fullscreenable: false,
      webPreferences: {
        // The same lockdown a page view gets. A provider window is still untrusted content.
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        nodeIntegrationInSubFrames: false,
        webviewTag: false,
        plugins: false,
        // Deliberately no preload: Argon's page bridge has no business in a provider window.
        partition
      }
    }
  };
}

module.exports = {
  PROVIDERS, TENANT_SUFFIXES, TENANT_PATHS, MODES, POPUP_DISPOSITIONS,
  authPopupDecision,
  isSignInEndpoint, thirdPartyCookieMode, allowsThirdPartyCookie,
  isBlockerExempt, clientHintsFor, shouldSendClientHints
};
