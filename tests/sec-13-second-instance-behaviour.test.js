"use strict";
// SEC-13: runs the real second-instance handler from main.js with fake windows.
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

const main = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");
const block = main.slice(main.indexOf("const gotTheLock = app.requestSingleInstanceLock();"), main.indexOf('app.on("window-all-closed"'));

function run({ window, argv }) {
  const calls = [];
  const fake = id => ({ id, isDestroyed: () => false, isMinimized: () => true,
    restore: () => calls.push("restore"), show: () => calls.push("show"), focus: () => calls.push("focus") });
  let handler;
  const app = { requestSingleInstanceLock: () => true, isReady: () => true, quit: () => calls.push("quit"),
    on: (name, fn) => { if (name === "second-instance") handler = fn; }, whenReady: () => ({ then: () => {} }) };
  const mainWin = window ? fake(1) : null;
  new Function("app", "mainWin", "createMainWindow", "windowContexts", "withContext", "createTab", block)(
    app, mainWin, () => { calls.push("create"); return fake(2); }, new Map([[1, "one"], [2, "two"]]),
    (ctx, fn) => { calls.push("ctx:" + ctx); fn(); }, url => calls.push("tab:" + url));
  handler({}, argv);
  return calls;
}

assert.deepStrictEqual(run({ window: true, argv: ["argon.exe", "--flag", "https://example.com/", "file:///c:/x"] }),
  ["restore", "show", "focus", "ctx:one", "tab:https://example.com/"]);
assert.deepStrictEqual(run({ window: false, argv: ["argon.exe"] }),
  ["create", "restore", "show", "focus", "ctx:two"]);
console.log("SEC-13 second-instance behaviour checks passed");
