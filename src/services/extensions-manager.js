/**
 * Argon Browser — Extension & Web App Manager Service (v0.9.0)
 * Uses Electron 35's built-in session.extensions API (zero extra extension npm deps).
 */

const fs = require("fs");
const path = require("path");
const { isChromeWebStoreHost } = require("../lib/url-policy");

// Verified Chrome Web Store IDs (checked against live Web Store URLs)
const PREINSTALLED_EXTENSIONS = [
  {
    id: "ddkjiahejlhfcafbddmgiahcphecmpfh",
    name: "uBlock Origin Lite",
    storeUrl: "https://chromewebstore.google.com/detail/ublock-origin-lite/ddkjiahejlhfcafbddmgiahcphecmpfh",
    license: "GPL-3.0",
    bundleable: true,
    category: "adblock",
    note: "Open source (GPL-3.0); eligible for offline bundling under bundled-extensions/."
  },
  {
    id: "nngceckbapebfimnlniiiahkandclblb",
    name: "Bitwarden Password Manager",
    storeUrl: "https://chromewebstore.google.com/detail/bitwarden-password-manage/nngceckbapebfimnlniiiahkandclblb",
    license: "GPL-3.0 / Bitwarden",
    bundleable: true,
    category: "password-manager",
    note: "Open source; eligible for offline bundling under bundled-extensions/."
  },
  {
    id: "oboonakemofpalcgghocfoadofidjkkk",
    name: "KeePassXC-Browser",
    storeUrl: "https://chromewebstore.google.com/detail/keepassxc-browser/oboonakemofpalcgghocfoadofidjkkk",
    license: "GPL-3.0",
    bundleable: true,
    category: "password-manager",
    requiresNativeHost: true,
    note: "Open source (GPL-3.0); eligible for offline bundling. Requires KeePassXC Desktop Browser Integration."
  },
  {
    id: "majdfhpaihoncoakbjgbdhglocklcgno",
    name: "Free VPN for Chrome - VPN Proxy VeePN",
    storeUrl: "https://chromewebstore.google.com/detail/free-vpn-for-chrome-vpn-p/majdfhpaihoncoakbjgbdhglocklcgno",
    license: "Proprietary (VeePN CORP — All Rights Reserved)",
    bundleable: false,
    category: "vpn",
    note: "Proprietary license does not permit third-party redistribution; downloaded from Chrome Web Store on first launch with exponential backoff retry if offline."
  }
];

function buildChromeUserAgent(chromeVersion = process.versions?.chrome || "134.0.0.0", platform = process.platform) {
  const safeVer = String(chromeVersion || "134.0.0.0").replace(/[^0-9.]/g, "") || "134.0.0.0";
  if (platform === "darwin") {
    return `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${safeVer} Safari/537.36`;
  }
  if (platform === "linux") {
    return `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${safeVer} Safari/537.36`;
  }
  return `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${safeVer} Safari/537.36`;
}

function buildChromeClientHints(chromeVersion = process.versions?.chrome || "134.0.0.0") {
  const safeVer = String(chromeVersion || "134.0.0.0").replace(/[^0-9.]/g, "") || "134.0.0.0";
  const major = safeVer.split(".")[0] || "134";
  return {
    "Sec-CH-UA": `"Chromium";v="${major}", "Google Chrome";v="${major}", "Not:A-Brand";v="24"`,
    "Sec-CH-UA-Full-Version-List": `"Chromium";v="${safeVer}", "Google Chrome";v="${safeVer}", "Not:A-Brand";v="24.0.0.0"`,
    "Sec-CH-UA-Mobile": "?0"
  };
}

