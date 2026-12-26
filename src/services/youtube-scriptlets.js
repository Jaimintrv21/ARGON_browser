"use strict";
// Issue #43: YouTube serves ads from the same hosts as the video and describes them inside
// the player payload, so host and URL rules cannot separate them. What works is pruning the
// ad fields out of the player response. This module holds that policy as plain functions so
// it can be tested offline; injecting it into the page is the caller's job.

// Only these hosts, and only exactly these hosts or their subdomains.
const YOUTUBE_HOSTS = Object.freeze(["youtube.com", "youtube-nocookie.com"]);

// The ad fields in a player response. streamingData, which is the video, is never touched.
const PRUNE_PATHS = Object.freeze(["adPlacements", "playerAds", "adSlots"]);

function needsScriptlets(hostname) {
  const h = String(hostname || "").toLowerCase().replace(/\.$/, "");
  if (!h) return false;
  return YOUTUBE_HOSTS.some(base => h === base || h.endsWith("." + base));
}

/** The innertube calls that carry a player response. */
function isPlayerEndpoint(url) {
  try {
    const u = new URL(String(url));
    if (!needsScriptlets(u.hostname)) return false;
    return /^\/youtubei\/v\d+\/(player|next)$/.test(u.pathname);
  } catch (err) {
    return false;
  }
}

/** A copy of the payload with the ad fields removed, at the top level and one level in. */
function prunePlayerResponse(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return payload;
  const out = {};
  for (const [key, value] of Object.entries(payload)) {
    if (PRUNE_PATHS.includes(key)) continue;
    out[key] = key === "playerResponse" ? prunePlayerResponse(value) : value;
  }
  return out;
}

/**
 * The scriptlet that runs in the page at document start. It only rewrites what YouTube's own
 * code reads, and talks to nothing outside the page.
 */
function scriptletSource() {
  return [
    "(() => {",
    "  const PRUNE = " + JSON.stringify(PRUNE_PATHS) + ";",
    "  const prune = (o) => {",
    "    if (!o || typeof o !== 'object') return o;",
    "    for (const k of PRUNE) delete o[k];",
    "    if (o.playerResponse) prune(o.playerResponse);",
    "    return o;",
    "  };",
    "  let stored;",
    "  try {",
    "    Object.defineProperty(window, 'ytInitialPlayerResponse', {",
    "      configurable: true,",
    "      get: () => stored,",
    "      set: (v) => { stored = prune(v); }",
    "    });",
    "  } catch (e) {}",
    "  const isPlayer = (u) => /\\/youtubei\\/v\\d+\\/(player|next)(\\?|$)/.test(String(u || ''));",
    "  const realFetch = window.fetch;",
    "  if (typeof realFetch === 'function') {",
    "    window.fetch = function (input, init) {",
    "      const url = typeof input === 'string' ? input : (input && input.url);",
    "      return realFetch.apply(this, arguments).then((res) => {",
    "        if (!isPlayer(url)) return res;",
    "        return res.clone().json().then(",
    "          (data) => new Response(JSON.stringify(prune(data)), { status: res.status, statusText: res.statusText, headers: res.headers }),",
    "          () => res",
    "        );",
    "      });",
    "    };",
    "  }",
    "})();"
  ].join("\n");
}

module.exports = { YOUTUBE_HOSTS, PRUNE_PATHS, needsScriptlets, isPlayerEndpoint, prunePlayerResponse, scriptletSource };
