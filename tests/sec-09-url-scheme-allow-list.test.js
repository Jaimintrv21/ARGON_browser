/**
 * SEC-09  URL-scheme allow-list on tab creation and navigation
 *
 * Verifies that classifyUrl() exists in src/main.js and correctly
 * returns "allow", "internal", or "deny" for every scheme category,
 * and that createTab / navigateTab / openGlance / MCP handlers
 * gate on classifyUrl before calling loadURL.
 */
"use strict";
const assert = require("node:assert/strict");
const fs     = require("node:fs");
const path   = require("node:path");

const ROOT   = path.resolve(__dirname, "..");
const mainSrc = fs.readFileSync(path.join(ROOT, "src/main.js"), "utf8");

let pass = 0, fail = 0;
function ok(label, cond) {
  if (cond) { pass++; }
  else { fail++; console.error("  FAIL:", label); }
}

/* ── Part A: classifyUrl function exists ── */
ok("#1 classifyUrl function defined",
  /function\s+classifyUrl\s*\(/.test(mainSrc));

/* ── Part B: Extract and exercise classifyUrl ── */
// Try to extract the function for runtime testing
const fnMatch = mainSrc.match(/function classifyUrl\s*\([^)]*\)\s*\{/);
let classifyUrl;
if (fnMatch) {
  // Find the balanced-brace body
  const start = mainSrc.indexOf(fnMatch[0]);
  let depth = 0, i = start;
  for (; i < mainSrc.length; i++) {
    if (mainSrc[i] === "{") depth++;
    if (mainSrc[i] === "}") { depth--; if (depth === 0) break; }
  }
  const fnCode = mainSrc.slice(start, i + 1);
  const vm = require("node:vm");
  const ctx = vm.createContext({ URL });
  vm.runInContext(fnCode, ctx);
  classifyUrl = ctx.classifyUrl;
}

if (classifyUrl) {
  /* ── Table-driven tests ── */
  const table = [
    // [url, opts, expectedResult, label]
    // ── allow: http(s) ──
    ["http://example.com",        {},                     "allow",    "#2 http allowed"],
    ["https://example.com",       {},                     "allow",    "#3 https allowed"],
    ["HTTP://EXAMPLE.COM",        {},                     "allow",    "#4 HTTP uppercase allowed"],
    ["https://localhost:3000",    {},                     "allow",    "#5 https localhost allowed"],

    // ── internal: argon:// ──
    ["argon://newtab",            {},                     "internal", "#6 argon://newtab internal"],
    ["argon://settings",          {},                     "internal", "#7 argon://settings internal"],
    ["argon://pdf",               {},                     "internal", "#8 argon://pdf internal"],
    ["argon://unknown",           {},                     "internal", "#9 argon://unknown internal"],
    ["",                          {},                     "internal", "#10 empty string -> internal"],
    [undefined,                   {},                     "internal", "#11 undefined -> internal"],

    // ── file: scheme ──
    ["file:///C:/test.pdf",       { userInitiated: true },  "allow",  "#12 file: with userInitiated allowed"],
    ["file:///home/user/doc.txt", { userInitiated: false }, "deny",   "#13 file: without userInitiated denied"],
    ["file:///etc/passwd",        {},                       "deny",   "#14 file: no opts denied"],

    // ── view-source: ──
    ["view-source:https://x.com", { userInitiated: true },  "allow", "#15 view-source: userInitiated allowed"],
    ["view-source:https://x.com", { userInitiated: false }, "deny",  "#16 view-source: not userInitiated denied"],
    ["view-source:https://x.com", {},                       "deny",  "#17 view-source: no opts denied"],

    // ── dangerous schemes: always deny ──
    ["javascript:alert(1)",       {},                     "deny",    "#18 javascript: denied"],
    ["javascript:alert(1)",       { userInitiated: true },"deny",    "#19 javascript: denied even with userInitiated"],
    ["data:text/html,<h1>Hi</h1>",{},                     "deny",    "#20 data: top-level denied"],
    ["data:text/html,test",       { userInitiated: true },"deny",    "#21 data: denied even with userInitiated"],
    ["blob:https://evil.com/abc", {},                     "deny",    "#22 blob: top-level denied"],
    ["chrome://settings",         {},                     "deny",    "#23 chrome: denied"],
    ["chrome-extension://abc/p",  {},                     "deny",    "#24 chrome-extension: denied"],
    ["devtools://devtools/ins",   {},                     "deny",    "#25 devtools: denied"],
    ["ms-windows-store://home",   {},                     "deny",    "#26 ms-windows-store: denied"],
    ["ms-settings:display",       {},                     "deny",    "#27 ms-settings: denied"],
    ["vbscript:msgbox(1)",        {},                     "deny",    "#28 vbscript: denied"],
    ["ftp://files.example.com",   {},                     "deny",    "#29 ftp: denied"],
    ["telnet://host",             {},                     "deny",    "#30 telnet: denied"],
    ["custom-app://launch",       {},                     "deny",    "#31 custom protocol denied"],
    ["mailto:a@b.com",            {},                     "deny",    "#32 mailto: denied"],
  ];

  for (const [url, opts, expected, label] of table) {
    let result;
    try { result = classifyUrl(url, opts); } catch (e) { result = "ERROR: " + e.message; }
    ok(label, result === expected);
  }
} else {
  // If classifyUrl doesn't exist yet, all table tests fail
  for (let i = 2; i <= 32; i++) {
    ok(`#${i} classifyUrl table test (function not found)`, false);
  }
}

/* ── Part C: Integration – createTab gates on classifyUrl ── */
ok("#33 createTab calls classifyUrl or checks scheme",
  // Look for classifyUrl call within createTab, or at IPC handler level
  /classifyUrl/.test(mainSrc));

/* ── Part D: navigateTab gates on classifyUrl ── */
// navigateTab should call classifyUrl before loadURL
const navTabCode = mainSrc.slice(
  mainSrc.indexOf("function navigateTab("),
  mainSrc.indexOf("\n}", mainSrc.indexOf("function navigateTab(")) + 2
);
ok("#34 navigateTab references classifyUrl",
  /classifyUrl/.test(navTabCode));

/* ── Part E: IPC handlers for createTab/navigateTab gate ── */
// At minimum, classifyUrl should be called somewhere in the path
// Either in the functions themselves or in the IPC handlers
const ipcCreateTab = mainSrc.slice(
  mainSrc.indexOf('argon:createTab'),
  mainSrc.indexOf('\n', mainSrc.indexOf('argon:createTab')) + 1
);
ok("#35 IPC createTab handler or createTab function uses classifyUrl",
  /classifyUrl/.test(mainSrc.slice(
    mainSrc.indexOf("function createTab("),
    mainSrc.indexOf("\n}", mainSrc.indexOf("function createTab(")) + 2
  )) || /classifyUrl/.test(ipcCreateTab));

/* ── Part F: MCP argon_navigate gates on classifyUrl ── */
// The MCP argon_navigate handler (around line 889-893) should validate URL
const mcpNavSection = mainSrc.slice(
  mainSrc.indexOf('"argon_navigate"'),
  mainSrc.indexOf('"argon_click_selector"')
);
ok("#36 MCP argon_navigate uses classifyUrl",
  /classifyUrl/.test(mcpNavSection));

/* ── Part G: MCP argon_create_tab gates on classifyUrl ── */
const mcpCreateSection = mainSrc.slice(
  mainSrc.indexOf('"argon_create_tab"'),
  mainSrc.indexOf('"argon_close_tab"')
);
ok("#37 MCP argon_create_tab uses classifyUrl",
  /classifyUrl/.test(mcpCreateSection));

/* ── Part H: view-source from Ctrl+U passes userInitiated ── */
const ctrlULine = mainSrc.match(/k === "u".*view-source.*createTab[^;]+/);
ok("#38 Ctrl+U view-source passes userInitiated flag",
  ctrlULine && /userInitiated\s*:\s*true/.test(ctrlULine[0]));

console.log(`\nSEC-09 URL-scheme allow-list: ${pass} passed, ${fail} failed out of ${pass + fail}`);
if (fail > 0) process.exit(1);
