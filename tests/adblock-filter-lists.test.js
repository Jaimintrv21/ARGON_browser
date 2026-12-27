/**
 * The native engine has to be given rules, or adopting it changes nothing.
 *
 * The first cut built the engine from AD_TRACKER_HOSTS alone - about 200 hostnames turned into
 * ||host^ rules. That is Brave's matcher running the same list the old string-compare blocker
 * used, so it blocked no more than before while looking like a rewrite. Ads kept appearing,
 * which is exactly what was reported.
 *
 * These tests pin the thing that actually matters: that real filter lists ship, that they load,
 * and that they block requests the hostname list never caught - while leaving ordinary page
 * resources alone, because a blocker with false positives is worse than none.
 */
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const engineMod = require(path.join(ROOT, "src", "services", "adblock-engine.js"));

// 1-3. The lists are present, substantial, and in Adblock Plus syntax.
const dir = path.join(ROOT, "assets", "filters");
const lists = fs.readdirSync(dir).filter(f => f.endsWith(".txt"));
assert.ok(lists.length >= 2, "at least EasyList and EasyPrivacy must ship");
let totalRules = 0;
for (const f of lists) {
  const text = fs.readFileSync(path.join(dir, f), "utf8");
  const rules = text.split("\n").filter(l => l.trim() && !l.startsWith("!"));
  assert.ok(rules.length > 1000, f + " looks truncated: only " + rules.length + " rules");
  assert.ok(/^\[Adblock/.test(text), f + " must be an Adblock Plus format list");
  totalRules += rules.length;
}
assert.ok(totalRules > 50000, "expected a real corpus, got " + totalRules + " rules");

// 4. They are reachable through the engine module, not by a path guessed elsewhere.
assert.strictEqual(typeof engineMod.readBundledFilterLists, "function",
  "adblock-engine must expose the bundled lists so there is one place that knows the path");
const bundled = engineMod.readBundledFilterLists();
assert.ok(bundled.length > 100000, "readBundledFilterLists returned almost nothing");

// 5. The engine builds with them.
const t0 = Date.now();
const eng = engineMod.createAdblockEngine({ hosts: [], extraRules: bundled });
const buildMs = Date.now() - t0;
if (!eng.isAvailable()) {
  console.log("adblock-filter-lists: native addon unavailable here (" + eng.lastError() + "); skipped matching");
} else {
  // 6. Startup cost stays sane. Brave parses the same corpus; seconds would be a regression.
  assert.ok(buildMs < 15000, "building the engine took " + buildMs + "ms");

  const blocked = (url, src, type) => {
    const r = eng.check(url, src, type);
    return !!(r && r.blocked);
  };

  // 7-9. Hosts every blocker is judged on.
  for (const [u, s, t] of [
    ["https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js", "https://news.example/", "script"],
    ["https://securepubads.g.doubleclick.net/tag/js/gpt.js", "https://news.example/", "script"],
    ["https://www.google-analytics.com/analytics.js", "https://shop.example/", "script"]
  ]) {
    assert.ok(blocked(u, s, t), "must block " + u);
  }

  // 10-13. False positives are worse than no blocker. Ordinary resources must load.
  for (const [u, s, t] of [
    ["https://www.wikipedia.org/portal/wikipedia.org/assets/js/index.js", "https://www.wikipedia.org/", "script"],
    ["https://fonts.gstatic.com/s/roboto/v30/font.woff2", "https://example.com/", "font"],
    ["https://github.githubassets.com/assets/app.css", "https://github.com/", "stylesheet"],
    ["https://upload.wikimedia.org/wikipedia/commons/a/a9/Example.jpg", "https://en.wikipedia.org/", "image"]
  ]) {
    assert.ok(!blocked(u, s, t), "must not block an ordinary resource: " + u);
  }

  // 14. The point of the exercise: the lists must cover far more than the hostname list did,
  // or the engine is a rewrite that changed nothing. Sampled from the lists' own plain
  // ||host^ rules, which are real ad and tracker hosts.
  const hostRules = [...new Set(
    lists.map(f => fs.readFileSync(path.join(dir, f), "utf8")).join("\n").split("\n")
      .map(l => l.match(/^\|\|([a-z0-9.-]+\.[a-z]{2,})\^$/i))
      .filter(Boolean).map(m => m[1])
  )];
  assert.ok(hostRules.length > 10000, "expected a long tail of host rules, got " + hostRules.length);
  // Compare against the hostname corpus on its own. classifyRequest() must NOT be used as the
  // baseline here: it now consults this very engine, so it would be measured against itself
  // and always tie.
  const tp = require(path.join(ROOT, "src", "services", "tracking-protection.js"));
  const baseHosts = [...(tp.AD_TRACKER_HOSTS || [])];
  // A baseline of zero would make any comparison look spectacular, so prove it is real first.
  assert.ok(baseHosts.length > 100,
    "the hostname corpus must be exported and populated, or this comparison means nothing; got " + baseHosts.length);
  const hostOnly = engineMod.createAdblockEngine({ hosts: baseHosts, extraRules: "" });
  const step = Math.max(1, Math.floor(hostRules.length / 500));
  let sampled = 0, byLists = 0, byHostnames = 0;
  for (let i = 0; i < hostRules.length; i += step) {
    const u = "https://" + hostRules[i] + "/x.js", s = "https://news.example/";
    sampled++;
    if (blocked(u, s, "script")) byLists++;
    if ((hostOnly.check(u, s, "script") || {}).blocked) byHostnames++;
  }
  assert.ok(byLists / sampled > 0.95,
    "the engine should block the hosts its own lists name; got " + byLists + "/" + sampled);
  assert.ok(byLists > byHostnames * 5,
    "the lists must add real coverage over the hostname list; lists " + byLists +
    " vs hostnames " + byHostnames + " of " + sampled);

  console.log("adblock-filter-lists: " + totalRules + " rules from " + lists.length +
    " lists, built in " + buildMs + "ms; of " + sampled + " sampled ad hosts the lists block " +
    byLists + " and the old hostname list " + byHostnames + "; no false positives");
}
