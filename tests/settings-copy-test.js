const assert = require("node:assert/strict");
const ui = require("node:fs").readFileSync(require.resolve("../src/chrome.js"),"utf8");
const rows = ui.split("const SETTINGS_SECTIONS =")[1].split("PHASE 3 UI HELPERS")[0];
assert.equal(rows.match(/"Appearance":/g).length, 1);
assert.ok(!rows.includes('"Customization":'));
const labels = [...rows.matchAll(/^    \["[^"]*", "([^"]*)", "([^"]*)", "/gm)];
assert.ok(labels.length >= 60);
for (const [,name,desc] of labels) {
  assert.ok(name.split(/\s+/).length <= 5, name);
  assert.ok(desc.split(/\s+/).length <= 14, desc);
}
assert.ok(ui.includes("OLD_SETTING_NAMES[key]") && ui.includes("appearance customization"));
