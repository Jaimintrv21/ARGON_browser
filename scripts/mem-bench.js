#!/usr/bin/env electron
"use strict";
/**
 * Issue #48: the RAM measurement harness.
 *
 * Run with Electron, not node:
 *   npx electron scripts/mem-bench.js                 (all scenarios)
 *   npx electron scripts/mem-bench.js --only S0,S2    (some)
 *   npx electron scripts/mem-bench.js --json out.json
 *
 * It measures real processes with app.getAppMetrics() and reports private bytes per process
 * type through src/lib/mem-metrics.js, the same summariser the UI uses. It invents nothing:
 * if a scenario cannot run, it is reported as not measured.
 *
 * What it measures, stated plainly: views created with the same webPreferences Argon gives a
 * tab, against a local fixture server. That is a fair proxy for a tab's cost, but it is not
 * Argon's own session, extensions or sleep logic. Scenarios that depend on those (S3 sleep,
 * S4/S5 extensions, S7 spaces) are reported as requiring the app itself and are left
 * unmeasured here rather than guessed.
 */
const { app, BrowserWindow, WebContentsView } = require("electron");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { SCENARIOS, summarize, perProcessMB } = require("../src/lib/mem-metrics");

const argv = process.argv.slice(2);
const argOf = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : null;
};
const only = (argOf("--only") || "").split(",").map(s => s.trim()).filter(Boolean);
// Issue #49 R3: BackForwardCache keeps a navigated-away page alive, so its cost only shows
// once a tab has actually navigated. --navigate makes S2 go A -> B -> back in every tab.
const bfcache = (argOf("--bfcache") || "on").toLowerCase() !== "off";
const navigate = argv.includes("--navigate");
if (bfcache) app.commandLine.appendSwitch("enable-features", "BackForwardCache");
else app.commandLine.appendSwitch("disable-features", "BackForwardCache");
const jsonOut = argOf("--json");
const SETTLE_MS = Number(argOf("--settle") || 2500);

// Scenarios needing Argon's own main process, not just views.
const NEEDS_APP = { S3: "the sleep tick", S4: "the extension host", S5: "the extension host", S7: "spaces" };

const PAGE = `<!doctype html><meta charset="utf-8"><title>fixture</title>
<style>body{font:16px system-ui;margin:0;padding:24px}img{width:240px;height:160px;background:#ccc}</style>
<h1>Argon memory fixture</h1><p>A page with a little layout, script and an image.</p>
<div id="rows"></div><img alt="">
<script>
const rows = document.getElementById("rows");
for (let i = 0; i < 400; i++) { const d = document.createElement("div"); d.textContent = "row " + i; rows.appendChild(d); }
</script>`;

function startFixtureServer() {
  return new Promise(resolve => {
    const server = http.createServer((req, res) => {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      res.end(PAGE);
    });
    server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
  });
}

const wait = ms => new Promise(r => setTimeout(r, ms));

// The same preferences a real Argon tab gets, so the number means something.
const TAB_PREFS = { sandbox: true, contextIsolation: true, nodeIntegration: false, plugins: false };

function makeView(win, url) {
  const view = new WebContentsView({ webPreferences: TAB_PREFS });
  win.contentView.addChildView(view);
  view.setBounds({ x: 0, y: 0, width: 1200, height: 800 });
  const done = new Promise(resolve => {
    view.webContents.once("did-finish-load", resolve);
    view.webContents.once("did-fail-load", resolve);
  });
  view.webContents.loadURL(url);
  return { view, done };
}

function destroy(entries) {
  for (const e of entries) {
    try { e.view.webContents.close(); } catch (err) {}
  }
}

async function measure(label) {
  await wait(SETTLE_MS);
  const s = summarize(app.getAppMetrics());
  return {
    label,
    metric: s.metric,
    processes: s.processes,
    privateMB: s.privateMB,
    workingSetMB: s.workingSetMB,
    perTabMB: perProcessMB(s, "Tab"),
    byType: Object.fromEntries(Object.entries(s.byType).map(([k, v]) => [k, { count: v.count, privateMB: v.privateMB, workingSetMB: v.workingSetMB }]))
  };
}

async function runScenario(sc, win, base) {
  if (NEEDS_APP[sc.id]) {
    return { id: sc.id, title: sc.title, measured: false, reason: "needs " + NEEDS_APP[sc.id] + " in the real app; not measurable from this harness" };
  }
  const internal = "data:text/html,<title>New Tab</title>";
  const site = base;
  let entries = [];

  if (sc.id === "S0") {
    const r = await measure(sc.id);
    return { id: sc.id, title: sc.title, measured: true, ...r };
  }
  if (sc.id === "S1") {
    // Ten New Tabs. In Argon these are internal pages with no renderer at all; here they are
    // loaded as views, so this is an upper bound on what internal tabs could cost.
    entries = Array.from({ length: 10 }, () => makeView(win, internal));
  } else if (sc.id === "S2" || sc.id === "S6") {
    entries = Array.from({ length: sc.id === "S2" ? 5 : 20 }, () => makeView(win, site));
  }
  await Promise.all(entries.map(e => e.done));

  if (navigate && sc.id === "S2") {
    // Give every tab a back-entry to cache.
    for (const e of entries) {
      const loaded = new Promise(r => e.view.webContents.once("did-finish-load", r));
      e.view.webContents.loadURL(site + "?page=2");
      await loaded;
    }
    for (const e of entries) {
      try { e.view.webContents.navigationHistory.goBack(); } catch (err) {}
    }
    await wait(1500);
  }

  if (sc.id === "S6") {
    // Open and close repeatedly; a leak shows as a total that does not come back down.
    const after = [];
    for (let round = 0; round < 10; round++) {
      destroy(entries);
      await wait(300);
      entries = Array.from({ length: 20 }, () => makeView(win, site));
      await Promise.all(entries.map(e => e.done));
      after.push((await measure(sc.id + " round " + round)).privateMB);
    }
    destroy(entries);
    const settled = await measure(sc.id + " after close");
    return { id: sc.id, title: sc.title, measured: true, rounds: after, ...settled };
  }

  const r = await measure(sc.id);
  destroy(entries);
  await wait(500);
  const released = await measure(sc.id + " after close");
  return { id: sc.id, title: sc.title, measured: true, ...r, afterClosePrivateMB: released.privateMB };
}

app.whenReady().then(async () => {
  const { server, port } = await startFixtureServer();
  const base = "http://127.0.0.1:" + port + "/";
  const win = new BrowserWindow({ width: 1280, height: 860, show: false });

  const picked = SCENARIOS.filter(sc => !only.length || only.includes(sc.id));
  const results = [];
  for (const sc of picked) {
    try {
      results.push(await runScenario(sc, win, base));
    } catch (err) {
      results.push({ id: sc.id, title: sc.title, measured: false, reason: "failed: " + err.message });
    }
  }

  const report = {
    recordedAt: new Date().toISOString(),
    platform: process.platform + " " + os.release() + " " + process.arch,
    cpus: os.cpus().length + " x " + (os.cpus()[0] && os.cpus()[0].model),
    totalRamGB: Math.round(os.totalmem() / 1024 / 1024 / 1024),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    bfcache, navigate,
    note: "Views use Argon's tab webPreferences against a local fixture. Not Argon's own session, extensions or sleep logic.",
    results
  };
  const text = JSON.stringify(report, null, 2);
  if (jsonOut) fs.writeFileSync(path.resolve(jsonOut), text);
  process.stdout.write("MEM_BENCH_BEGIN\n" + text + "\nMEM_BENCH_END\n");

  server.close();
  app.exit(0);
});
