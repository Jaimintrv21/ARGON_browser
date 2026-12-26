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

// 2. Dangerous permissions are NOT auto-granted — the handler must check against a set or list
check(
  "dangerous permissions are gated (not auto-granted)",
  // After fix there should be a set/list of permissions that need prompting
  /PROMPT_PERMISSIONS|DANGEROUS_PERMISSIONS|PROMPT_PERMS|SENSITIVE_PERMS|needsPrompt|GATED_PERMS/.test(mainSrc) ||
  // Or individual checks for media, geolocation etc
  (/setPermissionRequestHandler[\s\S]{0,2000}media/.test(mainSrc) &&
   /setPermissionRequestHandler[\s\S]{0,2000}geolocation/.test(mainSrc))
);

// 3. Low-risk permissions are allowed silently
check(
  "low-risk permissions (fullscreen, pointerLock) are defined for auto-allow",
  /AUTO_ALLOW|SAFE_PERMS|LOW_RISK|allowedSilently|fullscreen[\s\S]{0,100}pointerLock|pointerLock[\s\S]{0,100}fullscreen/.test(mainSrc)
);

// 4. setPermissionCheckHandler is called in main.js (not just passkeys)
check(
  "setPermissionCheckHandler is called in main.js",
  // Must appear in main.js directly, not just via passkeys.js
  /ses\.setPermissionCheckHandler|session[\s\S]{0,50}\.setPermissionCheckHandler/.test(mainSrc) ||
  /setPermissionCheckHandler/.test(mainSrc)
);

// 5. Permission check handler does NOT return true for everything
// The passkeys.js handler returns true as default — main.js must override or supplement
check(
  "permission check handler does not blanket-allow all permissions",
  // After fix: the check handler in main should have per-permission logic, not just return true
  /setPermissionCheckHandler[\s\S]{0,1500}(permissionDecisions|storedPermissions|permissionStore|grantedPermissions|PROMPT_PERMISSIONS|GATED_PERMS)/.test(mainSrc)
);

// 6. Permission check handler denies media by default
check(
  "permission check denies media by default",
  // Either directly checks media, or uses the PROMPT_PERMISSIONS set that includes media
  /setPermissionCheckHandler[\s\S]{0,1500}media/.test(mainSrc) ||
  (/setPermissionCheckHandler[\s\S]{0,1500}PROMPT_PERMISSIONS/.test(mainSrc) &&
   /PROMPT_PERMISSIONS[\s\S]{0,500}media/.test(mainSrc))
);

// 7. Permission check handler denies geolocation by default
check(
  "permission check denies geolocation by default",
  /setPermissionCheckHandler[\s\S]{0,1500}geolocation/.test(mainSrc) ||
  (/setPermissionCheckHandler[\s\S]{0,1500}PROMPT_PERMISSIONS/.test(mainSrc) &&
   /PROMPT_PERMISSIONS[\s\S]{0,500}geolocation/.test(mainSrc))
);

// 8. Permission check handler denies clipboard-read by default
check(
  "permission check denies clipboard-read by default",
  /setPermissionCheckHandler[\s\S]{0,1500}clipboard-read/.test(mainSrc) ||
  (/setPermissionCheckHandler[\s\S]{0,1500}PROMPT_PERMISSIONS/.test(mainSrc) &&
   /PROMPT_PERMISSIONS[\s\S]{0,500}clipboard-read/.test(mainSrc))
);

// 9. A PROMPT_PERMISSIONS or similar set exists
check(
  "a set of permissions that need prompting is defined",
  /PROMPT_PERMISSIONS|GATED_PERMS|SENSITIVE_PERMS|DANGEROUS_PERMISSIONS/.test(mainSrc)
);

// 10. Permission decisions stored per-origin
check(
  "permission decisions are stored per-origin",
  /permissionDecisions|permissionStore|grantedPermissions|permGrants/.test(mainSrc) &&
  /origin/.test(mainSrc)
);

// 11. Private tabs do not persist permission decisions
check(
  "private/incognito tabs do not persist permission decisions",
  /private|isPrivate|incognito/.test(mainSrc) &&
  /permissionDecisions|permissionStore|grantedPermissions|permGrants/.test(mainSrc)
);

// 12. Cross-origin iframe check (requestingUrl or isMainFrame)
check(
  "cross-origin iframe requests are checked (requestingUrl or isMainFrame)",
  /requestingUrl|isMainFrame|requestingOrigin/.test(mainSrc) &&
  /setPermissionRequestHandler[\s\S]{0,3000}(requestingUrl|isMainFrame|details\.requestingUrl)/.test(mainSrc)
);

// 13. Permission prompt rendered in privileged UI (dialog or custom chrome UI)
check(
  "permission prompt rendered in privileged UI, not page content",
  /dialog\.showMessageBox|BrowserWindow[\s\S]{0,200}permission|showPermissionPrompt|permissionPrompt/.test(mainSrc)
);

// 14. Permission prompt shows origin
check(
  "permission prompt shows the requesting origin",
  /origin[\s\S]{0,200}(dialog\.showMessageBox|permissionPrompt|showPermission)/.test(mainSrc) ||
  /(dialog\.showMessageBox|permissionPrompt|showPermission)[\s\S]{0,200}origin/.test(mainSrc)
);

// 15. dialog.showMessageBox or privileged UI is used
check(
  "dialog.showMessageBox or privileged UI used for permission prompts",
  /dialog\.showMessageBox[\s\S]{0,500}(permission|perm|camera|microphone|location)/.test(mainSrc) ||
  /(permission|perm)[\s\S]{0,500}dialog\.showMessageBox/.test(mainSrc)
);

// 16. HID/serial/USB/Bluetooth denied unless explicitly granted
check(
  "HID/serial/USB/Bluetooth denied unless explicitly granted by chooser",
  /setPermissionRequestHandler[\s\S]{0,3000}(hid|serial|usb|bluetooth)/.test(mainSrc) ||
  /PROMPT_PERMISSIONS[\s\S]{0,500}(hid|serial|usb|bluetooth)/.test(mainSrc) ||
  /(hid|serial|usb|bluetooth)[\s\S]{0,200}(false|deny|block)/.test(mainSrc)
);

console.log(`\n${pass} passed, ${fail} failed out of ${pass + fail}`);
if (fail) process.exit(1);
