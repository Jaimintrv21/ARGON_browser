/**
 * Argon Browser — Phase 3: Advanced Tracking Protection Service
 * Matching now runs on Brave's adblock-rust engine, with the hand-maintained hostname lists
 * kept as the fallback for when the native addon is not available.
 * Provides presets (standard/strict/custom), per-site overrides, 3rd-party cookie stripping,
 * fingerprinting domain blocking + high-entropy client-hint stripping, custom filter lists,
 * and per-tab block-reason logs.
 */

const { AD_TRACKER_HOSTS, AD_SUBDOMAIN_PREFIXES, AD_URL_PATTERNS } = require("./blocklists");
const { baseDomain, normalizeDomainInput } = require("../lib/url-policy");
const adblockEngine = require("./adblock-engine");

/**
 * The native engine, built once on first use. Compiling the rules costs a few milliseconds, so
 * it does not belong on the module-load path of a file that tests import constantly.
 * null means "not built yet"; false means "tried and could not", so we stop retrying.
 */
let nativeEngine = null;
function getNativeEngine() {
  if (nativeEngine === false) return null;
  if (nativeEngine) return nativeEngine;
  // The bundled lists are what make the engine worth having: without them it matches the same
  // ~200 hostnames this file already had, just faster. The hostnames stay as a floor for the
  // case where the lists are missing from a build.
  const built = adblockEngine.createAdblockEngine({
    hosts: AD_TRACKER_HOSTS,
    extraRules: adblockEngine.readBundledFilterLists()
  });
  if (!built || !built.isAvailable()) { nativeEngine = false; return null; }
  nativeEngine = built;
  return nativeEngine;
}
/** Test seam: drop the cached engine so a test can exercise both paths. */
function resetNativeEngine() { nativeEngine = null; }

const FINGERPRINTING_HOSTS = new Set([
  "fpjs.io", "api.fpjs.io", "fingerprintjs.com", "fingerprint.com",
  "mpsnare.iesnare.com", "online-metrix.net", "h.online-metrix.net",
  "cdn.iovation.com", "ci-mpsnare.iovation.com", "deviceatlas.com",
  "scientiamobile.com", "bluecava.com", "maxmind.com", "threatmetrix.com",
  "perimeterx.net", "px-cdn.net", "px-cloud.net"
]);

const HIGH_ENTROPY_HINT_HEADERS = [
  "sec-ch-ua-full-version-list",
  "sec-ch-ua-model",
  "sec-ch-ua-platform-version",
  "sec-ch-ua-arch",
  "sec-ch-ua-bitness",
  "sec-ch-ua-wow64"
];

// A preset is a named set of switch positions, nothing more. It is stored by writing these
// values to the settings, so the switches on the page and the request path read the same thing.
//
// They did not used to. getEffectiveSitePolicy preferred this table over the settings whenever
// a preset name was stored, so turning "Block ads and trackers" off and then choosing Standard
// left the switch reading OFF while every ad request was still blocked. Keyed by the setting
// name now, so there is one spelling of each switch rather than two.
const PRESET_SETTINGS = {
  standard: {
    adBlock: true,
    blockThirdPartyCookies: true,
    fingerprintingProtection: false,
    privacyStrip: true,
    httpsFirst: true
  },
  strict: {
    adBlock: true,
    blockThirdPartyCookies: true,
    fingerprintingProtection: true,
    privacyStrip: true,
    httpsFirst: true
  }
};

/** The switch positions a preset stands for. Callers store these, not the name alone. */
function settingsForPreset(name) {
  const preset = PRESET_SETTINGS[String(name || "").toLowerCase()];
  return preset ? { ...preset } : { ...PRESET_SETTINGS.standard };
}

/**
 * Which preset the current switches amount to, or "custom" when they match neither. The page
 * shows this as where you are; it is never the thing that decides what gets blocked.
 */
