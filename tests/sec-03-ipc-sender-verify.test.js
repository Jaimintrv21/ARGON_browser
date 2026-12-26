/**
 * SEC-03  IPC handlers do not verify who is calling
 *
 * Static-analysis test proving:
 *   1. No raw ipcMain.handle() or ipcMain.on() registrations remain in
 *      src/main.js — every channel must go through secureHandle / secureOn.
 *   2. The secureHandle / secureOn helpers exist and enforce sender checks.
 *   3. The page-policy allow-list matches exactly the channels that
 *      preload-page.js calls via ipcRenderer.send / ipcRenderer.invoke.
 *   4. contextForEvent does NOT fall back to activeCtx or first window.
 */

const fs = require("fs");
const path = require("path");
const assert = require("assert");

const mainSrc = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");
const preloadPageSrc = fs.readFileSync(path.join(__dirname, "..", "src", "preload-page.js"), "utf8");

let pass = 0;
let fail = 0;
function ok(cond, msg) {
  if (cond) { pass++; console.log(`  ✓ ${msg}`); }
  else { fail++; console.error(`  ✗ ${msg}`); }
}

console.log("SEC-03: IPC sender verification");

// ── 1. No raw ipcMain.handle / ipcMain.on outside the wrapper definitions ──

// Find lines with raw ipcMain.handle( or ipcMain.on( that are NOT inside
// the secureHandle/secureOn helper definitions themselves.
const lines = mainSrc.split("\n");
const rawHandleLines = [];
const rawOnLines = [];
for (let i = 0; i < lines.length; i++) {
  const line = lines[i];
  const trimmed = line.trim();

  // Skip comment lines
  if (trimmed.startsWith("//") || trimmed.startsWith("*") || trimmed.startsWith("/*")) continue;

  // Skip the wrapper function definitions (they legitimately call ipcMain internally)
  // We identify them by the function signature pattern
  if (trimmed.startsWith("function secureHandle") || trimmed.startsWith("function secureOn")) continue;
  if (trimmed.includes("ipcMain.handle(channel,") || trimmed.includes("ipcMain.on(channel,")) continue;

  if (/ipcMain\.handle\(/.test(line)) {
    rawHandleLines.push({ num: i + 1, text: trimmed.slice(0, 100) });
  }
  if (/ipcMain\.on\(/.test(line)) {
    rawOnLines.push({ num: i + 1, text: trimmed.slice(0, 100) });
  }
}

ok(rawHandleLines.length === 0,
  `No raw ipcMain.handle() outside wrappers (found ${rawHandleLines.length})`);
if (rawHandleLines.length > 0) {
  rawHandleLines.slice(0, 5).forEach(l => console.error(`    line ${l.num}: ${l.text}`));
  if (rawHandleLines.length > 5) console.error(`    ... and ${rawHandleLines.length - 5} more`);
}

ok(rawOnLines.length === 0,
  `No raw ipcMain.on() outside wrappers (found ${rawOnLines.length})`);
if (rawOnLines.length > 0) {
  rawOnLines.slice(0, 5).forEach(l => console.error(`    line ${l.num}: ${l.text}`));
  if (rawOnLines.length > 5) console.error(`    ... and ${rawOnLines.length - 5} more`);
}

// ── 2. secureHandle and secureOn wrappers exist ──

ok(/function secureHandle\s*\(/.test(mainSrc),
  "secureHandle() wrapper function exists");

ok(/function secureOn\s*\(/.test(mainSrc),
  "secureOn() wrapper function exists");

// The wrappers must check event.senderFrame for "ui" policy
ok(/senderFrame/.test(mainSrc),
  "Wrappers check event.senderFrame");

// ── 3. Page-policy allow-list matches preload-page.js channels ──

// Extract channels used by preload-page.js
const pageChannels = new Set();
const pageChannelRe = /ipcRenderer\.(?:send|invoke)\(\s*"(argon:[^"]+)"/g;
let m;
while ((m = pageChannelRe.exec(preloadPageSrc)) !== null) {
  pageChannels.add(m[1]);
}

// The expected page-policy channels (from the issue)
const expectedPageChannels = new Set([
  "argon:getPageConfig",
  "argon:glance",
  "argon:hideSelector",
  "argon:progress",
  "argon:pipState",
  "argon:swipeBack",
  "argon:formEdited",
  "argon:scrollPosition",
  "argon:cwsRequestInstall",
]);

ok(pageChannels.size === expectedPageChannels.size &&
   [...pageChannels].every(ch => expectedPageChannels.has(ch)),
  `preload-page.js channels match expected page-policy list (${pageChannels.size} channels)`);

// Verify that PAGE_CHANNELS constant exists in main.js with these channels
ok(/PAGE_CHANNELS/.test(mainSrc),
  "PAGE_CHANNELS allow-list constant exists in main.js");

for (const ch of expectedPageChannels) {
  ok(mainSrc.includes(`"${ch}"`),
    `PAGE_CHANNELS includes "${ch}"`);
}

// ── 4. contextForEvent no longer falls back to activeCtx ──

// Extract contextForEvent body
const ctxForEventMatch = mainSrc.match(/function contextForEvent\s*\([^)]*\)\s*\{([\s\S]*?)\n\}/);
ok(ctxForEventMatch !== null, "contextForEvent function found");

if (ctxForEventMatch) {
  const body = ctxForEventMatch[1];
  ok(!body.includes("activeCtx"),
    "contextForEvent does NOT fall back to activeCtx");
  ok(body.includes("null") || body.includes("throw"),
    "contextForEvent returns null or throws when sender is unknown");
}

// ── Results ──
console.log(`\nSEC-03: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