function buildCrxDownloadUrl(extId, chromeVersion = process.versions?.chrome || "134.0.0.0", platform = process.platform, arch = process.arch) {
  const safeId = String(extId || "").trim().toLowerCase();
  const safeVer = String(chromeVersion || "134.0.0.0").replace(/[^0-9.]/g, "") || "134.0.0.0";
  const osName = platform === "darwin" ? "mac" : (platform === "linux" ? "linux" : "win");
  const archName = arch === "arm64" ? "arm64" : (arch === "ia32" ? "x86-32" : "x86-64");
  return `https://clients2.google.com/service/update2/crx?response=redirect&os=${osName}&arch=${archName}&os_arch=${archName}&prod=chromium&prodchannel=unknown&prodversion=${encodeURIComponent(safeVer)}&acceptformat=crx2,crx3&x=id%3D${safeId}%26installsource%3Dondemand%26uc`;
}

// isChromeWebStoreHost — now imported from ../lib/url-policy.js (CLEAN-03)

function readIconAsDataUrl(extDir, iconRelPath, fsImpl = fs) {
  if (!extDir || !iconRelPath || typeof iconRelPath !== "string") return "";
  try {
    const safeRel = iconRelPath.replace(/\\/g, "/").replace(/^\/+/, "");
    if (safeRel.includes("..")) return "";
    const full = path.join(extDir, safeRel);
    if (!fsImpl.existsSync(full)) return "";
    const ext = path.extname(full).toLowerCase().slice(1);
    const mime = ext === "svg" ? "image/svg+xml" : (ext === "jpg" || ext === "jpeg" ? "image/jpeg" : (ext === "webp" ? "image/webp" : "image/png"));
    const buf = fsImpl.readFileSync(full);
    if (buf.length > 256 * 1024) return "";
    return `data:${mime};base64,${buf.toString("base64")}`;
  } catch (e) {
    return "";
  }
}

function resolveIconSet(extDir, manifest, fsImpl = fs) {
  const icons = {};
  const srcMap = {};
  if (manifest?.icons && typeof manifest.icons === "object") Object.assign(srcMap, manifest.icons);
  const act = manifest?.action || manifest?.browser_action || manifest?.page_action || {};
  if (typeof act.default_icon === "string" && !srcMap["32"]) srcMap["32"] = act.default_icon;
  else if (act.default_icon && typeof act.default_icon === "object") {
    for (const [sz, rel] of Object.entries(act.default_icon)) {
      if (!srcMap[sz] && typeof rel === "string") srcMap[sz] = rel;
    }
  }
  for (const sz of ["16", "24", "32", "48", "64", "128"]) {
    if (typeof srcMap[sz] === "string") {
      const url = readIconAsDataUrl(extDir, srcMap[sz], fsImpl);
      if (url) icons[sz] = url;
    }
  }
  return icons;
}

function resolveBestIconPath(manifest) {
  if (!manifest || typeof manifest !== "object") return "";
  const iconMap = manifest.icons || {};
  for (const sz of ["48", "64", "32", "128", "16"]) {
    if (typeof iconMap[sz] === "string") return iconMap[sz];
  }
  const act = manifest.action || manifest.browser_action || manifest.page_action || {};
  if (typeof act.default_icon === "string") return act.default_icon;
  if (act.default_icon && typeof act.default_icon === "object") {
    for (const sz of ["48", "32", "24", "16", "128"]) {
      if (typeof act.default_icon[sz] === "string") return act.default_icon[sz];
    }
  }
  return "";
}

function pickBestIconForDpr(ext, cssSize = 20, dpr = 1) {
  if (!ext || typeof ext !== "object") return "";
  const set = ext.iconsBySize && typeof ext.iconsBySize === "object" ? ext.iconsBySize : {};
  const target = Math.round(cssSize * Math.max(1, Number(dpr) || 1));
  const avail = Object.keys(set).map(Number).filter(n => n > 0 && set[String(n)]).sort((a, b) => a - b);
  if (avail.length) {
    const ge = avail.find(n => n >= target);
    return set[String(ge || avail[avail.length - 1])] || "";
  }
  return ext.iconDataUrl || "";
}

