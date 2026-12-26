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

    // Issue #45: a fresh profile starts in onboarding, so the stage itself can be checked in
    // the real app rather than only in a DOM double.
    const stage = await win.evaluate(() => {
      const el = document.getElementById("onboardBack");
      if (!el) return null;
      const cs = getComputedStyle(el);
      return {
        open: el.classList.contains("open"),
        display: cs.display,
        background: cs.backgroundColor,
        opacity: cs.opacity,
        zIndex: cs.zIndex,
        covers: el.getBoundingClientRect().width >= window.innerWidth - 1 && el.getBoundingClientRect().height >= window.innerHeight - 1
      };
    });
    check("the onboarding stage exists", () => assert.ok(stage, "#onboardBack must be in the document"));
    if (stage && stage.open) {
      check("the stage fills the window", () => assert.strictEqual(stage.covers, true));
      check("the stage is opaque black", () => {
        assert.strictEqual(stage.background, "rgb(0, 0, 0)");
        assert.strictEqual(stage.opacity, "1");
      });
      check("the stage is above the chrome", () => assert.ok(Number(stage.zIndex) > 1000, "z-index was " + stage.zIndex));
    } else {
      console.log("  --  the stage is not open (profile already onboarded); its appearance was not checked");
    }

    // Issue #55 (T-05): the onboarding stage must reach no network at all. Every request is
    // blocked in the main process and recorded, then the stage is reloaded, so an attempt
    // shows up even though nothing can leave the machine.
    await app.evaluate(({ session }) => {
      globalThis.__argonBlocked = [];
      session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
        if (/^https?:/i.test(details.url)) {
          globalThis.__argonBlocked.push(details.url);
          return callback({ cancel: true });
        }
        callback({ cancel: false });
      });
    });

    const pageRequests = [];
    win.on("request", req => { if (/^https?:/i.test(req.url())) pageRequests.push(req.url()); });
    await win.reload();
    await win.waitForLoadState("domcontentloaded");
    await new Promise(r => setTimeout(r, 2000));

    const blocked = await app.evaluate(() => globalThis.__argonBlocked || []);
    const stillOpen = await win.evaluate(() => {
      const el = document.getElementById("onboardBack");
      return !!el && el.classList.contains("open");
    });
    check("onboarding is still shown with the network blocked", () => assert.strictEqual(stillOpen, true));
    check("the onboarding stage makes no network request", () => {
      assert.deepStrictEqual(blocked, [], "main process saw: " + blocked.join(", "));
      assert.deepStrictEqual(pageRequests, [], "the page asked for: " + pageRequests.join(", "));
    });

    // Real process metrics, which is what issue #48's numbers rest on.
    const metrics = await app.evaluate(({ app: a }) => a.getAppMetrics().map(p => ({ type: p.type, keys: Object.keys(p.memory || {}) })));
    check("app.getAppMetrics reports processes", () => assert.ok(metrics.length > 0));
    check("memory metrics include a usable field", () =>
      assert.ok(metrics.every(m => m.keys.includes("workingSetSize"))));

    // No crashed or killed renderer at startup.
    const crashed = metrics.filter(m => m.type === "Crashed");
    check("no process crashed on startup", () => assert.strictEqual(crashed.length, 0));
    // Issue #59: state must be written atomically, so the real app must leave a complete
    // state file and no temp file behind.
    const stateDir = await app.evaluate(({ app: a }) => a.getPath("userData"));
    check("the app wrote its state atomically", () => {
      const candidates = [path.join(stateDir, "profiles", "default", "argon-state.json"), path.join(stateDir, "argon-state.json")];
      const written = candidates.filter(p => fs.existsSync(p));
      assert.ok(written.length > 0, "no state file was written under " + stateDir);
      for (const p of written) {
        assert.doesNotThrow(() => JSON.parse(fs.readFileSync(p, "utf8")), p + " is not complete JSON");
        assert.ok(!fs.existsSync(p + ".tmp"), "a temp file was left behind next to " + p);
      }
    });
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
