"use strict";
/**
 * SEC-08  SSRF guard for live-folder feeds, httpGetBuffer, and MCP download
 *
 * Covers:
 *   1. httpGetBuffer / httpGetText must be HTTPS-only (no plain HTTP)
 *   2. DNS-resolved IPs must be checked against private/loopback/link-local/CGNAT/metadata ranges
 *   3. Response body capped at 1 MB
 *   4. refreshLiveFolder item URLs must pass the URL allow-list (no javascript:/data:/file:)
 *   5. MCP argon_download_url must reject non-HTTPS and private IPs
 *   6. Redirect hops must re-check the target IP
 */

const fs = require("fs");
const path = require("path");

const mainPath = path.join(__dirname, "..", "src", "main.js");
const mainSrc = fs.readFileSync(mainPath, "utf8");

let passed = 0, failed = 0;
function ok(label, cond) {
  if (cond) { passed++; console.log("  [PASS]", label); }
  else { failed++; console.log("  [FAIL]", label); }
}

/* ── Part A: httpGetBuffer must reject plain HTTP ── */
// The function should enforce HTTPS-only or there should be a wrapper/guard
const httpGetBufferBody = (() => {
  const start = mainSrc.indexOf("function httpGetBuffer(");
  if (start === -1) return "";
  let depth = 0, i = mainSrc.indexOf("{", start);
  for (; i < mainSrc.length; i++) {
    if (mainSrc[i] === "{") depth++;
    else if (mainSrc[i] === "}") { depth--; if (depth === 0) break; }
  }
  return mainSrc.slice(start, i + 1);
})();

// This accepted any of four guessed names appearing anywhere in main.js. What it meant to
// ask is whether validateFetchUrl refuses a non-HTTPS URL, and that is checked for real in
// tests/sec-08-guard-behaviour.test.js, which runs the function. Here: the function exists
// and the fetch path uses it.
ok("#1 a fetch guard exists and the MCP fetch path awaits it",
  /async function validateFetchUrl\(/.test(mainSrc) &&
  /await validateFetchUrl\(/.test(mainSrc));

/* ── Part B: Private IP range blocking ──
   These three used to grep main.js for "127.", "169.254" or the word "isBlockedIP". Any one
   of those appearing anywhere in a 5,000-line file passed the check, including inside a
   comment, and nothing noticed whether the guard worked or was inverted.
   The decision now lives in src/lib/ssrf-guard.js, where tests/ssrf-guard.test.js runs real
   addresses through it - loopback, private, CGNAT, metadata, IPv4-mapped IPv6 and the range
   boundaries. Here we only check that main.js uses that guard rather than a private copy. */
const ssrf = require("../src/lib/ssrf-guard");
ok("#2 Loopback, private and metadata addresses are refused",
  ssrf.isBlockedIP("127.0.0.1") && ssrf.isBlockedIP("10.0.0.5") && ssrf.isBlockedIP("192.168.1.1"));

ok("#3 Link-local, CGNAT and cloud metadata are refused",
  ssrf.isBlockedIP("169.254.169.254") && ssrf.isBlockedIP("100.64.0.1") &&
  ssrf.isBlockedIP("::ffff:169.254.169.254") && !ssrf.isBlockedIP("8.8.8.8"));

ok("#4 main.js uses the tested guard instead of its own IP check",
  /require\(["']\.\/lib\/ssrf-guard["']\)/.test(mainSrc) &&
  !/new net\.BlockList\(/.test(mainSrc));

/* ── Part C: Response body size cap ── */
// httpGetBuffer should enforce a maximum response size (1 MB per issue spec)
// Eight alternative spellings of "a number near a megabyte" meant this passed on any file
// containing a six-digit number. The cap is one value; read it and check it.
ok("#5 the response cap is defined as 1 MB and passed to the fetch helper",
  /const MAX_RESPONSE_BYTES = 1_048_576;/.test(mainSrc) &&
  /maxBytes: MAX_RESPONSE_BYTES/.test(mainSrc));

/* ── Part D: refreshLiveFolder validates item URLs ── */
const refreshBody = (() => {
  const start = mainSrc.indexOf("async function refreshLiveFolder(");
  if (start === -1) return "";
  let depth = 0, i = mainSrc.indexOf("{", start);
  for (; i < mainSrc.length; i++) {
    if (mainSrc[i] === "{") depth++;
    else if (mainSrc[i] === "}") { depth--; if (depth === 0) break; }
  }
  return mainSrc.slice(start, i + 1);
})();

// Feed item URLs must be validated — no javascript:/data:/file: schemes
// The old version passed if the body merely contained the text "javascript:" - which a
// comment warning about javascript: URLs would satisfy. This asserts the guard: anything
// that is not http(s) is skipped, and the loop continues rather than falling through.
ok("#6 refreshLiveFolder drops feed item URLs that are not http(s)",
  /if \(!\/\^https\?:\/i\.test\(itemUrl\)\)[\s\S]{0,120}continue;/.test(refreshBody));

// feedUrl itself must be HTTPS-only
ok("#7 refreshLiveFolder returns early unless the feed URL itself is HTTPS",
  /if \(!f\.feedUrl\.startsWith\("https:"\)\)[\s\S]{0,140}return;/.test(refreshBody));

/* ── Part E: MCP argon_download_url validates URL ── */
const mcpDownloadSection = (() => {
  const start = mainSrc.indexOf('toolName === "argon_download_url"');
  if (start === -1) return "";
  return mainSrc.slice(start, start + 600);
})();

ok("#8 MCP argon_download_url validates URL scheme",
  /classifyUrl|isUrlSafe|validateFetchUrl|https|blocked|deny/i.test(mcpDownloadSection));

/* ── Part F: DNS resolution and re-check on redirects ── */
ok("#9 Source includes DNS lookup for IP validation (dns.lookup or dns.resolve or getaddrinfo)",
  /dns\.lookup|dns\.resolve|getaddrinfo|lookupAddress/i.test(mainSrc));

ok("#10 Redirect hops re-check resolved IP",
  /redirect.*check|redirect.*validat|re.check|checkRedirect|isBlockedIP|isPrivateIP/i.test(mainSrc) ||
  (mainSrc.includes("httpGetBuffer") && /redirect.*isUrlSafe|redirect.*blocked/i.test(mainSrc)));

/* ── Part G: IPv6 ── */
ok("#11 IPv6 loopback, link-local and unique-local are blocked, public IPv6 is not",
  ssrf.isBlockedIP("::1") && ssrf.isBlockedIP("fe80::1") && ssrf.isBlockedIP("fc00::1") &&
  !ssrf.isBlockedIP("2606:4700:4700::1111"));

/* ── Results ── */
console.log(`\nSEC-08 SSRF live-folder: ${passed} passed, ${failed} failed out of ${passed + failed}`);
if (failed > 0) process.exit(1);
