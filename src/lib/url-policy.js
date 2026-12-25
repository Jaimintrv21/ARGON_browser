/**
 * src/lib/url-policy.js  —  CLEAN-03
 *
 * Unified URL validation, host normalisation and scheme policy.
 *
 * Replaces the duplicate validators:
 *   validateHandoffUrl   (services/handoff.js)
 *   validateSafeWebUrl   (services/mcp-server.js)
 *   validateRpOrigin     (services/passkeys.js)
 *
 * Replaces the duplicate host helpers:
 *   normalizeHost        (main.js)
 *   baseDomain           (tracking-protection.js)
 *   normalizeDomainInput (tracking-protection.js)
 *   isChromeWebStoreHost (extensions-manager.js)
 *
 * Also the future home of:
 *   classifyUrl  (SEC-09, #25)
 *   SSRF guard   (SEC-08, #24)
 */

"use strict";

/* ---------- scheme allow-list ---------- */

const ALLOWED_SCHEMES = new Set(["http:", "https:"]);

/**
 * Returns true when the scheme is safe for general navigation.
 * @param {string} scheme  e.g. "https:"
 */
function isAllowedScheme(scheme) {
  return ALLOWED_SCHEMES.has(String(scheme || "").toLowerCase());
}

/* ---------- internal URLs ---------- */

const INTERNAL_PAGES = new Set(["newtab", "settings", "pdf"]);

/**
 * Returns true for argon:// internal pages (newtab, settings, pdf).
 */
function isInternalUrl(urlStr) {
  const s = String(urlStr || "").trim().toLowerCase();
  if (!s.startsWith("argon://")) return false;
  const page = s.slice("argon://".length).split(/[/?#]/)[0];
  return INTERNAL_PAGES.has(page);
}

/* ---------- parse & validate HTTP(S) URLs ---------- */

/**
 * Parse a URL and return { ok, url, host } if http/https,
 * { ok: false, error } otherwise.
 *
 * Replaces validateHandoffUrl, validateSafeWebUrl, and the
 * http/https check in validateRpOrigin.
 *
 * @param {*} urlStr
 * @returns {{ ok: true, url: string, host: string } | { ok: false, error: string }}
 */
function parseHttpUrl(urlStr) {
  try {
    const u = new URL(String(urlStr || "").trim());
    if (isAllowedScheme(u.protocol)) {
      return { ok: true, url: u.toString(), host: u.hostname.toLowerCase() };
    }
    return { ok: false, error: `Blocked scheme: ${u.protocol}` };
  } catch (e) {
    return { ok: false, error: "Invalid URL" };
  }
}

/* ---------- host extraction ---------- */

/**
 * Best-effort hostname extraction from a URL string or bare host.
 * Replaces normalizeHost (main.js:1590).
 *
 * @param {*} urlOrHost
 * @returns {string}
 */
function hostOf(urlOrHost) {
  if (!urlOrHost) return "";
  const s = String(urlOrHost).trim();
  if (!s) return "";
  try {
    if (/^https?:\/\//i.test(s)) return new URL(s).hostname.toLowerCase();
  } catch (e) { /* fall through */ }
  // Bare host — strip any protocol prefix, path, port
  return s.toLowerCase().replace(/^https?:\/\//, "").split("/")[0].split(":")[0];
}

/* ---------- base domain (eTLD+1) ---------- */

const TWO_PART_TLDS = new Set([
  "co.uk", "org.uk", "gov.uk", "co.in", "org.in",
  "com.au", "co.jp", "com.br"
]);

/**
 * Returns the eTLD+1 for a hostname.
 * Replaces baseDomain (tracking-protection.js:43).
 *
 * @param {string} host
 * @returns {string}
 */
function baseDomain(host) {
  const parts = String(host || "").toLowerCase().split(".").filter(Boolean);
  if (parts.length <= 2) return parts.join(".");
  const tail2 = parts.slice(-2).join(".");
  if (TWO_PART_TLDS.has(tail2) && parts.length >= 3) return parts.slice(-3).join(".");
  return tail2;
}

/* ---------- private / reserved address detection ---------- */

/**
 * Returns true when the hostname/IP is loopback, link-local,
 * private RFC-1918, CGNAT (100.64/10), or the IPv6 loopback.
 *
 * Used for SSRF protection (SEC-08, #24 — to be added).
 */
function isPrivateAddress(hostOrIp) {
  const h = String(hostOrIp || "").trim().toLowerCase();
  if (!h) return false;
  if (h === "localhost" || h === "::1" || h === "0.0.0.0") return true;

  // IPv4 checks
  const v4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [, a, b] = v4.map(Number);
    if (a === 127) return true;                       // 127.0.0.0/8
    if (a === 10) return true;                        // 10.0.0.0/8
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true;           // 192.168.0.0/16
    if (a === 169 && b === 254) return true;           // 169.254.0.0/16 link-local
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a === 0) return true;                          // 0.0.0.0/8
  }

  return false;
}

/* ---------- filter list / hosts-file domain normalisation ---------- */

/**
 * Parse one line from a hosts file, ABP filter list or plain domain list.
 * Replaces normalizeDomainInput (tracking-protection.js:52).
 *
 * @param {string} line
 * @returns {string}  normalised domain or "" if the line is a comment/junk
 */
function normalizeDomainInput(line) {
  const s = String(line || "").trim().toLowerCase();
  if (!s || s.startsWith("!") || s.startsWith("#") || s.startsWith("[")) return "";
  // hosts-file format: 0.0.0.0 tracker.example.com   or   127.0.0.1 tracker.example.com
  const hostsMatch = s.match(/^(?:0\.0\.0\.0|127\.0\.0\.1)\s+([a-z0-9.-]+\.[a-z]{2,})$/);
  if (hostsMatch) return hostsMatch[1];
  // ABP format: ||doubleclick.net^
  const abpMatch = s.match(/^\|\|([a-z0-9.-]+\.[a-z]{2,})\^/);
  if (abpMatch) return abpMatch[1];
  // Plain domain
  if (/^[a-z0-9.-]+\.[a-z]{2,}$/.test(s) && !s.includes("..")) return s;
  return "";
}

/* ---------- Chrome Web Store host check ---------- */

const CWS_HOSTS = new Set([
  "chromewebstore.google.com",
  "chrome.google.com",
  "clients2.google.com"
]);

/**
 * Returns true when the URL points to a Chrome Web Store host.
 * Replaces isChromeWebStoreHost (extensions-manager.js:79).
 */
function isChromeWebStoreHost(urlStr) {
  try {
    return CWS_HOSTS.has(new URL(String(urlStr || "")).hostname.toLowerCase());
  } catch (e) {
    return false;
  }
}

/* ---------- exports ---------- */

module.exports = {
  parseHttpUrl,
  hostOf,
  baseDomain,
  isInternalUrl,
  isPrivateAddress,
  isAllowedScheme,
  normalizeDomainInput,
  isChromeWebStoreHost,
};
