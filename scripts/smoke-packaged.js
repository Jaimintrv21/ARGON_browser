"use strict";
/**
 * Launch the PACKAGED app and prove its window actually renders.
 *
 *   npm run smoke:packaged        (after npm run build:win)
 *
 * Why this exists: `npm run test:integration` starts Argon from source, so it cannot see
 * anything that only goes wrong once the app is inside an asar with hardened Electron fuses.
 * A packaged build shipped with GrantFileProtocolExtraPrivileges disabled, which made
 * chrome.html fail to load with net::ERR_FILE_NOT_FOUND. Every test passed, CI was green, and
 * the installer opened a blank grey window. Nothing in the suite was looking at the real
 * artifact, so nothing could have caught it.
 *
 * This drives the built exe over the DevTools protocol and fails if the UI is not there.
 * It is deliberately crude - it asserts the window has a real document, not how it looks.
 */
const http = require("http");
const path = require("path");
const fs = require("fs");
const os = require("os");
const { spawn } = require("child_process");

const ROOT = path.join(__dirname, "..");
const EXE = path.join(ROOT, "dist", "win-unpacked", "Argon.exe");
const PORT = Number(process.env.SMOKE_PORT || 9377);
const DEADLINE_MS = 90000;

function getJson(p) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: "127.0.0.1", port: PORT, path: p, timeout: 4000 }, (res) => {
      let d = "";
      res.on("data", c => (d += c));
      res.on("end", () => { try { resolve(JSON.parse(d)); } catch (err) { reject(err); } });
    });
    req.on("error", reject);
    req.on("timeout", () => { req.destroy(new Error("timeout")); });
  });
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function waitForPageTarget() {
  const until = Date.now() + DEADLINE_MS;
  while (Date.now() < until) {
    try {
      const targets = await getJson("/json");
      const page = targets.find(t => t.type === "page" && t.webSocketDebuggerUrl);
      if (page) return page;
    } catch (err) { /* not listening yet */ }
    await sleep(1000);
  }
  throw new Error("the packaged app never exposed a page target within " + (DEADLINE_MS / 1000) + "s");
}

function evaluate(wsUrl, expression) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let id = 0;
    const pending = new Map();
    const send = (method, params = {}) => new Promise(res => {
      const i = ++id;
      pending.set(i, res);
      ws.send(JSON.stringify({ id: i, method, params }));
    });
    let timer = null;
    const fail = e => { if (timer) clearTimeout(timer); try { ws.close(); } catch (err) {} reject(e); };
    timer = setTimeout(() => fail(new Error("the window did not answer the debugger in 30s")), 30000);
    ws.addEventListener("error", () => fail(new Error("could not attach to the window")));
    // Without this the replies are never read and every send() hangs for ever.
    ws.addEventListener("message", ev => {
      const o = JSON.parse(ev.data);
      if (o.id && pending.has(o.id)) { pending.get(o.id)(o.result); pending.delete(o.id); }
    });
    ws.addEventListener("open", async () => {
      try {
        await send("Runtime.enable");
        const r = await send("Runtime.evaluate", { expression, returnByValue: true });
        clearTimeout(timer);
        ws.close();
        // send() already resolves with the CDP "result" object, so the value is one level in.
        resolve(r && r.result && r.result.value);
      } catch (err) { fail(err); }
    });
  });
}

async function main() {
  if (process.platform !== "win32") {
    console.log("smoke:packaged only runs on Windows; skipping on " + process.platform);
    return;
  }
  if (!fs.existsSync(EXE)) {
    console.error("no packaged app at " + EXE + " - run npm run build:win first");
    process.exit(1);
  }

  const userData = fs.mkdtempSync(path.join(os.tmpdir(), "argon-smoke-"));
  const child = spawn(EXE, ["--remote-debugging-port=" + PORT, "--user-data-dir=" + userData], {
    stdio: "ignore",
    windowsHide: true
  });
  let exited = null;
  child.on("exit", code => { exited = code; });

  const stop = () => { try { child.kill(); } catch (err) {} };

  try {
    const page = await waitForPageTarget();
    if (exited !== null) throw new Error("the packaged app exited early with code " + exited);

    // Give the renderer a moment to build the UI.
    await sleep(8000);

    const raw = await evaluate(page.webSocketDebuggerUrl, `JSON.stringify({
      href: location.href,
      ready: document.readyState,
      bodyKids: document.body ? document.body.children.length : -1,
      sheets: document.styleSheets.length,
      argon: typeof window.argon
    })`);
    const state = JSON.parse(raw);

    const problems = [];
    // This is the exact failure that shipped: Chromium's error page instead of the UI.
    if (/^chrome-error:/.test(state.href)) {
      problems.push("the window is on " + state.href + " - chrome.html failed to load from the asar");
    }
    if (!/chrome\.html/.test(state.href)) problems.push("unexpected URL: " + state.href);
    if (state.bodyKids < 5) problems.push("the body has " + state.bodyKids + " children; the UI did not render");
    if (state.sheets < 1) problems.push("no stylesheets loaded");
    if (state.argon !== "object") problems.push("window.argon is " + state.argon + "; the preload did not run");

    if (problems.length) {
      console.error("PACKAGED SMOKE FAILED:");
      for (const p of problems) console.error("  - " + p);
      console.error("\nstate: " + raw);
      stop();
      process.exit(1);
    }

    console.log("packaged app renders: " + state.bodyKids + " root elements, " +
      state.sheets + " stylesheets, preload bridge present");
    console.log("Packaged smoke check passed");
  } finally {
    stop();
    // The spawned app can keep a handle alive on Windows; do not let the check hang a build.
    setTimeout(() => process.exit(process.exitCode || 0), 1500).unref();
  }
}

main().catch(err => {
  console.error("PACKAGED SMOKE FAILED: " + err.message);
  process.exit(1);
});
