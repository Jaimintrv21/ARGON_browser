"use strict";
// SEC-21: runs the real permission request handler from main.js; only a grant may mark the tab.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const main = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");
// The permission sets moved to src/lib/permission-policy.js; the handler that uses them is
// still here, and that handler is what this test exercises. permPolicy is injected so the
// real decision function runs, not a stand-in.
const permPolicy = require("../src/lib/permission-policy");
const block = main.slice(main.indexOf("  // SEC-05: which permissions ask"), main.indexOf("  // SEC-05: Permission check handler"));
if (!block) throw new Error("could not slice the permission request handler out of main.js");

async function ask(perm, { click = 1, stored, isMainFrame = true, url = "https://site.example/" } = {}) {
  let handler, answer;
  const tab = {};
  const state = { settings: {}, permissionDecisions: stored === undefined ? {} : { "https://site.example": { [perm]: stored } } };
  new Function("ses", "contextForWebContents", "findTabAndContextByWcId", "state", "dialog", "mainWin", "savePersisted", "isPrivate", "permPolicy", block)(
    { setPermissionRequestHandler: fn => { handler = fn; } }, () => null, () => ({ tab }), state,
    { showMessageBox: async () => ({ response: click, checkboxChecked: false }) }, null, () => {}, false, permPolicy);
  handler({ id: 1, getURL: () => "https://top.example/" }, perm, ok => { answer = ok; }, { requestingUrl: url, isMainFrame });
  await new Promise(r => setImmediate(r));
  return { granted: answer, marked: !!tab.mediaActive };
}

(async () => {
  for (const perm of ["media", "display-capture"]) {
    assert.deepStrictEqual(await ask(perm, { click: 1 }), { granted: false, marked: false }, perm + " blocked at the prompt");
    assert.deepStrictEqual(await ask(perm, { stored: false }), { granted: false, marked: false }, perm + " stored block");
    assert.deepStrictEqual(await ask(perm, { isMainFrame: false }), { granted: false, marked: false }, perm + " cross-origin frame");
    assert.deepStrictEqual(await ask(perm, { url: "about:blank", stored: true }), { granted: false, marked: false }, perm + " opaque origin");
    assert.deepStrictEqual(await ask(perm, { click: 0 }), { granted: true, marked: true }, perm + " allowed at the prompt");
    assert.deepStrictEqual(await ask(perm, { stored: true }), { granted: true, marked: true }, perm + " stored allow");
  }
  assert.deepStrictEqual(await ask("fullscreen"), { granted: true, marked: false });
  console.log("SEC-21 media flag checks passed");
})().catch(err => { console.error(err); process.exitCode = 1; });
