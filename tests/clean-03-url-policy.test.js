/**
 * CLEAN-03  URL Policy — table-driven test
 *
 * Tests the unified src/lib/url-policy.js module that consolidates:
 *   • validateHandoffUrl  (services/handoff.js:25)
 *   • validateSafeWebUrl  (services/mcp-server.js:163)
 *   • validateRpOrigin    (services/passkeys.js:80)
 *   • normalizeHost       (main.js:1590)
 *   • baseDomain          (tracking-protection.js:43)
 *   • normalizeDomainInput(tracking-protection.js:52)
 *   • isChromeWebStoreHost(extensions-manager.js:79)
 *
 * Also verifies the old call-sites now import from url-policy.
 */

const fs   = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
let passed = 0, failed = 0;

function test(name, fn) {
  try { fn(); console.log(`  [PASS] ${name}`); passed++; }
  catch (err) { console.error(`  [FAIL] ${name}\n         ${err.message}`); failed++; }
}
function assert(cond, msg) { if (!cond) throw new Error(msg || "Assertion failed"); }

console.log("\n=== CLEAN-03: url-policy.js unit + migration tests ===\n");

/* ------------------------------------------------------------------ */
/*  §1  Module exists and exports the right helpers                   */
/* ------------------------------------------------------------------ */

const modPath = path.join(ROOT, "src", "lib", "url-policy.js");

test("1. src/lib/url-policy.js exists", () => {
  assert(fs.existsSync(modPath), "Module file missing");
});

let UP;
try { UP = require(modPath); } catch (e) { UP = null; }

test("2. exports parseHttpUrl", () => {
  assert(UP && typeof UP.parseHttpUrl === "function");
});
test("3. exports hostOf", () => {
  assert(UP && typeof UP.hostOf === "function");
});
test("4. exports baseDomain", () => {
  assert(UP && typeof UP.baseDomain === "function");
});
test("5. exports isInternalUrl", () => {
  assert(UP && typeof UP.isInternalUrl === "function");
});
test("6. exports isPrivateAddress", () => {
  assert(UP && typeof UP.isPrivateAddress === "function");
});
test("7. exports isAllowedScheme", () => {
  assert(UP && typeof UP.isAllowedScheme === "function");
});
test("8. exports normalizeDomainInput", () => {
  assert(UP && typeof UP.normalizeDomainInput === "function");
});
test("9. exports isChromeWebStoreHost", () => {
  assert(UP && typeof UP.isChromeWebStoreHost === "function");
});

/* ------------------------------------------------------------------ */
/*  §2  parseHttpUrl — table test                                     */
/* ------------------------------------------------------------------ */