function presetForSettings(settings = {}) {
  for (const [name, preset] of Object.entries(PRESET_SETTINGS)) {
    if (Object.entries(preset).every(([k, v]) => readSwitch(settings, k) === v)) return name;
  }
  return "custom";
}

/**
 * How the settings page renders one switch, in one place so the page, the policy and the test
 * cannot disagree. The three that default off are opt-in; the rest are on unless turned off.
 */
function readSwitch(settings, key) {
  const DEFAULT_OFF = new Set(["fingerprintingProtection"]);
  if (DEFAULT_OFF.has(key)) return Boolean(settings[key]);
  return settings[key] !== false;
}

// baseDomain, normalizeDomainInput — now imported from ../lib/url-policy.js (CLEAN-03)

function parseCustomFilterList(rawText, maxEntries = 2000) {
  const domains = new Set();
  const lines = String(rawText || "").split(/\r?\n/);
  let ignored = 0;
  for (const line of lines) {
    if (!line.trim() || line.trim().startsWith("!") || line.trim().startsWith("#")) continue;
    const d = normalizeDomainInput(line);
    if (d) {
      domains.add(d);
      if (domains.size >= maxEntries) break;
    } else {
      ignored++;
    }
  }
  return { domains: [...domains], count: domains.size, ignored };
}

function getEffectiveSitePolicy(host, settings = {}, siteOverrides = {}, pausedSites = []) {
  const cleanHost = String(host || "").toLowerCase();
  // The switches decide, always. The stored preset name is a label for the page, not an input
  // here: choosing a preset works by writing the switches (settingsForPreset).
  const presetName = settings.trackingPreset || presetForSettings(settings);
  const customGlobal = {
    trackers: readSwitch(settings, "adBlock"),
    thirdPartyCookies: readSwitch(settings, "blockThirdPartyCookies"),
    fingerprinting: readSwitch(settings, "fingerprintingProtection"),
    httpsUpgrade: readSwitch(settings, "httpsFirst"),
    stripParams: readSwitch(settings, "privacyStrip")
  };

  const ov = (cleanHost && siteOverrides && siteOverrides[cleanHost]) || {};
  const paused = cleanHost && Array.isArray(pausedSites) && pausedSites.includes(cleanHost);

  return {
    host: cleanHost,
    preset: presetName,
    paused,
    hasOverride: Boolean(cleanHost && siteOverrides && siteOverrides[cleanHost]),
    trackers: paused ? false : (typeof ov.trackers === "boolean" ? ov.trackers : customGlobal.trackers),
    thirdPartyCookies: paused ? false : (typeof ov.thirdPartyCookies === "boolean" ? ov.thirdPartyCookies : customGlobal.thirdPartyCookies),
    fingerprinting: paused ? false : (typeof ov.fingerprinting === "boolean" ? ov.fingerprinting : customGlobal.fingerprinting),
    httpsUpgrade: typeof ov.httpsUpgrade === "boolean" ? ov.httpsUpgrade : customGlobal.httpsUpgrade,
    stripParams: typeof ov.stripParams === "boolean" ? ov.stripParams : customGlobal.stripParams
  };
}

function classifyBlockedResource(urlStr, trackerHostsSet, subdomainPrefixes, urlPatterns, customBlockedDomains, customFilterDomains, enableFingerprinting = false) {
  try {
    const u = new URL(urlStr);
    const h = u.hostname.toLowerCase();
    const parts = h.split(".");
    for (let i = 0; i < parts.length - 1; i++) {
      const cand = parts.slice(i).join(".");
      if (enableFingerprinting && FINGERPRINTING_HOSTS.has(cand)) {
        return { blocked: true, domain: h, category: "fingerprinting", rule: cand };
      }
      if (trackerHostsSet.has(cand)) {
        return { blocked: true, domain: h, category: "tracker", rule: cand };
      }
      if (Array.isArray(customBlockedDomains) && customBlockedDomains.includes(cand)) {
        return { blocked: true, domain: h, category: "custom-domain", rule: cand };
      }
      if (customFilterDomains && (customFilterDomains.has ? customFilterDomains.has(cand) : customFilterDomains.includes(cand))) {
        return { blocked: true, domain: h, category: "filter-list", rule: cand };
      }
    }
    for (const pref of subdomainPrefixes) {
      if (h.startsWith(pref)) {
        return { blocked: true, domain: h, category: "subdomain-tracker", rule: `${pref}*` };
      }
    }
    for (const re of urlPatterns) {
      if (re.test(urlStr)) {
        return { blocked: true, domain: h, category: "url-pattern", rule: String(re.source).slice(0, 48) };
      }
    }
  } catch (e) {}
  return { blocked: false };
}


