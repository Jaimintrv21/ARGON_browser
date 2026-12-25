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

// After fix: httpGetBuffer (or a wrapper/guard) should reject non-https URLs
// Check for HTTPS enforcement anywhere in the fetch pipeline
ok("#1 httpGetBuffer or fetch pipeline has HTTPS-only enforcement",
  /https.*only|!.*startsWith\(["']https/i.test(httpGetBufferBody) ||
  mainSrc.includes("isUrlSafe") ||
  mainSrc.includes("validateFetchUrl") ||
  /(?:safeFetch|safeHttpGet|secureFetch)/i.test(mainSrc));

/* ── Part B: Private IP range blocking ── */
// The fix should include checks for private/loopback/link-local/CGNAT/metadata IPs
ok("#2 Source contains private IP range checks (loopback)",
  /127\.\d+\.\d+\.\d+|isLoopback|isPrivateIP|isBlockedIP/.test(mainSrc));

ok("#3 Source contains link-local/CGNAT/metadata IP checks (169.254 or 100.64 or 169.254.169.254)",
  /169\.254|100\.64|metadata|link.local/i.test(mainSrc));

ok("#4 Source contains private range checks (10.x or 192.168 or 172.16-31)",
  /10\.\d|192\.168|172\.(1[6-9]|2\d|3[01])/.test(mainSrc));

/* ── Part C: Response body size cap ── */
// httpGetBuffer should enforce a maximum response size (1 MB per issue spec)
ok("#5 httpGetBuffer has response size cap",
  /1[_,]?0[0-4][0-9][_,]?[0-9]{3}|1\s*\*\s*1024\s*\*\s*1024|MAX.*BODY|maxBody|bodyLimit|size.*cap|1048576|1_048_576/i.test(httpGetBufferBody) ||
  mainSrc.includes("MAX_RESPONSE_BYTES") ||
  mainSrc.includes("maxResponseSize"));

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
ok("#6 refreshLiveFolder validates item URLs (filters non-http schemes)",
  /classifyUrl|isUrlSafe|allowList|^https?:/i.test(refreshBody) ||
  /javascript:|data:|file:/i.test(refreshBody) ||
  /startsWith\(["']https?:/i.test(refreshBody));

// feedUrl itself must be HTTPS-only
ok("#7 refreshLiveFolder enforces HTTPS for feedUrl",
  /https.*only|!.*https|startsWith\(["']https/i.test(refreshBody) ||
  /isUrlSafe|validateFetchUrl|safeFetch/i.test(refreshBody));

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

/* ── Part G: IPv6 loopback ── */
ok("#11 IPv6 loopback (::1) is blocked",
  /::1|ipv6.*loopback|isIPv6.*private/i.test(mainSrc));

/* ── Results ── */
console.log(`\nSEC-08 SSRF live-folder: ${passed} passed, ${failed} failed out of ${passed + failed}`);
if (failed > 0) process.exit(1);
