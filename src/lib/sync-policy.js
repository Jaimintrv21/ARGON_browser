"use strict";
// Issue #58 (SEC-23): folder sync wrote the whole persisted payload as readable JSON into a
// folder users point at Dropbox or OneDrive. Argon already has end-to-end encrypted sync, so
// the plain path was a weaker duplicate of it. Plain sync is now off unless the user turns it
// on deliberately, and even then it carries only what sync is for.
const nodeFs = require("node:fs");
const nodePath = require("node:path");

const PLAIN_FILE_RE = /^argon-sync(-[A-Za-z0-9_-]+)?\.json$/;

// Never written to a plain file, whatever the settings say.
// syncMeta is the important one and the issue does not name it: buildPersistPayload includes
// it and toSyncable spreads the payload, so wrapped key material was going to the cloud.
const NEVER_PLAIN = ["syncMeta", "customCss", "history", "downloads", "handoffPairedDevices", "passkeys"];

// Anything inside settings that is a credential or a local path.
const SENSITIVE_SETTING = /(token|secret|password|key|credential|customCss|recovery)/i;

function shouldWritePlain(settings) {
  const s = settings || {};
  // Strictly a boolean true: a stray "true" or 1 in a hand-edited settings file must not
  // silently start writing readable copies of someone's bookmarks to a cloud folder.
  return !!s.syncFolder && s.allowUnencryptedSync === true;
}

/** A copy carrying only what folder sync is for. Does not mutate the input. */
function sanitizePlainPayload(payload) {
  const out = { ...(payload || {}) };
  for (const key of NEVER_PLAIN) delete out[key];
  if (out.settings && typeof out.settings === "object") {
    const settings = {};
    for (const [k, v] of Object.entries(out.settings)) {
      if (!SENSITIVE_SETTING.test(k)) settings[k] = v;
    }
    out.settings = settings;
  }
  return out;
}

function findPlainSyncFiles(folder, { fs = nodeFs } = {}) {
  try {
    return fs.readdirSync(folder)
      .filter(name => PLAIN_FILE_RE.test(name))
      .map(name => nodePath.join(folder, name));
  } catch (err) {
    return [];
  }
}

function findEncryptedSyncFiles(folder, { fs = nodeFs } = {}) {
  try {
    return fs.readdirSync(folder).filter(name => /^argon-e2ee-.*\.enc\.json$/.test(name));
  } catch (err) {
    return [];
  }
}

/**
 * What to do about plain files already sitting in the folder. This only decides; it never
 * deletes anything, because losing someone's bookmarks to a cleanup is worse than leaving a
 * readable file they chose.
 */
function planPlainMigration({ folder, settings, fs = nodeFs } = {}) {
  const files = findPlainSyncFiles(folder, { fs });
  if (!files.length) return { action: "none", files: [] };
  if (settings && settings.allowUnencryptedSync === true) {
    return { action: "none", files, reason: "the user has opted in to unencrypted sync" };
  }
  return {
    action: "offer-encrypt",
    files,
    reason: "unencrypted sync files are in this folder; offer to encrypt them and remove the plain copies"
  };
}

/** A plain file may only be removed once an encrypted file is actually present. */
function canRemovePlain(folder, plainFile, { fs = nodeFs } = {}) {
  if (!findEncryptedSyncFiles(folder, { fs }).length) return false;
  try {
    return fs.existsSync(plainFile);
  } catch (err) {
    return false;
  }
}

module.exports = {
  PLAIN_FILE_RE, NEVER_PLAIN,
  shouldWritePlain, sanitizePlainPayload,
  findPlainSyncFiles, findEncryptedSyncFiles,
  planPlainMigration, canRemovePlain
};
