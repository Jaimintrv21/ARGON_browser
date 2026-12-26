"use strict";
// CLEAN-02: pins block/allow decisions and keeps blocking data out of main.js.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const tracking = require("../src/services/tracking-protection");

const decide = (url, custom = [], filter = [], fp = false) => {
  const r = tracking.classifyRequest(url, custom, filter, fp);
  return r.blocked ? r.category : "allow";
};
const cases = [
  ["https://stats.g.doubleclick.net/x", "tracker"],
  ["https://www.google-analytics.com/collect", "tracker"],
  ["https://imasdk.googleapis.com/js/sdk.js", "tracker"],
  ["https://ads.example.com/a.png", "subdomain-tracker"],
  ["https://telemetry.example.com/", "subdomain-tracker"],
  ["https://example.com/pagead/js/x.js", "url-pattern"],
  ["https://example.com/static/gtm.js", "url-pattern"],
  ["https://www.youtube.com/api/stats/ads?x=1", "url-pattern"],
  ["https://example.com/adsbygoogle.js", "url-pattern"],
  ["https://example.com/", "allow"],
  ["https://jnn-pa.googleapis.com/x", "allow"],
  ["https://notdoubleclick.net.example.org/", "allow"],
  ["https://example.com/loads/banner.png", "allow"],
  ["not a url", "allow"]
];
for (const [url, expected] of cases) assert.strictEqual(decide(url), expected, url);
assert.strictEqual(decide("https://a.mine.test/", ["mine.test"]), "custom-domain");
assert.strictEqual(decide("https://a.list.test/", [], ["list.test"]), "filter-list");

const main = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");
assert.doesNotMatch(main, /const AD_(TRACKER_HOSTS|SUBDOMAIN_PREFIXES|URL_PATTERNS)\b/);
console.log("CLEAN-02 blocklist checks passed");