function resolveLocaleMessage(extDir, rawValue, defaultLocale, fsImpl = fs) {
  const s = String(rawValue || "");
  const m = s.match(/^__MSG_([A-Za-z0-9_@]+)__$/);
  if (!m) return s;
  const key = m[1];
  const locales = [defaultLocale || "en", "en", "en_US"].filter(Boolean);
  for (const loc of locales) {
    try {
      const msgFile = path.join(extDir, "_locales", loc, "messages.json");
      if (!fsImpl.existsSync(msgFile)) continue;
      const dict = JSON.parse(fsImpl.readFileSync(msgFile, "utf8"));
      if (dict[key] && typeof dict[key].message === "string") return dict[key].message;
    } catch (e) {}
  }
  return s;
}

function inspectExtensionManifest(extDir, fsImpl = fs) {
  const manifestPath = path.join(extDir, "manifest.json");
  if (!fsImpl.existsSync(manifestPath)) {
    return { ok: false, error: "manifest.json not found in extension directory" };
  }
  let manifest;
  try {
    manifest = JSON.parse(fsImpl.readFileSync(manifestPath, "utf8"));
  } catch (e) {
    return { ok: false, error: "Invalid manifest.json syntax" };
  }
  if (!manifest || typeof manifest !== "object" || !manifest.name) {
    return { ok: false, error: "manifest.json missing required name field" };
  }
  const act = manifest.action || manifest.browser_action || manifest.page_action || {};
  const optUi = manifest.options_ui && typeof manifest.options_ui === "object" ? manifest.options_ui.page : "";
  const iconRel = resolveBestIconPath(manifest);
  const iconsBySize = resolveIconSet(extDir, manifest, fsImpl);
  const perms = Array.isArray(manifest.permissions) ? manifest.permissions.filter(p => typeof p === "string") : [];
  const hostPermissions = Array.isArray(manifest.host_permissions) ? manifest.host_permissions.filter(p => typeof p === "string") : [];
  const optPerms = Array.isArray(manifest.optional_permissions) ? manifest.optional_permissions.filter(p => typeof p === "string") : [];

  const popupClean = typeof act.default_popup === "string"
    ? act.default_popup.split("?")[0].split("#")[0].replace(/^\/+/, "")
    : "";
  const popupQuery = typeof act.default_popup === "string" && act.default_popup.includes("?")
    ? act.default_popup.slice(act.default_popup.indexOf("?"))
    : "";

  return {
    ok: true,
    name: resolveLocaleMessage(extDir, manifest.name, manifest.default_locale, fsImpl),
    description: resolveLocaleMessage(extDir, manifest.description || "", manifest.default_locale, fsImpl),
    version: String(manifest.version || "0.0.0"),
    manifestVersion: Number(manifest.manifest_version) || 2,
    permissions: perms,
    hostPermissions,
    optionalPermissions: optPerms,
    popup: popupClean,
    popupFull: popupClean ? (popupClean + popupQuery) : "",
    optionsPage: typeof (manifest.options_page || optUi) === "string" ? String(manifest.options_page || optUi).replace(/^\/+/, "") : "",
    hasBackground: Boolean(manifest.background && (manifest.background.service_worker || manifest.background.scripts)),
    hasContentScripts: Array.isArray(manifest.content_scripts) && manifest.content_scripts.length > 0,
    hasCommands: Boolean(manifest.commands && Object.keys(manifest.commands).length > 0),
    hasContextMenus: perms.includes("contextMenus"),
    updateUrl: typeof manifest.update_url === "string" ? manifest.update_url : "",
    iconDataUrl: iconsBySize["48"] || iconsBySize["32"] || iconsBySize["64"] || iconsBySize["128"] || iconsBySize["16"] || readIconAsDataUrl(extDir, iconRel, fsImpl),
    iconsBySize
  };
}

