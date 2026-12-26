"use strict";
// Issue #51 R6: every page load asked the main process for its per-page config, and the main
// process recomputed the site policy and the hidden-selector list each time. The answer only
// depends on the host and on settings, so it is computed once per host and dropped when
// anything it depends on changes.
//
// Bounded on purpose (issue #52 R11): hundreds of hosts must not grow the main process.

const DEFAULT_MAX = 64;

function createPageConfigCache({ compute, max = DEFAULT_MAX } = {}) {
  const entries = new Map(); // insertion order is the recency order

  function get(host) {
    const key = String(host || "");
    if (entries.has(key)) {
      // Refresh recency, so a host the user keeps returning to is not the one evicted.
      const value = entries.get(key);
      entries.delete(key);
      entries.set(key, value);
      return value;
    }
    let value;
    try {
      value = compute(key);
    } catch (err) {
      // A config that cannot be computed is not cached: the next navigation tries again.
      return null;
    }
    entries.set(key, value);
    while (entries.size > max) entries.delete(entries.keys().next().value);
    return value;
  }

  return {
    get,
    invalidate(host) { entries.delete(String(host || "")); },
    invalidateAll() { entries.clear(); },
    get size() { return entries.size; }
  };
}

module.exports = { DEFAULT_MAX, createPageConfigCache };
