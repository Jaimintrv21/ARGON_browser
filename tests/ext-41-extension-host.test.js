"use strict";
// Issue #41: a real chrome.* API layer per session, and an install path that reports
// what went wrong instead of leaving an empty dock button.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { buildExtensionImpl, attachExtensionHost } = require("../src/services/chrome-extension-host");
const em = require("../src/services/extensions-manager");

// ── a fake Argon tab model ────────────────────────────────────────────────
function fakeApp() {
  const tabs = [];
  const wcFor = new Map();
  const calls = [];
  let next = 1;
  const win = { id: "win" };
  return {
    calls, tabs, win,
    createTab(url, opts) {
      const id = next++;
      const wc = { id: "wc" + id };
      tabs.push({ id, url, title: "T" + id, favicon: "f" + id, pinned: false, audible: true, muted: false, isPrivate: !!opts?.isPrivate });
      wcFor.set(wc, id);
      calls.push(["createTab", url, opts]);
      return id;
    },
    webContentsForTab: id => [...wcFor].find(([, v]) => v === id)?.[0] || null,
    tabIdFor: wc => (wcFor.has(wc) ? wcFor.get(wc) : null),
    tabRecordFor: wc => tabs.find(t => t.id === wcFor.get(wc)) || null,
    activateTab: id => calls.push(["activateTab", id]),
    closeTab: (id, why) => calls.push(["closeTab", id, why]),
    window: () => win,
    reviewPermissions: (ext, perms) => { calls.push(["review", ext.id, perms]); return Promise.resolve(perms.permissions?.[0] !== "debugger"); }
  };
}

