"use strict";

const fs = require("fs");
const path = require("path");
/**
 * Native ad and tracker blocking on Brave's adblock-rust engine, through the adblock-rs
 * bindings (https://github.com/brave/adblock-rust).
 *
 * Two things this wrapper exists to guarantee.
 *
 * First, it never throws into the request path. The engine is a compiled Rust addon; on a
 * platform it was not built for, or after a half-finished install, require() fails. A browser
 * whose network stack throws on every request is worse than one that blocks less, so every
 * entry point here reports "I could not decide" and lets the caller fall back to the built-in
 * hostname lists in tracking-protection.js. isAvailable() says which engine is actually live.
 *
 * Second, it is the only file that knows adblock-rs exists. Nothing else imports it, so the
 * day this is swapped out again the blast radius is one module.
 *
 * On the name: the npm package to depend on is `adblock-rs`. The package called `adblock-rust`
 * is NOT Brave's - it is an unrelated upload by a third party. Do not "fix" the import.
 */

let native = null;
let loadError = null;
try {
  // eslint-disable-next-line global-require
  native = require("adblock-rs");
} catch (err) {
  loadError = (err && err.message) || String(err);
}

/**
 * Electron reports resourceType with its own vocabulary; adblock-rust expects the names used in
 * filter lists. An unmapped type becomes "other", which is what a filter list means by it.
 */
const RESOURCE_TYPE_MAP = Object.freeze({
  mainFrame: "document",
  subFrame: "subdocument",
  stylesheet: "stylesheet",
  script: "script",
  image: "image",
  font: "font",
  object: "object",
  xhr: "xmlhttprequest",
  ping: "ping",
  cspReport: "csp_report",
  media: "media",
  webSocket: "websocket",
  other: "other"
});

function toRequestType(electronResourceType) {
  return RESOURCE_TYPE_MAP[electronResourceType] || "other";
}

/**
 * Turns the built-in hostname set into Adblock Plus syntax so the native engine starts with at
 * least the coverage the old matcher had. `||host^` is an anchored domain rule: it matches the
 * host and its subdomains on any scheme, which is what the hostname matcher did by hand.
 */
function hostsToRules(hosts) {
  const out = [];
  for (const h of hosts || []) {
    const host = String(h || "").trim().toLowerCase();
    if (!host || host.includes("/") || host.includes(" ")) continue;
    out.push("||" + host + "^");
  }
  return out;
}

/**
 * Builds an engine. Returns null - never throws - when the addon is unavailable or the rules
 * do not compile, so the caller keeps its fallback.
 */
function createEngine(ruleText, { debug = false } = {}) {
  if (!native) return null;
  try {
    const filterSet = new native.FilterSet(!!debug);
    filterSet.addFilters(String(ruleText || ""));
    return new native.Engine(filterSet);
  } catch (err) {
    loadError = "engine build failed: " + ((err && err.message) || String(err));
    return null;
  }
}

/**
 * Wraps an engine with the shape main.js wants.
 *
 * check() returns null when it cannot answer - addon missing, engine not built, or the engine
 * itself raised - and the caller must then fall back. It returns false for "seen it, allow it",
 * which is a real answer and must not be confused with null.
 */
/**
 * The Adblock Plus format lists shipped in assets/filters, concatenated.
 *
 * These are what make the engine worth having. Without them it matches the same ~200 hostnames
 * the old blocker did, just faster. They are read from disk rather than fetched at startup:
 * downloading on first run is what left offline machines with a half-configured browser.
 *
 * Returns "" if the directory is missing, so a build without the lists still blocks by
 * hostname rather than failing to start.
 */
function readBundledFilterLists() {
  try {
    const dir = path.join(__dirname, "..", "..", "assets", "filters");
    return fs.readdirSync(dir)
      .filter(f => f.endsWith(".txt"))
      .sort()
      .map(f => fs.readFileSync(path.join(dir, f), "utf8"))
      .join("\n");
  } catch {
    return "";
  }
}

function createAdblockEngine({ hosts = [], extraRules = "", debug = false } = {}) {
  const ruleText = hostsToRules(hosts).concat(String(extraRules || "").split("\n")).join("\n");
  const engine = createEngine(ruleText, { debug });

  return {
    isAvailable: () => !!engine,
    lastError: () => loadError,
    engineName: () => (engine ? "adblock-rust" : "builtin-hostnames"),

    /**
     * @returns {null|{blocked:boolean,important:boolean,redirect:(string|null),exception:boolean}}
     *          null means "no answer, use the fallback".
     */
    check(url, sourceUrl, electronResourceType) {
      if (!engine) return null;
      try {
        // The 4th argument is the HTTP method; "" means unspecified. It used to be a debug
        // boolean, and passing one still "works" but prints a deprecation warning on every
        // single request. The 5th argument turns on debug info, which we leave off.
        const res = engine.check(String(url || ""), String(sourceUrl || ""),
          toRequestType(electronResourceType), "");
        // Older builds answered with a plain boolean. Accept both shapes.
        if (typeof res === "boolean") {
          return { blocked: res, important: false, redirect: null, exception: false };
        }
        if (res && typeof res === "object") {
          // The field is should_block. It is NOT `matched` - that name looks right, reads
          // right, and is always undefined, which would quietly allow every ad on the web.
          return {
            blocked: !!res.should_block,
            important: !!res.important,
            redirect: res.redirect || res.rewritten_url || null,
            exception: res.exception != null
          };
        }
        return null;
      } catch (err) {
        return null;
      }
    },

    /** Cosmetic filtering data for a page, or null when unavailable. */
    cosmeticFor(url) {
      if (!engine || typeof engine.urlCosmeticResources !== "function") return null;
      try {
        return engine.urlCosmeticResources(String(url || ""));
      } catch (err) {
        return null;
      }
    }
  };
}

module.exports = {
  readBundledFilterLists,
  createAdblockEngine,
  hostsToRules,
  toRequestType,
  RESOURCE_TYPE_MAP,
  isNativeAvailable: () => !!native,
  nativeLoadError: () => loadError
};
