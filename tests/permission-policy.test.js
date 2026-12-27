/**
 * Permission decisions, as allow/deny/prompt rather than as words found in main.js.
 *
 * tests/sec-05-permission-grant.test.js had sixteen assertions of the form
 * /PROMPT_PERMISSIONS|GATED_PERMS|SENSITIVE_PERMS|DANGEROUS_PERMISSIONS/.test(mainSrc) -
 * four names, any one of which appearing anywhere in the file counted as a pass. A handler
 * that granted the camera to every cross-origin iframe would have satisfied all sixteen.
 */
"use strict";
const assert = require("assert");
const path = require("path");
const pol = require(path.join(__dirname, "..", "src", "lib", "permission-policy.js"));
const { decidePermission: decide, checkPermission: check } = pol;

const SITE = "https://example.com";

// 1-4. Low-risk permissions are granted without asking.
for (const p of ["fullscreen", "pointerLock", "clipboard-sanitized-write", "window-management"]) {
  assert.strictEqual(decide({ permission: p, origin: SITE }), "allow", p + " is low risk");
}

// 5-8. Hardware is refused outright, even for the top frame of a normal page.
for (const p of ["hid", "serial", "usb", "bluetooth"]) {
  assert.strictEqual(decide({ permission: p, origin: SITE }), "deny",
    p + " must never be granted without a device chooser");
  assert.strictEqual(check({ permission: p, origin: SITE }), false, p + " check must be false");
}

// 9-17. Sensitive permissions ask, and never decide for themselves.
for (const p of ["media", "camera", "microphone", "geolocation", "notifications",
  "clipboard-read", "display-capture", "midi", "midi-sysex"]) {
  assert.strictEqual(decide({ permission: p, origin: SITE }), "prompt", p + " must ask");
  assert.strictEqual(check({ permission: p, origin: SITE }), false,
    p + " must not be silently available before the user says yes");
}

// 18-20. Anything unknown is refused. New permissions ship with Chromium and must not
// arrive switched on.
for (const p of ["idle-detection", "local-fonts", "some-future-capability", "", null]) {
  assert.strictEqual(decide({ permission: p, origin: SITE }), "deny",
    "unlisted permission must default to deny: " + JSON.stringify(p));
}

// 21-23. No usable origin means no decision can be shown to anyone.
for (const o of ["", "null", undefined]) {
  assert.strictEqual(decide({ permission: "geolocation", origin: o }), "deny",
    "a request with no origin must be refused");
}

// 24-25. A cross-origin subframe cannot ask in the page's name - this is the one an embedded
// ad would use.
assert.strictEqual(decide({
  permission: "camera", origin: "https://ads.example.net",
  topOrigin: SITE, isMainFrame: false
}), "deny", "a cross-origin iframe must not be able to request the camera");
assert.strictEqual(decide({
  permission: "camera", origin: SITE, topOrigin: SITE, isMainFrame: false
}), "prompt", "a same-origin frame may still ask");

// 26-27. The notifications setting is a decision, not a hint.
assert.strictEqual(decide({ permission: "notifications", origin: SITE, blockNotifications: true }),
  "deny", "blocking notifications must win over everything else");
assert.strictEqual(check({ permission: "notifications", origin: SITE, blockNotifications: true,
  storedDecisions: { [SITE]: { notifications: true } } }), false,
  "the setting must override even a stored grant");

// 28-30. Remembered answers are reused, in both directions.
const remembered = { [SITE]: { geolocation: true, camera: false } };
assert.strictEqual(decide({ permission: "geolocation", origin: SITE, storedDecisions: remembered }),
  "allow", "a remembered yes is reused");
assert.strictEqual(decide({ permission: "camera", origin: SITE, storedDecisions: remembered }),
  "deny", "a remembered no is reused, and does not re-prompt");
assert.strictEqual(decide({ permission: "microphone", origin: SITE, storedDecisions: remembered }),
  "prompt", "an unanswered permission still asks");

// 31-33. A private tab carries no grants, in either direction.
assert.strictEqual(decide({ permission: "geolocation", origin: SITE,
  storedDecisions: remembered, isPrivateTab: true }), "prompt",
  "a private tab must not inherit a stored yes");
assert.strictEqual(check({ permission: "geolocation", origin: SITE,
  storedDecisions: remembered, isPrivateTab: true }), false,
  "a private tab must not report a stored grant");
assert.strictEqual(check({ permission: "geolocation", origin: SITE,
  storedDecisions: remembered }), true, "a normal tab does report it");

// 34. A grant for one origin must never apply to another.
assert.strictEqual(decide({ permission: "geolocation", origin: "https://evil.example",
  storedDecisions: remembered }), "prompt", "grants are per origin");

// 35. The three sets must not overlap, or the order of the checks silently decides.
const names = [...pol.PROMPT_PERMISSIONS, ...pol.AUTO_ALLOW_PERMISSIONS, ...pol.DEVICE_PERMISSIONS];
assert.strictEqual(new Set(names).size, names.length,
  "a permission in two sets would be resolved by check order, not by intent");

console.log("permission policy: " + names.length + " permissions classified, cross-origin frames " +
  "refused, unknown permissions denied, private tabs carry no grants");