function summarizeHumanPermissions(permissions = [], hostPermissions = []) {
  const labels = new Map([
    ["tabs", "Read your open tabs and URLs"],
    ["activeTab", "Temporarily access the active tab when clicked"],
    ["storage", "Store local extension preferences and data"],
    ["cookies", "Read and modify cookies on permitted websites"],
    ["scripting", "Run scripts inside websites"],
    ["webRequest", "Observe and filter network requests"],
    ["declarativeNetRequest", "Block or modify network requests using rules"],
    ["contextMenus", "Add entries to the right-click context menu"],
    ["notifications", "Display notifications"],
    ["clipboardRead", "Read data from your clipboard"],
    ["clipboardWrite", "Write data to your clipboard"],
    ["downloads", "Manage downloads"],
    ["proxy", "Manage browser proxy settings"],
    ["history", "Read and modify browsing history (limited in Electron)"],
    ["bookmarks", "Read and modify bookmarks (limited in Electron)"],
    ["identity", "OAuth sign-in (limited in Electron)"]
  ]);
  const out = [];
  for (const p of permissions) {
    if (labels.has(p)) out.push(labels.get(p));
    else if (p.includes("://") || p === "<all_urls>") out.push(`Access websites matching: ${p}`);
    else out.push(`Permission: ${p}`);
  }
  for (const h of hostPermissions) {
    if (h === "<all_urls>" || h === "*://*/*") out.push("Read and change data on all websites");
    else out.push(`Access website: ${h}`);
  }
  return [...new Set(out)];
}

/**
 * Pure placement calculator for anchored extension popups (Loop 2A).
 * Uses contentBounds in DIP coordinates (already DPI-scaled by Electron).
 * Clamps cleanly within workArea so popups are never cut off at 100%, 125%, or 150% scaling.
 */
function computeAnchoredPopupBounds({
  contentBounds,
  workArea,
  anchor,
  popupWidth = 360,
  popupHeight = 480,
  layout = "sidebar",
  sidebarSide = "left"
}) {
  const cb = contentBounds || { x: 0, y: 0, width: 1280, height: 800 };
  const wa = workArea || { x: cb.x, y: cb.y, width: cb.width, height: cb.height };
  const gap = 8;
  const maxW = Math.min(800, Math.max(240, wa.width - 16));
  const maxH = Math.min(600, Math.max(180, wa.height - 16));
  const pw = Math.max(240, Math.min(maxW, Math.round(popupWidth)));
  const ph = Math.max(160, Math.min(maxH, Math.round(popupHeight)));

  let x = cb.x + 12;
  let y = cb.y + cb.height - ph - 12;

  if (anchor && typeof anchor.left === "number" && typeof anchor.top === "number") {
    const aLeft = cb.x + anchor.left;
    const aTop = cb.y + anchor.top;
    const aW = Number(anchor.width) || 36;
    const aH = Number(anchor.height) || 36;
    const aRight = aLeft + aW;
    const aBottom = aTop + aH;

    if (layout === "icons") {
      x = sidebarSide === "right" ? (aLeft - pw - gap) : (aRight + gap);
      y = aTop + aH - ph;
    } else if (layout === "top") {
      x = aRight - pw;
      y = aBottom + gap;
    } else {
      x = sidebarSide === "right" ? (aRight - pw) : aLeft;
      y = aTop - ph - gap;
      if (y < wa.y + 8) {
        y = Math.max(wa.y + 8, aBottom - ph);
        x = sidebarSide === "right" ? (aLeft - pw - gap) : (cb.x + (anchor.sidebarWidth || 268) + gap);
      }
    }
  }

  const minX = wa.x + 8;
  const maxX = wa.x + wa.width - pw - 8;
  const minY = wa.y + 8;
  const maxY = wa.y + wa.height - ph - 8;
  x = Math.max(minX, Math.min(Math.max(minX, maxX), Math.round(x)));
  y = Math.max(minY, Math.min(Math.max(minY, maxY), Math.round(y)));

  return { x, y, width: pw, height: ph };
}

