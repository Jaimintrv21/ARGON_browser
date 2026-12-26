"use strict";
// Issue #69 Part 1: the client side of opt-in install stats and the bug/crash report form.
//
// Two things shape this file. First, Argon's pitch is privacy, so every payload here is an
// allow-list: fields are copied in by name, never "everything except what we remembered to
// strip". Second, the issue says the admin service does not exist yet and its URL is unknown
// until the owner stands one up, so this module builds payloads and decides whether sending is
// permitted - it does not send. There is no http client in here on purpose; the caller does the
// request, and with no configured host there is no endpoint to request.
//
// Not implemented here, and listed in the commit: the Electron crashReporter wiring, the
// blocked-install state, and the server and admin panel, which are Parts 2 and 3.

const crypto = require("node:crypto");

const TIMEOUT_MS = 5000;
const MAX_REPORT_BYTES = 100 * 1024;
const REPORTS_PER_HOUR = 5;
const HOUR_MS = 3600_000;

const ROUTES = Object.freeze({
  heartbeat: "/v1/heartbeat",
  reports: "/v1/reports",
  crash: "/v1/crash",
  status: "/v1/status"
});

// A plain hostname. No scheme, no port, no path, no credentials: the caller may only reach the
// one host the owner configured, over https.
const HOSTNAME = /^(?=.{1,253}$)[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/;

// Error codes look like ERR_SOMETHING. Anything else may be a message carrying a path or a URL.
const ERROR_CODE = /^[A-Z][A-Z0-9_]{2,48}$/;

/** Off unless the user turned it on. Only a real boolean counts. */
function isEnabled(settings) {
  return (settings || {}).shareUsageStats === true;
}

/** The one endpoint the owner configured, or null. */
function endpointFor(config, route) {
  const host = String((config || {}).host || "").trim().toLowerCase();
  if (!host || !HOSTNAME.test(host)) return null;
  const pathPart = ROUTES[route];
  if (!pathPart) return null;
  return "https://" + host + pathPart;
}

/** Consent and a destination. Either alone is not enough. */
function canSend(settings, config) {
  return isEnabled(settings) && endpointFor(config, "heartbeat") !== null;
}

/** Generated locally; resetting means calling this again and storing the result. */
function newInstallId() {
  return crypto.randomUUID();
}

function str(value, max) {
  return typeof value === "string" ? value.slice(0, max) : undefined;
}

/**
 * Exactly what a heartbeat contains: the install id, the app version, the OS, the locale.
 * Never a URL, a title, a bookmark, history or an address.
 */
function buildHeartbeat({ installId, version, os, locale, now = Date.now() } = {}) {
  const out = {
    installId: str(installId, 64),
    version: str(version, 32),
    os: str(os, 64),
    locale: str(locale, 16),
    sentAt: now
  };
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  return out;
}

/** The Preview data button must show the real thing, so it is the same function. */
const previewHeartbeat = buildHeartbeat;

/**
 * What "Attach diagnostics" attaches, and nothing else: app version, OS, GPU, a memory figure,
 * error codes, and the names of enabled extensions.
 */
function buildDiagnostics({ version, os, gpu, memoryMB, lastErrorCodes, extensions } = {}) {
  const out = {
    version: str(version, 32),
    os: str(os, 64),
    gpu: str(gpu, 96),
    memoryMB: Number.isFinite(memoryMB) ? Math.round(memoryMB) : undefined,
    lastErrorCodes: Array.isArray(lastErrorCodes)
      ? lastErrorCodes.filter(c => typeof c === "string" && ERROR_CODE.test(c)).slice(0, 10)
      : undefined,
    // Names only. A version or an id would start to identify the install.
    extensions: Array.isArray(extensions)
      ? extensions.filter(e => typeof e === "string").map(e => e.slice(0, 64)).slice(0, 30)
      : undefined
  };
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  return out;
}

const REPORT_TYPES = Object.freeze(["Bug", "Crash", "Suggestion"]);

/**
 * A report from Settings > About. Returns null rather than sending something useless or
 * unexpected. Over the size cap the description is trimmed and the user is told, because
 * silently dropping somebody's bug report is worse than a short one.
 */
function buildReport(form, diagnostics) {
  const f = form || {};
  if (!REPORT_TYPES.includes(f.type)) return null;
  const title = str(f.title, 200);
  const description = str(f.description, MAX_REPORT_BYTES);
  if (!title || !description) return null;

  const report = { type: f.type, title, description };
  const steps = str(f.steps, 4000);
  if (steps) report.steps = steps;
  // The user typed this themselves so they can be replied to; it is not collected silently.
  const email = str(f.email, 160);
  if (email) report.email = email;
  if (diagnostics) report.diagnostics = diagnostics;

  const over = () => Buffer.byteLength(JSON.stringify(report), "utf8") - MAX_REPORT_BYTES;
  if (over() > 0) {
    report.truncated = true;
    while (over() > 0 && report.description.length > 0) {
      report.description = report.description.slice(0, Math.max(0, report.description.length - Math.max(1, over())));
    }
  }
  return report;
}

/** Five reports an hour, counted on the client as the issue asks. */
function createReportLimiter(limit = REPORTS_PER_HOUR, windowMs = HOUR_MS) {
  let sent = [];
  return {
    allow(now = Date.now()) {
      sent = sent.filter(ts => now - ts < windowMs);
      if (sent.length >= limit) return false;
      sent.push(now);
      return true;
    }
  };
}

/** Exponential, capped at a day. A service that is down must not be retried in a loop. */
function backoffMs(attempt) {
  const n = Math.max(1, Math.min(32, Number(attempt) || 1));
  return Math.min(24 * HOUR_MS, 60_000 * Math.pow(2, n - 1));
}

module.exports = {
  TIMEOUT_MS, MAX_REPORT_BYTES, REPORTS_PER_HOUR, REPORT_TYPES, ROUTES,
  isEnabled, endpointFor, canSend, newInstallId,
  buildHeartbeat, previewHeartbeat, buildDiagnostics, buildReport,
  createReportLimiter, backoffMs
};
