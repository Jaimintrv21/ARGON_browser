const { app, BrowserWindow, WebContentsView, ipcMain, session, dialog, shell } = require("electron");
const path = require("path");
const fs = require("fs");
const https = require("https");
const http = require("http");
const zlib = require("zlib");

const USER_DATA = app.getPath("userData");
const DATA_FILE = path.join(USER_DATA, "argon-state.json");
const EXT_DIR = path.join(USER_DATA, "extensions");

// --- Low-RAM Chromium Engine Flags (applied before app ready) ---
app.commandLine.appendSwitch("js-flags", "--max-old-space-size=256");
app.commandLine.appendSwitch("process-per-site");
app.commandLine.appendSwitch("renderer-process-limit", "6");
app.commandLine.appendSwitch("disk-cache-size", String(100 * 1024 * 1024));
app.commandLine.appendSwitch("enable-features", "BackForwardCache");

try {
  if (fs.existsSync(DATA_FILE)) {
    const pre = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    if (pre?.settings?.codingAgents) {
      app.commandLine.appendSwitch("remote-debugging-port", "9222");
    }
  }
} catch (e) {}

const DEFAULT_SPACES = [
  { id: "personal", name: "Personal", color: "#ffffff", isolated: false },
  { id: "work", name: "Work", color: "#a1a1aa", isolated: true },
  { id: "research", name: "Research", color: "#52525b", isolated: false }
];

const DEFAULT_SHORTCUTS = [
  { kw: "yt", name: "YouTube", url: "https://www.youtube.com/results?search_query=%s" },
  { kw: "gh", name: "GitHub", url: "https://github.com/search?q=%s" },
  { kw: "w", name: "Wikipedia", url: "https://en.wikipedia.org/w/index.php?search=%s" },
  { kw: "rd", name: "Reddit", url: "https://www.reddit.com/search/?q=%s" },
  { kw: "amz", name: "Amazon", url: "https://www.amazon.com/s?k=%s" }
];

const DEFAULT_SETTINGS = {
  onboarded: false,
  theme: "dark",
  glass: "liquid",          // "liquid" | "frosted" | "solid"
  accentShade: "pure",      // "pure" | "graphite" | "silver" | "warm"
  cornerRadius: 12,         // 0 | 8 | 12 | 18
  cardPadding: 8,           // 0 | 6 | 8 | 14
  fontFamily: "system",     // "system" | "sans" | "serif" | "mono"
  uiDensity: "default",     // "compact" | "default" | "comfortable"
  layout: "sidebar",        // "sidebar" | "icons" | "top"
  sidebarSide: "left",
  sidebarWidth: 244,
  sidebarAutoHide: false,
  roundedCard: true,
  tabDisplay: "both",       // "both" | "favicon" | "letter"
  roomy: false,
  readProgress: true,
  pressGive: true,
  tabNumbers: false,
  dimSleep: true,
  lowRamMode: true,
  sleepMinutes: 5,
  autoArchiveHours: 0,
  glanceTrigger: "shift",   // "shift" | "alt" | "off"
  mediaBar: true,           // Player footer
  bookmarksMode: "off",
  reduceMotion: false,
  searchEngine: "duckduckgo",
  customSearchUrl: "",
  searchSuggestions: true,
  newTabWall: "minimal",    // "minimal" | "gradient" | "dots" | "solid" | "image"
  newTabWallColor: "#161618",
  newTabWallImage: "",
  darkenLightPages: false,
  translateLang: "en",
  adBlock: true,
  cosmeticAdBlock: true,
  privacyStrip: true,
  blockNotifications: true,
  httpsFirst: true,
  syncFolder: "",
  codingAgents: false
};

const STRIP_PARAMS = new Set([
  "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "utm_id",
  "fbclid", "gclid", "dclid", "gbraid", "wbraid", "msclkid", "yclid",
  "mc_cid", "mc_eid", "igshid", "si", "ref_src", "_hsenc", "_hsmi", "spm", "vero_id"
]);

// Comprehensive built-in Ad, Tracker, Telemetry & Popunder Host Set
const AD_TRACKER_HOSTS = new Set([
  "doubleclick.net", "ad.doubleclick.net", "stats.g.doubleclick.net", "cm.g.doubleclick.net",
  "googlesyndication.com", "pagead2.googlesyndication.com", "tpc.googlesyndication.com",
  "googleadservices.com", "adservice.google.com", "google-analytics.com", "ssl.google-analytics.com",
  "googletagmanager.com", "googletagservices.com", "fundingchoicesmessages.google.com",
  "connect.facebook.net", "pixel.facebook.com", "an.facebook.com",
  "ads-twitter.com", "static.ads-twitter.com", "analytics.twitter.com",
  "bat.bing.com", "c.bing.com", "ads.linkedin.com", "px.ads.linkedin.com",
  "analytics.tiktok.com", "ads.tiktok.com", "tr.snapchat.com", "sc-static.net",
  "ads.pinterest.com", "ct.pinterest.com", "alb.reddit.com", "events.redditmedia.com",
  "amazon-adsystem.com", "aax.amazon-adsystem.com", "fls-na.amazon.com",
  "taboola.com", "cdn.taboola.com", "trc.taboola.com", "outbrain.com", "widgets.outbrain.com",
  "criteo.com", "criteo.net", "static.criteo.net", "bidder.criteo.com",
  "pubmatic.com", "ads.pubmatic.com", "rubiconproject.com", "fastlane.rubiconproject.com",
  "adnxs.com", "ib.adnxs.com", "openx.net", "us-u.openx.net", "casalemedia.com",
  "indexww.com", "adsrvr.org", "match.adsrvr.org", "rlcdn.com", "demdex.net",
  "krxd.net", "bluekai.com", "exelator.com", "tapad.com", "liveramp.com",
  "scorecardresearch.com", "sb.scorecardresearch.com", "quantserve.com", "pixel.quantserve.com",
  "chartbeat.com", "static.chartbeat.com", "ping.chartbeat.net",
  "hotjar.com", "static.hotjar.com", "vars.hotjar.com", "clarity.ms", "fullstory.com",
  "mixpanel.com", "api.mixpanel.com", "cdn.mxpnl.com", "segment.io", "api.segment.io", "cdn.segment.com",
  "amplitude.com", "api.amplitude.com", "heapanalytics.com", "kissmetrics.com",
  "omtrdc.net", "2o7.net", "newrelic.com", "bam.nr-data.net", "js-agent.newrelic.com",
  "bugsnag.com", "sentry.io", "browser.sentry-cdn.com", "logrocket.com",
  "mediavine.com", "scripts.mediavine.com", "adthrive.com", "ads.adthrive.com",
  "ezoic.net", "g.ezoic.net", "mgid.com", "servicer.mgid.com", "revcontent.com",
  "propellerads.com", "popads.net", "popcash.net", "adsterra.com", "exoclick.com",
  "juicyads.com", "trafficjunky.net", "bidvertiser.com", "infolinks.com",
  "sharethrough.com", "triplelift.com", "33across.com", "smartadserver.com",
  "teads.tv", "a.teads.tv", "spotxchange.com", "moatads.com", "z.moatads.com",
  "doubleverify.com", "iasds01.com", "adsafeprotected.com", "zedo.com",
  "yieldmo.com", "gumgum.com", "sovrn.com", "lijit.com", "contextweb.com",
  "adform.net", "track.adform.net", "adroll.com", "d.adroll.com", "s.adroll.com",
  "branch.io", "app.link", "adjust.com", "appsflyer.com", "kochava.com",
  "onesignal.com", "cdn.onesignal.com", "pushengage.com", "intercom.io",
  "coinhive.com", "coin-hive.com", "cryptoloot.pro", "authedmine.com"
]);

const AD_URL_PATTERNS = [
  /\/pagead\/(js|ads|lvz|aclk)/i,
  /\/adserver\//i,
  /\/ads\/(banner|pixel|track|loader)/i,
  /\/(tracker|telemetry|beacon|collect)\.(js|php|gif)/i,
  /googleads\.g\.doubleclick\.net/i,
  /youtube\.com\/api\/stats\/ads/i,
  /youtube\.com\/pagead\//i,
  /youtube\.com\/ptracking/i
];

let mainWin = null;
let glanceView = null;
let glanceUrl = "";
let glanceTitle = "";
let overlayOpen = false;
let nextTabId = 1;
let broadcastTimer = null;

let state = {
  spaces: structuredClone(DEFAULT_SPACES),
  currentSpace: "personal",
  settings: { ...DEFAULT_SETTINGS },
  tabs: [],
  activeTabId: null,
  splitTabId: null,
  splitRatios: {},
  closedStack: [],
  pinFolders: [],
  tabGroups: [],
  bookmarks: [],
  history: [],
  downloads: [],
  zoomFactors: {},
  hiddenSelectors: {},
  darkenSites: {},
  alwaysTranslate: {},
  keepAwakeDomains: [],
  adBlockPausedSites: [],
  totalBlocked: 0,
  siteShortcuts: structuredClone(DEFAULT_SHORTCUTS),
  extensionPaths: [],
  loadedExtensions: []
};

