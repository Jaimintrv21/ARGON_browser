/**
 * SEC-06 / SEC-07  –  Extension download & extraction hardening
 *
 * Issue #22 (SEC-06): Store-installed extensions are not signature-checked,
 *   and the downloader accepts plain HTTP and unlimited size.
 * Issue #23 (SEC-07): ZIP/CRX extraction is not hardened (zip-slip,
 *   zip-bomb, trusted offsets, weak traversal check).
 *
 * All checks are static-analysis (source inspection) so they run without
 * Electron.  They verify the defence is coded, not that it fires at runtime.
 */

"use strict";
const fs   = require("node:fs");
const path = require("node:path");

const MAIN = path.join(__dirname, "..", "src", "main.js");
const mainSrc = fs.readFileSync(MAIN, "utf8");

const UPDATE = path.join(__dirname, "..", "src", "services", "builtin-update.cjs");
const updateSrc = fs.existsSync(UPDATE) ? fs.readFileSync(UPDATE, "utf8") : "";

// Extract specific function bodies for more precise checks
function extractFn(src, name) {
  const start = src.indexOf(`function ${name}(`);
  if (start === -1) return "";
  const rest = src.slice(start);
  let depth = 0, end = 0;
  // Start at the body brace, not at a `= {}` default in the parameter list.
  for (let i = rest.search(/\)\s*\{/) + 1; i < rest.length; i++) {
    if (rest[i] === "{") depth++;
    if (rest[i] === "}") { depth--; if (depth === 0) { end = i + 1; break; } }
  }
  return rest.slice(0, end);
}

const httpGetBuf   = extractFn(mainSrc, "httpGetBuffer");
const stageCrx     = extractFn(mainSrc, "stageCrxFromStore");
const stageLocal   = extractFn(mainSrc, "stageLocalCrxFile");
const extractZip   = extractFn(mainSrc, "extractCrxOrZip");

let failures = 0;
let passes   = 0;

function check(label, ok) {
  if (ok) { passes++; console.log(`  ✓  ${label}`); }
  else    { failures++; console.error(`  ✗  ${label}`); }
}

console.log("\n=== SEC-06  Extension download hardening ===\n");

