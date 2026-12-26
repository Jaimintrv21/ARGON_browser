/**
 * SEC-02 regression test – The privileged browser-UI window must not be navigable by a file drop.
 *
 * Defence-in-depth checks (all three layers must hold):
 *   1. chrome.js:  the "drop" handler must call preventDefault() for ALL drops
 *                  (before the PDF-only branch), so the default navigate-to-file never fires.
 *   2. main.js:    the main BrowserWindow's webContents must have will-navigate,
 *                  will-frame-navigate, and setWindowOpenHandler guards to block any
 *                  unexpected navigation even if the renderer-side prevention is bypassed.
 *   3. preload-chrome.js:  the privileged window.argon API must be exposed ONLY when the
 *                  page is the packaged chrome.html (file: protocol); any other origin
 *                  must get nothing.
 *
 * Issue: https://github.com/Jaimintrv21/ARGON_browser/issues/18
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

console.log("\n=== SEC-02: Drop Navigation Guard Tests ===\n");

const chromeJsPath = path.join(__dirname, "..", "src", "chrome.js");
const mainJsPath = path.join(__dirname, "..", "src", "main.js");
const preloadChromePath = path.join(__dirname, "..", "src", "preload-chrome.js");

const chromeSrc = fs.readFileSync(chromeJsPath, "utf8");
const mainSrc = fs.readFileSync(mainJsPath, "utf8");
const preloadSrc = fs.readFileSync(preloadChromePath, "utf8");

// ─── Layer 1: chrome.js drop handler must preventDefault() for ALL drops ────

// Find the "drop" event listener.  The handler MUST call e.preventDefault()
// unconditionally (i.e. before or outside any "if (!pdf) return" guard).
// If preventDefault is called only inside the pdf branch, non-PDF drops
// still navigate the UI window.

{
  // Extract the drop handler body
  const dropMatch = chromeSrc.match(
    /window\.addEventListener\(\s*["']drop["']\s*,\s*\(?e\)?\s*=>\s*\{([\s\S]*?)\n\}\);/
  );
  assert.ok(dropMatch, "chrome.js must have a window 'drop' event listener");
  const dropBody = dropMatch[1];

  // The handler should call e.preventDefault() BEFORE any early return for non-PDF.
  // Split the handler into lines and check that preventDefault appears before "return".
  const lines = dropBody.split("\n");
  let foundPreventDefault = false;
  let foundEarlyReturn = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (/e\.preventDefault\(\)/.test(trimmed)) {
      foundPreventDefault = true;
    }
    // An early return that skips preventDefault (like "if (!pdf) return;")
    if (/\breturn\b/.test(trimmed) && !foundPreventDefault) {
      foundEarlyReturn = true;
    }
  }

  assert.ok(
    foundPreventDefault,
    "Drop handler must call e.preventDefault()"
  );
  assert.ok(
    !foundEarlyReturn,
    "Drop handler must NOT return early before calling e.preventDefault(). " +
    "Non-PDF files would navigate the UI window to attacker-controlled HTML."
  );

  console.log("  ✓ Drop handler calls preventDefault() for ALL drops (before any early return)");
}

// ─── Layer 2: main.js must guard mainWin.webContents against navigation ─────

{
  // After creating the BrowserWindow for the UI, the code must register
  // will-navigate and will-frame-navigate listeners on mainWin.webContents
  // (or win.webContents in the openWindowForProfile function scope).

  // Check will-navigate handler on the main window's webContents
  const hasWillNavigate = /\.webContents\.on\(\s*["']will-navigate["']/.test(mainSrc);
  assert.ok(
    hasWillNavigate,
    'main.js must have a will-navigate handler on the main window webContents ' +
    'to prevent the UI window from being navigated away from chrome.html'
  );

  // Check will-frame-navigate or navigate-related guard
  const hasFrameNavigateGuard =
    /\.webContents\.on\(\s*["']will-frame-navigate["']/.test(mainSrc);
  assert.ok(
    hasFrameNavigateGuard,
    'main.js must have a will-frame-navigate handler on the main window webContents'
  );

  // Check setWindowOpenHandler to deny new window creation from the UI window
  const hasWindowOpenHandler = /\.webContents\.setWindowOpenHandler\(/.test(mainSrc);
  assert.ok(
    hasWindowOpenHandler,
    'main.js must call setWindowOpenHandler on the main window webContents to deny ' +
    'popup windows from the privileged UI'
  );

  console.log("  ✓ Main window has will-navigate, will-frame-navigate, and setWindowOpenHandler guards");
}

// ─── Layer 3: preload-chrome.js must check protocol before exposing API ─────

{
  // The preload script must NOT unconditionally call contextBridge.exposeInMainWorld.
  // It must first verify that the page is loaded from file: protocol (the packaged
  // chrome.html), so that if the UI window somehow navigates to a remote page,
  // that page gets NO access to the argon IPC API.

  const hasProtocolCheck =
    /location\.protocol\s*[!=]==?\s*["']file:["']/.test(preloadSrc) ||
    /["']file:["']\s*[!=]==?\s*location\.protocol/.test(preloadSrc);

  assert.ok(
    hasProtocolCheck,
    'preload-chrome.js must check location.protocol === "file:" before exposing ' +
    'the window.argon API, so non-file origins get no IPC access'
  );

  console.log("  ✓ Preload script checks protocol before exposing window.argon API");
}

console.log("\n  All SEC-02 checks passed ✓\n");