if (UP && UP.parseHttpUrl) {
  const goodUrls = [
    ["https://example.com",          "example.com"],
    ["http://example.com:8080/path", "example.com"],
    ["HTTPS://Example.COM/FOO",      "example.com"],
    ["https://sub.domain.co.uk/p",   "sub.domain.co.uk"],
  ];
  goodUrls.forEach(([input, expectedHost], i) => {
    test(`10.${i+1} parseHttpUrl accepts "${input}"`, () => {
      const r = UP.parseHttpUrl(input);
      assert(r.ok === true, `expected ok=true, got ${JSON.stringify(r)}`);
      assert(r.host === expectedHost, `expected host="${expectedHost}", got "${r.host}"`);
    });
  });

  const badUrls = [
    ["javascript:alert(1)",   "javascript:"],
    ["file:///etc/passwd",    "file:"],
    ["data:text/html,<h1>",  "data:"],
    ["blob:https://evil.com","blob:"],
    ["chrome://settings",    "chrome:"],
    ["devtools://devtools",  "devtools:"],
    ["ftp://files.example.com","ftp:"],
    ["",                     "empty"],
    [null,                   "null"],
    [undefined,              "undefined"],
    ["not-a-url",            "garbage"],
    ["://missing-scheme",    "missing-scheme"],
  ];
  badUrls.forEach(([input, label], i) => {
    test(`11.${i+1} parseHttpUrl rejects ${label}`, () => {
      const r = UP.parseHttpUrl(input);
      assert(r.ok === false, `expected ok=false for "${input}", got ${JSON.stringify(r)}`);
      assert(typeof r.error === "string" && r.error.length > 0, "error message required");
    });
  });

  /* IDN / userinfo / IPv6 edge cases */
  test("12.1 parseHttpUrl handles IDN (punycode)", () => {
    const r = UP.parseHttpUrl("https://xn--nxasmq6b.example.com/p");
    assert(r.ok === true, `expected ok for IDN`);
  });
  test("12.2 parseHttpUrl rejects userinfo trick", () => {
    // https://evil.com@good.com should parse but report host = good.com
    const r = UP.parseHttpUrl("https://evil.com@good.com/path");
    assert(r.ok === true);
    assert(r.host === "good.com", `host should be "good.com", got "${r.host}"`);
  });
  test("12.3 parseHttpUrl handles IPv6", () => {
    const r = UP.parseHttpUrl("https://[::1]:8080/path");
    assert(r.ok === true);
    // Node URL hostname includes brackets stripped
    assert(r.host === "::1" || r.host === "[::1]", `unexpected host: ${r.host}`);
  });
  test("12.4 parseHttpUrl handles trailing dot", () => {
    const r = UP.parseHttpUrl("https://example.com./path");
    assert(r.ok === true);
  });
  test("12.5 parseHttpUrl handles uppercase scheme", () => {
    const r = UP.parseHttpUrl("HTTP://EXAMPLE.COM");
    assert(r.ok === true);
    assert(r.host === "example.com");
  });
}

/* ------------------------------------------------------------------ */
/*  §3  hostOf — table test                                           */
/* ------------------------------------------------------------------ */

if (UP && UP.hostOf) {
  const cases = [
    ["https://www.example.com/path",  "www.example.com"],
    ["http://localhost:3000",         "localhost"],
    ["not-a-url-but-a-host",         "not-a-url-but-a-host"],
    ["HTTPS://Example.COM:443/",     "example.com"],
    ["",                             ""],
    [null,                           ""],
    ["http://example.com:8080/foo",  "example.com"],
  ];
  cases.forEach(([input, expected], i) => {
    test(`13.${i+1} hostOf("${input}") => "${expected}"`, () => {
      assert(UP.hostOf(input) === expected, `got "${UP.hostOf(input)}"`);
    });
  });
}

/* ------------------------------------------------------------------ */
/*  §4  baseDomain — table test                                       */
/* ------------------------------------------------------------------ */

if (UP && UP.baseDomain) {
  const cases = [
    ["www.example.com",         "example.com"],
    ["sub.domain.co.uk",        "domain.co.uk"],
    ["example.com",             "example.com"],
    ["foo.bar.baz.com",         "baz.com"],
    ["co.uk",                   "co.uk"],
    ["localhost",               "localhost"],
    ["",                        ""],
    ["deep.sub.domain.org.uk",  "domain.org.uk"],
  ];
  cases.forEach(([input, expected], i) => {
    test(`14.${i+1} baseDomain("${input}") => "${expected}"`, () => {
      assert(UP.baseDomain(input) === expected, `got "${UP.baseDomain(input)}"`);
    });
  });
}

/* ------------------------------------------------------------------ */
/*  §5  isInternalUrl — table test                                    */
/* ------------------------------------------------------------------ */

if (UP && UP.isInternalUrl) {
  test("15.1 isInternalUrl recognizes argon://newtab", () => {
    assert(UP.isInternalUrl("argon://newtab") === true);
  });
  test("15.2 isInternalUrl recognizes argon://settings", () => {
    assert(UP.isInternalUrl("argon://settings") === true);
  });
  test("15.3 isInternalUrl recognizes argon://pdf", () => {
    assert(UP.isInternalUrl("argon://pdf") === true);
  });
  test("15.4 isInternalUrl rejects https://example.com", () => {
    assert(UP.isInternalUrl("https://example.com") === false);
  });
  test("15.5 isInternalUrl rejects argon://unknown", () => {
    assert(UP.isInternalUrl("argon://unknown") === false);
  });
}