// 1. httpGetBuffer must reject plain HTTP URLs (non-https)
check("1. httpGetBuffer rejects non-https URLs",
  /!url\.startsWith\(["']https:/i.test(httpGetBuf) ||
  /throw[\s\S]{0,100}(?:HTTPS\s*only|https\s*required|not\s*https)/i.test(httpGetBuf)
);

// 2. httpGetBuffer must enforce a redirect allow-list
check("2. Redirect allow-list enforced during download",
  /(?:clients2\.google(?:usercontent)?\.com|allowedHost|ALLOWED_REDIRECT|redirectAllowList)/i.test(httpGetBuf)
);

// 3. httpGetBuffer must cap response body size (max ~64 MB)
check("3. Response body size capped in httpGetBuffer",
  /(?:maxSize|MAX_BODY|MAX_DOWNLOAD|totalSize|bodyLimit|downloaded)[\s\S]{0,300}(?:abort|destroy|reject|throw)/i.test(httpGetBuf) ||
  /(?:totalSize|totalBytes|downloaded)[\s\S]{0,500}(?:>|>=|exceed)/i.test(httpGetBuf)
);

// 4. stageCrxFromStore must call verifyCrx3 (signature verification)
check("4. stageCrxFromStore calls verifyCrx3 for signature check",
  /verifyCrx3/.test(stageCrx)
);

// 5. verifyCrx3 must verify the extension ID matches the hash
check("5. verifyCrx3 verifies extension ID hashes to CRX key hash",
  /Incorrect store ID/.test(updateSrc) && /hash\.equals/.test(updateSrc)
);

// 6. stageLocalCrxFile should warn about unverified source for local .crx/.zip
check("6. Local .crx/.zip gets unverified-source warning",
  /(?:unverified|warning|caution|not.verified|localWarning)/i.test(stageLocal)
);

console.log("\n=== SEC-07  ZIP/CRX extraction hardening ===\n");

// 7. extractCrxOrZip must cap total entry count (<= 5000)
check("7. Entry count capped (<= 5000)",
  /(?:totalEntries|entryCount|entries)[\s\S]{0,300}(?:5000|MAX_ZIP_ENTRIES|MAX_ENTRIES)/i.test(extractZip) ||
  /(?:>|>=)[\s\S]{0,30}5000/i.test(extractZip) ||
  /MAX_ZIP_ENTRIES/i.test(extractZip)
);

// 8. extractCrxOrZip must cap total uncompressed size (<= 200 MB)
check("8. Total uncompressed size capped (<= 200 MB)",
  /(?:totalSize|totalUncompressed|MAX_TOTAL|200\s*\*?\s*1024\s*\*?\s*1024|209715200)/i.test(extractZip)
);

// 9. extractCrxOrZip must cap per-file uncompressed size (<= 50 MB)
check("9. Per-file uncompressed size capped (<= 50 MB)",
  /(?:maxFileSize|MAX_FILE|MAX_ZIP_FILE|perFileLimit|50\s*\*?\s*1024\s*\*?\s*1024|52428800)/i.test(extractZip)
);

// 10. inflateRawSync must use maxOutputLength
check("10. inflateRawSync uses maxOutputLength",
  /inflateRawSync\([^)]*\{[\s\S]{0,100}maxOutputLength/i.test(extractZip)
);

// 11. Compression ratio check (<= 100:1)
check("11. Compression ratio capped (<= 100:1)",
  /(?:ratio|COMPRESSION_RATIO)/i.test(extractZip) ||
  /outData\.length[\s\S]{0,200}compData\.length[\s\S]{0,100}100/i.test(extractZip)
);

// 12. Path traversal: use path.resolve + startsWith instead of includes("..")
check("12. Path traversal uses path.resolve + startsWith (not just includes('..'))",
  /path\.resolve\(dest[\s\S]{0,200}startsWith/i.test(extractZip)
);

// 13. Reject names containing ":" (Windows drive letters, alternate data streams)
check("13. Names containing ':' are rejected",
  /(?:safeName|name)[\s\S]{0,100}(?:includes|indexOf|match|test)\([\s\S]{0,30}['"]:['"]/.test(extractZip) ||
  /['"]:['"]/.test(extractZip) && /throw[\s\S]{0,200}(?:colon|drive|stream|reserved)/i.test(extractZip)
);

// 14. Reject Windows reserved device names (CON, NUL, COM1, etc.)
check("14. Windows reserved device names rejected",
  /(?:CON|NUL|COM\d|LPT\d|AUX|PRN)/i.test(extractZip) &&
  /(?:reserved|RESERVED_NAMES|reservedNames)/i.test(extractZip)
);

// 15. Reject names ending in dot or space (Windows trailing chars)
check("15. Names ending in dot or space rejected",
  /(?:endsWith|[\.\s]\$|trailing)/i.test(extractZip) &&
  /throw[\s\S]{0,200}(?:trailing|dot|space|reserved)/i.test(extractZip)
);

// 16. Reject symlink-flag entries.
// This used to accept the mere presence of the word "symlink", which a wrong bitmask passes.
// It did: ((externalAttr >> 16) & 0xf0) === 0xa0 masked permission bits, so it rejected every
// 0644 file and let real symlinks through, and no extension could be installed. The decision
// now lives in src/lib/zip-safety.js, where tests/zip-safety.test.js checks it both ways; here
// we only insist the extractor delegates to it rather than growing its own mask again.
check("16. Symlink-flag entries rejected via the tested helper",
  /zipSafety\.isSymlinkMode\s*\(/.test(extractZip)
);
const extractZipCode = extractZip.replace(/\/\/[^\n]*/g, "");  // judge the code, not the comments
check("16b. The extractor does not hand-roll a file-mode mask",
  !/externalAttr\s*>>/.test(extractZipCode) && !/&\s*0xf0\b/i.test(extractZipCode)
);

// 17. Fail the whole install on any rejected entry (throw, not continue)
check("17. Rejected entries fail the whole install (throw, not continue)",
  /throw[\s\S]{0,100}(?:traversal|reserved|colon|symlink|bomb|ratio|Dangerous|Malicious|unsafe|blocked)/i.test(extractZip)
);

// 18. Bounds-check every offset from the central directory
check("18. Central directory offsets bounds-checked",
  /(?:localOffset|cdOffset)[\s\S]{0,200}(?:>=\s*z\.length|>\s*z\.length|throw[\s\S]{0,100}bounds|throw[\s\S]{0,100}offset|throw[\s\S]{0,100}truncat)/i.test(extractZip)
);

// --- summary ---
console.log(`\n=== RESULT: ${passes} passed, ${failures} failed out of ${passes + failures} ===\n`);
process.exit(failures ? 1 : 0);
