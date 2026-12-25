"use strict";
/**
 * SEC-13  No single-instance lock or second-instance argument handling
 *
 * Without requestSingleInstanceLock, two Argon processes can write the
 * same profile state files (corruption risk).  Without a second-instance
 * handler, URLs passed on the command line of a second launch are ignored
 * instead of being routed through the URL allow-list.
 *
 * Static tests: grep for the required API calls in shipped source.
 */

const fs   = require("fs");
const path = require("path");

const MAIN = fs.readFileSync(
  path.join(__dirname, "..", "src", "main.js"),
  "utf8"
);

let pass = 0;
let fail = 0;

function assert(condition, label) {
  if (condition) { pass++; console.log(`  ✓ ${label}`); }
  else           { fail++; console.error(`  ✗ ${label}`); }
}

console.log("SEC-13  Single-instance lock tests\n");

// --- 1. requestSingleInstanceLock is called ---------------------------------
assert(
  /app\.requestSingleInstanceLock\s*\(/.test(MAIN),
  '#1  app.requestSingleInstanceLock() is called'
);

// --- 2. app.quit() is called when lock is not obtained ----------------------
// Pattern: if (!gotTheLock) { app.quit(); } or similar
assert(
  /requestSingleInstanceLock[\s\S]{0,200}app\.quit\(\)/.test(MAIN),
  '#2  app.quit() follows when lock is not obtained'
);

// --- 3. second-instance event is handled ------------------------------------
assert(
  /app\.on\s*\(\s*["']second-instance["']/.test(MAIN),
  '#3  app.on("second-instance", …) handler registered'
);

// --- 4. second-instance handler focuses the window --------------------------
// Should call win.focus() or win.show() or similar
const secondInstanceBlock = MAIN.match(
  /app\.on\s*\(\s*["']second-instance["'][\s\S]{0,1500}?\n\s*\}\)/
);
const siBlock = secondInstanceBlock ? secondInstanceBlock[0] : "";
assert(
  /(?:\.focus\(\)|\.show\(\)|\.restore\(\))/.test(siBlock),
  '#4  second-instance handler focuses/shows/restores the window'
);

// --- 5. second-instance handler validates URLs from argv --------------------
// Should check URLs before opening them (isInternalUrl, classifyUrl, protocol check, etc.)
assert(
  /(?:isInternalUrl|classifyUrl|protocol\s*[!=]==?\s*["']https?|startsWith\s*\(\s*["']https?:)/.test(siBlock),
  '#5  second-instance handler validates URLs before opening'
);

// --- 6. Lock is acquired before app.whenReady / createMainWindow ------------
const lockPos = MAIN.indexOf("requestSingleInstanceLock");
const readyPos = MAIN.indexOf("app.whenReady");
assert(
  lockPos > -1 && readyPos > -1 && lockPos < readyPos,
  '#6  Lock is acquired before app.whenReady()'
);

// --- Summary ----------------------------------------------------------------
console.log(`\nResult: ${pass} passed, ${fail} failed out of ${pass + fail}`);
if (fail > 0) process.exit(1);