/* ------------------------------------------------------------------ */
/*  §6  isPrivateAddress — table test                                 */
/* ------------------------------------------------------------------ */

if (UP && UP.isPrivateAddress) {
  const privates = ["127.0.0.1", "10.0.0.1", "192.168.1.1", "172.16.0.1",
                     "169.254.1.1", "::1", "0.0.0.0", "localhost",
                     "100.64.0.1"]; // CGNAT
  privates.forEach((ip, i) => {
    test(`16.${i+1} isPrivateAddress("${ip}") => true`, () => {
      assert(UP.isPrivateAddress(ip) === true, `expected true for ${ip}`);
    });
  });

  const publics = ["8.8.8.8", "1.1.1.1", "203.0.113.1", "example.com"];
  publics.forEach((ip, i) => {
    test(`17.${i+1} isPrivateAddress("${ip}") => false`, () => {
      assert(UP.isPrivateAddress(ip) === false, `expected false for ${ip}`);
    });
  });
}

/* ------------------------------------------------------------------ */
/*  §7  isAllowedScheme — table test                                  */
/* ------------------------------------------------------------------ */

if (UP && UP.isAllowedScheme) {
  const allowed = ["http:", "https:"];
  allowed.forEach((s, i) => {
    test(`18.${i+1} isAllowedScheme("${s}") => true`, () => {
      assert(UP.isAllowedScheme(s) === true);
    });
  });
  const denied = ["javascript:", "data:", "blob:", "chrome:", "devtools:", "ftp:", "file:", "ms-windows-store:"];
  denied.forEach((s, i) => {
    test(`19.${i+1} isAllowedScheme("${s}") => false`, () => {
      assert(UP.isAllowedScheme(s) === false);
    });
  });
}

/* ------------------------------------------------------------------ */
/*  §8  normalizeDomainInput — table test                             */
/* ------------------------------------------------------------------ */

if (UP && UP.normalizeDomainInput) {
  const cases = [
    ["example.com",                     "example.com"],
    ["0.0.0.0 tracker.ads.com",         "tracker.ads.com"],
    ["127.0.0.1 analytics.evil.com",    "analytics.evil.com"],
    ["||doubleclick.net^",              "doubleclick.net"],
    ["# comment line",                  ""],
    ["! another comment",               ""],
    ["[Adblock Plus 2.0]",             ""],
    ["",                                ""],
    ["EXAMPLE.COM",                     "example.com"],
  ];
  cases.forEach(([input, expected], i) => {
    test(`20.${i+1} normalizeDomainInput("${input}") => "${expected}"`, () => {
      assert(UP.normalizeDomainInput(input) === expected, `got "${UP.normalizeDomainInput(input)}"`);
    });
  });
}

/* ------------------------------------------------------------------ */
/*  §9  isChromeWebStoreHost — table test                             */
/* ------------------------------------------------------------------ */

if (UP && UP.isChromeWebStoreHost) {
  const yes = [
    "https://chromewebstore.google.com/detail/ext/abc",
    "https://chrome.google.com/webstore",
    "https://clients2.google.com/something",
  ];
  yes.forEach((url, i) => {
    test(`21.${i+1} isChromeWebStoreHost("${url}") => true`, () => {
      assert(UP.isChromeWebStoreHost(url) === true);
    });
  });

  const no = [
    "https://example.com",
    "https://google.com",
    "",
    null,
  ];
  no.forEach((url, i) => {
    test(`22.${i+1} isChromeWebStoreHost("${String(url)}") => false`, () => {
      assert(UP.isChromeWebStoreHost(url) === false);
    });
  });
}

/* ------------------------------------------------------------------ */
/*  §10 Static migration checks — old call-sites import url-policy    */
/* ------------------------------------------------------------------ */

