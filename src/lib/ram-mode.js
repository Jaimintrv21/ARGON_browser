"use strict";
// Issue #49 R3. Chromium features have to be chosen before the app is ready, which is before
// settings are loaded, so the setting is pre-read from disk. Kept pure and separate so the
// choice can be tested without starting Electron.
const fs = require("node:fs");

// Savings that cost nothing visible, so they apply in both modes.
const ALWAYS_ON = Object.freeze(["LazyImageLoading", "LazyFrameLoading"]);

/**
 * BackForwardCache is on by default. Measured on Windows 11 / Electron 45.6.2 with five tabs
 * that each had a back entry: 286, 282, 282 MB private with it on against 275, 272, 282 MB
 * with it off. The ranges overlap, so the saving is inside run-to-run noise and is not worth
 * giving up instant back navigation. Low RAM mode is offered for people who want it anyway.
 */
function featureFlags(settings) {
  // Off only when the user has explicitly turned it off. Anything else, including a missing
  // or unreadable setting, keeps instant back navigation.
  const off = (settings && settings.backForwardCache) === false;
  return off
    ? { enable: ALWAYS_ON.slice(), disable: ["BackForwardCache"] }
    : { enable: ["BackForwardCache", ...ALWAYS_ON], disable: [] };
}

/**
 * The setting as it stands on disk, from the first of these files that exists. A missing or
 * unreadable file means the default: a corrupt state file must not stop the app starting.
 */
function readBackForwardCache(candidates) {
  for (const file of candidates || []) {
    let raw;
    try {
      if (!fs.existsSync(file)) continue;
      raw = fs.readFileSync(file, "utf8");
    } catch (err) {
      return true;
    }
    try {
      const parsed = JSON.parse(raw);
      return !(parsed && parsed.settings && parsed.settings.backForwardCache === false);
    } catch (err) {
      return true;
    }
  }
  return true;
}

/** The switches to apply, as pairs, so the caller does not repeat the join. */
function featureSwitches(settings) {
  const { enable, disable } = featureFlags(settings);
  const out = [];
  if (enable.length) out.push(["enable-features", enable.join(",")]);
  if (disable.length) out.push(["disable-features", disable.join(",")]);
  return out;
}

module.exports = { ALWAYS_ON, featureFlags, readBackForwardCache, featureSwitches };
