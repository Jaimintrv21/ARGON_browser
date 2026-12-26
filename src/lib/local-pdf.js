"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { fileURLToPath, pathToFileURL } = require("node:url");

/** Path and file: URL for a local file that really is a PDF, otherwise null. */
function resolveLocalPdf(input) {
  try {
    let raw = String(input || "").trim();
    if (/^file:/i.test(raw)) {
      if (new URL(raw).host) return null; // no remote shares via URL
      raw = fileURLToPath(raw);
    } else if (/^[a-z][a-z0-9+.-]+:/i.test(raw)) {
      return null; // any other scheme (a drive letter is a single character)
    }
    const filePath = path.resolve(raw);
    if (!/\.pdf$/i.test(filePath) || !fs.statSync(filePath).isFile()) return null;
    const head = Buffer.alloc(5);
    const fd = fs.openSync(filePath, "r");
    try { fs.readSync(fd, head, 0, 5, 0); } finally { fs.closeSync(fd); }
    if (head.toString("latin1") !== "%PDF-") return null;
    return { filePath, url: pathToFileURL(filePath).href };
  } catch (e) {
    return null;
  }
}

module.exports = { resolveLocalPdf };
