"use strict";
// Issue #68 step, second block out of src/main.js. SEC-04: a resolved path must be inside the
// downloads directory before the app will open it. Pure, so it moves cleanly and can be tested
// for the prefix trap directly (/downloads-evil must not count as inside /downloads).

/** True when filePath resolves to downloadsDir or something under it. */
function isInsideDir(filePath, dir, { path: nodePath = require("node:path"), platform = process.platform } = {}) {
  const resolved = nodePath.resolve(filePath);
  const resolvedDir = nodePath.resolve(dir);
  if (platform === "win32") {
    // Case-insensitive comparison on Windows.
    const a = resolved.toLowerCase(), b = resolvedDir.toLowerCase();
    return a.startsWith(b + nodePath.sep) || a === b;
  }
  return resolved.startsWith(resolvedDir + nodePath.sep) || resolved === resolvedDir;
}

module.exports = { isInsideDir };
