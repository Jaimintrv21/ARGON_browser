"use strict";
/**
 * SEC-12  Remote debugging port 9222 opens unauthenticated browser control
 *
 * src/main.js must never append --remote-debugging-port=9222 (or any port).
 * CDP on a fixed port lets any local process read cookies, passwords and
 * private-tab contents.  Agents use the MCP server; if CDP is needed for
 * tests, use --remote-debugging-pipe in test builds only.
 *
 * These tests are pure static-analysis: they grep the shipped source for
 * the banned switch and verify it is absent.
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

console.log("SEC-12  Remote debugging port tests\n");

// --- 1. No --remote-debugging-port anywhere in main.js ----------------------
assert(
  !MAIN.includes("remote-debugging-port"),
  '#1  "remote-debugging-port" string absent from main.js'
);

// --- 2. No appendSwitch with remote-debugging-port --------------------------
assert(
  !/appendSwitch\s*\(\s*["']remote-debugging-port["']/.test(MAIN),
  '#2  No appendSwitch("remote-debugging-port", …) call'
);

// --- 3. Port 9222 literal must not appear in shipped code -------------------
assert(
  !/["']9222["']/.test(MAIN),
  '#3  Port literal "9222" absent from main.js'
);

// --- 4. No hasSwitch for remote-debugging-port (dead-code cleanup) ----------
assert(
  !/hasSwitch\s*\(\s*["']remote-debugging-port["']/.test(MAIN),
  '#4  No hasSwitch("remote-debugging-port") call'
);

// --- 5. No reference to remote-debugging-port in chrome.js either -----------
const CHROME_JS_PATH = path.join(__dirname, "..", "src", "chrome.js");
if (fs.existsSync(CHROME_JS_PATH)) {
  const CHROME_JS = fs.readFileSync(CHROME_JS_PATH, "utf8");
  assert(
    !CHROME_JS.includes("remote-debugging-port"),
    '#5  "remote-debugging-port" absent from chrome.js'
  );
} else {
  assert(true, "#5  chrome.js not found (skip)");
}

// --- 6. No reference to remote-debugging-port in chrome.html ----------------
const CHROME_HTML_PATH = path.join(__dirname, "..", "src", "chrome.html");
if (fs.existsSync(CHROME_HTML_PATH)) {
  const CHROME_HTML = fs.readFileSync(CHROME_HTML_PATH, "utf8");
  assert(
    !CHROME_HTML.includes("remote-debugging-port"),
    '#6  "remote-debugging-port" absent from chrome.html'
  );
} else {
  assert(true, "#6  chrome.html not found (skip)");
}

// --- 7. package.json scripts must not pass --remote-debugging-port ----------
const PKG = JSON.parse(
  fs.readFileSync(path.join(__dirname, "..", "package.json"), "utf8")
);
const scripts = Object.values(PKG.scripts || {}).join("\n");
// Exclude references that are just test-file names (sec-12-…test.js)
const stripped = scripts.replace(/sec-12[^\s]*/g, "");
assert(
  !stripped.includes("remote-debugging-port"),
  '#7  package.json scripts do not pass --remote-debugging-port'
);

// --- Summary ----------------------------------------------------------------
console.log(`\nResult: ${pass} passed, ${fail} failed out of ${pass + fail}`);
if (fail > 0) process.exit(1);
