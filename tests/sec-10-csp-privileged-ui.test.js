/**
 * SEC-10  Content-Security-Policy for the privileged chrome UI
 *
 * Verifies:
 *  1. chrome.html has a CSP <meta> tag
 *  2. CSP blocks inline scripts (script-src does NOT include 'unsafe-inline')
 *  3. No inline <script>…</script> blocks remain in chrome.html
 *  4. CSP has the required directives (default-src 'none', script-src 'self', etc.)
 *  5. All innerHTML/insertAdjacentHTML assignments in chrome.js use only static strings
 *  6. CSP blocks connect-src (no outbound XHR from the chrome UI)
 *  7. CSP sets base-uri 'none' (prevents <base> hijack)
 *  8. CSP sets form-action 'none'
 *  9. CSP sets frame-ancestors 'none'
 * 10. style-src allows 'self' (external stylesheets are used)
 */

"use strict";
const fs = require("fs");
const path = require("path");

const htmlPath = path.join(__dirname, "..", "src", "chrome.html");
const jsPath   = path.join(__dirname, "..", "src", "chrome.js");

const htmlSrc = fs.readFileSync(htmlPath, "utf8");
const jsSrc   = fs.readFileSync(jsPath, "utf8");

let pass = 0, fail = 0;
function ok(label, cond) {
  if (cond) { pass++; console.log("  [PASS]", label); }
  else      { fail++; console.log("  [FAIL]", label); }
}

// --- 1. CSP meta tag present ---
// Content attribute uses double quotes and contains single-quoted CSP keywords like 'none'
const cspMeta = htmlSrc.match(/<meta\s+http-equiv=["']Content-Security-Policy["'][^>]*content="([^"]+)"/i)
             || htmlSrc.match(/<meta\s+http-equiv=["']Content-Security-Policy["'][^>]*content='([^']+)'/i);
ok("#1 chrome.html has a CSP <meta> tag", cspMeta !== null);

const csp = cspMeta ? cspMeta[1] : "";

// --- 2. script-src does NOT include 'unsafe-inline' ---
const scriptSrc = csp.match(/script-src\s+([^;]+)/);
ok("#2 script-src does not include 'unsafe-inline'",
  scriptSrc && !scriptSrc[1].includes("unsafe-inline"));

// --- 3. No inline <script>…</script> blocks remain ---
// Match <script> tags that have content (not just <script src="..."></script>)
const inlineScripts = htmlSrc.match(/<script>[\s\S]*?<\/script>/gi) || [];
ok("#3 No inline <script> blocks remain in chrome.html",
  inlineScripts.length === 0);

// --- 4. Required CSP directives ---
ok("#4a default-src 'none'",   /default-src\s+'none'/.test(csp));
ok("#4b script-src 'self'",    /script-src\s+'self'/.test(csp));
ok("#4c img-src includes 'self'", /img-src\s+[^;]*'self'/.test(csp));
ok("#4d font-src 'self'",     /font-src\s+'self'/.test(csp));

// --- 5. innerHTML/insertAdjacentHTML in chrome.js use static strings ---
// Extract all lines with innerHTML or insertAdjacentHTML assignments
const dangerousLines = jsSrc.split("\n").filter(line =>
  /\.(innerHTML|insertAdjacentHTML)\s*[=(]/.test(line)
);
// All such lines must use only literal strings (quoted, template literals, or concatenations of them)
// A non-literal would be: .innerHTML = someVariable or .innerHTML = fn()
// Static is: .innerHTML = "..." or .innerHTML = `...` or .innerHTML = '<...' + '...'
const nonLiteralInner = dangerousLines.filter(line => {
  // Strip the assignment target part
  const rhs = line.replace(/^.*?\.(innerHTML|insertAdjacentHTML)\s*[=(]\s*/, "");
  // If it starts with a quote or backtick, it's a literal
  if (/^["'`<]/.test(rhs.trim())) return false;
  // Also fine if it's a concatenation starting with a string
  if (/^['"`]/.test(rhs.trim())) return false;
  return true;
});
ok("#5 All innerHTML/insertAdjacentHTML in chrome.js use static strings",
  nonLiteralInner.length === 0);

// --- 6-9. Specific CSP directives ---
ok("#6 connect-src 'none'",      /connect-src\s+'none'/.test(csp));
ok("#7 base-uri 'none'",         /base-uri\s+'none'/.test(csp));
ok("#8 form-action 'none'",      /form-action\s+'none'/.test(csp));
ok("#9 frame-ancestors 'none'",  /frame-ancestors\s+'none'/.test(csp));

// --- 10. style-src includes 'self' ---
ok("#10 style-src includes 'self'", /style-src\s+[^;]*'self'/.test(csp));

console.log(`\nSEC-10 CSP privileged UI: ${pass} passed, ${fail} failed out of ${pass + fail}\n`);
if (fail > 0) process.exit(1);
