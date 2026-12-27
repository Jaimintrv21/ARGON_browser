/**
 * What Argon does with a website's permission request, as a decision rather than a side effect
 * (SEC-05).
 *
 * The rules used to live only inside the session handler in main.js, wrapped in Electron
 * objects, so the only way to check them was to grep that file for words like
 * "PROMPT_PERMISSIONS" or "isMainFrame". Sixteen assertions did exactly that. None of them
 * could tell an allow from a deny, which is the entire question.
 *
 * The handler still does the Electron work - reading the context, showing the dialog, calling
 * back. It asks this module what the answer should be.
 */
"use strict";

/** Needs the user to be asked. */
const PROMPT_PERMISSIONS = new Set([
  "media", "geolocation", "notifications", "clipboard-read",
  "display-capture", "midi", "midi-sysex", "camera", "microphone"
]);

/** Granted without asking: visible to the user the moment they happen, and reversible. */
const AUTO_ALLOW_PERMISSIONS = new Set([
  "fullscreen", "pointerLock", "clipboard-sanitized-write", "window-management"
]);

/** Hardware. Always refused here; these belong to a device chooser the user drives. */
const DEVICE_PERMISSIONS = new Set(["hid", "serial", "usb", "bluetooth"]);

/**
 * @returns {"allow"|"deny"|"prompt"} - and "prompt" never means "probably fine".
 *
 * Order matters and is the security property:
 *   1. the notifications setting wins outright, so turning it off is not advisory
 *   2. low-risk permissions are allowed
 *   3. hardware is refused
 *   4. a request with no usable origin is refused - there is nothing to show a user
 *   5. a cross-origin subframe is refused, so an embedded ad cannot ask in the page's name
 *   6. anything not explicitly listed is refused: new web permissions arrive with Chromium
 *      releases and must not inherit a default of yes
 *   7. a remembered answer for this origin is reused, except in a private tab
 *   8. otherwise, ask
 */
function decidePermission({
  permission,
  origin = "",
  topOrigin = "",
  isMainFrame = true,
  isPrivateTab = false,
  blockNotifications = false,
  storedDecisions = null
} = {}) {
  const perm = String(permission || "");

  if (perm === "notifications" && blockNotifications) return "deny";
  if (AUTO_ALLOW_PERMISSIONS.has(perm)) return "allow";
  if (DEVICE_PERMISSIONS.has(perm)) return "deny";
  if (!origin || origin === "null") return "deny";
  if (!isMainFrame && origin !== topOrigin) return "deny";
  if (!PROMPT_PERMISSIONS.has(perm)) return "deny";

  if (!isPrivateTab && storedDecisions && storedDecisions[origin] &&
      storedDecisions[origin][perm] !== undefined) {
    return storedDecisions[origin][perm] ? "allow" : "deny";
  }
  return "prompt";
}

/**
 * The answer to a silent capability check - no dialog is possible here, so anything that
 * would need one is false.
 */
function checkPermission({
  permission, origin = "", isPrivateTab = false,
  blockNotifications = false, storedDecisions = null
} = {}) {
  const perm = String(permission || "");
  if (AUTO_ALLOW_PERMISSIONS.has(perm)) return true;
  if (DEVICE_PERMISSIONS.has(perm)) return false;
  if (perm === "notifications" && blockNotifications) return false;
  if (!PROMPT_PERMISSIONS.has(perm)) return false;
  if (isPrivateTab) return false;              // a private tab never carries a stored grant
  if (!origin || origin === "null") return false;
  return !!(storedDecisions && storedDecisions[origin] && storedDecisions[origin][perm]);
}

module.exports = {
  decidePermission, checkPermission,
  PROMPT_PERMISSIONS, AUTO_ALLOW_PERMISSIONS, DEVICE_PERMISSIONS
};