const views = new Map();
const attachedSet = new Set();
const configuredSessions = new Set();

function loadPersisted() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
      if (Array.isArray(raw.spaces) && raw.spaces.length) state.spaces = raw.spaces;
      if (raw.currentSpace && state.spaces.some(s => s.id === raw.currentSpace)) state.currentSpace = raw.currentSpace;
      if (raw.settings) state.settings = { ...DEFAULT_SETTINGS, ...raw.settings };
      if (raw.splitRatios) state.splitRatios = raw.splitRatios;
      if (Array.isArray(raw.pinFolders)) state.pinFolders = raw.pinFolders;
      if (Array.isArray(raw.tabGroups)) state.tabGroups = raw.tabGroups;
      if (Array.isArray(raw.bookmarks)) state.bookmarks = raw.bookmarks;
      if (Array.isArray(raw.history)) state.history = raw.history.slice(0, 600);
      if (raw.zoomFactors) state.zoomFactors = raw.zoomFactors;
      if (raw.hiddenSelectors) state.hiddenSelectors = raw.hiddenSelectors;
      if (raw.darkenSites) state.darkenSites = raw.darkenSites;
      if (raw.alwaysTranslate) state.alwaysTranslate = raw.alwaysTranslate;
      if (Array.isArray(raw.keepAwakeDomains)) state.keepAwakeDomains = raw.keepAwakeDomains;
      if (Array.isArray(raw.adBlockPausedSites)) state.adBlockPausedSites = raw.adBlockPausedSites;
      if (typeof raw.totalBlocked === "number") state.totalBlocked = raw.totalBlocked;
      if (Array.isArray(raw.siteShortcuts) && raw.siteShortcuts.length) state.siteShortcuts = raw.siteShortcuts;
      if (Array.isArray(raw.extensionPaths)) state.extensionPaths = raw.extensionPaths;
    }
  } catch (e) {}
}

function savePersisted() {
  try {
    const payload = {
      spaces: state.spaces,
      currentSpace: state.currentSpace,
      settings: state.settings,
      splitRatios: state.splitRatios,
      pinFolders: state.pinFolders,
      tabGroups: state.tabGroups,
      bookmarks: state.bookmarks,
      history: state.history.slice(0, 600),
      zoomFactors: state.zoomFactors,
      hiddenSelectors: state.hiddenSelectors,
      darkenSites: state.darkenSites,
      alwaysTranslate: state.alwaysTranslate,
      keepAwakeDomains: state.keepAwakeDomains,
      adBlockPausedSites: state.adBlockPausedSites,
      totalBlocked: state.totalBlocked,
      siteShortcuts: state.siteShortcuts,
      extensionPaths: state.extensionPaths
    };
    fs.writeFileSync(DATA_FILE, JSON.stringify(payload, null, 2));
    if (state.settings.syncFolder && fs.existsSync(state.settings.syncFolder)) {
      const syncPayload = { ...payload, history: undefined, updatedAt: Date.now() };
      fs.writeFileSync(path.join(state.settings.syncFolder, "argon-sync.json"), JSON.stringify(syncPayload, null, 2));
    }
  } catch (e) {}
}

function toast(msg) {
  if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send("argon:toast", msg);
}

function applyWindowMaterial() {
  if (!mainWin || mainWin.isDestroyed()) return;
  try {
    const g = state.settings.glass;
    if (typeof mainWin.setBackgroundMaterial === "function") {
      if (g === "liquid") mainWin.setBackgroundMaterial("mica");
      else if (g === "frosted") mainWin.setBackgroundMaterial("acrylic");
      else mainWin.setBackgroundMaterial("none");
    }
    if (g === "solid") {
      mainWin.setBackgroundColor(state.settings.theme === "light" ? "#f3f3f5" : "#0c0c0e");
    } else {
      mainWin.setBackgroundColor("#00000000");
    }
  } catch (e) {}
}

function httpGetBuffer(url, timeoutMs = 15000, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 6) return reject(new Error("Too many redirects"));
    try {
      const mod = url.startsWith("https:") ? https : http;
      const req = mod.get(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36"
        },
        timeout: timeoutMs
      }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          const next = new URL(res.headers.location, url).toString();
          return httpGetBuffer(next, timeoutMs, redirects + 1).then(resolve, reject);
        }
        if (res.statusCode !== 200) return reject(new Error(`HTTP ${res.statusCode}`));
        const chunks = [];
        res.on("data", c => chunks.push(c));
        res.on("end", () => resolve(Buffer.concat(chunks)));
      });
      req.on("error", reject);
      req.on("timeout", () => { req.destroy(); reject(new Error("Timeout")); });
    } catch (e) { reject(e); }
  });
}

async function httpGetText(url, timeoutMs = 2500) {
  try {
    const buf = await httpGetBuffer(url, timeoutMs);
    return buf.toString("utf8");
  } catch (e) { return ""; }
}

// Pure-Node ZIP/CRX extractor (zero external dependencies)
function extractCrxOrZip(buf, destDir) {
  const zipStart = buf.indexOf(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  if (zipStart === -1) throw new Error("Invalid CRX/ZIP archive");
  const z = buf.subarray(zipStart);

  // Locate End of Central Directory (PK\x05\x06)
  let eocd = -1;
  for (let i = z.length - 22; i >= Math.max(0, z.length - 65558); i--) {
    if (z[i] === 0x50 && z[i + 1] === 0x4b && z[i + 2] === 0x05 && z[i + 3] === 0x06) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) throw new Error("Corrupt ZIP (missing EOCD)");

  const totalEntries = z.readUInt16LE(eocd + 10);
  let cdOffset = z.readUInt32LE(eocd + 16);
  fs.mkdirSync(destDir, { recursive: true });

  for (let i = 0; i < totalEntries; i++) {
    if (z.readUInt32LE(cdOffset) !== 0x02014b50) break;
    const method = z.readUInt16LE(cdOffset + 10);
    const compSize = z.readUInt32LE(cdOffset + 20);
    const nameLen = z.readUInt16LE(cdOffset + 28);
    const extraLen = z.readUInt16LE(cdOffset + 30);
    const commentLen = z.readUInt16LE(cdOffset + 32);
    const localOffset = z.readUInt32LE(cdOffset + 42);
    const name = z.subarray(cdOffset + 46, cdOffset + 46 + nameLen).toString("utf8");
    cdOffset += 46 + nameLen + extraLen + commentLen;

    // Prevent zip-slip
    const safeName = name.replace(/\\/g, "/").replace(/^\/+/, "");
    if (!safeName || safeName.includes("..")) continue;
    const targetPath = path.join(destDir, safeName);

    if (safeName.endsWith("/")) {
      fs.mkdirSync(targetPath, { recursive: true });
      continue;
    }

    const lNameLen = z.readUInt16LE(localOffset + 26);
    const lExtraLen = z.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const compData = z.subarray(dataStart, dataStart + compSize);

    let outData;
    if (method === 0) outData = compData;
    else if (method === 8) outData = zlib.inflateRawSync(compData);
    else continue;

    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, outData);
  }
}

