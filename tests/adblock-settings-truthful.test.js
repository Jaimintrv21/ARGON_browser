/**
 * The ad-blocking settings page must show what the browser actually does.
 *
 * It could stop doing so without anything failing. getEffectiveSitePolicy preferred a table of
 * preset values over the switches whenever a preset name was stored, so if the two ever
 * disagreed the page lost: a switch could read OFF while every ad request was still blocked.
 *
 * To be accurate about what shipped: the table was duplicated in src/main.js and in
 * tracking-protection.js, and both copies agreed, so with the shipped defaults and the preset
 * buttons the user never saw a wrong switch. This was a trap rather than a visible bug - two
 * copies of one table, and a policy that resolved any disagreement against what the user was
 * being shown.
 *
 * There is one copy now, and the switches decide. A preset is a shortcut that writes them, so
 * the switch and the request path cannot disagree even if someone edits one of them.
 */
"use strict";
const assert = require("assert");
const path = require("path");
const tp = require(path.join(__dirname, "..", "src", "services", "tracking-protection.js"));

// The five switches on the page, and the setting each one reads, in page order.
const SWITCHES = [
  ["adBlock", "trackers"],
  ["blockThirdPartyCookies", "thirdPartyCookies"],
  ["fingerprintingProtection", "fingerprinting"],
  ["privacyStrip", "stripParams"],
  ["httpsFirst", "httpsUpgrade"]
];

function shown(settings, key) {
  // How the settings page renders a switch: see renderPrivacySettings in src/chrome.js.
  return key === "fingerprintingProtection" || key === "adBlock" || key === "privacyStrip" ||
    key === "httpsFirst" ? Boolean(settings[key]) : settings[key] !== false;
}

// 1. Every preset must be reachable as a concrete set of switch values.
assert.ok(typeof tp.settingsForPreset === "function",
  "settingsForPreset must exist so a preset can be written to the switches it stands for");
for (const name of ["standard", "strict"]) {
  const s = tp.settingsForPreset(name);
  for (const [key] of SWITCHES) {
    assert.strictEqual(typeof s[key], "boolean",
      name + " must give a definite value for " + key + ", not leave it unset");
  }
}

// 2. Standard and strict must actually differ, or offering both is a lie.
assert.notDeepStrictEqual(tp.settingsForPreset("standard"), tp.settingsForPreset("strict"),
  "the two presets must differ in at least one switch");

// 3. Both presets block ads. That is the product promise on the onboarding screen.
for (const name of ["standard", "strict"]) {
  assert.strictEqual(tp.settingsForPreset(name).adBlock, true, name + " must block ads");
}

// 4. The switch and the request path must agree, for every preset and every switch.
for (const name of ["standard", "strict"]) {
  const settings = { trackingPreset: name, ...tp.settingsForPreset(name) };
  const pol = tp.getEffectiveSitePolicy("example.com", settings, {}, []);
  for (const [key, policyKey] of SWITCHES) {
    assert.strictEqual(pol[policyKey], shown(settings, key),
      name + ": the " + key + " switch and policy." + policyKey + " must agree");
  }
}

// 5. The regression itself: a stale setting must never outrank what the switch shows.
// Before the fix this returned trackers: true while the switch read OFF.
const stale = { trackingPreset: "standard", adBlock: false };
assert.strictEqual(tp.getEffectiveSitePolicy("example.com", stale, {}, []).trackers, false,
  "a switch that reads OFF must mean nothing is blocked, whatever preset name is stored");

// 6. Turning a switch off must take effect, under any stored preset name.
for (const name of ["standard", "strict", "custom", undefined, "nonsense"]) {
  const s = { trackingPreset: name, adBlock: false, blockThirdPartyCookies: false };
  const pol = tp.getEffectiveSitePolicy("example.com", s, {}, []);
  assert.strictEqual(pol.trackers, false, "adBlock off must hold under preset " + name);
  assert.strictEqual(pol.thirdPartyCookies, false, "cookie switch off must hold under " + name);
}

// 7. Turning one on must take effect too - the bug was not one-directional.
const on = { trackingPreset: "standard", adBlock: true, fingerprintingProtection: true };
assert.strictEqual(tp.getEffectiveSitePolicy("example.com", on, {}, []).fingerprinting, true,
  "fingerprinting protection on must reach the request path");

// 8. A per-site override still wins over the global switch, and pausing still wins over both.
assert.strictEqual(tp.getEffectiveSitePolicy("example.com",
  { trackingPreset: "strict", ...tp.settingsForPreset("strict") },
  { "example.com": { trackers: false } }, []).trackers, false, "a per-site exception still applies");
assert.strictEqual(tp.getEffectiveSitePolicy("example.com",
  { trackingPreset: "strict", ...tp.settingsForPreset("strict") },
  {}, ["example.com"]).trackers, false, "pausing on a site still turns blocking off there");

// 9. The label the page shows must be derived, not stored: settings that match neither preset
// are "custom", and settings that match one are named.
assert.ok(typeof tp.presetForSettings === "function", "presetForSettings must exist");
assert.strictEqual(tp.presetForSettings(tp.settingsForPreset("standard")), "standard");
assert.strictEqual(tp.presetForSettings(tp.settingsForPreset("strict")), "strict");
assert.strictEqual(tp.presetForSettings({ ...tp.settingsForPreset("strict"), adBlock: false }), "custom",
  "changing one switch away from a preset must read as custom");

console.log("ad-blocking settings: switches and request path agree across " +
  (2 * SWITCHES.length) + " preset/switch pairs; stale presets can no longer override a switch");
