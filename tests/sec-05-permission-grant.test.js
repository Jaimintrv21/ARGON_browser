/**
 * SEC-05 — Permission grant safety (Issues #21 + #54)
 *
 * Static analysis checks:
 * 1.  setPermissionRequestHandler does NOT cb(true) unconditionally
 * 2.  Dangerous permissions (media, geolocation, notifications, clipboard-read,
 *     display-capture, midi, midi-sysex) are NOT auto-granted
 * 3.  Low-risk permissions (fullscreen, pointerLock, clipboard-sanitized-write,
 *     window-management) may be auto-allowed
 * 4.  setPermissionCheckHandler is called in main.js (not only passkeys.js)
 * 5.  Permission check handler does NOT return true for all permissions
 * 6.  Permission check handler denies media by default
 * 7.  Permission check handler denies geolocation by default
 * 8.  Permission check handler denies clipboard-read by default
 * 9.  A PROMPT_PERMISSIONS or similar set defines which permissions need prompting
 * 10. Permission decisions are stored per-origin (origin-keyed persistence)
 * 11. Private/incognito tabs do NOT persist permission decisions
 * 12. requestingUrl or isMainFrame is checked for cross-origin iframe requests
 * 13. Permission prompt UI is rendered in privileged/chrome UI, not page content
 * 14. Permission prompt shows the origin (protocol + host + port)
 * 15. dialog.showMessageBox or a custom privileged UI is used for prompts
 * 16. HID/serial/USB/Bluetooth denied unless explicitly granted
 */

"use strict";

const fs = require("fs");
const path = require("path");

const mainSrc = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");

let pass = 0;
let fail = 0;

function check(label, ok) {
  if (ok) { pass++; console.log(`  \u2713 ${label}`); }
  else    { fail++; console.log(`  \u2717 ${label}`); }
}

console.log("SEC-05 — permission grant safety\n");

// 1. setPermissionRequestHandler does NOT unconditionally cb(true)
// The old vulnerable pattern: the handler's last statement is cb(true) with no else/return guard
// After fix: there should be default-deny (cb(false)) or permission-specific gating
check(
  "setPermissionRequestHandler does not unconditionally cb(true)",
  // After the notifications check, cb(true) should NOT be the unconditional fallback
  !/setPermissionRequestHandler[\s\S]{0,600}cb\(true\);\s*\}\)/.test(mainSrc)
);

// 2-5. These four were alternations of up to six guessed identifier names, any one of which
// passing counted as a pass. They now say one thing each, precisely: that the handlers are
// registered, and that both of them route their answer through the shared policy rather than
// deciding for themselves. What the policy answers is checked in permission-policy.test.js
// and, through the real handler, in sec-21-media-flag.test.js.
const permPolicy = require("../src/lib/permission-policy");

check(
  "dangerous permissions are gated: the request handler asks the shared policy",
  /ses\.setPermissionRequestHandler\(/.test(mainSrc) &&
  /permPolicy\.decidePermission\(/.test(mainSrc)
);

check(
  "low-risk permissions are auto-allowed, and only those four",
  [...permPolicy.AUTO_ALLOW_PERMISSIONS].sort().join(",") ===
    "clipboard-sanitized-write,fullscreen,pointerLock,window-management"
);

check(
  "setPermissionCheckHandler is registered in main.js, not only in passkeys.js",
  /ses\.setPermissionCheckHandler\(/.test(mainSrc)
);

check(
  "the check handler does not blanket-allow: it returns the shared policy's answer",
  /permPolicy\.checkPermission\(/.test(mainSrc) &&
  permPolicy.checkPermission({ permission: "media", origin: "https://example.com" }) === false
);

// 6-8. Sensitive permissions are not silently available.
// These used to look for the word "media" within 1,500 characters of setPermissionCheckHandler
// in main.js - satisfied by a comment, and blind to whether the answer was yes or no. The
// decision now lives in src/lib/permission-policy.js, exercised properly by
// tests/permission-policy.test.js; here we call it and read the answer.
for (const perm of ["media", "geolocation", "clipboard-read", "camera", "microphone",
  "display-capture", "notifications", "midi", "midi-sysex"]) {
  check(
    "permission check denies " + perm + " until the user allows it",
    permPolicy.checkPermission({ permission: perm, origin: "https://example.com" }) === false &&
    permPolicy.decidePermission({ permission: perm, origin: "https://example.com" }) === "prompt"
  );
}

// 9. A PROMPT_PERMISSIONS or similar set exists
check(
  "the permission sets are defined, disjoint, and used by main.js",
  permPolicy.PROMPT_PERMISSIONS.size > 0 && permPolicy.DEVICE_PERMISSIONS.size > 0 &&
  [...permPolicy.PROMPT_PERMISSIONS].every(p => !permPolicy.AUTO_ALLOW_PERMISSIONS.has(p)) &&
  /require\(["']\.\/lib\/permission-policy["']\)/.test(mainSrc)
);

// 10-15. Six more alternations, each accepting any of three or four guessed names anywhere
// in main.js. "/private|isPrivate|incognito/.test(mainSrc)" is true of almost any browser
// source file. Each now asserts one thing, and the behaviour behind it is covered by
// permission-policy.test.js and by sec-21-media-flag.test.js, which drives the real handler.

check(
  "decisions are remembered per origin, and one origin's grant is not another's",
  permPolicy.decidePermission({ permission: "geolocation", origin: "https://a.example",
    storedDecisions: { "https://a.example": { geolocation: true } } }) === "allow" &&
  permPolicy.decidePermission({ permission: "geolocation", origin: "https://b.example",
    storedDecisions: { "https://a.example": { geolocation: true } } }) === "prompt"
);

check(
  "a private tab neither reads nor writes a stored decision",
  permPolicy.decidePermission({ permission: "geolocation", origin: "https://a.example",
    isPrivateTab: true, storedDecisions: { "https://a.example": { geolocation: true } } }) === "prompt" &&
  /checkboxChecked && !isPrivateTab/.test(mainSrc)
);

check(
  "a cross-origin subframe cannot request a permission in the page's name",
  permPolicy.decidePermission({ permission: "camera", origin: "https://ads.example",
    topOrigin: "https://site.example", isMainFrame: false }) === "deny" &&
  /isMainFrame: details \? details\.isMainFrame !== false : true/.test(mainSrc)
);

check(
  "the prompt is drawn by the main process, not by page content",
  /dialog\.showMessageBox\(mainWin, \{/.test(mainSrc)
);

check(
  "the prompt names the origin that asked",
  /message: `\$\{origin\}/.test(mainSrc)
);

check(
  "the prompt defaults to Block, so dismissing it does not grant",
  /buttons: \["Allow", "Block"\]/.test(mainSrc) &&
  /defaultId: 1/.test(mainSrc) && /cancelId: 1/.test(mainSrc) &&
  /const granted = response === 0;/.test(mainSrc)
);

// 16. HID/serial/USB/Bluetooth denied unless explicitly granted
check(
  "HID/serial/USB/Bluetooth denied unless explicitly granted by chooser",
  ["hid", "serial", "usb", "bluetooth"].every(p =>
    permPolicy.decidePermission({ permission: p, origin: "https://example.com" }) === "deny" &&
    permPolicy.checkPermission({ permission: p, origin: "https://example.com" }) === false)
);

console.log(`\n${pass} passed, ${fail} failed out of ${pass + fail}`);
if (fail) process.exit(1);