function parseChromeExtensionId(input) {
  const s = String(input || "").trim();
  if (/^[a-p]{32}$/i.test(s)) return s.toLowerCase();
  const m = s.match(/\/([a-p]{32})(?:[/?#]|$)/i);
  return m ? m[1].toLowerCase() : null;
}

function isAdOrTracker(urlStr) {
  try {
    const u = new URL(urlStr);
    const h = u.hostname.toLowerCase();
    // Exact or parent domain match in O(depth)
    const parts = h.split(".");
    for (let i = 0; i < parts.length - 1; i++) {
      const candidate = parts.slice(i).join(".");
      if (AD_TRACKER_HOSTS.has(candidate)) return true;
    }
    for (const re of AD_URL_PATTERNS) {
      if (re.test(urlStr)) return true;
    }
  } catch (e) {}
  return false;
}

function tabForWebContentsId(wcId) {
  for (const [id, v] of views.entries()) {
    if (v.webContents && v.webContents.id === wcId) {
      return state.tabs.find(t => t.id === id);
    }
  }
  return null;
}

function configureSession(ses, isPrivate = false) {
  const key = isPrivate ? ses : ses.storagePath || "default";
  if (configuredSessions.has(key)) return;
  configuredSessions.add(key);

  ses.setPermissionRequestHandler((wc, perm, cb) => {
    if (perm === "notifications" && state.settings.blockNotifications) return cb(false);
    cb(true);
  });

  ses.webRequest.onBeforeSendHeaders({ urls: ["http://*/*", "https://*/*"] }, (details, cb) => {
    details.requestHeaders["Sec-GPC"] = "1";
    details.requestHeaders["DNT"] = "1";
    cb({ requestHeaders: details.requestHeaders });
  });

  ses.webRequest.onBeforeRequest({ urls: ["http://*/*", "https://*/*"] }, (details, cb) => {
    if (state.settings.adBlock && details.resourceType !== "mainFrame") {
      // Check if current tab's site is whitelisted
      const tab = details.webContentsId ? tabForWebContentsId(details.webContentsId) : null;
      let paused = false;
      if (tab && tab.url) {
        try { paused = state.adBlockPausedSites.includes(new URL(tab.url).hostname); } catch (e) {}
      }
      if (!paused && isAdOrTracker(details.url)) {
        state.totalBlocked++;
        if (tab) {
          tab.blockedCount = (tab.blockedCount || 0) + 1;
          broadcastState();
        }
        return cb({ cancel: true });
      }
    }

    if (details.resourceType !== "mainFrame") return cb({});
    try {
      const u = new URL(details.url);
      let changed = false;
      if (state.settings.httpsFirst && u.protocol === "http:" && u.hostname !== "localhost" && u.hostname !== "127.0.0.1") {
        u.protocol = "https:";
        changed = true;
      }
      if (state.settings.privacyStrip) {
        for (const p of [...u.searchParams.keys()]) {
          if (STRIP_PARAMS.has(p.toLowerCase())) {
            u.searchParams.delete(p);
            changed = true;
          }
        }
      }
      if (changed) return cb({ redirectURL: u.toString() });
    } catch (e) {}
    cb({});
  });

  ses.on("will-download", (_, item) => {
    const dl = {
      id: "dl_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      filename: item.getFilename(),
      url: item.getURL(),
      savePath: "",
      state: "progressing",
      received: 0,
      total: item.getTotalBytes()
    };
    state.downloads.unshift(dl);
    if (state.downloads.length > 30) state.downloads.pop();
    broadcastState(true);

    item.on("updated", () => {
      dl.received = item.getReceivedBytes();
      dl.total = item.getTotalBytes();
      dl.savePath = item.getSavePath();
      broadcastState();
    });
    item.once("done", (_, st) => {
      dl.state = st;
      dl.savePath = item.getSavePath();
      broadcastState(true);
      if (st === "completed") toast(`Downloaded ${dl.filename}`);
    });
  });
}

function getPartition(spaceId, isPrivate = false, tabId = 0) {
  if (isPrivate) {
    const part = `argon-private-${tabId}`;
    configureSession(session.fromPartition(part), true);
    return part;
  }
  const sp = state.spaces.find(s => s.id === spaceId);
  const part = sp && sp.isolated ? `persist:argon-space-${sp.id}` : "persist:argon-shared";
  configureSession(session.fromPartition(part), false);
  return part;
}

function extractUnreadCount(title) {
  const m = String(title || "").match(/^\s*[\(\[](\d{1,3}\+?)[\)\]]/);
  return m ? m[1] : "";
}

function publicState() {
  return {
    spaces: state.spaces,
    currentSpace: state.currentSpace,
    settings: state.settings,
    tabs: state.tabs,
    activeTabId: state.activeTabId,
    splitTabId: state.splitTabId,
    splitRatio: state.splitRatios[state.currentSpace] || 0.5,
    pinFolders: state.pinFolders,
    tabGroups: state.tabGroups,
    bookmarks: state.bookmarks,
    history: state.history.slice(0, 120),
    downloads: state.downloads,
    keepAwakeDomains: state.keepAwakeDomains,
    adBlockPausedSites: state.adBlockPausedSites,
    totalBlocked: state.totalBlocked,
    siteShortcuts: state.siteShortcuts,
    loadedExtensions: state.loadedExtensions,
    glance: glanceView ? { open: true, url: glanceUrl, title: glanceTitle } : { open: false, url: "", title: "" }
  };
}

function broadcastState(immediate = false) {
  if (!mainWin || mainWin.isDestroyed()) return;
  if (immediate) {
    clearTimeout(broadcastTimer);
    broadcastTimer = null;
    mainWin.webContents.send("argon:state", publicState());
    return;
  }
  if (broadcastTimer) return;
  broadcastTimer = setTimeout(() => {
    broadcastTimer = null;
    if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send("argon:state", publicState());
  }, 32);
}

function isInternalUrl(url) {
  return !url || url.startsWith("argon://");
}

function layoutViews() {
  if (!mainWin || mainWin.isDestroyed()) return;
  const [winW, winH] = mainWin.getContentSize();
  const S = state.settings;
  const isTop = S.layout === "top";
  const sidebarW = isTop ? 0 : (S.layout === "icons" ? 64 : Math.max(180, Math.min(420, Number(S.sidebarWidth) || 244)));
  const topBarH = isTop ? 44 : 0;
  const bmBarH = S.bookmarksMode === "bar" ? 30 : 0;
  const pad = S.roundedCard ? (Number(S.cardPadding) ?? 8) : 0;

  const active = state.tabs.find(t => t.id === state.activeTabId);
  const split = state.splitTabId ? state.tabs.find(t => t.id === state.splitTabId) : null;

  const desired = [];
  if (!overlayOpen && S.onboarded && !glanceView) {
    if (active && !isInternalUrl(active.url) && views.has(active.id)) desired.push(active.id);
    if (split && split.id !== active?.id && !isInternalUrl(split.url) && views.has(split.id)) desired.push(split.id);
  }

  for (const id of [...attachedSet]) {
    if (!desired.includes(id)) {
      const v = views.get(id);
      if (v) { try { mainWin.contentView.removeChildView(v); } catch (e) {} }
      attachedSet.delete(id);
    }
  }

  for (const id of desired) {
    if (!attachedSet.has(id)) {
      const v = views.get(id);
      if (v) { mainWin.contentView.addChildView(v); attachedSet.add(id); }
    }
  }

  // Handle in-window Glance View positioning
  if (glanceView) {
    try { mainWin.contentView.removeChildView(glanceView); } catch (e) {}
    if (!overlayOpen) {
      const gw = Math.min(1060, Math.max(480, Math.round(winW * 0.80)));
      const gh = Math.min(780, Math.max(380, Math.round(winH * 0.80)));
      const gx = Math.round((winW - gw) / 2);
      const gy = Math.round((winH - gh) / 2) + 22; // below 44px Glance header bar
      mainWin.contentView.addChildView(glanceView);
      glanceView.setBounds({ x: gx, y: gy, width: gw, height: gh - 44 });
    }
  }

  if (!desired.length) return;

  const isRight = !isTop && S.sidebarSide === "right";
  const resizerW = isTop ? 0 : 6;
  const areaX = isRight ? pad : sidebarW + resizerW + pad;
  const areaY = topBarH + bmBarH + pad;
  const areaW = Math.max(200, winW - sidebarW - resizerW - pad * 2);
  const areaH = Math.max(200, winH - topBarH - bmBarH - pad * 2);

  if (desired.length === 2) {
    const gap = 8;
    const ratio = Math.max(0.22, Math.min(0.78, state.splitRatios[state.currentSpace] || 0.5));
    const w1 = Math.floor((areaW - gap) * ratio);
    const w2 = areaW - gap - w1;
    views.get(desired[0]).setBounds({ x: areaX, y: areaY, width: w1, height: areaH });
    views.get(desired[1]).setBounds({ x: areaX + w1 + gap, y: areaY, width: w2, height: areaH });
  } else {
    views.get(desired[0]).setBounds({ x: areaX, y: areaY, width: areaW, height: areaH });
  }
}

function attachShortcuts(wc) {
  wc.on("before-input-event", (event, input) => {
    if (input.type !== "keyDown") return;
    const mod = input.control || input.meta;
    const k = input.key.toLowerCase();

    if (k === "escape" && glanceView) { event.preventDefault(); closeGlance(); return; }
    if (mod && k === "k") { event.preventDefault(); mainWin.webContents.send("argon:command", "palette"); }
    else if (mod && !input.shift && k === "t") { event.preventDefault(); createTab("argon://newtab", { active: true }); }
    else if (mod && input.shift && k === "t") { event.preventDefault(); reopenClosedTab(); }
    else if (mod && !input.shift && k === "z" && wc === mainWin.webContents) { event.preventDefault(); reopenClosedTab(); }
    else if (mod && input.shift && k === "n") { event.preventDefault(); createTab("argon://newtab", { active: true, isPrivate: true }); }
    else if (mod && k === "w") { event.preventDefault(); if (state.activeTabId) closeTab(state.activeTabId); }
    else if (mod && !input.shift && k === "b") {
      event.preventDefault();
      state.settings.layout = state.settings.layout === "icons" ? "sidebar" : "icons";
      savePersisted(); layoutViews(); broadcastState(true);
    }
    else if (mod && input.shift && k === "s") {
      event.preventDefault();
      state.settings.layout = state.settings.layout === "top" ? "sidebar" : "top";
      savePersisted(); layoutViews(); broadcastState(true);
    }
    else if ((input.alt && k === "s") || (mod && input.alt && k === "n")) { event.preventDefault(); toggleSplit(); }
    else if (mod && k === ",") { event.preventDefault(); openInternalTab("argon://settings"); }
    else if (mod && k === "f") { event.preventDefault(); mainWin.webContents.send("argon:command", "find"); }
    else if (mod && k === "d") { event.preventDefault(); toggleBookmarkForActive(); }
    else if (mod && k === "h" && !input.shift) { event.preventDefault(); mainWin.webContents.send("argon:command", "panel", "history"); }
    else if (mod && k === "j") { event.preventDefault(); mainWin.webContents.send("argon:command", "panel", "downloads"); }
    else if (mod && input.shift && k === "r") { event.preventDefault(); runReaderMode(); }
    else if (mod && input.shift && k === "h") { event.preventDefault(); startHideElement(); }
    else if (mod && input.shift && k === "p") { event.preventDefault(); togglePiP(); }
    else if (mod && input.shift && k === "c") { event.preventDefault(); captureActivePage(); }
    else if (k === "f12" || (mod && input.shift && k === "i")) { event.preventDefault(); openDevTools(); }
    else if (mod && (k === "=" || k === "+")) { event.preventDefault(); adjustZoom(0.1); }
    else if (mod && k === "-") { event.preventDefault(); adjustZoom(-0.1); }
    else if (mod && k === "0") { event.preventDefault(); adjustZoom(0); }
    else if (input.alt && /^[1-9]$/.test(k)) {
      const sp = state.spaces[Number(k) - 1];
      if (sp) { event.preventDefault(); switchSpace(sp.id); }
    }
    else if (mod && /^[1-9]$/.test(k)) {
      const list = state.tabs.filter(t => !t.pinned && t.spaceId === state.currentSpace);
      const target = list[Number(k) - 1];
      if (target) { event.preventDefault(); activateTab(target.id); }
    }
  });
}

function recordHistory(tab) {
  if (!tab || tab.isPrivate || isInternalUrl(tab.url)) return;
  const existingIdx = state.history.findIndex(h => h.url === tab.url);
  if (existingIdx !== -1) state.history.splice(existingIdx, 1);
  state.history.unshift({ title: tab.title || tab.url, url: tab.url, visitedAt: Date.now() });
  if (state.history.length > 600) state.history.pop();
}

function applyZoomForTab(tab, wc) {
  try {
    const host = new URL(tab.url).hostname;
    wc.setZoomFactor(state.zoomFactors[host] || 1);
  } catch (e) {}
}

function createViewForTab(tab) {
  if (isInternalUrl(tab.url)) return null;
  const v = new WebContentsView({
    webPreferences: {
      partition: getPartition(tab.spaceId, tab.isPrivate, tab.id),
      preload: path.join(__dirname, "preload-page.js"),
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: true
    }
  });

  const wc = v.webContents;
  wc.setBackgroundThrottling(true);
  attachShortcuts(wc);

  wc.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) createTab(url, { active: true, isPrivate: tab.isPrivate, spawnedFromLink: true });
    return { action: "deny" };
  });

  wc.on("page-title-updated", (_, title) => {
    tab.title = title;
    tab.unreadCount = extractUnreadCount(title);
    recordHistory(tab);
    broadcastState();
  });

  wc.on("page-favicon-updated", (_, favicons) => {
    if (favicons && favicons.length) { tab.favicon = favicons[0]; broadcastState(); }
  });

  wc.on("did-navigate", (_, url) => {
    tab.url = url;
    tab.progress = 0;
    tab.blockedCount = 0;
    applyZoomForTab(tab, wc);
    recordHistory(tab);
    try {
      const host = new URL(url).hostname;
      if (state.alwaysTranslate[host] && !url.includes("translate.goog")) {
        const tl = state.settings.translateLang || "en";
        wc.loadURL(`https://translate.google.com/translate?sl=auto&tl=${encodeURIComponent(tl)}&u=${encodeURIComponent(url)}`).catch(() => {});
      }
    } catch (e) {}
    broadcastState();
  });

  wc.on("did-navigate-in-page", (_, url) => { tab.url = url; broadcastState(); });
  wc.on("media-started-playing", () => { tab.audible = true; tab.hadMedia = true; broadcastState(true); });
  wc.on("media-paused", () => { tab.audible = false; broadcastState(true); });
  wc.on("found-in-page", (_, result) => {
    if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send("argon:findResult", result);
  });

  wc.loadURL(tab.url).catch(() => {});
  views.set(tab.id, v);
  tab.sleeping = false;
  return v;
}