/**
 * Classifies a request against the built-in lists plus the user's own.
 *
 * Order matters and is deliberate. The hostname lists run FIRST and keep the last word on
 * anything they recognise, so every verdict and every category this function returned before
 * the native engine existed it still returns, byte for byte. Brave's adblock-rust engine is
 * consulted only for requests the lists let through, where it can add blocks they missed -
 * it understands real filter syntax, anchors, exceptions and request types, which hostname
 * comparison cannot. So the engine can only ever block more, never less. Do not "optimise"
 * this by asking the engine first: that would let a gap in the filter rules un-block something
 * the lists catch today, and it would drop the category the UI reads.
 *
 * sourceUrl and resourceType are optional. Callers on the request path have them and get real
 * filter-list semantics; callers that do not (settings previews, tests) still work and get
 * exactly the hostname matching that was here before.
 */
function classifyRequest(url, customBlockedDomains, customFilterDomains, enableFingerprinting = false,
                         sourceUrl = "", resourceType = "other") {
  const base = classifyBlockedResource(url, AD_TRACKER_HOSTS, AD_SUBDOMAIN_PREFIXES, AD_URL_PATTERNS,
    customBlockedDomains, customFilterDomains, enableFingerprinting);
  if (base && base.blocked) return base;

  const engine = getNativeEngine();
  if (engine) {
    const hit = engine.check(url, sourceUrl, resourceType);
    // hit === null means the engine could not answer; keep the lists' verdict rather than guess.
    if (hit && hit.blocked) {
      return { blocked: true, category: "filter-list", engine: "adblock-rust", important: hit.important };
    }
  }
  return base;
}

// Consumer vendor sibling ecosystems allowed to retain cross-subdomain/sibling cookies (Bug 9).
// Ad, analytics, and tracking domains are explicitly excluded even when owned by the same company.
const VENDOR_ECOSYSTEMS = [
  new Set([
    "google.com", "youtube.com", "youtu.be", "ytimg.com", "googlevideo.com",
    "ggpht.com", "gstatic.com", "googleapis.com", "googleusercontent.com",
    "youtube-nocookie.com"
  ])
];

const VENDOR_AD_EXCLUSIONS = new Set([
  "doubleclick.net", "googlesyndication.com", "googleadservices.com",
  "adservice.google.com", "google-analytics.com", "googletagmanager.com",
  "googletagservices.com", "fundingchoicesmessages.google.com",
  "adtrafficquality.google", "ep1.adtrafficquality.google",
  "ep2.adtrafficquality.google", "imasdk.googleapis.com"
]);

const VENDOR_AD_PREFIXES = [
  "ads.", "ad.", "adserver.", "adservice.", "adtrack.", "analytics.",
  "telemetry.", "metrics.", "pixel.", "tracker.", "tracking.", "beacon.",
  "pagead.", "pagead2.", "securepubads.", "pubads.", "partnerads.",
  "doubleclick.", "stats."
];

function isExcludedAdHost(hostname) {
  const h = String(hostname || "").toLowerCase();
  if (!h) return false;
  if (VENDOR_AD_PREFIXES.some(pref => h.startsWith(pref))) return true;
  const parts = h.split(".");
  for (let i = 0; i < parts.length - 1; i++) {
    const cand = parts.slice(i).join(".");
    if (VENDOR_AD_EXCLUSIONS.has(cand) || FINGERPRINTING_HOSTS.has(cand)) return true;
  }
  return false;
}

