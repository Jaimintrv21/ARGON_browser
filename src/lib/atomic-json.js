"use strict";
// Issue #59 (SEC-24): state was written straight onto the live file. A crash or power loss
// mid-write left truncated JSON, and the loader fell back to defaults without saying anything,
// which to the user looks like their tabs, bookmarks and settings being wiped.
//
// writeJsonAtomic writes a temp file, fsyncs it, keeps the previous good file as .bak and
// renames into place, so the live file is only ever replaced by a complete one.
// readJsonWithBackup falls back to the .bak and never deletes anything it cannot parse.
const nodeFs = require("node:fs");
const nodePath = require("node:path");

/** Write JSON so the live file is never a partial write. */
function writeJsonAtomic(file, data, { fs = nodeFs, space = 2 } = {}) {
  const tmp = file + ".tmp";
  const bak = file + ".bak";
  let fd = null;
  try {
    fs.mkdirSync(nodePath.dirname(file), { recursive: true });
    const text = JSON.stringify(data, null, space);

    fs.writeFileSync(tmp, text);
    // Without the fsync the rename can land before the bytes do, which is the very crash
    // this is meant to survive.
    try {
      fd = fs.openSync(tmp, "r+");
      fs.fsyncSync(fd);
    } finally {
      if (fd !== null) { try { fs.closeSync(fd); } catch (err) {} fd = null; }
    }

    // Keep one generation back, but only if the current file parses: replacing a good
    // backup with a corrupt one would defeat the point.
    try {
      if (fs.existsSync(file)) {
        const current = fs.readFileSync(file, "utf8");
        JSON.parse(current);
        fs.writeFileSync(bak, current);
      }
    } catch (err) {
      // The live file is already unreadable; leave whatever backup exists alone.
    }

    fs.renameSync(tmp, file);
    return { ok: true };
  } catch (err) {
    try { if (fs.existsSync(tmp)) fs.rmSync(tmp, { force: true }); } catch (e) {}
    return { ok: false, error: String(err && err.message || err) };
  }
}

/**
 * Read JSON, falling back to the backup. A file that cannot be parsed is never deleted or
 * overwritten here: it is the user's data, and it may still be recoverable by hand.
 */
function readJsonWithBackup(file, { fs = nodeFs } = {}) {
  const bak = file + ".bak";
  const attempt = (p, source) => {
    if (!fs.existsSync(p)) return null;
    try {
      return { ok: true, source, data: JSON.parse(fs.readFileSync(p, "utf8")) };
    } catch (err) {
      return { failed: true, source, error: String(err && err.message || err) };
    }
  };

  const main = attempt(file, "main");
  if (main && main.ok) return main;
  const backup = attempt(bak, "backup");
  if (backup && backup.ok) return backup;

  if (!main && !backup) return { ok: false, source: "none", missing: true };
  return {
    ok: false,
    source: "none",
    error: "state could not be read: " + [main, backup].filter(Boolean).map(r => r.source + ": " + r.error).join("; ")
  };
}

// Anything that looks like a credential, and anything that looks like a home directory, is
// replaced before a line is logged. An error message is not a safe place for either.
const REDACTIONS = [
  // The value may itself be a scheme plus a token ("authorization: Bearer abc"), so the
  // scheme word is consumed too. Without this the key matched and the token survived.
  /\b(token|refresh_token|access_token|api[_-]?key|apikey|password|passwd|secret|cookie|authorization|auth|bearer|sid)\b\s*[:=]\s*"?(?:(?:Bearer|Basic|Token)\s+)?[^\s"',;)]+"?/gi,
  /\bBearer\s+[^\s"',;)]+/gi,
  /\b[A-Za-z]:[\\/]Users[\\/][^\\/\s"',;)]+/gi,
  /\/(?:home|Users)\/[^\\/\s"',;)]+/gi
];

function redact(text) {
  let out = String(text == null ? "" : text);
  for (const re of REDACTIONS) out = out.replace(re, "[redacted]");
  return out;
}

/**
 * A logger for the catch blocks that used to be empty. It records where the failure was and
 * what it said, with credentials and home paths stripped, and never the whole error object.
 */
function makeLogger(sink = (line) => console.error(line)) {
  return function logError(scope, err) {
    const message = err && typeof err === "object" && "message" in err ? err.message : err;
    sink("[" + String(scope) + "] " + redact(message === undefined || message === null ? String(message) : message));
  };
}

const logError = makeLogger();

module.exports = { writeJsonAtomic, readJsonWithBackup, makeLogger, logError, redact };