function createTab(url = "argon://newtab", opts = {}) {
  const id = nextTabId++;
  const isNew = url === "argon://newtab";
  const isSet = url === "argon://settings";
  const tab = {
    id,
    spaceId: opts.spaceId || state.currentSpace,
    url,
    title: isNew ? (opts.isPrivate ? "Private Tab" : "New Tab") : (isSet ? "Settings" : url.replace(/^https?:\/\//, "").split("/")[0]),
    favicon: "",
    pinned: !!opts.pinned,
    pinScope: opts.pinScope || "space",
    pinFolderId: opts.pinFolderId || null,
    groupId: opts.groupId || null,
    isPrivate: !!opts.isPrivate,
    spawnedFromLink: !!opts.spawnedFromLink,
    unreadCount: "",
    blockedCount: 0,
    muted: false,
    audible: false,
    hadMedia: false,
    sleeping: false,
    lastAccessed: Date.now(),
    progress: 0
  };
  state.tabs.push(tab);
  // Lazy load: only allocate a Chromium WebContentsView if active or explicitly requested
  if (!isInternalUrl(url) && opts.active !== false) {
    createViewForTab(tab);
  } else if (!isInternalUrl(url)) {
    tab.sleeping = true;
  }
  if (opts.active !== false) state.activeTabId = id;
  layoutViews();
  broadcastState(true);
  return tab;
}

function navigateTab(id, url) {
  const tab = state.tabs.find(t => t.id === id);
  if (!tab) return;
  tab.url = url;
  tab.blockedCount = 0;
  tab.lastAccessed = Date.now();
  if (isInternalUrl(url)) {
    tab.title = url === "argon://settings" ? "Settings" : (tab.isPrivate ? "Private Tab" : "New Tab");
    tab.favicon = "";
    layoutViews();
    broadcastState(true);
    return;
  }
  tab.title = url.replace(/^https?:\/\//, "").split("/")[0];
  if (views.has(tab.id)) views.get(tab.id).webContents.loadURL(url).catch(() => {});
  else createViewForTab(tab);
  layoutViews();
  broadcastState(true);
}

function openInternalTab(url) {
  const existing = state.tabs.find(t => t.url === url && t.spaceId === state.currentSpace);
  if (existing) { activateTab(existing.id); return; }
  createTab(url, { active: true });
}

function activateTab(id) {
  const tab = state.tabs.find(t => t.id === id);
  if (!tab) return;
  if (glanceView) closeGlance();
  if ((!tab.pinned || tab.pinScope === "space") && tab.spaceId !== state.currentSpace) {
    state.currentSpace = tab.spaceId;
    savePersisted();
  }
  if (!isInternalUrl(tab.url) && (tab.sleeping || !views.has(tab.id))) createViewForTab(tab);
  tab.lastAccessed = Date.now();
  state.activeTabId = tab.id;
  layoutViews();
  broadcastState(true);
}

function closeTab(id) {
  const idx = state.tabs.findIndex(t => t.id === id);
  if (idx === -1) return;
  const tab = state.tabs[idx];
  if (tab.pinned) { sleepTab(tab); return; }

  if (!isInternalUrl(tab.url) && !tab.isPrivate) {
    state.closedStack.push({ url: tab.url, title: tab.title, spaceId: tab.spaceId });
    if (state.closedStack.length > 30) state.closedStack.shift();
  }

  const v = views.get(id);
  if (v) {
    try { mainWin.contentView.removeChildView(v); } catch (e) {}
    try { v.webContents.close(); } catch (e) {}
    views.delete(id);
    attachedSet.delete(id);
  }
  state.tabs.splice(idx, 1);

  if (state.splitTabId === id) state.splitTabId = null;
  if (state.activeTabId === id) {
    const remaining = state.tabs.filter(t => !t.pinned && t.spaceId === state.currentSpace);
    if (remaining.length) { activateTab(remaining[remaining.length - 1].id); return; }
    createTab("argon://newtab", { active: true });
    return;
  }
  layoutViews();
  broadcastState(true);
}

function reopenClosedTab() {
  const last = state.closedStack.pop();
  if (last) createTab(last.url, { spaceId: last.spaceId, active: true });
  else toast("No recently closed tabs");
}

function sleepTab(tab, force = false) {
  if (tab.sleeping || tab.audible || isInternalUrl(tab.url) || tab.id === state.activeTabId || tab.id === state.splitTabId) return;
  if (!force) {
    try {
      const host = new URL(tab.url).hostname;
      if (state.keepAwakeDomains.some(d => host === d || host.endsWith("." + d))) return;
    } catch (e) {}
  }
  const v = views.get(tab.id);
  if (v) {
    try { mainWin.contentView.removeChildView(v); } catch (e) {}
    try { v.webContents.close(); } catch (e) {}
    views.delete(tab.id);
    attachedSet.delete(tab.id);
  }
  tab.sleeping = true;
  broadcastState();
}

async function freeRamNow() {
  let slept = 0;
  for (const t of state.tabs) {
    if (!t.sleeping && !t.audible && t.id !== state.activeTabId && t.id !== state.splitTabId && !isInternalUrl(t.url)) {
      sleepTab(t, true);
      slept++;
    }
  }
  try {
    await session.fromPartition("persist:argon-shared").clearCache();
  } catch (e) {}
  toast(slept ? `Slept ${slept} background tab${slept > 1 ? "s" : ""} & cleared cache` : "Cache cleared — all background tabs already asleep");
  broadcastState(true);
}

function getRamUsageMB() {
  const metrics = app.getAppMetrics();
  let totalKB = 0;
  for (const m of metrics) {
    if (m.memory && m.memory.workingSetSize) totalKB += m.memory.workingSetSize;
  }
  return Math.round(totalKB / 1024);
}

function switchSpace(id) {
  if (!state.spaces.some(s => s.id === id)) return;
  state.currentSpace = id;
  state.splitTabId = null;
  savePersisted();
  const inSp = state.tabs.filter(t => !t.pinned && t.spaceId === id);
  if (inSp.length) {
    const latest = [...inSp].sort((a, b) => b.lastAccessed - a.lastAccessed)[0];
    activateTab(latest.id);
  } else {
    createTab("argon://newtab", { spaceId: id, active: true });
  }
}

function toggleSplit(targetTabId) {
  if (state.splitTabId && (!targetTabId || state.splitTabId === targetTabId)) {
    state.splitTabId = null;
    layoutViews();
    broadcastState(true);
    return;
  }
  const candidate = targetTabId
    ? state.tabs.find(t => t.id === targetTabId)
    : state.tabs.find(t => !t.pinned && t.spaceId === state.currentSpace && t.id !== state.activeTabId && !isInternalUrl(t.url));

  if (candidate && !isInternalUrl(candidate.url)) {
    if (candidate.sleeping || !views.has(candidate.id)) createViewForTab(candidate);
    state.splitTabId = candidate.id;
  } else {
    const created = createTab("https://duckduckgo.com", { active: false });
    createViewForTab(created);
    state.splitTabId = created.id;
  }
  layoutViews();
  broadcastState(true);
}

/* Fixed In-Window Glance (Floating Peek Panel over the Page) */
function openGlance(url) {
  if (!/^https?:/i.test(url)) return;
  glanceUrl = url;
  glanceTitle = url.replace(/^https?:\/\//, "").split("/")[0];

  if (!glanceView) {
    glanceView = new WebContentsView({
      webPreferences: {
        partition: getPartition(state.currentSpace),
        preload: path.join(__dirname, "preload-page.js"),
        contextIsolation: true,
        sandbox: true,
        backgroundThrottling: true
      }
    });
    const wc = glanceView.webContents;
    attachShortcuts(wc);
    wc.setWindowOpenHandler(({ url: u }) => {
      if (/^https?:/i.test(u)) wc.loadURL(u).catch(() => {});
      return { action: "deny" };
    });
    wc.on("page-title-updated", (_, title) => { glanceTitle = title; broadcastState(); });
    wc.on("did-navigate", (_, u) => { glanceUrl = u; broadcastState(); });
  }

  glanceView.webContents.loadURL(url).catch(() => {});
  layoutViews();
  broadcastState(true);
}

function closeGlance() {
  if (!glanceView) return;
  try { mainWin.contentView.removeChildView(glanceView); } catch (e) {}
  try { glanceView.webContents.close(); } catch (e) {}
  glanceView = null;
  glanceUrl = "";
  glanceTitle = "";
  layoutViews();
  broadcastState(true);
}

function promoteGlance() {
  if (!glanceView) return;
  const u = glanceView.webContents.getURL() || glanceUrl;
  closeGlance();
  if (/^https?:/i.test(u)) createTab(u, { active: true });
}

/* Page Tools */
async function runReaderMode() {
  const v = views.get(state.activeTabId);
  if (!v) return toast("Open a web page first");
  try {
    const data = await v.webContents.executeJavaScript(`(() => {
      const url = location.href;
      const isMd = /\\.md(\\?|$)/i.test(url) || document.contentType === "text/markdown" || (document.body.children.length === 1 && document.body.firstElementChild.tagName === "PRE");
      if (isMd) return { title: document.title || url.split("/").pop(), isMarkdown: true, text: document.body.innerText || "" };
      const root = document.querySelector("article, main, [role='main']") || document.body;
      const blocks = [...root.querySelectorAll("h1,h2,h3,p,li,blockquote,pre")].map(el => ({
        tag: el.tagName.toLowerCase(),
        text: (el.innerText || "").trim()
      })).filter(b => b.text.length > 20 || b.tag.startsWith("h"));
      return { title: document.title || location.hostname, host: location.hostname, isMarkdown: false, blocks: blocks.slice(0, 180) };
    })()`);
    overlayOpen = true;
    layoutViews();
    mainWin.webContents.send("argon:readerData", data);
  } catch (e) { toast("Couldn't extract article"); }
}

async function captureActivePage() {
  const v = views.get(state.activeTabId);
  if (!v) return toast("Open a web page to capture");
  try {
    const img = await v.webContents.capturePage();
    const dir = path.join(app.getPath("pictures"), "Argon Captures");
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `argon-${Date.now()}.png`);
    fs.writeFileSync(file, img.toPNG());
    toast("Saved capture to Pictures/Argon Captures");
  } catch (e) { toast("Capture failed"); }
}

function adjustZoom(delta) {
  const tab = state.tabs.find(t => t.id === state.activeTabId);
  const v = views.get(state.activeTabId);
  if (!tab || !v) return;
  try {
    const host = new URL(tab.url).hostname;
    const cur = v.webContents.getZoomFactor();
    const next = delta === 0 ? 1 : Math.max(0.5, Math.min(2.5, Math.round((cur + delta) * 10) / 10));
    v.webContents.setZoomFactor(next);
    state.zoomFactors[host] = next;
    savePersisted();
    toast(`Zoom ${Math.round(next * 100)}% (${host})`);
  } catch (e) {}
}

function translateActivePage(alwaysForSite = false) {
  const tab = state.tabs.find(t => t.id === state.activeTabId);
  const v = views.get(state.activeTabId);
  if (!tab || !v || isInternalUrl(tab.url)) return;
  try {
    const host = new URL(tab.url).hostname;
    if (alwaysForSite) { state.alwaysTranslate[host] = true; savePersisted(); }
    const tl = state.settings.translateLang || "en";
    v.webContents.loadURL(`https://translate.google.com/translate?sl=auto&tl=${encodeURIComponent(tl)}&u=${encodeURIComponent(tab.url)}`).catch(() => {});
  } catch (e) {}
}

function toggleDarkenActive() {
  const tab = state.tabs.find(t => t.id === state.activeTabId);
  const v = views.get(state.activeTabId);
  if (!tab || !v || isInternalUrl(tab.url)) return;
  try {
    const host = new URL(tab.url).hostname;
    const next = !state.darkenSites[host];
    if (next) state.darkenSites[host] = true; else delete state.darkenSites[host];
    savePersisted();
    v.webContents.send("argon:applyDarken", next || state.settings.darkenLightPages);
    toast(next ? `Darkened ${host}` : `Restored ${host}`);
  } catch (e) {}
}

function startHideElement() {
  const v = views.get(state.activeTabId);
  if (!v) return;
  v.webContents.send("argon:startHideMode");
  toast("Click any element on the page to hide it (Esc to cancel)");
}

function undoHideElement() {
  const tab = state.tabs.find(t => t.id === state.activeTabId);
  const v = views.get(state.activeTabId);
  if (!tab || !v || isInternalUrl(tab.url)) return;
  try {
    const host = new URL(tab.url).hostname;
    const arr = state.hiddenSelectors[host] || [];
    if (!arr.length) return toast("Nothing to undo on this site");
    arr.pop();
    savePersisted();
    v.webContents.send("argon:applyHidden", arr);
    toast(`Restored last hidden element on ${host}`);
  } catch (e) {}
}

function togglePiP() {
  const v = views.get(state.activeTabId);
  if (!v) return;
  v.webContents.executeJavaScript(`(async () => {
    if (document.pictureInPictureElement) { await document.exitPictureInPicture(); return "exited"; }
    const vid = [...document.querySelectorAll("video")].find(x => x.readyState > 0);
    if (vid && vid.requestPictureInPicture) { await vid.requestPictureInPicture(); return "entered"; }
    return "none";
  })()`).then(r => { if (r === "none") toast("No playing video found for PiP"); }).catch(() => {});
}

function openDevTools() {
  const v = views.get(state.activeTabId);
  if (v) v.webContents.openDevTools({ mode: "detach" });
}

function toggleBookmarkForActive() {
  const tab = state.tabs.find(t => t.id === state.activeTabId);
  if (!tab || isInternalUrl(tab.url)) return;
  const idx = state.bookmarks.findIndex(b => b.url === tab.url);
  if (idx !== -1) { state.bookmarks.splice(idx, 1); toast("Removed bookmark"); }
  else { state.bookmarks.unshift({ title: tab.title || tab.url, url: tab.url, addedAt: Date.now() }); toast("Bookmarked"); }
  savePersisted();
  broadcastState(true);
}

/* Live Folder RSS/Atom Fetcher */
async function refreshLiveFolder(folderId) {
  const f = state.pinFolders.find(x => x.id === folderId);
  if (!f || !f.feedUrl) return;
  const xml = await httpGetText(f.feedUrl, 4000);
  if (!xml) return;
  const items = [];
  const itemRe = /<(?:item|entry)[\s>]([\s\S]*?)<\/(?:item|entry)>/gi;
  let m;
  while ((m = itemRe.exec(xml)) && items.length < 10) {
    const block = m[1];
    const tMatch = block.match(/<title[^>]*>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i);
    const lMatch = block.match(/<link[^>]*href=["']([^"']+)["']/i) || block.match(/<link[^>]*>([^<]+)<\/link>/i);
    if (tMatch && lMatch) {
      items.push({ title: tMatch[1].replace(/<[^>]+>/g, "").trim().slice(0, 80), url: lMatch[1].trim() });
    }
  }
  f.feedItems = items;
  savePersisted();
  broadcastState(true);
}

/* Live Search Suggestions */
async function fetchSuggestions(query) {
  const q = String(query || "").trim();
  const out = [];
  if (!q) return out;
  const ql = q.toLowerCase();

  if (ql.startsWith(">")) {
    const cmdQ = ql.slice(1).trim();
    const cmds = [
      { kind: "cmd", id: "split", label: "Toggle Split View", sub: "Alt+S" },
      { kind: "cmd", id: "reader", label: "Reading Mode", sub: "Ctrl+Shift+R" },
      { kind: "cmd", id: "capture", label: "Capture Page Screenshot", sub: "Ctrl+Shift+C" },
      { kind: "cmd", id: "darken", label: "Darken This Page", sub: "Force dark mode" },
      { kind: "cmd", id: "hide", label: "Hide Anything on Page", sub: "Ctrl+Shift+H" },
      { kind: "cmd", id: "pip", label: "Picture-in-Picture", sub: "Ctrl+Shift+P" },
      { kind: "cmd", id: "translate", label: "Translate Page", sub: "Translate" },
      { kind: "cmd", id: "freeram", label: "Free RAM Now (Sleep Background Tabs)", sub: "Performance" },
      { kind: "cmd", id: "store", label: "Open Chrome Web Store", sub: "Extensions" },
      { kind: "cmd", id: "private", label: "New Private Tab", sub: "Ctrl+Shift+N" },
      { kind: "cmd", id: "devtools", label: "Open Web Inspector (DevTools)", sub: "F12" },
      { kind: "cmd", id: "settings", label: "Open Settings", sub: "Ctrl+," }
    ];
    return cmds.filter(c => !cmdQ || c.label.toLowerCase().includes(cmdQ));
  }

  const parts = q.split(/\s+/);
  if (parts.length >= 2) {
    const sc = state.siteShortcuts.find(s => s.kw.toLowerCase() === parts[0].toLowerCase());
    if (sc) {
      const term = parts.slice(1).join(" ");
      out.push({ kind: "url", label: `Search ${sc.name} for “${term}”`, sub: sc.name, url: sc.url.replace("%s", encodeURIComponent(term)) });
    }
  }

  for (const b of state.bookmarks) {
    if ((b.title || "").toLowerCase().includes(ql) || (b.url || "").toLowerCase().includes(ql)) {
      out.push({ kind: "bookmark", label: b.title || b.url, sub: b.url, url: b.url });
      if (out.length >= 4) break;
    }
  }
  for (const h of state.history) {
    if (out.some(x => x.url === h.url)) continue;
    if ((h.title || "").toLowerCase().includes(ql) || (h.url || "").toLowerCase().includes(ql)) {
      out.push({ kind: "history", label: h.title || h.url, sub: h.url, url: h.url });
      if (out.length >= 6) break;
    }
  }

  if (state.settings.searchSuggestions) {
    try {
      const eng = state.settings.searchEngine || "duckduckgo";
      let api = `https://duckduckgo.com/ac/?q=${encodeURIComponent(q)}&type=list`;
      if (eng === "google") api = `https://suggestqueries.google.com/complete/search?client=firefox&q=${encodeURIComponent(q)}`;
      const txt = await httpGetText(api, 1600);
      if (txt) {
        const parsed = JSON.parse(txt);
        const list = Array.isArray(parsed[1]) ? parsed[1] : [];
        for (const s of list.slice(0, 6)) {
          if (typeof s === "string" && s.toLowerCase() !== ql) {
            out.push({ kind: "search", label: s, sub: "Search suggestion", query: s });
          }
        }
      }
    } catch (e) {}
  }

  return out.slice(0, 9);
}

/* Chrome Web Store Installer + Unpacked Extension Loader */
async function loadAllSavedExtensions() {
  const ses = session.fromPartition("persist:argon-shared");
  state.loadedExtensions = [];
  for (const dir of state.extensionPaths) {
    if (!fs.existsSync(dir)) continue;
    try {
      const ext = ses.extensions?.loadExtension
        ? await ses.extensions.loadExtension(dir, { allowFileAccess: true })
        : await ses.loadExtension(dir, { allowFileAccess: true });
      state.loadedExtensions.push({ id: ext.id, name: ext.name, version: ext.version, path: dir });
    } catch (e) {}
  }
  broadcastState(true);
}

async function installChromeStoreExtension(input) {
  const extId = parseChromeExtensionId(input);
  if (!extId) {
    toast("Invalid Chrome Web Store URL or Extension ID");
    return { ok: false, msg: "Invalid Chrome Web Store URL or 32-character Extension ID." };
  }
  toast("Downloading extension from Chrome Web Store...");
  try {
    const crxUrl = `https://clients2.google.com/service/update2/crx?response=redirect&prodversion=134.0.0.0&acceptformat=crx2,crx3&x=id%3D${extId}%26uc`;
    const buf = await httpGetBuffer(crxUrl, 25000);
    const dest = path.join(EXT_DIR, extId);
    if (fs.existsSync(dest)) fs.rmSync(dest, { recursive: true, force: true });
    extractCrxOrZip(buf, dest);

    if (!fs.existsSync(path.join(dest, "manifest.json"))) {
      throw new Error("Extracted archive has no manifest.json");
    }

    if (!state.extensionPaths.includes(dest)) state.extensionPaths.push(dest);
    savePersisted();
    await loadAllSavedExtensions();
    const loaded = state.loadedExtensions.find(e => e.path === dest);
    const name = loaded ? loaded.name : extId;
    toast(`Installed ${name}`);
    return { ok: true, msg: `Installed ${name}` };
  } catch (e) {
    toast(`Install failed: ${e.message}`);
    return { ok: false, msg: `Failed to install: ${e.message}` };
  }
}

/* One-Click Browser Importer */
function importChromiumBookmarks(browserId) {
  const local = process.env.LOCALAPPDATA || "";
  const paths = {
    chrome: path.join(local, "Google", "Chrome", "User Data", "Default", "Bookmarks"),
    edge: path.join(local, "Microsoft", "Edge", "User Data", "Default", "Bookmarks"),
    brave: path.join(local, "BraveSoftware", "Brave-Browser", "User Data", "Default", "Bookmarks"),
    arc: path.join(local, "Packages", "TheBrowserCompany.Arc_ttt1ap7aakyb4", "LocalCache", "Local", "Arc", "User Data", "Default", "Bookmarks"),
    vivaldi: path.join(local, "Vivaldi", "User Data", "Default", "Bookmarks")
  };
  const p = paths[browserId];
  if (!p || !fs.existsSync(p)) return { ok: false, count: 0, msg: `No ${browserId} bookmarks found on this PC.` };
  try {
    const raw = JSON.parse(fs.readFileSync(p, "utf8"));
    let added = 0;
    const walk = (node) => {
      if (!node) return;
      if (node.type === "url" && node.url && /^https?:/i.test(node.url)) {
        if (!state.bookmarks.some(b => b.url === node.url)) {
          state.bookmarks.push({ title: node.name || node.url, url: node.url, addedAt: Date.now() });
          added++;
        }
      }
      if (Array.isArray(node.children)) node.children.forEach(walk);
    };
    if (raw.roots) Object.values(raw.roots).forEach(walk);
    savePersisted();
    broadcastState(true);
    return { ok: true, count: added, msg: `Imported ${added} bookmarks from ${browserId}.` };
  } catch (e) { return { ok: false, count: 0, msg: `Failed to read ${browserId} bookmarks.` }; }
}

function createMainWindow() {
  loadPersisted();
  const isGlass = state.settings.glass !== "solid";
  mainWin = new BrowserWindow({
    width: 1340,
    height: 860,
    minWidth: 820,
    minHeight: 540,
    frame: false,
    backgroundColor: isGlass ? "#00000000" : (state.settings.theme === "light" ? "#f3f3f5" : "#0c0c0e"),
    backgroundMaterial: state.settings.glass === "liquid" ? "mica" : (state.settings.glass === "frosted" ? "acrylic" : "none"),
    icon: path.join(__dirname, "../assets/icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload-chrome.js"),
      contextIsolation: true,
      sandbox: true
    }
  });

  attachShortcuts(mainWin.webContents);
  mainWin.loadFile(path.join(__dirname, "chrome.html"));
  mainWin.on("resize", layoutViews);
  mainWin.on("maximize", layoutViews);
  mainWin.on("unmaximize", layoutViews);

  mainWin.webContents.once("did-finish-load", () => {
    applyWindowMaterial();
    createTab("argon://newtab", { spaceId: state.currentSpace, active: true });
    loadAllSavedExtensions();
    state.pinFolders.filter(f => f.feedUrl).forEach(f => refreshLiveFolder(f.id));
  });
}

// Smart Sleeping & Low-RAM Timer
setInterval(() => {
  const now = Date.now();
  const mins = state.settings.lowRamMode ? Math.min(Number(state.settings.sleepMinutes) || 5, 3) : Number(state.settings.sleepMinutes);
  const archHrs = Number(state.settings.autoArchiveHours);
  for (const t of [...state.tabs]) {
    if (archHrs && !t.pinned && !isInternalUrl(t.url) && t.id !== state.activeTabId && (now - t.lastAccessed) > archHrs * 3600000) {
      closeTab(t.id);
      continue;
    }
    if (mins && !t.pinned && !t.sleeping && (now - t.lastAccessed) > mins * 60000) {
      sleepTab(t);
    }
  }
}, 45000);

// IPC Handlers
ipcMain.handle("argon:getState", () => publicState());
ipcMain.handle("argon:getRamUsage", () => getRamUsageMB());
ipcMain.handle("argon:freeRamNow", () => freeRamNow());
ipcMain.handle("argon:createTab", (_, url, opts) => createTab(url, opts));
ipcMain.handle("argon:navigateTab", (_, id, url) => navigateTab(id, url));
ipcMain.handle("argon:activateTab", (_, id) => activateTab(id));
ipcMain.handle("argon:closeTab", (_, id) => closeTab(id));
ipcMain.handle("argon:reopenClosed", () => reopenClosedTab());
ipcMain.handle("argon:pinTab", (_, id, pinned, scope, folderId) => {
  const t = state.tabs.find(x => x.id === id);
  if (t) { t.pinned = !!pinned; if (scope) t.pinScope = scope; t.pinFolderId = folderId || null; broadcastState(true); }
});
ipcMain.handle("argon:muteTab", (_, id) => {
  const t = state.tabs.find(x => x.id === id);
  const v = views.get(id);
  if (t && v) { t.muted = !t.muted; v.webContents.setAudioMuted(t.muted); broadcastState(true); }
});
ipcMain.handle("argon:nav", (_, action, index) => {
  const v = views.get(state.activeTabId);
  if (!v) return;
  const wc = v.webContents;
  if (action === "back") {
    if (wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
    else {
      const t = state.tabs.find(x => x.id === state.activeTabId);
      if (t && t.spawnedFromLink) closeTab(t.id);
    }
  } else if (action === "forward" && wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
  else if (action === "reload") wc.reload();
  else if (action === "goto" && typeof index === "number") wc.navigationHistory.goToIndex(index);
});
ipcMain.handle("argon:getNavHistory", () => {
  const v = views.get(state.activeTabId);
  if (!v) return [];
  const nh = v.webContents.navigationHistory;
  const out = [];
  for (let i = 0; i < nh.length(); i++) {
    const e = nh.getEntryAtIndex(i);
    out.push({ index: i, title: e.title || e.url, url: e.url, active: i === nh.getActiveIndex() });
  }
  return out;
});
ipcMain.handle("argon:toggleMedia", (_, id) => {
  const v = views.get(id);
  if (v) v.webContents.executeJavaScript("document.querySelectorAll('video,audio').forEach(m=>m.paused?m.play():m.pause())").catch(() => {});
});
ipcMain.handle("argon:switchSpace", (_, id) => switchSpace(id));
ipcMain.handle("argon:addSpace", (_, name, color, isolated) => {
  const sp = { id: "s" + Date.now(), name: String(name || "Space").slice(0, 24), color: color || "#e4e4e7", isolated: !!isolated };
  state.spaces.push(sp);
  savePersisted();
  switchSpace(sp.id);
});
ipcMain.handle("argon:deleteSpace", (_, id) => {
  if (state.spaces.length <= 1) return;
  state.spaces = state.spaces.filter(s => s.id !== id);
  if (state.currentSpace === id) state.currentSpace = state.spaces[0].id;
  savePersisted();
  switchSpace(state.currentSpace);
});
ipcMain.handle("argon:toggleSplit", (_, tabId) => toggleSplit(tabId));
ipcMain.handle("argon:setSplitRatio", (_, ratio) => {
  state.splitRatios[state.currentSpace] = Math.max(0.22, Math.min(0.78, Number(ratio) || 0.5));
  savePersisted(); layoutViews();
});

// Glance IPC
ipcMain.handle("argon:openGlance", (_, url) => openGlance(url));
ipcMain.handle("argon:closeGlance", () => closeGlance());
ipcMain.handle("argon:promoteGlance", () => promoteGlance());
ipcMain.handle("argon:glanceNav", (_, action) => {
  if (!glanceView) return;
  const wc = glanceView.webContents;
  if (action === "back" && wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
  else if (action === "forward" && wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
  else if (action === "reload") wc.reload();
});

// Ad Blocker per-site toggle
ipcMain.handle("argon:toggleSiteAdBlock", (_, host) => {
  if (!host) return;
  if (state.adBlockPausedSites.includes(host)) {
    state.adBlockPausedSites = state.adBlockPausedSites.filter(h => h !== host);
    toast(`Ad Blocker enabled on ${host}`);
  } else {
    state.adBlockPausedSites.push(host);
    toast(`Ad Blocker paused on ${host}`);
  }
  savePersisted();
  const v = views.get(state.activeTabId);
  if (v) v.webContents.reload();
  broadcastState(true);
});

// Pin folders, Live folders, Tab groups
ipcMain.handle("argon:addPinFolder", async (_, name, feedUrl) => {
  const f = { id: "pf_" + Date.now(), spaceId: state.currentSpace, name: String(name || "Folder").slice(0, 24), collapsed: false, feedUrl: feedUrl || "", feedItems: [] };
  state.pinFolders.push(f);
  savePersisted(); broadcastState(true);
  if (f.feedUrl) await refreshLiveFolder(f.id);
});
ipcMain.handle("argon:togglePinFolder", (_, id) => {
  const f = state.pinFolders.find(x => x.id === id);
  if (f) { f.collapsed = !f.collapsed; savePersisted(); broadcastState(true); }
});
ipcMain.handle("argon:deletePinFolder", (_, id) => {
  state.pinFolders = state.pinFolders.filter(x => x.id !== id);
  state.tabs.forEach(t => { if (t.pinFolderId === id) t.pinFolderId = null; });
  savePersisted(); broadcastState(true);
});
ipcMain.handle("argon:refreshLiveFolder", (_, id) => refreshLiveFolder(id));
ipcMain.handle("argon:addTabGroup", (_, name, color, tabIds) => {
  const g = { id: "tg_" + Date.now(), spaceId: state.currentSpace, name: String(name || "Group").slice(0, 24), color: color || "#a1a1aa", collapsed: false };
  state.tabGroups.push(g);
  if (Array.isArray(tabIds)) tabIds.forEach(tid => { const t = state.tabs.find(x => x.id === tid); if (t) t.groupId = g.id; });
  savePersisted(); broadcastState(true);
});
ipcMain.handle("argon:toggleTabGroup", (_, id) => {
  const g = state.tabGroups.find(x => x.id === id);
  if (g) { g.collapsed = !g.collapsed; savePersisted(); broadcastState(true); }
});
ipcMain.handle("argon:assignTabGroup", (_, tabId, groupId) => {
  const t = state.tabs.find(x => x.id === tabId);
  if (t) { t.groupId = groupId || null; broadcastState(true); }
});

// Suggestions & Page Tools
ipcMain.handle("argon:suggest", (_, q) => fetchSuggestions(q));
ipcMain.handle("argon:toggleReader", () => runReaderMode());
ipcMain.handle("argon:capturePage", () => captureActivePage());
ipcMain.handle("argon:zoom", (_, delta) => adjustZoom(delta));
ipcMain.handle("argon:translatePage", (_, always) => translateActivePage(always));
ipcMain.handle("argon:toggleDarkenPage", () => toggleDarkenActive());
ipcMain.handle("argon:startHideElement", () => startHideElement());
ipcMain.handle("argon:undoHideElement", () => undoHideElement());
ipcMain.handle("argon:togglePiP", () => togglePiP());
ipcMain.handle("argon:openDevTools", () => openDevTools());
ipcMain.handle("argon:findInPage", (_, text, opts) => { const v = views.get(state.activeTabId); if (v && text) v.webContents.findInPage(text, opts || {}); });
ipcMain.handle("argon:stopFind", () => { const v = views.get(state.activeTabId); if (v) v.webContents.stopFindInPage("clearSelection"); });

// Bookmarks, History, Downloads
ipcMain.handle("argon:toggleBookmark", () => toggleBookmarkForActive());
ipcMain.handle("argon:removeBookmark", (_, url) => { state.bookmarks = state.bookmarks.filter(b => b.url !== url); savePersisted(); broadcastState(true); });
ipcMain.handle("argon:clearHistory", () => { state.history = []; savePersisted(); broadcastState(true); toast("History cleared"); });
ipcMain.handle("argon:openDownload", (_, p) => { if (p) shell.openPath(p); });
ipcMain.handle("argon:showDownload", (_, p) => { if (p) shell.showItemInFolder(p); });

// Chrome Web Store & Extensions
ipcMain.handle("argon:openChromeWebStore", () => createTab("https://chromewebstore.google.com/", { active: true }));
ipcMain.handle("argon:installStoreExtension", (_, input) => installChromeStoreExtension(input));
ipcMain.handle("argon:loadExtension", async () => {
  const res = await dialog.showOpenDialog(mainWin, { properties: ["openDirectory"], title: "Select unpacked Chrome extension folder" });
  if (res.canceled || !res.filePaths.length) return;
  const dir = res.filePaths[0];
  if (!state.extensionPaths.includes(dir)) state.extensionPaths.push(dir);
  savePersisted();
  await loadAllSavedExtensions();
  toast("Loaded extension");
});
ipcMain.handle("argon:removeExtension", async (_, id) => {
  const ext = state.loadedExtensions.find(e => e.id === id);
  if (ext) {
    state.extensionPaths = state.extensionPaths.filter(p => p !== ext.path);
    savePersisted();
    await loadAllSavedExtensions();
    toast(`Removed ${ext.name}`);
  }
});

// Import, Sync, Wall, Keep Awake
ipcMain.handle("argon:importBrowser", (_, browserId) => { const r = importChromiumBookmarks(browserId); toast(r.msg); return r; });
ipcMain.handle("argon:pickSyncFolder", async () => {
  const res = await dialog.showOpenDialog(mainWin, { properties: ["openDirectory"], title: "Choose Sync Folder" });
  if (res.canceled || !res.filePaths.length) return;
  state.settings.syncFolder = res.filePaths[0];
  savePersisted(); broadcastState(true); toast("Sync folder connected");
});
ipcMain.handle("argon:syncNow", () => {
  const f = state.settings.syncFolder;
  if (!f || !fs.existsSync(f)) return toast("No sync folder selected");
  const p = path.join(f, "argon-sync.json");
  if (fs.existsSync(p)) {
    try {
      const inc = JSON.parse(fs.readFileSync(p, "utf8"));
      if (Array.isArray(inc.bookmarks)) inc.bookmarks.forEach(b => { if (!state.bookmarks.some(x => x.url === b.url)) state.bookmarks.push(b); });
      if (Array.isArray(inc.pinFolders)) inc.pinFolders.forEach(pf => { if (!state.pinFolders.some(x => x.id === pf.id)) state.pinFolders.push(pf); });
    } catch (e) {}
  }
  savePersisted(); broadcastState(true); toast("Synced with folder");
});
ipcMain.handle("argon:pickWallImage", async () => {
  const res = await dialog.showOpenDialog(mainWin, { properties: ["openFile"], filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp"] }] });
  if (res.canceled || !res.filePaths.length) return;
  try {
    const buf = fs.readFileSync(res.filePaths[0]);
    const ext = path.extname(res.filePaths[0]).slice(1).toLowerCase() || "png";
    state.settings.newTabWallImage = `data:image/${ext === "jpg" ? "jpeg" : ext};base64,${buf.toString("base64")}`;
    state.settings.newTabWall = "image";
    savePersisted(); broadcastState(true);
  } catch (e) {}
});
ipcMain.handle("argon:toggleKeepAwake", (_, host) => {
  if (!host) return;
  if (state.keepAwakeDomains.includes(host)) state.keepAwakeDomains = state.keepAwakeDomains.filter(d => d !== host);
  else state.keepAwakeDomains.push(host);
  savePersisted(); broadcastState(true);
});

// Settings & Presets
ipcMain.handle("argon:saveSetting", (_, k, v) => {
  state.settings[k] = v;
  savePersisted();
  if (k === "glass" || k === "theme") applyWindowMaterial();
  if (k === "glanceTrigger") { for (const view of views.values()) view.webContents.send("argon:glanceTrigger", v); }
  if (k === "darkenLightPages") { for (const view of views.values()) view.webContents.send("argon:applyDarken", !!v); }
  if (k === "cosmeticAdBlock") { for (const view of views.values()) view.webContents.send("argon:applyCosmeticAds", !!v); }
  layoutViews();
  broadcastState(true);
});
ipcMain.handle("argon:applyPreset", (_, preset) => {
  if (preset === "arc") Object.assign(state.settings, { layout: "sidebar", sidebarSide: "left", roundedCard: true, glass: "liquid", theme: "dark", roomy: false });
  else if (preset === "top") Object.assign(state.settings, { layout: "top", roundedCard: false, glass: "frosted" });
  else if (preset === "minimal") Object.assign(state.settings, { layout: "sidebar", roundedCard: true, glass: "solid", theme: "dark", bookmarksMode: "off" });
  savePersisted(); applyWindowMaterial(); layoutViews(); broadcastState(true);
});
ipcMain.handle("argon:setSidebarWidth", (_, w) => {
  state.settings.sidebarWidth = Math.max(180, Math.min(420, Number(w) || 244));
  layoutViews();
});
ipcMain.handle("argon:setOverlayOpen", (_, open) => { overlayOpen = !!open; layoutViews(); });
ipcMain.handle("argon:winControl", (_, cmd) => {
  if (!mainWin) return;
  if (cmd === "min") mainWin.minimize();
  else if (cmd === "max") mainWin.isMaximized() ? mainWin.unmaximize() : mainWin.maximize();
  else if (cmd === "close") mainWin.close();
});

ipcMain.handle("argon:getPageConfig", (_, host) => ({
  glanceTrigger: state.settings.glanceTrigger,
  hiddenSelectors: state.hiddenSelectors[host] || [],
  darken: !!state.settings.darkenLightPages || !!state.darkenSites[host],
  cosmeticAdBlock: !!state.settings.adBlock && !!state.settings.cosmeticAdBlock && !state.adBlockPausedSites.includes(host)
}));
ipcMain.on("argon:glance", (_, url) => openGlance(url));
ipcMain.on("argon:swipeBack", () => {
  const v = views.get(state.activeTabId);
  if (!v) return;
  if (v.webContents.navigationHistory.canGoBack()) v.webContents.navigationHistory.goBack();
  else {
    const t = state.tabs.find(x => x.id === state.activeTabId);
    if (t && t.spawnedFromLink) closeTab(t.id);
  }
});
ipcMain.on("argon:hideSelector", (event, { host, selector }) => {
  if (!host || !selector) return;
  if (!state.hiddenSelectors[host]) state.hiddenSelectors[host] = [];
  if (!state.hiddenSelectors[host].includes(selector)) state.hiddenSelectors[host].push(selector);
  savePersisted();
  event.sender.send("argon:applyHidden", state.hiddenSelectors[host]);
  toast(`Hidden element on ${host}`);
});
ipcMain.on("argon:progress", (event, pct) => {
  for (const [id, v] of views.entries()) {
    if (v.webContents === event.sender) {
      const t = state.tabs.find(x => x.id === id);
      if (t) {
        t.progress = pct;
        if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send("argon:progress", { id, pct });
      }
      break;
    }
  }
});

app.whenReady().then(createMainWindow);
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
