"use strict";
// One source of truth for the sidebar's mode and width. The main process places the
// page view from this, and broadcasts the same numbers so the renderer only styles.

const EXPANDED_DEFAULT = 268;
const EXPANDED_MIN = 180;
const EXPANDED_MAX = 420;
const RAIL_W = 72;        // compact rail, a layout of its own
const TOP_BAR_H = 48;     // the top-tabs bar
const TITLE_STRIP_H = 28; // the drag strip that carries the window controls (Issue #39)
const RESIZER_W = 6;      // drag handle, only while expanded
const MIN_PAGE_W = 480;   // the page never gets less than this

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

/** "hidden" (fullscreen) | "top" | "compact" | "expanded" */
function sidebarMode(settings = {}, { fullscreen = false, revealed = false } = {}) {
  if (fullscreen) return "hidden";
  if (settings.layout === "top") return "top";
  const compact = settings.layout === "icons" || ["letter", "favicon"].includes(settings.tabDisplay);
  if (!compact) return "expanded";
  return revealed && settings.sidebarAutoHide ? "expanded" : "compact";
}

/** Chrome reserved above the page view, so the window controls are never covered. */
function topInset(mode) {
  if (mode === "hidden") return 0;
  return TITLE_STRIP_H + (mode === "top" ? TOP_BAR_H : 0);
}

/** The range an expanded sidebar may occupy in a window this wide. */
function expandedBounds(windowWidth) {
  const w = Number(windowWidth);
  // An unknown window width must not collapse the sidebar once these bounds cross IPC,
  // where a NaN would arrive as null.
  const known = Number.isFinite(w) && w > 0;
  return { min: EXPANDED_MIN, max: known ? clamp(w - MIN_PAGE_W, EXPANDED_MIN, EXPANDED_MAX) : EXPANDED_MAX };
}

/** The expanded width the user asked for, clamped to the window. */
function expandedWidth(settings = {}, windowWidth) {
  const asked = Number(settings.sidebarWidth);
  const want = Number.isFinite(asked) && asked > 0 ? asked : EXPANDED_DEFAULT;
  return Math.min(clamp(want, EXPANDED_MIN, EXPANDED_MAX), expandedBounds(windowWidth).max);
}

function sidebarWidth(mode, settings = {}, windowWidth) {
  if (mode === "hidden" || mode === "top") return 0;
  if (mode === "compact") return RAIL_W;
  return expandedWidth(settings, windowWidth);
}

/** Mode, width and resizer width in one call: what the window layout needs. */
function sidebarLayout(settings = {}, windowWidth, opts = {}) {
  const mode = sidebarMode(settings, opts);
  return { mode, width: sidebarWidth(mode, settings, windowWidth), resizer: mode === "expanded" ? RESIZER_W : 0 };
}

module.exports = {
  EXPANDED_DEFAULT, EXPANDED_MIN, EXPANDED_MAX, RAIL_W, TOP_BAR_H, TITLE_STRIP_H, RESIZER_W, MIN_PAGE_W,
  topInset, sidebarMode, expandedBounds, expandedWidth, sidebarWidth, sidebarLayout
};