// Issue #43: the ecosystem list only held .com, so on google.co.in and friends sign-in
// looked cross-site and its Set-Cookie was stripped. Anchored at both ends, so
// google.com.evil.example and notgoogle.com are not Google.
const GOOGLE_COUNTRY_HOST = /(^|\.)google\.[a-z]{2,3}(\.[a-z]{2})?$/;

function vendorKeyFor(hostname) {
  return GOOGLE_COUNTRY_HOST.test(hostname) ? "google.com" : baseDomain(hostname);
}

function isSameVendorEcosystem(requestUrl, referrerUrl) {
  if (!requestUrl || !referrerUrl) return false;
  try {
    const tHost = new URL(requestUrl).hostname.toLowerCase();
    const rHost = new URL(referrerUrl).hostname.toLowerCase();
    if (!tHost || !rHost) return false;
    if (isExcludedAdHost(tHost) || isExcludedAdHost(rHost)) return false;
    const tBase = vendorKeyFor(tHost);
    const rBase = vendorKeyFor(rHost);
    for (const eco of VENDOR_ECOSYSTEMS) {
      if (eco.has(tBase) && eco.has(rBase)) return true;
    }
    return false;
  } catch (e) {
    return false;
  }
}

function isCrossSiteRequest(requestUrl, referrerUrl) {
  if (!requestUrl || !referrerUrl) return false;
  try {
    const tHost = new URL(requestUrl).hostname;
    const rHost = new URL(referrerUrl).hostname;
    if (!tHost || !rHost) return false;
    return baseDomain(tHost) !== baseDomain(rHost);
  } catch (e) {
    return false;
  }
}

function stripHighEntropyClientHints(headers) {
  if (!headers || typeof headers !== "object") return false;
  let removed = false;
  for (const key of Object.keys(headers)) {
    const low = key.toLowerCase();
    if (HIGH_ENTROPY_HINT_HEADERS.includes(low) || low === "x-client-data") {
      delete headers[key];
      removed = true;
    }
  }
  return removed;
}

class TrackingProtectionTracker {
  constructor() {
    this.tabLogs = new Map(); // tabId -> Array<{ domain, category, rule, ts }>
  }

  recordBlock(tabId, info) {
    if (!tabId || !info) return;
    let list = this.tabLogs.get(tabId);
    if (!list) { list = []; this.tabLogs.set(tabId, list); }
    list.unshift({
      domain: String(info.domain || "").slice(0, 100),
      category: String(info.category || "tracker"),
      rule: String(info.rule || "").slice(0, 64),
      ts: Date.now()
    });
    if (list.length > 25) list.pop();
  }

  clearTab(tabId) {
    this.tabLogs.delete(tabId);
  }

  getTabLog(tabId) {
    return this.tabLogs.get(tabId) || [];
  }
}

module.exports = {
  AD_TRACKER_HOSTS,
  PRESET_SETTINGS, settingsForPreset, presetForSettings, readSwitch,
  FINGERPRINTING_HOSTS,
  HIGH_ENTROPY_HINT_HEADERS,
  // Kept as an alias: PRESET_SETTINGS is keyed by setting name, which is the only spelling now.
  PROTECTION_PRESETS: PRESET_SETTINGS,
  baseDomain,
  normalizeDomainInput,
  parseCustomFilterList,
  getEffectiveSitePolicy,
  classifyBlockedResource,
  classifyRequest,
  getNativeEngine,
  resetNativeEngine,
  isCrossSiteRequest,
  isSameVendorEcosystem,
  vendorKeyFor,
  VENDOR_AD_EXCLUSIONS,
  stripHighEntropyClientHints,
  TrackingProtectionTracker
};