const mainSrc    = fs.readFileSync(path.join(ROOT, "src/main.js"), "utf8");
const handoffSrc = fs.readFileSync(path.join(ROOT, "src/services/handoff.js"), "utf8");
const mcpSrc     = fs.readFileSync(path.join(ROOT, "src/services/mcp-server.js"), "utf8");
const passkeySrc = fs.readFileSync(path.join(ROOT, "src/services/passkeys.js"), "utf8");
const tpSrc      = fs.readFileSync(path.join(ROOT, "src/services/tracking-protection.js"), "utf8");
const extMgrSrc  = fs.readFileSync(path.join(ROOT, "src/services/extensions-manager.js"), "utf8");

test("23. handoff.js no longer defines its own validateHandoffUrl", () => {
  assert(!/^function validateHandoffUrl/m.test(handoffSrc),
    "validateHandoffUrl should be removed from handoff.js");
});

test("24. mcp-server.js no longer defines its own validateSafeWebUrl", () => {
  assert(!/^function validateSafeWebUrl/m.test(mcpSrc),
    "validateSafeWebUrl should be removed from mcp-server.js");
});

test("25. passkeys.js no longer defines its own validateRpOrigin body", () => {
  // validateRpOrigin may remain as a thin wrapper or be replaced by an import
  // The key is it no longer has its own URL parsing logic
  const fnBody = passkeySrc.match(/function validateRpOrigin[^{]*\{([\s\S]*?)\n\}/);
  if (fnBody) {
    // If the function still exists, it should be a thin wrapper (< 3 lines of logic)
    const lines = fnBody[1].split("\n").filter(l => l.trim() && !l.trim().startsWith("//"));
    assert(lines.length <= 4, "validateRpOrigin should be a thin wrapper or removed (too many lines)");
  }
  // else: fully removed, also acceptable
});

test("26. main.js no longer defines its own normalizeHost", () => {
  assert(!/^function normalizeHost/m.test(mainSrc),
    "normalizeHost should be removed or replaced by import from url-policy");
});

test("27. tracking-protection.js no longer defines its own baseDomain", () => {
  assert(!/^function baseDomain/m.test(tpSrc),
    "baseDomain should be removed from tracking-protection.js");
});

test("28. tracking-protection.js no longer defines its own normalizeDomainInput", () => {
  assert(!/^function normalizeDomainInput/m.test(tpSrc),
    "normalizeDomainInput should be removed from tracking-protection.js");
});

test("29. extensions-manager.js no longer defines its own isChromeWebStoreHost", () => {
  assert(!/^function isChromeWebStoreHost/m.test(extMgrSrc),
    "isChromeWebStoreHost should be removed from extensions-manager.js");
});

test("30. handoff.js imports from url-policy", () => {
  assert(/require\(.*url-policy.*\)/.test(handoffSrc),
    "handoff.js should import from url-policy");
});

test("31. mcp-server.js imports from url-policy", () => {
  assert(/require\(.*url-policy.*\)/.test(mcpSrc),
    "mcp-server.js should import from url-policy");
});

test("32. passkeys.js imports from url-policy", () => {
  assert(/require\(.*url-policy.*\)/.test(passkeySrc),
    "passkeys.js should import from url-policy");
});

test("33. main.js imports from url-policy", () => {
  assert(/require\(.*url-policy.*\)/.test(mainSrc),
    "main.js should import from url-policy");
});

test("34. tracking-protection.js imports from url-policy", () => {
  assert(/require\(.*url-policy.*\)/.test(tpSrc),
    "tracking-protection.js should import from url-policy");
});

test("35. extensions-manager.js imports from url-policy", () => {
  assert(/require\(.*url-policy.*\)/.test(extMgrSrc),
    "extensions-manager.js should import from url-policy");
});

/* ------------------------------------------------------------------ */
/*  Summary                                                           */
/* ------------------------------------------------------------------ */

console.log(`\n  ${passed} passed, ${failed} failed\n`);
if (failed > 0) process.exit(1);
