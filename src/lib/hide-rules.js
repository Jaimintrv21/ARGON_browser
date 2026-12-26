"use strict";
// "Hide element" rules: the host comes from the sender's frame, never from the page.
const MAX_SELECTOR = 1024;
const MAX_PER_HOST = 500;

function hostOfSender(event) {
  try { return new URL(event.senderFrame.url).hostname; } catch (e) { return ""; }
}

// Accepts what the picker produces (tag, #id, .class, ">" with CSS.escape escapes).
// The selector is pasted into a stylesheet, so nothing that could end the rule.
function isSafeSelector(selector) {
  if (typeof selector !== "string" || !selector || selector.length > MAX_SELECTOR) return false;
  if (/[\x00-\x1f\x7f]/.test(selector)) return false;
  return /^[A-Za-z0-9_\-#.>: \u0080-\uFFFF]*$/.test(selector.replace(/\\./g, ""));
}

function hiddenFor(store, host) {
  return host && Object.hasOwn(store, host) && Array.isArray(store[host]) ? store[host] : [];
}

/** Adds a rule; returns the host's list, or null when nothing was stored. */
function addHidden(store, host, selector) {
  if (!host || host in Object.prototype || !isSafeSelector(selector)) return null;
  const list = hiddenFor(store, host);
  if (list.includes(selector)) return list;
  if (list.length >= MAX_PER_HOST) return null;
  list.push(selector);
  store[host] = list;
  return list;
}

module.exports = { hostOfSender, isSafeSelector, hiddenFor, addHidden };