(async () => {
  const app = fakeApp();
  const impl = buildExtensionImpl(app);

  // createTab must hand back the real web contents and the window.
  const [wc, win] = await impl.createTab({ url: "https://example.com/", active: true });
  assert.deepStrictEqual(app.calls[0], ["createTab", "https://example.com/", { active: true, isPrivate: false }]);
  assert.strictEqual(app.tabIdFor(wc), 1, "the extension gets the new tab's web contents");
  assert.strictEqual(win, app.win);

  // A tab the app refuses to make must raise, not return a broken pair.
  const broken = buildExtensionImpl({ ...app, createTab: () => null, webContentsForTab: () => null });
  await assert.rejects(() => broken.createTab({ url: "https://example.com/" }), /no web contents/);

  // chrome.tabs.update / remove route to the app's own handlers.
  impl.selectTab(wc, win);
  impl.removeTab(wc, win);
  assert.deepStrictEqual(app.calls.slice(1), [["activateTab", 1], ["closeTab", 1, "extension"]]);

  // An unknown web contents must be ignored rather than closing tab "null".
  const stray = { id: "stray" };
  impl.selectTab(stray, win);
  impl.removeTab(stray, win);
  assert.strictEqual(app.calls.length, 3, "an unknown web contents must do nothing");

  // Tab details reach background pages with Argon's own values.
  const details = { id: 1, url: "https://example.com/" };
  impl.assignTabDetails(details, wc);
  assert.strictEqual(details.title, "T1");
  assert.strictEqual(details.favIconUrl, "f1");
  assert.strictEqual(details.audible, true);
  assert.deepStrictEqual(details.mutedInfo, { muted: false });
  assert.strictEqual(details.incognito, false);
  assert.doesNotThrow(() => impl.assignTabDetails({}, stray), "unknown tabs must not throw");

  // Argon has one window: an extension may not create or close it.
  assert.strictEqual(await impl.createWindow({}), app.win);
  assert.doesNotThrow(() => impl.removeWindow(app.win));

  // Permission requests go through the app's own review, and a refusal is honoured.
  assert.strictEqual(await impl.requestPermissions({ id: "abc" }, { permissions: ["tabs"] }), true);
  assert.strictEqual(await impl.requestPermissions({ id: "abc" }, { permissions: ["debugger"] }), false);

  // ── one host per session, and a failure must not take the app down ──────
  const made = [];
  const sessions = new Map();
  const Extensions = class {
    constructor(opts) { made.push(opts); sessions.set(opts.session, this); }
    static fromSession(s) { return sessions.get(s); }
    static handleCRXProtocol(s) { made.push(["crx", s]); }
  };
  const ses = { id: "shared" };
  const first = attachExtensionHost(ses, { Extensions, app });
  const again = attachExtensionHost(ses, { Extensions, app });
  assert.strictEqual(first, again, "a session must not get two hosts");
  assert.strictEqual(made.filter(m => m && m.session === ses).length, 1);
  assert.ok(made.some(m => Array.isArray(m) && m[0] === "crx"), "the crx:// protocol must be handled");

  const errors = [];
  const Boom = class { constructor() { throw new Error("no extensions here"); } static fromSession() {} static handleCRXProtocol() {} };
  assert.strictEqual(attachExtensionHost({ id: "x" }, { Extensions: Boom, app, onError: e => errors.push(e.message) }), null);
  assert.deepStrictEqual(errors, ["no extensions here"], "a broken host must be reported, not thrown");

  // ── install path: bounded concurrency, in order, errors kept per item ───
  let live = 0, peak = 0;
  const order = [];
  const results = await em.runWithConcurrency(["a", "b", "c", "d", "e"], 2, async (id) => {
    live++; peak = Math.max(peak, live);
    await new Promise(r => setTimeout(r, id === "a" ? 20 : 1));
    live--;
    order.push(id);
    if (id === "c") throw new Error("crx 404");
    return id.toUpperCase();
  });
  assert.strictEqual(peak, 2, "the download pool must respect its cap, saw " + peak);
  assert.deepStrictEqual(results.map(r => r.id), ["a", "b", "c", "d", "e"], "results keep the input order");
  assert.deepStrictEqual(results.find(r => r.id === "b"), { id: "b", ok: true, value: "B" });
  const failed = results.find(r => r.id === "c");
  assert.strictEqual(failed.ok, false);
  assert.strictEqual(failed.error, "crx 404", "the failure is kept against its own extension");
  assert.strictEqual(results.filter(r => r.ok).length, 4, "one failure must not sink the others");

  // ── ETag / version cache decides whether to download at all ─────────────
  assert.strictEqual(em.shouldRefetch(null, {}), true, "nothing cached means fetch");
  assert.strictEqual(em.shouldRefetch({ etag: 'W/"1"' }, { etag: 'W/"1"' }), false, "same ETag means skip");
  assert.strictEqual(em.shouldRefetch({ etag: 'W/"1"' }, { etag: 'W/"2"' }), true, "new ETag means fetch");
  assert.strictEqual(em.shouldRefetch({ version: "1.2.3" }, { version: "1.2.3" }), false);
  assert.strictEqual(em.shouldRefetch({ version: "1.2.3" }, { version: "1.3.0" }), true);
  assert.strictEqual(em.shouldRefetch({ version: "1.3.0" }, { version: "1.2.3" }), false, "never go backwards");
  assert.strictEqual(em.shouldRefetch({ etag: 'W/"1"', version: "1.2.3" }, {}), true, "no server answer means fetch");

  // ── the dock gets a real state per extension, never a silent blank ──────
  assert.deepStrictEqual(em.extensionStatus({ id: "ublock", ok: true, value: { version: "1.2.3" } }),
    { id: "ublock", state: "ready", version: "1.2.3", message: "" });
  assert.deepStrictEqual(em.extensionStatus({ id: "bitwarden", ok: false, error: "crx 404" }),
    { id: "bitwarden", state: "failed", version: "", message: "crx 404" });
  assert.deepStrictEqual(em.extensionStatus({ id: "kee", ok: false, error: "" }),
    { id: "kee", state: "failed", version: "", message: "Install did not finish" },
    "a failure with no message still has to say something");

  // ── the preload the host needs must survive packaging ───────────────────
  const preload = require.resolve("electron-chrome-extensions/preload");
  assert.ok(fs.existsSync(preload), "the extension preload must exist on disk");
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "package.json"), "utf8"));
  assert.ok((pkg.dependencies || {})["electron-chrome-extensions"], "it must be a runtime dependency, not a dev one");
  assert.ok((pkg.build.asarUnpack || []).some(p => p.includes("electron-chrome-extensions")),
    "the preload must be unpacked from the asar so Electron can read it in the installer");

  console.log("EXT-41 extension host checks passed");
})().catch(err => { console.error(err); process.exitCode = 1; });