function compareVersions(a, b) {
  const pa = String(a || "0").split(".").map(x => parseInt(x, 10) || 0);
  const pb = String(b || "0").split(".").map(x => parseInt(x, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

function parseVersionFromCrxFilenameOrHeader(locationUrl = "", bodyText = "") {
  const mLoc = String(locationUrl || "").match(/_([0-9]+_[0-9]+(?:_[0-9]+)*)\.crx/i);
  if (mLoc) return mLoc[1].replace(/_/g, ".");
  const mXml = String(bodyText || "").match(/version=["']([0-9]+(?:\.[0-9]+)+)["']/i);
  if (mXml) return mXml[1];
  return "";
}

function normalizeWebAppEntry(input) {
  const url = String(input?.url || "").trim();
  const u = new URL(url);
  if (u.protocol !== "http:" && u.protocol !== "https:") {
    throw new Error("Only HTTP/HTTPS websites can be installed as apps");
  }
  return {
    id: "app_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
    name: String(input?.name || u.hostname).trim().slice(0, 48) || u.hostname,
    url: u.toString(),
    origin: u.origin,
    favicon: typeof input?.favicon === "string" && /^(https?|data):/.test(input.favicon) ? input.favicon : "",
    installedAt: Date.now()
  };
}

const ELECTRON_UNSUPPORTED_CHROME_APIS = [
  "chrome.webstorePrivate (Web Store inline native install)",
  "In-memory private sessions cannot load extensions via Electron ses.extensions.loadExtension (requires a persistent partition)",
  "chrome.bookmarks (not implemented natively in Electron)",
  "chrome.history (not implemented natively in Electron)",
  "chrome.identity (OAuth flows require Chrome account)",
  "chrome.tabGroups / chrome.windows (partial support only)",
  "chrome.declarativeNetRequestWithHostAccess (partial in Electron 35)",
  "chrome.omnibox / chrome.management / chrome.privacy (not implemented)"
];

/**
 * Run the worker over items with at most `limit` in flight (Issue #41). Every item gets
 * its own result in input order, so one bad download cannot sink the rest.
 */
async function runWithConcurrency(items, limit, worker) {
  const cap = Math.max(1, Math.min(Number(limit) || 1, items.length || 1));
  const results = new Array(items.length);
  let cursor = 0;
  const run = async () => {
    while (cursor < items.length) {
      const i = cursor++;
      try {
        results[i] = { id: items[i], ok: true, value: await worker(items[i], i) };
      } catch (err) {
        results[i] = { id: items[i], ok: false, error: (err && err.message) || "" };
      }
    }
  };
  await Promise.all(Array.from({ length: cap }, run));
  return results;
}

/**
 * Should this extension be downloaded again? The first argument is what was stored last
 * time, the second is what the server just said. With nothing to compare, fetch.
 */
function shouldRefetch(cached, remote = {}) {
  if (!cached) return true;
  if (remote.etag && cached.etag) return remote.etag !== cached.etag;
  if (remote.version && cached.version) return compareVersions(remote.version, cached.version) > 0;
  return true;
}

/** One state per extension for the dock, so a failure is never a blank button. */
function extensionStatus(result) {
  if (result && result.ok) {
    return { id: result.id, state: "ready", version: (result.value && result.value.version) || "", message: "" };
  }
  return { id: result.id, state: "failed", version: "", message: (result && result.error) || "Install did not finish" };
}

module.exports = {
  runWithConcurrency,
  shouldRefetch,
  extensionStatus,
  PREINSTALLED_EXTENSIONS,
  buildChromeUserAgent,
  buildChromeClientHints,
  buildCrxDownloadUrl,
  isChromeWebStoreHost,
  readIconAsDataUrl,
  resolveIconSet,
  resolveBestIconPath,
  pickBestIconForDpr,
  resolveLocaleMessage,
  inspectExtensionManifest,
  summarizeHumanPermissions,
  computeAnchoredPopupBounds,
  compareVersions,
  parseVersionFromCrxFilenameOrHeader,
  normalizeWebAppEntry,
  ELECTRON_UNSUPPORTED_CHROME_APIS
};
