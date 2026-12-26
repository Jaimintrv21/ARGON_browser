"use strict";
// Issue #41: Electron alone implements almost none of the chrome.* extension APIs.
// electron-chrome-extensions supplies them, but it needs the host app to say what a
// "tab" and a "window" are. Both Electron and Argon's tab model are injected here, so
// this wiring can be tested without either.

/**
 * The ChromeExtensionImpl callbacks, expressed against Argon's own tab model.
 * `app` is the adapter the main process passes in; see main.js.
 */
function buildExtensionImpl(app) {
  const idOf = (tab) => {
    const id = app.tabIdFor(tab);
    return id === undefined ? null : id;
  };
  return {
    async createTab(details = {}) {
      const id = app.createTab(details.url || "argon://newtab", {
        active: details.active !== false,
        isPrivate: !!details.incognito
      });
      const wc = id == null ? null : app.webContentsForTab(id);
      // Returning a broken pair here makes the extension API fail far from the cause.
      if (!wc) throw new Error("new tab has no web contents");
      return [wc, app.window()];
    },
    selectTab(tab) {
      const id = idOf(tab);
      if (id != null) app.activateTab(id);
    },
    removeTab(tab) {
      const id = idOf(tab);
      if (id != null) app.closeTab(id, "extension");
    },
    assignTabDetails(details, tab) {
      const t = app.tabRecordFor(tab);
      if (!t) return;
      if (t.title) details.title = t.title;
      if (t.favicon) details.favIconUrl = t.favicon;
      details.pinned = !!t.pinned;
      details.audible = !!t.audible;
      details.mutedInfo = { muted: !!t.muted };
      details.incognito = !!t.isPrivate;
    },
    // Argon is a single-window browser: an extension may ask, but the answer is
    // always the window that already exists, and it may never close it.
    async createWindow() { return app.window(); },
    removeWindow() {},
    async requestPermissions(extension, permissions) {
      return app.reviewPermissions(extension, permissions);
    }
  };
}

/**
 * Give a session the chrome.* APIs, once. Returns the host, or null if the
 * extension layer could not start - a browser without chrome.tabs is still a browser.
 */
function attachExtensionHost(ses, { Extensions, app, onError }) {
  const existing = Extensions.fromSession(ses);
  if (existing) return existing;
  try {
    const host = new Extensions({ session: ses, ...buildExtensionImpl(app) });
    // Needed for <browser-action-list> icons to resolve crx:// URLs.
    Extensions.handleCRXProtocol(ses);
    return host;
  } catch (err) {
    if (onError) onError(err);
    return null;
  }
}

module.exports = { buildExtensionImpl, attachExtensionHost };
