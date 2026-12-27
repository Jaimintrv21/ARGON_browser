/**
 * The ad-blocking controls appear in two places - the Settings page and the shield panel - and
 * the first round of fixes changed only one of them. Nothing failed, because no test looked at
 * either. The running app still offered a "Custom" button that did nothing, next to labels like
 * "Strips cross-site Cookie / Set-Cookie headers".
 *
 * So: both surfaces, checked together.
 */
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const js = fs.readFileSync(path.join(root, "src", "chrome.js"), "utf8");
const html = fs.readFileSync(path.join(root, "src", "chrome.html"), "utf8");
const strip = s => s.replace(/\/\/[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/<!--[\s\S]*?-->/g, "");
const jsCode = strip(js), htmlCode = strip(html);

// 1-2. "Custom" is a state, not a button. It must not be offered on either surface.
assert.ok(!/data-p="custom"/.test(htmlCode),
  "the shield panel must not offer a Custom preset button");
// Narrowly: the protection preset control, not the accent-colour one, where "Custom" is a
// real choice that reveals a colour picker.
const presetLoop = jsCode.match(/for \(const \[v, lbl\] of ([^\n]*)/);
assert.ok(presetLoop, "the Settings page preset loop must still be findable");
assert.ok(!/custom/i.test(presetLoop[1]),
  "the Settings page must not build a Custom preset button: " + presetLoop[1]);
assert.ok(/standard/.test(presetLoop[1]) && /strict/.test(presetLoop[1]),
  "it must still build Standard and Strict");

// 3. Both surfaces must still offer the two real presets.
for (const name of ["standard", "strict"]) {
  assert.ok(new RegExp('data-p="' + name + '"').test(htmlCode),
    "the shield panel must offer " + name);
}

// 4. The highlighted button is derived from the switches on both surfaces, so it cannot show
// a preset the switches do not match.
const helperUses = (jsCode.match(/presetFromSwitches\(/g) || []).length;
assert.ok(helperUses >= 3,
  "both surfaces plus the helper itself must use presetFromSwitches; found " + helperUses);
assert.ok(!/b\.dataset\.p === preset\b/.test(jsCode),
  "the shield panel must not compare against the stored preset name");

// 5. The labels a normal person reads. The old ones named header fields and counted tracker
// networks; these say what the switch does.
for (const phrase of [
  "Block ads and trackers",
  "Block third-party cookies",
  "Make your device harder to recognise",
  "Use secure connections"
]) {
  assert.ok(js.includes(phrase), "a plain-language label is missing: " + phrase);
}

// 6. The developer-speak must be gone from both surfaces, not just one.
for (const gone of [
  "Block Trackers & Ads",
  "Block 3rd-Party Cookies",
  "Fingerprinting Hardening",
  "Upgrade HTTP to HTTPS",
  "Strips cross-site Cookie / Set-Cookie headers",
  "high-entropy client hints",
  "Redirects insecure main-frame requests",
  "200+ tracker networks",
  "Custom override",
  "Global defaults"
]) {
  assert.ok(!js.includes(gone), "developer-speak is still shown to the user: " + gone);
}

// 7. No claim the browser cannot keep. The fingerprinting label says it helps but cannot make
// you anonymous; nothing here may promise more than that.
for (const overclaim of [/\bno ads ever\b/i, /\bcompletely anonymous\b/i, /\bblocks all\b/i,
  /\b100% (private|blocked)\b/i, /\buntraceable\b/i]) {
  assert.ok(!overclaim.test(js), "the UI must not overclaim: " + overclaim);
}

console.log("ad-blocking UI: no dead Custom button on either surface, 4 plain labels, " +
  "10 pieces of developer-speak gone");
