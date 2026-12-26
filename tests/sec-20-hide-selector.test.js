"use strict";
// SEC-20: runs the real getPageConfig/hideSelector handlers from main.js with a lying page.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const hideRules = require("../src/lib/hide-rules");

const main = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");
const one = (start, end) => { const a = main.indexOf(start); return main.slice(a, main.indexOf(end, a)); };
// Issue #51 R6 moved the body into computePageConfig behind a per-host cache, so the block
// starts there. The cache itself is covered by tests/perf-51-restore-and-preload.test.js; here
// it is a pass-through, so each call still exercises the real policy and host checks.
const block = one("const pageConfigCache = createPageConfigCache", 'secureOn("argon:glance"') +
  one('secureOn("argon:hideSelector"', 'secureOn("argon:progress"');

const handlers = {}, asked = [];
const state = { settings: {}, hiddenSelectors: { "bank.example": [".balance"] }, sitePrivacy: {}, adBlockPausedSites: [], darkenSites: {} };
new Function("secureHandle", "secureOn", "withContext", "contextForWebContents", "trackingSvc", "state", "savePersisted", "toast",
  "hostOfSender", "isSafeSelector", "hiddenFor", "addHidden", "createPageConfigCache", block)(
  (name, _, fn) => { handlers[name] = fn; }, (name, _, fn) => { handlers[name] = fn; }, (ctx, fn) => fn(), () => null,
  { getEffectiveSitePolicy: host => { asked.push(host); return {}; } }, state, () => {}, () => {},
  hideRules.hostOfSender, hideRules.isSafeSelector, hideRules.hiddenFor, hideRules.addHidden,
  ({ compute }) => ({ get: compute, invalidate() {}, invalidateAll() {} }));

const from = url => ({ senderFrame: { url }, sender: { send: () => {} } });
const config = (url, lie) => handlers["argon:getPageConfig"](from(url), lie);
const hide = (url, payload) => handlers["argon:hideSelector"](from(url), payload);

// The page cannot read or write another site's rules.
assert.deepStrictEqual(config("https://evil.example/", "bank.example").hiddenSelectors, []);
assert.deepStrictEqual(asked, ["evil.example"]);
hide("https://evil.example/x", { host: "bank.example", selector: "div.ad" });
assert.deepStrictEqual(state.hiddenSelectors["bank.example"], [".balance"]);
assert.deepStrictEqual(state.hiddenSelectors["evil.example"], ["div.ad"]);

// Host names that are object keys neither throw nor pollute.
for (const host of ["__proto__", "constructor", "tostring"]) {
  assert.doesNotThrow(() => hide(`http://${host}/`, { selector: "div" }));
  assert.ok(Array.isArray(config(`http://${host}/`).hiddenSelectors));
}
assert.strictEqual(Object.prototype.div, undefined);
assert.strictEqual(({}).length, undefined);

// Selectors that could smuggle CSS are refused; picker output is accepted.
const bad = ["a{}body", "x } * { color: red", "body, *", "a /* b", 'a[href="x"]', "a\\", "a\n*", "", "a".repeat(1025), 7, null];
for (const selector of bad) assert.strictEqual(hideRules.isSafeSelector(selector), false, "accepted " + JSON.stringify(selector));
const good = ["#main", "#\\31 23", "div.card > ul > li.a\\:b.w-\\[calc\\(1px\\)\\]", "my-el.x_y", "div.café", "#a\\,b\\{c\\}"];
for (const selector of good) assert.strictEqual(hideRules.isSafeSelector(selector), true, "refused " + selector);
hide("https://evil.example/", { selector: "a{}" });
hide("https://evil.example/", undefined);
hide("about:blank", { selector: "div" });
assert.deepStrictEqual(state.hiddenSelectors["evil.example"], ["div.ad"]);
for (let i = 0; i < 600; i++) hide("https://evil.example/", { selector: "#i" + i });
assert.strictEqual(state.hiddenSelectors["evil.example"].length, 500);
console.log("SEC-20 hide-selector checks passed");
