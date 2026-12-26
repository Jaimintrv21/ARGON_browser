"use strict";
// Issue #52.
//
// R9: the lifecycle sweep only looked at os.freemem(), so a machine with plenty of RAM free
// could have Argon itself well over any reasonable footprint and nothing would happen. Argon's
// own private bytes against a configurable budget is the second trigger.
//
// R7: one place decides how long a tab waits before sleeping, so the pressure rule and the
// user's setting cannot drift apart.

// 15 minutes: long enough that a tab you come back to is still warm, short enough that a
// forgotten window does not hold renderers all afternoon. It is also one of the choices the
// Settings segment offers, so a fresh profile does not start with nothing selected.
const DEFAULT_SLEEP_MINUTES = 15;
const PRESSURE_SLEEP_MINUTES = 1;
const LOW_RAM_SLEEP_MINUTES = 3;

// Both of these were already enforced in the code when this was written; they are named here so
// the test can assert they stay enforced. Keep them in step with their sites:
// tracking-protection.js recordBlock, and MAX_DOWNLOAD_BYTES in main.js.
const MAX_TRACKER_LOG_PER_TAB = 25;
const MAX_FETCH_BYTES = 64 * 1024 * 1024;

const GIB = 1024 ** 3;

/**
 * Combines the two triggers. Returns a level and the reasons, because "Argon paused your tabs"
 * is only fair if it can say why.
 */
function assess({ freeBytes, totalBytes, privateKB, budgetMB } = {}) {
  const reasons = [];

  // The original rule: low on free system memory, whichever of 1 GiB or 8% of RAM is smaller.
  if (Number.isFinite(freeBytes) && Number.isFinite(totalBytes) && totalBytes > 0) {
    if (freeBytes < Math.min(GIB, totalBytes * 0.08)) {
      reasons.push("free system memory is low");
    }
  }

  // R9: Argon's own private bytes against a budget. A budget of 0 or nonsense means the user
  // has not set one, and must never produce constant pressure or a divide by zero.
  const budget = Number(budgetMB);
  if (Number.isFinite(budget) && budget > 0 && Number.isFinite(privateKB) && privateKB > 0) {
    if (privateKB / 1024 > budget) {
      reasons.push("Argon is over its memory budget");
    }
  }

  return { level: reasons.length ? "high" : "none", reasons };
}

/** How many minutes a background tab may idle. 0 means the user turned sleeping off. */
function sleepMinutesFor(settings, level) {
  const configured = Number((settings || {}).sleepMinutes);
  if (!Number.isFinite(configured) || configured <= 0) return 0; // their choice; pressure does not undo it
  if (level === "high") return Math.min(configured, PRESSURE_SLEEP_MINUTES);
  if (settings && settings.lowRamMode) return Math.min(configured, LOW_RAM_SLEEP_MINUTES);
  return configured;
}

function withinFetchLimit(bytes, limit = MAX_FETCH_BYTES) {
  return Number(bytes) <= limit;
}

module.exports = {
  DEFAULT_SLEEP_MINUTES, PRESSURE_SLEEP_MINUTES, LOW_RAM_SLEEP_MINUTES,
  MAX_TRACKER_LOG_PER_TAB, MAX_FETCH_BYTES,
  assess, sleepMinutesFor, withinFetchLimit
};
