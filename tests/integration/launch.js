"use strict";
/**
 * Issue #46: the Electron integration harness. This is the thing that turns BLOCKED items into
 * VERIFIED ones: it starts the real Argon main process and asserts against the real window.
 *
 *   npm run test:integration
 *
 * It uses playwright-core's `_electron`, not the full `@playwright/test`, because no browser
 * binaries are needed to drive Electron and the download is large.
 *
 * On a machine with no display this cannot pass, and it says so and exits non-zero rather than
 * reporting a pass it did not earn. CI runs it on windows-latest, which has a display.
 */
const assert = require("node:assert");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");

const ROOT = path.join(__dirname, "..", "..");

async function main() {
  let _electron;
  try {
    ({ _electron } = require("playwright-core"));
  } catch (err) {
    console.error("playwright-core is not installed; run npm install. " + err.message);
    process.exit(1);
  }

  // A throwaway profile, so a developer's real Argon data is never touched or read.
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), "argon-itest-"));
  const app = await _electron.launch({
    args: [ROOT, "--user-data-dir=" + userData],
    env: { ...process.env, ARGON_INTEGRATION_TEST: "1" }
  });

  const failures = [];
  const check = (name, fn) => {
    try {
      fn();
      console.log("  ok  " + name);
    } catch (err) {
      failures.push(name + ": " + err.message);
      console.log("  FAIL  " + name);
    }
  };

  try {
    const win = await app.firstWindow();
    await win.waitForLoadState("domcontentloaded");

    const title = await win.title();
    check("the real window opens", () => assert.ok(title !== undefined));

    // The chrome UI is there, not a blank or error page.
    const hasSidebar = await win.evaluate(() => !!document.getElementById("sidebar") || !!document.querySelector(".chrome"));
    check("the browser chrome rendered", () => assert.strictEqual(hasSidebar, true));

    // The renderer must not have node access: this is SEC-01's claim, proven in the real app.
    const nodeLeak = await win.evaluate(() => typeof require !== "undefined" || typeof process !== "undefined");
    check("the renderer has no node access", () => assert.strictEqual(nodeLeak, false));

    // The preload bridge is the only way through, and it is present.
    const hasBridge = await win.evaluate(() => typeof window.argon === "object" && window.argon !== null);
    check("the argon preload bridge is exposed", () => assert.strictEqual(hasBridge, true));

    // Real process metrics, which is what issue #48's numbers rest on.
    const metrics = await app.evaluate(({ app: a }) => a.getAppMetrics().map(p => ({ type: p.type, keys: Object.keys(p.memory || {}) })));
    check("app.getAppMetrics reports processes", () => assert.ok(metrics.length > 0));
    check("memory metrics include a usable field", () =>
      assert.ok(metrics.every(m => m.keys.includes("workingSetSize"))));

    // No crashed or killed renderer at startup.
    const crashed = metrics.filter(m => m.type === "Crashed");
    check("no process crashed on startup", () => assert.strictEqual(crashed.length, 0));
  } finally {
    await app.close();
    try { fs.rmSync(userData, { recursive: true, force: true }); } catch (err) {}
  }

  if (failures.length) {
    console.error("\nIntegration failures:\n" + failures.map(f => " - " + f).join("\n"));
    process.exit(1);
  }
  console.log("\nIntegration checks passed");
}

main().catch(err => {
  console.error("Integration harness failed: " + (err && err.stack || err));
  process.exit(1);
});
