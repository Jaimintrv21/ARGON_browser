const { app, BrowserWindow, WebContentsView, ipcMain, session, dialog, shell } = require("electron");
const path = require("path");
const fs = require("fs");
const https = require("https");
const http = require("http");
const zlib = require("zlib");

const USER_DATA = app.getPath("userData");
const LEGACY_DATA_FILE = path.join(USER_DATA, "argon-state.json");
const LEGACY_EXT_DIR = path.join(USER_DATA, "extensions");
const PROFILES_DIR = path.join(USER_DATA, "profiles");
const PROFILES_FILE = path.join(USER_DATA, "profiles.json");

// --- Ultra-Low-RAM Chromium Engine Flags ---
app.commandLine.appendSwitch("js-flags", "--max-old-space-size=192");
app.commandLine.appendSwitch("process-per-site");
app.commandLine.appendSwitch("renderer-process-limit", "4");
app.commandLine.appendSwitch("disk-cache-size", String(64 * 1024 * 1024));
app.commandLine.appendSwitch("enable-features", "BackForwardCache,LazyImageLoading,LazyFrameLoading");
app.commandLine.appendSwitch("force-webrtc-ip-handling-policy", "disable_non_proxied_udp");

try {
  const preFile = fs.existsSync(path.join(PROFILES_DIR, "default", "argon-state.json"))
    ? path.join(PROFILES_DIR, "default", "argon-state.json")
    : LEGACY_DATA_FILE;
  if (fs.existsSync(preFile)) {
    const pre = JSON.parse(fs.readFileSync(preFile, "utf8"));
    if (pre?.settings?.codingAgents) app.commandLine.appendSwitch("remote-debugging-port", "9222");
  }
} catch (e) {}

const DEFAULT_SPACES = [
  { id: "personal", name: "Personal", emoji: "🏠", color: "#ffffff", isolated: false },
  { id: "work", name: "Work", emoji: "💼", color: "#a1a1aa", isolated: true },
  { id: "research", name: "Research", emoji: "🔬", color: "#52525b", isolated: false }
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
  glass: "liquid",          // "liquid" | "translucent" | "frosted" | "solid"
  uboAutoInstalled: false,
  accentShade: "pure",      // "pure" | "graphite" | "silver" | "warm"
  cornerRadius: 12,
  cardPadding: 8,
  fontFamily: "system",
  uiDensity: "default",
  customScrollbar: true,
  layout: "sidebar",        // "sidebar" | "icons" | "top"
  sidebarSide: "left",
  sidebarWidth: 244,
  sidebarAutoHide: false,
  roundedCard: true,
  tabDisplay: "both",
  roomy: false,
  readProgress: true,
  pressGive: true,
  tabNumbers: false,
  dimSleep: true,
  lowRamMode: true,
  killPageAnimations: true,
  lazyLoadMedia: true,
  sleepMinutes: 5,
  autoCloseEnabled: false,
  autoCloseMinutes: 0,
  autoCloseExcludedSpaces: [],
  autoArchiveHours: 0,
  glanceTrigger: "shift",
  mediaBar: true,
  bookmarksMode: "off",     // "off" | "bar" | "sidebar"
  reduceMotion: false,
  searchEngine: "duckduckgo",
  customSearchUrl: "",
  searchSuggestions: true,
  newTabWall: "minimal",    // "minimal" | "gradient" | "dots" | "solid" | "image"
  newTabWallColor: "#161618",
  newTabWallImage: "",
  searchBarColor: "",
  autoThemeFromWall: true,
  darkenLightPages: false,
  translateLang: "en",
  adBlock: true,
  cosmeticAdBlock: true,
  privacyStrip: true,
  blockNotifications: true,
  httpsFirst: true,
  syncFolder: "",
  syncCustomCss: false,
  lastSyncAt: 0,
  codingAgents: false,
  commandAliases: {}
};

const STRIP_PARAMS = new Set([
  "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "utm_id",
  "fbclid", "gclid", "dclid", "gbraid", "wbraid", "msclkid", "yclid",
  "mc_cid", "mc_eid", "igshid", "si", "ref_src", "_hsenc", "_hsmi", "spm", "vero_id"
]);

const AD_TRACKER_HOSTS = new Set([
  "doubleclick.net", "googlesyndication.com", "googleadservices.com", "adservice.google.com",
  "google-analytics.com", "googletagmanager.com", "googletagservices.com", "fundingchoicesmessages.google.com",
  "connect.facebook.net", "pixel.facebook.com", "an.facebook.com",
  "ads-twitter.com", "analytics.twitter.com", "bat.bing.com", "c.bing.com", "r.bing.com", "c.msn.com",
  "ads.linkedin.com", "px.ads.linkedin.com", "analytics.tiktok.com", "ads.tiktok.com",
  "tr.snapchat.com", "sc-static.net", "ads.pinterest.com", "ct.pinterest.com",
  "alb.reddit.com", "events.redditmedia.com", "pixel.redditmedia.com", "events.reddit.com",
  "amazon-adsystem.com", "amazon-adsystem.eu", "fls-na.amazon.com",
  "taboola.com", "outbrain.com", "criteo.com", "criteo.net", "pubmatic.com",
  "rubiconproject.com", "adnxs.com", "openx.net", "casalemedia.com", "indexww.com",
  "adsrvr.org", "rlcdn.com", "demdex.net", "krxd.net", "bluekai.com", "exelator.com",
  "tapad.com", "liveramp.com", "scorecardresearch.com", "quantserve.com", "chartbeat.com",
  "chartbeat.net", "hotjar.com", "clarity.ms", "fullstory.com", "mixpanel.com", "mxpnl.com",
  "segment.io", "segment.com", "amplitude.com", "heapanalytics.com", "kissmetrics.com",
  "omtrdc.net", "2o7.net", "newrelic.com", "nr-data.net", "bugsnag.com", "sentry.io",
  "sentry-cdn.com", "logrocket.com", "mediavine.com", "adthrive.com", "ezoic.net",
  "mgid.com", "revcontent.com", "propellerads.com", "popads.net", "popcash.net",
  "adsterra.com", "exoclick.com", "juicyads.com", "trafficjunky.net", "bidvertiser.com",
  "infolinks.com", "sharethrough.com", "triplelift.com", "33across.com", "smartadserver.com",
  "teads.tv", "spotxchange.com", "moatads.com", "doubleverify.com", "iasds01.com",
  "adsafeprotected.com", "zedo.com", "yieldmo.com", "gumgum.com", "sovrn.com", "lijit.com",
  "contextweb.com", "adform.net", "adroll.com", "branch.io", "app.link", "adjust.com",
  "appsflyer.com", "kochava.com", "onesignal.com", "pushengage.com", "intercom.io",
  "coinhive.com", "coin-hive.com", "cryptoloot.pro", "authedmine.com",
  "imrworldwide.com", "serving-sys.com", "flashtalking.com", "innovid.com",
  "adcolony.com", "vungle.com", "applovin.com", "unityads.unity3d.com", "chartboost.com",
  "mopub.com", "inmobi.com", "tapjoy.com", "smaato.net", "bidswitch.net", "ipredictive.com",
  "turn.com", "mathtag.com", "eyeota.net", "ads.yahoo.com", "gemini.yahoo.com",
  "advertising.com", "adtechus.com", "aolcloud.net", "ads.spotify.com",
  "adeventtracker.spotify.com", "ads.twitch.tv", "spade.twitch.tv", "countess.twitch.tv",
  "adtrafficquality.google", "ep1.adtrafficquality.google", "ep2.adtrafficquality.google",
  "jnn-pa.googleapis.com", "imasdk.googleapis.com"
]);

const AD_SUBDOMAIN_PREFIXES = [
  "ads.", "ad.", "adserver.", "adservice.", "adtrack.", "analytics.", "telemetry.",
  "metrics.", "pixel.", "tracker.", "tracking.", "beacon.", "pagead.", "pagead2.",
  "securepubads.", "pubads.", "partnerads.", "doubleclick.", "stats."
];

const AD_URL_PATTERNS = [
  /\/pagead\/(js|ads|lvz|aclk|interaction)/i,
  /\/adserver\//i,
  /\/ads\/(banner|pixel|track|loader|prebid|vast|vpaid)/i,
  /\/(tracker|telemetry|beacon|collect|pixel|fbevents|gtm|gtag|analytics|prebid)\.(js|php|gif)/i,
  /googleads\.g\.doubleclick\.net/i,
  /youtube\.com\/(api\/stats\/ads|pagead\/|ptracking|get_midroll_info|youtubei\/v1\/player\/ad_break)/i,
  /googlevideo\.com\/videoplayback\?.*(&|\?)ctier=L/i,
  /\/gpt\.js(\?|$)/i,
  /\/adsbygoogle\.js/i
];

const PAGE_SCROLLBAR_CSS = `
  html, body { scrollbar-width: thin !important; scrollbar-color: rgba(128,128,136,0.42) transparent !important; }
  ::-webkit-scrollbar { width: 7px !important; height: 7px !important; }
  ::-webkit-scrollbar-track { background: transparent !important; }
  ::-webkit-scrollbar-thumb { background: rgba(128,128,136,0.42) !important; border-radius: 999px !important; }
  ::-webkit-scrollbar-thumb:hover { background: rgba(128,128,136,0.72) !important; }
`;

/* ==========================================================================
   ISSUE 5: BROWSER PROFILES REGISTRY & ISOLATION
   ========================================================================== */
let profileRegistry = {
  profiles: [{ id: "default", name: "Personal", icon: "👤", color: "#ffffff", createdAt: Date.now() }],
  activeProfileId: "default",
  askOnStartup: false
};

function sanitizeProfileId(id) {
  return String(id || "default").replace(/[^a-z0-9_-]/gi, "").slice(0, 32) || "default";
}

function profileDir(profileId) {
  return path.join(PROFILES_DIR, sanitizeProfileId(profileId));
}

function profileDataFile(profileId) {
  return path.join(profileDir(profileId), "argon-state.json");
}

function profileExtDir(profileId) {
  return path.join(profileDir(profileId), "extensions");
}

function loadProfileRegistry() {
  fs.mkdirSync(PROFILES_DIR, { recursive: true });
  try {
    if (fs.existsSync(PROFILES_FILE)) {
      const raw = JSON.parse(fs.readFileSync(PROFILES_FILE, "utf8"));
      if (Array.isArray(raw.profiles) && raw.profiles.length) profileRegistry.profiles = raw.profiles;
      if (raw.activeProfileId && profileRegistry.profiles.some(p => p.id === raw.activeProfileId)) {
        profileRegistry.activeProfileId = raw.activeProfileId;
      } else {
        profileRegistry.activeProfileId = profileRegistry.profiles[0].id;
      }
      profileRegistry.askOnStartup = !!raw.askOnStartup;
    }
  } catch (e) {}

  // Migrate legacy single-profile userData/argon-state.json into profiles/default/ cleanly
  const defDir = profileDir("default");
  fs.mkdirSync(defDir, { recursive: true });
  const defData = profileDataFile("default");
  if (!fs.existsSync(defData) && fs.existsSync(LEGACY_DATA_FILE)) {
    try { fs.copyFileSync(LEGACY_DATA_FILE, defData); } catch (e) {}
  }
  const defExt = profileExtDir("default");
  if (!fs.existsSync(defExt) && fs.existsSync(LEGACY_EXT_DIR)) {
    try { fs.cpSync(LEGACY_EXT_DIR, defExt, { recursive: true }); } catch (e) {}
  }
  saveProfileRegistry();
}

function saveProfileRegistry() {
  try {
    fs.mkdirSync(PROFILES_DIR, { recursive: true });
    fs.writeFileSync(PROFILES_FILE, JSON.stringify(profileRegistry, null, 2));
  } catch (e) {}
}

function makeFreshState() {
  return {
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
    customCss: {},
    adBlockPausedSites: [],
    customBlockedDomains: [],
    totalBlocked: 0,
    siteShortcuts: structuredClone(DEFAULT_SHORTCUTS),
    extensionPaths: [],
    loadedExtensions: [],
    pdfTab: null
  };
}

// Active Window / Profile Context pointers (swapped per-window via withContext)
let activeCtx = null;
const windowContexts = new Map(); // BrowserWindow.id -> ProfileContext

let currentProfileId = "default";
let DATA_FILE = profileDataFile("default");
let EXT_DIR = profileExtDir("default");
let mainWin = null;
let glanceView = null;
let glanceUrl = "";
let glanceTitle = "";
let overlayOpen = false;
let hoverExpanded = false;
let isFullscreen = false;
let lastWebTabId = null;
let nextTabId = 1;
let broadcastTimer = null;
let syncWatcher = null;
let syncWriteLock = 0;
let chromeEditing = false;

let state = makeFreshState();
let views = new Map();
let attachedSet = new Set();
const configuredSessions = new WeakSet();
let downloadItems = new Map();
let privatePartition = null;
let privateGeneration = 0;
let insertedScrollbarKeys = new Map(); // tabId -> cssKey
let insertedCustomCssKeys = new Map(); // tabId -> string[]
let previewCustomCssKeys = new Map();  // tabId -> string

function createProfileContext(profileId) {
  const pid = sanitizeProfileId(profileId);
  fs.mkdirSync(profileDir(pid), { recursive: true });
  return {
    profileId: pid,
    dataFile: profileDataFile(pid),
    extDir: profileExtDir(pid),
    mainWin: null,
    glanceView: null,
    glanceUrl: "",
    glanceTitle: "",
    overlayOpen: false,
    hoverExpanded: false,
    isFullscreen: false,
    lastWebTabId: null,
    nextTabId: 1,
    broadcastTimer: null,
    syncWatcher: null,
    syncWriteLock: 0,
    chromeEditing: false,
    state: makeFreshState(),
    views: new Map(),
    attachedSet: new Set(),
    downloadItems: new Map(),
    privatePartition: null,
    privateGeneration: 0,
    insertedScrollbarKeys: new Map(),
    insertedCustomCssKeys: new Map(),
    previewCustomCssKeys: new Map()
  };
}

function bindContext(ctx) {
  activeCtx = ctx;
  currentProfileId = ctx.profileId;
  DATA_FILE = ctx.dataFile;
  EXT_DIR = ctx.extDir;
  mainWin = ctx.mainWin;
  glanceView = ctx.glanceView;
  glanceUrl = ctx.glanceUrl;
  glanceTitle = ctx.glanceTitle;
  overlayOpen = ctx.overlayOpen;
  hoverExpanded = ctx.hoverExpanded;
  isFullscreen = ctx.isFullscreen;
  lastWebTabId = ctx.lastWebTabId;
  nextTabId = ctx.nextTabId;
  broadcastTimer = ctx.broadcastTimer;
  syncWatcher = ctx.syncWatcher;
  syncWriteLock = ctx.syncWriteLock;
  chromeEditing = ctx.chromeEditing;
  state = ctx.state;
  views = ctx.views;
  attachedSet = ctx.attachedSet;
  downloadItems = ctx.downloadItems;
  privatePartition = ctx.privatePartition;
  privateGeneration = ctx.privateGeneration;
  insertedScrollbarKeys = ctx.insertedScrollbarKeys;
  insertedCustomCssKeys = ctx.insertedCustomCssKeys;
  previewCustomCssKeys = ctx.previewCustomCssKeys;
}

function flushContext(ctx) {
  if (!ctx) return;
  ctx.mainWin = mainWin;
  ctx.glanceView = glanceView;
  ctx.glanceUrl = glanceUrl;
  ctx.glanceTitle = glanceTitle;
  ctx.overlayOpen = overlayOpen;
  ctx.hoverExpanded = hoverExpanded;
  ctx.isFullscreen = isFullscreen;
  ctx.lastWebTabId = lastWebTabId;
  ctx.nextTabId = nextTabId;
  ctx.broadcastTimer = broadcastTimer;
  ctx.syncWatcher = syncWatcher;
  ctx.syncWriteLock = syncWriteLock;
  ctx.chromeEditing = chromeEditing;
  ctx.state = state;
  ctx.privatePartition = privatePartition;
  ctx.privateGeneration = privateGeneration;
}

function withContext(ctx, fn) {
  if (!ctx) return fn();
  const prev = activeCtx;
  if (prev) flushContext(prev);
  bindContext(ctx);
  try {
    const res = fn();
    if (res && typeof res.then === "function") {
      return res.finally(() => {
        flushContext(ctx);
        if (prev && prev !== ctx) bindContext(prev);
      });
    }
    flushContext(ctx);
    if (prev && prev !== ctx) bindContext(prev);
    return res;
  } catch (err) {
    flushContext(ctx);
    if (prev && prev !== ctx) bindContext(prev);
    throw err;
  }
}

function contextForEvent(event) {
  try {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (win && windowContexts.has(win.id)) return windowContexts.get(win.id);
  } catch (e) {}
  return activeCtx || [...windowContexts.values()][0] || null;
}

function contextForWebContents(wc) {
  for (const ctx of windowContexts.values()) {
    if (ctx.mainWin && !ctx.mainWin.isDestroyed() && ctx.mainWin.webContents === wc) return ctx;
    if (ctx.glanceView && ctx.glanceView.webContents === wc) return ctx;
    for (const v of ctx.views.values()) {
      if (v.webContents === wc) return ctx;
    }
  }
  return activeCtx || [...windowContexts.values()][0] || null;
}

function loadPersisted() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
      if (Array.isArray(raw.spaces) && raw.spaces.length) state.spaces = raw.spaces;
      if (raw.currentSpace && state.spaces.some(s => s.id === raw.currentSpace)) state.currentSpace = raw.currentSpace;
      if (raw.settings) {
        state.settings = { ...DEFAULT_SETTINGS, ...raw.settings };
        // Backward-compatible migration from legacy autoArchiveHours to autoCloseMinutes (Issue 4)
        if (Number(raw.settings.autoArchiveHours) > 0 && !Number(raw.settings.autoCloseMinutes)) {
          state.settings.autoCloseMinutes = Number(raw.settings.autoArchiveHours) * 60;
          state.settings.autoCloseEnabled = true;
        }
      }
      if (raw.splitRatios) state.splitRatios = raw.splitRatios;
      if (Array.isArray(raw.pinFolders)) state.pinFolders = raw.pinFolders;
      if (Array.isArray(raw.tabGroups)) state.tabGroups = raw.tabGroups;
      if (Array.isArray(raw.bookmarks)) state.bookmarks = raw.bookmarks;
      if (Array.isArray(raw.downloads)) state.downloads = raw.downloads.filter(d => !d.private && d.state !== "progressing" && d.state !== "paused").slice(0,100);
      if (Array.isArray(raw.history)) state.history = raw.history.slice(0, 600);
      if (Array.isArray(raw.closedStack)) state.closedStack = raw.closedStack.slice(-30);
      if (raw.zoomFactors) state.zoomFactors = raw.zoomFactors;
      if (raw.hiddenSelectors) state.hiddenSelectors = raw.hiddenSelectors;
      if (raw.darkenSites) state.darkenSites = raw.darkenSites;
      if (raw.alwaysTranslate) state.alwaysTranslate = raw.alwaysTranslate;
      if (Array.isArray(raw.keepAwakeDomains)) state.keepAwakeDomains = raw.keepAwakeDomains;
      if (raw.customCss && typeof raw.customCss === "object") state.customCss = raw.customCss;
      if (Array.isArray(raw.adBlockPausedSites)) state.adBlockPausedSites = raw.adBlockPausedSites;
      if (Array.isArray(raw.customBlockedDomains)) state.customBlockedDomains = raw.customBlockedDomains;
      if (typeof raw.totalBlocked === "number") state.totalBlocked = raw.totalBlocked;
      if (Array.isArray(raw.siteShortcuts)) state.siteShortcuts = raw.siteShortcuts;
      if (Array.isArray(raw.extensionPaths)) state.extensionPaths = raw.extensionPaths;
    }
  } catch (e) {}
}

function buildPersistPayload() {
  return {
    spaces: state.spaces,
    currentSpace: state.currentSpace,
    settings: state.settings,
    splitRatios: state.splitRatios,
    pinFolders: state.pinFolders,
    tabGroups: state.tabGroups,
    bookmarks: state.bookmarks,
    history: state.history.slice(0, 600),
    closedStack: state.closedStack.slice(-30),
    downloads: state.downloads.filter(d => !d.private && !downloadItems.has(d.id)).slice(0,100),
    zoomFactors: state.zoomFactors,
    hiddenSelectors: state.hiddenSelectors,
    darkenSites: state.darkenSites,
    alwaysTranslate: state.alwaysTranslate,
    keepAwakeDomains: state.keepAwakeDomains,
    customCss: state.customCss,
    adBlockPausedSites: state.adBlockPausedSites,
    customBlockedDomains: state.customBlockedDomains,
    totalBlocked: state.totalBlocked,
    siteShortcuts: state.siteShortcuts,
    extensionPaths: state.extensionPaths
  };
}

function syncFileNameForProfile(pid) {
  return pid === "default" ? "argon-sync.json" : `argon-sync-${pid}.json`;
}

function savePersisted(skipSyncWrite = false) {
  try {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    const payload = buildPersistPayload();
    fs.writeFileSync(DATA_FILE, JSON.stringify(payload, null, 2));
  } catch (e) { return false; }
  try {
    const payload = buildPersistPayload();
    if (!skipSyncWrite && state.settings.syncFolder && fs.existsSync(state.settings.syncFolder)) {
      syncWriteLock = Date.now() + 1500;
      const syncPayload = {
        ...payload,
        history: undefined,
        downloads: undefined,
        customCss: state.settings.syncCustomCss ? payload.customCss : undefined,
        updatedAt: Date.now()
      };
      fs.writeFileSync(path.join(state.settings.syncFolder, syncFileNameForProfile(currentProfileId)), JSON.stringify(syncPayload, null, 2));
      state.settings.lastSyncAt = syncPayload.updatedAt;
    }
  } catch (e) {}
  return true;
}

function mergeFromSyncFolder(silent = false) {
  const f = state.settings.syncFolder;
  if (!f || !fs.existsSync(f)) return false;
  const p = path.join(f, syncFileNameForProfile(currentProfileId));
  if (!fs.existsSync(p)) {
    savePersisted(false);
    return true;
  }
  try {
    const inc = JSON.parse(fs.readFileSync(p, "utf8"));
    if (Array.isArray(inc.bookmarks)) {
      inc.bookmarks.forEach(b => { if (b?.url && !state.bookmarks.some(x => x.url === b.url)) state.bookmarks.push(b); });
    }
    if (Array.isArray(inc.spaces)) {
      inc.spaces.forEach(sp => { if (sp?.id && !state.spaces.some(x => x.id === sp.id)) state.spaces.push(sp); });
    }
    if (Array.isArray(inc.pinFolders)) {
      inc.pinFolders.forEach(pf => { if (pf?.id && !state.pinFolders.some(x => x.id === pf.id)) state.pinFolders.push(pf); });
    }
    if (Array.isArray(inc.tabGroups)) {
      inc.tabGroups.forEach(tg => { if (tg?.id && !state.tabGroups.some(x => x.id === tg.id)) state.tabGroups.push(tg); });
    }
    if (Array.isArray(inc.keepAwakeDomains)) {
      inc.keepAwakeDomains.forEach(d => { if (!state.keepAwakeDomains.includes(d)) state.keepAwakeDomains.push(d); });
    }
    if (Array.isArray(inc.customBlockedDomains)) {
      inc.customBlockedDomains.forEach(d => { if (!state.customBlockedDomains.includes(d)) state.customBlockedDomains.push(d); });
    }
    state.settings.lastSyncAt = Date.now();
    savePersisted(false);
    broadcastState(true);
    if (!silent) toast("Synced with folder");
    return true;
  } catch (e) { return false; }
}

function startSyncWatcher() {
  if (syncWatcher) { try { syncWatcher.close(); } catch (e) {} syncWatcher = null; }
  const f = state.settings.syncFolder;
  if (!f || !fs.existsSync(f)) return;
  const targetName = syncFileNameForProfile(currentProfileId);
  const ctx = activeCtx;
  try {
    syncWatcher = fs.watch(f, (ev, filename) => {
      if (filename === targetName && Date.now() > (ctx ? ctx.syncWriteLock : syncWriteLock)) {
        setTimeout(() => withContext(ctx, () => mergeFromSyncFolder(true)), 300);
      }
    });
  } catch (e) {}
}

function toast(msg) {
  if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send("argon:toast", msg);
}

// Apple-style Liquid Glass (Acrylic full-background glass) vs Clean Translucent (Mica) vs Frosted vs Solid
function applyWindowMaterial() {
  if (!mainWin || mainWin.isDestroyed()) return;
  try {
    const g = state.settings.glass;
    if (g === "solid") {
      if (typeof mainWin.setBackgroundMaterial === "function") mainWin.setBackgroundMaterial("none");
      mainWin.setBackgroundColor(state.settings.theme === "light" ? "#f2f2f4" : "#0c0c0e");
    } else {
      mainWin.setBackgroundColor("#00000000");
      if (typeof mainWin.setBackgroundMaterial === "function") {
        // Liquid Glass & Translucent use Windows Acrylic for live desktop wallpaper visibility; Frosted uses Mica
        mainWin.setBackgroundMaterial(g === "frosted" ? "mica" : "acrylic");
      }
    }
  } catch (e) {}
}

function httpGetBuffer(url, timeoutMs = 15000, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 6) return reject(new Error("Too many redirects"));
    try {
      const mod = url.startsWith("https:") ? https : http;
      const req = mod.get(url, {
        headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36" },
        timeout: timeoutMs
      }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          return httpGetBuffer(new URL(res.headers.location, url).toString(), timeoutMs, redirects + 1).then(resolve, reject);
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
  try { return (await httpGetBuffer(url, timeoutMs)).toString("utf8"); }
  catch (e) { return ""; }
}

function extractCrxOrZip(buf, destDir) {
  const zipStart = buf.indexOf(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  if (zipStart === -1) throw new Error("Invalid CRX/ZIP archive");
  const z = buf.subarray(zipStart);
  let eocd = -1;
  for (let i = z.length - 22; i >= Math.max(0, z.length - 65558); i--) {
    if (z[i] === 0x50 && z[i + 1] === 0x4b && z[i + 2] === 0x05 && z[i + 3] === 0x06) { eocd = i; break; }
  }
  if (eocd === -1) throw new Error("Corrupt ZIP");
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
    const safeName = name.replace(/\\/g, "/").replace(/^\/+/, "");
    if (!safeName || safeName.includes("..")) continue;
    const targetPath = path.join(destDir, safeName);
    if (safeName.endsWith("/")) { fs.mkdirSync(targetPath, { recursive: true }); continue; }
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

/* Pure-Node PDF Text Extractor for SAN AI Font Reader/Converter */
function extractPdfText(buf) {
  const raw = buf.toString("latin1");
  const pages = [];
  const streamRe = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let m;
  const decodePdfTextChunk = (chunk) => {
    const out = [];
    const tjRe = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj|\[([\s\S]*?)\]\s*TJ/g;
    let tm;
    while ((tm = tjRe.exec(chunk))) {
      if (tm[1] != null) {
        out.push(tm[1].replace(/\\([()\\])/g, "$1").replace(/\\n/g, "\n"));
      } else if (tm[2] != null) {
        const inner = [];
        const pRe = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
        let pm;
        while ((pm = pRe.exec(tm[2]))) inner.push(pm[1].replace(/\\([()\\])/g, "$1"));
        if (inner.length) out.push(inner.join(""));
      }
    }
    return out.join(" ").replace(/\s{2,}/g, " ").trim();
  };

  while ((m = streamRe.exec(raw))) {
    const sBuf = Buffer.from(m[1], "latin1");
    let text = "";
    try {
      const inflated = zlib.inflateSync(sBuf).toString("latin1");
      text = decodePdfTextChunk(inflated);
    } catch (e) {
      text = decodePdfTextChunk(m[1]);
    }
    if (text && text.length > 6) pages.push(text);
  }
  return pages.length ? pages : ["This PDF uses scanned images or custom font encoding. Use the Native PDF view above to read or print it."];
}

function isAdOrTracker(urlStr) {
  try {
    const u = new URL(urlStr);
    const h = u.hostname.toLowerCase();
    const parts = h.split(".");
    for (let i = 0; i < parts.length - 1; i++) {
      const cand = parts.slice(i).join(".");
      if (AD_TRACKER_HOSTS.has(cand)) return true;
      if (state.customBlockedDomains.includes(cand)) return true;
    }
    for (const pref of AD_SUBDOMAIN_PREFIXES) {
      if (h.startsWith(pref)) return true;
    }
    for (const re of AD_URL_PATTERNS) {
      if (re.test(urlStr)) return true;
    }
  } catch (e) {}
  return false;
}

function findTabAndContextByWcId(wcId) {
  for (const ctx of windowContexts.values()) {
    for (const [id, v] of ctx.views.entries()) {
      if (v.webContents && v.webContents.id === wcId) {
        return { ctx, tab: ctx.state.tabs.find(t => t.id === id) || null };
      }
    }
  }
  if (activeCtx) {
    for (const [id, v] of views.entries()) {
      if (v.webContents && v.webContents.id === wcId) {
        return { ctx: activeCtx, tab: state.tabs.find(t => t.id === id) || null };
      }
    }
  }
  return { ctx: null, tab: null };
}

function configureSession(ses, isPrivate = false) {
  if (configuredSessions.has(ses)) return;
  configuredSessions.add(ses);

  ses.setPermissionRequestHandler((wc, perm, cb) => {
    const ctx = contextForWebContents(wc);
    const blockNotif = ctx ? ctx.state.settings.blockNotifications : state.settings.blockNotifications;
    if (perm === "notifications" && blockNotif) return cb(false);
    cb(true);
  });

  ses.webRequest.onBeforeSendHeaders({ urls: ["http://*/*", "https://*/*"] }, (details, cb) => {
    details.requestHeaders["Sec-GPC"] = "1";
    details.requestHeaders["DNT"] = "1";
    cb({ requestHeaders: details.requestHeaders });
  });

  ses.webRequest.onBeforeRequest({ urls: ["http://*/*", "https://*/*"] }, (details, cb) => {
    const found = details.webContentsId ? findTabAndContextByWcId(details.webContentsId) : { ctx: activeCtx, tab: null };
    const st = found.ctx ? found.ctx.state : state;
    const tab = found.tab;

    if (st.settings.adBlock && details.resourceType !== "mainFrame") {
      let paused = false;
      if (tab && tab.url) {
        try { paused = st.adBlockPausedSites.includes(new URL(tab.url).hostname); } catch (e) {}
      }
      if (!paused && isAdOrTracker(details.url)) {
        st.totalBlocked++;
        if (tab) {
          tab.blockedCount = (tab.blockedCount || 0) + 1;
          if (found.ctx) withContext(found.ctx, () => broadcastState());
          else broadcastState();
        }
        return cb({ cancel: true });
      }
    }

    if (details.resourceType !== "mainFrame") return cb({});
    try {
      const u = new URL(details.url);
      let changed = false;
      if (st.settings.httpsFirst && u.protocol === "http:" && u.hostname !== "localhost" && u.hostname !== "127.0.0.1") {
        u.protocol = "https:"; changed = true;
      }
      if (st.settings.privacyStrip) {
        for (const p of [...u.searchParams.keys()]) {
          if (STRIP_PARAMS.has(p.toLowerCase())) { u.searchParams.delete(p); changed = true; }
        }
      }
      if (changed) return cb({ redirectURL: u.toString() });
    } catch (e) {}
    cb({});
  });

  ses.on("will-download", (_, item, wc) => {
    const ctx = wc ? contextForWebContents(wc) : activeCtx;
    withContext(ctx, () => {
      let ownerTabId = null;
      if (wc) {
        for (const [id, v] of views.entries()) {
          if (v.webContents === wc) { ownerTabId = id; break; }
        }
      }
      const dl = {
        id: "dl_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
        filename: item.getFilename(),
        private: isPrivate,
        tabId: ownerTabId,
        startedAt: Date.now(),
        speed: 0,
        url: item.getURL(),
        savePath: "",
        state: "progressing",
        received: 0,
        total: item.getTotalBytes()
      };
      state.downloads.unshift(dl);
      downloadItems.set(dl.id, item);
      broadcastState(true);
      item.on("updated", (_, status) => {
        withContext(ctx, () => {
          dl.received = item.getReceivedBytes(); dl.total = item.getTotalBytes(); dl.savePath = item.getSavePath();
          dl.state = item.isPaused() ? "paused" : status;
          dl.speed = Math.round(dl.received / Math.max(1,(Date.now()-dl.startedAt)/1000)); broadcastState();
        });
      });
      item.once("done", (_, st) => {
        withContext(ctx, () => {
          downloadItems.delete(dl.id); dl.state = st; dl.savePath = item.getSavePath(); if (!isPrivate) savePersisted(true); broadcastState(true);
          if (st === "completed" && !isPrivate) toast(`Downloaded ${dl.filename}`);
        });
      });
    });
  });
}

// Profile-scoped session partitioning (Issue 5)
function getPartition(spaceId, isPrivate = false, tabId = 0, profileId = currentProfileId) {
  const pid = sanitizeProfileId(profileId);
  if (isPrivate) {
    const part = privatePartition ||= `argon-private-${pid}-${++privateGeneration}`;
    configureSession(session.fromPartition(part), true);
    return part;
  }
  const sp = state.spaces.find(s => s.id === spaceId);
  const part = sp && sp.isolated ? `persist:argon-p-${pid}-space-${sp.id}` : `persist:argon-p-${pid}-shared`;
  configureSession(session.fromPartition(part), false);
  return part;
}

function extractUnreadCount(title) {
  const m = String(title || "").match(/^\s*[\(\[](\d{1,3}\+?)[\)\]]/);
  return m ? m[1] : "";
}

/* ==========================================================================
   ISSUE 3 & ISSUE 4: KEEP AWAKE / NEVER SLEEP & AUTO-CLOSE ELIGIBILITY
   ========================================================================== */
function normalizeHost(urlOrHost) {
  if (!urlOrHost) return "";
  try {
    if (/^https?:\/\//i.test(urlOrHost)) return new URL(urlOrHost).hostname.toLowerCase();
  } catch (e) {}
  return String(urlOrHost).trim().toLowerCase().replace(/^https?:\/\//, "").split("/")[0].split(":")[0];
}

function isDomainKeptAwake(urlOrHost, domains = state.keepAwakeDomains) {
  const host = normalizeHost(urlOrHost);
  if (!host || !Array.isArray(domains)) return false;
  return domains.some(d => {
    const clean = normalizeHost(d);
    return clean && (host === clean || host.endsWith("." + clean));
  });
}

function isTabKeptAwake(tab, st = state) {
  if (!tab) return false;
  if (tab.neverSleep || tab.pipActive || tab.audible) return true;
  return isDomainKeptAwake(tab.url, st.keepAwakeDomains);
}

function hasActiveDownloadForTab(tabId, st = state, dlMap = downloadItems) {
  if (!tabId) return false;
  return st.downloads.some(d => d.tabId === tabId && (d.state === "progressing" || d.state === "paused") && dlMap.has(d.id));
}

function isTabEligibleForAutoClose(tab, now, thresholdMs, st = state, dlMap = downloadItems) {
  if (!tab || !thresholdMs || thresholdMs <= 0) return false;
  if (tab.pinned) return false;
  if (isInternalUrl(tab.url)) return false;
  if (tab.id === st.activeTabId || tab.id === st.splitTabId) return false;
  if (isTabKeptAwake(tab, st)) return false;
  if (hasActiveDownloadForTab(tab.id, st, dlMap)) return false;
  const excludedSpaces = Array.isArray(st.settings?.autoCloseExcludedSpaces) ? st.settings.autoCloseExcludedSpaces : [];
  if (excludedSpaces.includes(tab.spaceId)) return false;
  return (now - (tab.lastAccessed || now)) > thresholdMs;
}

function getEligibleInactiveTabs(now = Date.now(), st = state, dlMap = downloadItems) {
  const mins = Number(st.settings?.autoCloseMinutes) || 0;
  if (!mins) return [];
  const thresholdMs = mins * 60000;
  return st.tabs.filter(t => isTabEligibleForAutoClose(t, now, thresholdMs, st, dlMap));
}

function publicState() {
  const activeProfile = profileRegistry.profiles.find(p => p.id === currentProfileId) || profileRegistry.profiles[0];
  return {
    profileId: currentProfileId,
    activeProfile,
    profiles: profileRegistry.profiles,
    askProfileOnStartup: !!profileRegistry.askOnStartup,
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
    history: state.history.slice(0, 600),
    closedStack: state.closedStack.slice().reverse(),
    zoomFactors: state.zoomFactors,
    downloads: state.downloads.filter(d => !!d.private === !!state.tabs.find(t => t.id === state.activeTabId)?.isPrivate),
    keepAwakeDomains: state.keepAwakeDomains,
    customCss: state.customCss,
    eligibleInactiveCount: getEligibleInactiveTabs().length,
    adBlockPausedSites: state.adBlockPausedSites,
    customBlockedDomains: state.customBlockedDomains,
    totalBlocked: state.totalBlocked,
    siteShortcuts: state.siteShortcuts,
    loadedExtensions: state.loadedExtensions,
    isFullscreen,
    pdfTab: state.pdfTab,
    glance: glanceView ? { open: true, url: glanceUrl, title: glanceTitle } : { open: false, url: "", title: "" }
  };
}

function broadcastState(immediate = false) {
  if (!mainWin || mainWin.isDestroyed()) return;
  const ctx = activeCtx;
  if (immediate) {
    clearTimeout(broadcastTimer); broadcastTimer = null;
    mainWin.webContents.send("argon:state", publicState());
    return;
  }
  if (broadcastTimer) return;
  broadcastTimer = setTimeout(() => {
    withContext(ctx, () => {
      broadcastTimer = null;
      if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send("argon:state", publicState());
    });
  }, 40);
}

function isInternalUrl(url) { return !url || url.startsWith("argon://"); }

function getTargetWebTab() {
  const act = state.tabs.find(t => t.id === state.activeTabId);
  if (act && !isInternalUrl(act.url) && views.has(act.id)) return act;
  if (lastWebTabId) {
    const prev = state.tabs.find(t => t.id === lastWebTabId);
    if (prev && !isInternalUrl(prev.url) && views.has(prev.id)) return prev;
  }
  return state.tabs.find(t => !isInternalUrl(t.url) && views.has(t.id)) || null;
}

// Responsive sidebar width clamp (Issue 1)
function computeEffectiveSidebarWidth(winW, S = state.settings) {
  const isTop = S.layout === "top";
  const isFolded = S.layout === "icons" && !hoverExpanded;
  if (isFullscreen || isTop) return 0;
  if (isFolded) return 56;
  const raw = Math.max(180, Math.min(420, Number(S.sidebarWidth) || 244));
  const maxAllowed = Math.max(180, Math.min(420, Number(winW || 1340) - 480));
  return Math.min(raw, maxAllowed);
}

// Dynamic layout including true edge-to-edge Fullscreen (F11 + HTML5 video fullscreen)
function layoutViews() {
  if (!mainWin || mainWin.isDestroyed()) return;
  const [winW, winH] = mainWin.getContentSize();
  const S = state.settings;
  const isTop = S.layout === "top";
  const isFolded = S.layout === "icons" && !hoverExpanded;
  const sidebarW = computeEffectiveSidebarWidth(winW, S);
  const topBarH = isFullscreen ? 0 : (isTop ? 44 : 0);
  const bmBarH = isFullscreen ? 0 : (S.bookmarksMode === "bar" ? 30 : 0);
  const pad = isFullscreen ? 0 : (S.roundedCard ? (Number(S.cardPadding) ?? 8) : 0);

  const active = state.tabs.find(t => t.id === state.activeTabId);
  const split = (!isFullscreen && state.splitTabId) ? state.tabs.find(t => t.id === state.splitTabId) : null;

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

  if (glanceView) {
    try { mainWin.contentView.removeChildView(glanceView); } catch (e) {}
    if (!overlayOpen) {
      const gw = Math.min(1060, Math.max(480, Math.round(winW * 0.80)));
      const gh = Math.min(780, Math.max(380, Math.round(winH * 0.80)));
      const gx = Math.round((winW - gw) / 2);
      const gy = Math.round((winH - gh) / 2) + 22;
      mainWin.contentView.addChildView(glanceView);
      glanceView.setBounds({ x: gx, y: gy, width: gw, height: gh - 44 });
    }
  }

  if (!desired.length) return;

  if (isFullscreen) {
    views.get(desired[0]).setBounds({ x: 0, y: 0, width: winW, height: winH });
    return;
  }

  const isRight = !isTop && S.sidebarSide === "right";
  const resizerW = isTop || isFolded ? 0 : 6;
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

function cycleSpaceTab(delta) {
  const list = state.tabs.filter(t => !t.pinned && t.spaceId === state.currentSpace);
  if (list.length <= 1) return;
  const idx = list.findIndex(t => t.id === state.activeTabId);
  const next = list[(idx + delta + list.length) % list.length];
  if (next) activateTab(next.id);
}

function attachShortcuts(wc, ctx) {
  wc.on("before-input-event", (event, input) => {
    if (input.type !== "keyDown") return;
    withContext(ctx, () => {
      const mod = input.control || input.meta;
      const k = input.key.toLowerCase();

      if (k === "escape" && glanceView) { event.preventDefault(); closeGlance(); return; }
      if (k === "f11") { event.preventDefault(); mainWin.setFullScreen(!mainWin.isFullScreen()); return; }
      if (k === "f5") {
        event.preventDefault();
        const v = views.get(state.activeTabId);
        if (v) { if (mod) v.webContents.reloadIgnoringCache(); else v.webContents.reload(); }
        return;
      }
      if (input.alt && k === "arrowleft") { event.preventDefault(); const v = views.get(state.activeTabId); if (v && v.webContents.navigationHistory.canGoBack()) v.webContents.navigationHistory.goBack(); return; }
      if (input.alt && k === "arrowright") { event.preventDefault(); const v = views.get(state.activeTabId); if (v && v.webContents.navigationHistory.canGoForward()) v.webContents.navigationHistory.goForward(); return; }
      if ((mod && (k === "k" || k === "l")) || (input.alt && k === "d")) { event.preventDefault(); mainWin.webContents.send("argon:command", "palette"); return; }
      if (mod && !input.shift && (k === "t" || k === "n")) { event.preventDefault(); createTab("argon://newtab", { active: true }); return; }
      if (mod && input.shift && k === "m") { event.preventDefault(); openWindowForProfile(currentProfileId); return; }
      if (mod && !input.shift && k === "o") { event.preventDefault(); openPdfFileDialog(); return; }
      if (mod && input.shift && k === "n") { event.preventDefault(); createTab("argon://newtab", { active: true, isPrivate: true }); return; }
      if ((mod && input.shift && k === "t") || (mod && !input.shift && k === "z" && wc === mainWin.webContents && !input.isAutoRepeat && !chromeEditing)) { event.preventDefault(); reopenClosedTab(); return; }
      if (mod && (k === "w" || k === "f4")) { event.preventDefault(); if (state.activeTabId) closeTab(state.activeTabId); return; }
      if (mod && k === "r") {
        event.preventDefault();
        const v = views.get(state.activeTabId);
        if (v) { if (input.shift) v.webContents.reloadIgnoringCache(); else v.webContents.reload(); }
        return;
      }
      if (mod && (k === "tab" || k === "pagedown" || k === "pageup")) {
        event.preventDefault();
        cycleSpaceTab((k === "pageup" || (k === "tab" && input.shift)) ? -1 : 1);
        return;
      }
      if (mod && !input.shift && k === "b") {
        event.preventDefault();
        hoverExpanded = false;
        state.settings.layout = state.settings.layout === "icons" ? "sidebar" : "icons";
        savePersisted(); layoutViews(); broadcastState(true); return;
      }
      if (mod && input.shift && k === "s") {
        event.preventDefault();
        state.settings.layout = state.settings.layout === "top" ? "sidebar" : "top";
        savePersisted(); layoutViews(); broadcastState(true); return;
      }
      if ((input.alt && k === "s") || (mod && input.alt && k === "n")) { event.preventDefault(); toggleSplit(); return; }
      if (input.alt && k === "r") { event.preventDefault(); runReaderMode(); return; }
      if (mod && k === ",") { event.preventDefault(); openInternalTab("argon://settings"); return; }
      if (mod && k === "f") { event.preventDefault(); mainWin.webContents.send("argon:command", "find"); return; }
      if (mod && !input.shift && k === "d") { event.preventDefault(); toggleBookmarkForActive(); return; }
      if (mod && !input.shift && k === "h") { event.preventDefault(); mainWin.webContents.send("argon:command", "panel", "history"); return; }
      if (mod && k === "j") { event.preventDefault(); mainWin.webContents.send("argon:command", "panel", "downloads"); return; }
      if (mod && k === "u") { event.preventDefault(); const t = getTargetWebTab(); if (t) createTab("view-source:" + t.url, { active: true }); return; }
      if (mod && !input.shift && k === "p") { event.preventDefault(); const v = views.get(state.activeTabId); if (v) v.webContents.print(); return; }
      if (mod && input.shift && k === "h") { event.preventDefault(); startHideElement(); return; }
      if (mod && input.shift && k === "p") { event.preventDefault(); togglePiP(); return; }
      if (mod && input.shift && k === "c") { event.preventDefault(); captureActivePage(); return; }
      if (k === "f12" || (mod && input.shift && k === "i")) { event.preventDefault(); openDevTools(); return; }
      if (mod && (k === "=" || k === "+")) { event.preventDefault(); adjustZoom(0.1); return; }
      if (mod && k === "-") { event.preventDefault(); adjustZoom(-0.1); return; }
      if (mod && k === "0") { event.preventDefault(); adjustZoom(0); return; }
      if (input.alt && /^[1-9]$/.test(k)) { const sp = state.spaces[Number(k) - 1]; if (sp) { event.preventDefault(); switchSpace(sp.id); } return; }
      if (mod && /^[1-9]$/.test(k)) {
        const list = state.tabs.filter(t => !t.pinned && t.spaceId === state.currentSpace);
        const n = Number(k);
        const target = n === 9 ? list[list.length - 1] : list[n - 1];
        if (target) { event.preventDefault(); activateTab(target.id); }
      }
    });
  });
}

let historySaveTimer;
app.on("before-quit", () => {
  clearTimeout(historySaveTimer);
  for (const ctx of windowContexts.values()) {
    withContext(ctx, () => savePersisted(true));
  }
});
function recordHistory(tab) {
  if (!tab || tab.isPrivate || !/^https?:\/\//i.test(tab.url)) return;
  const idx = state.history.findIndex(h => h.url === tab.url);
  if (idx !== -1) state.history.splice(idx, 1);
  state.history.unshift({ title: tab.title || tab.url, url: tab.url, visitedAt: Date.now() });
  if (state.history.length > 600) state.history.pop();
  clearTimeout(historySaveTimer); historySaveTimer = setTimeout(() => savePersisted(true), 400);
}

async function syncScrollbarCssForView(tabId, wc) {
  try {
    const prevKey = insertedScrollbarKeys.get(tabId);
    if (prevKey) { await wc.removeInsertedCSS(prevKey).catch(() => {}); insertedScrollbarKeys.delete(tabId); }
    if (state.settings.customScrollbar) {
      const key = await wc.insertCSS(PAGE_SCROLLBAR_CSS);
      insertedScrollbarKeys.set(tabId, key);
    }
  } catch (e) {}
}

/* ==========================================================================
   ISSUE 2: CUSTOM CSS PER WEBSITE (VALIDATION, SCOPING & INJECTION)
   ========================================================================== */
function validateCustomCss(cssText) {
  const src = String(cssText || "");
  let depth = 0;
  let inComment = false;
  let quote = "";
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    const next = src[i + 1];
    if (inComment) {
      if (ch === "*" && next === "/") { inComment = false; i++; }
      continue;
    }
    if (quote) {
      if (ch === "\\") { i++; continue; }
      if (ch === quote) quote = "";
      continue;
    }
    if (ch === "/" && next === "*") { inComment = true; i++; continue; }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth < 0) return { valid: false, error: "Unexpected closing brace '}'" };
    }
  }
  if (inComment) return { valid: false, error: "Unclosed CSS comment '/*'" };
  if (quote) return { valid: false, error: `Unclosed string quote (${quote})` };
  if (depth > 0) return { valid: false, error: `Unclosed opening brace '{' (${depth} remaining)` };
  return { valid: true, error: "" };
}

function getCombinedCustomCssForHost(host, customCssMap = state.customCss) {
  const cleanHost = normalizeHost(host);
  if (!cleanHost || !customCssMap || typeof customCssMap !== "object") return "";
  const chunks = [];
  for (const [pattern, rules] of Object.entries(customCssMap)) {
    if (!Array.isArray(rules)) continue;
    const pat = normalizeHost(pattern);
    const matches = pat.startsWith("*.")
      ? (cleanHost === pat.slice(2) || cleanHost.endsWith("." + pat.slice(2)))
      : (cleanHost === pat);
    if (!matches) continue;
    for (const r of rules) {
      if (r && r.enabled !== false && typeof r.css === "string" && r.css.trim()) {
        chunks.push(r.css);
      }
    }
  }
  return chunks.join("\n\n");
}

async function syncCustomCssForView(tabId, wc, tabUrl) {
  try {
    const prevKeys = insertedCustomCssKeys.get(tabId) || [];
    for (const k of prevKeys) {
      await wc.removeInsertedCSS(k).catch(() => {});
    }
    insertedCustomCssKeys.delete(tabId);

    if (isInternalUrl(tabUrl) || !/^https?:\/\//i.test(tabUrl)) return;
    const host = normalizeHost(tabUrl);
    const combined = getCombinedCustomCssForHost(host, state.customCss);
    if (combined.trim()) {
      const key = await wc.insertCSS(combined);
      insertedCustomCssKeys.set(tabId, [key]);
    }
  } catch (e) {}
}

async function applyPreviewCustomCssForHost(host, cssText) {
  const cleanHost = normalizeHost(host);
  if (!cleanHost) return;
  for (const t of state.tabs) {
    if (isInternalUrl(t.url) || normalizeHost(t.url) !== cleanHost) continue;
    const v = views.get(t.id);
    if (!v) continue;
    const prevPrev = previewCustomCssKeys.get(t.id);
    if (prevPrev) {
      await v.webContents.removeInsertedCSS(prevPrev).catch(() => {});
      previewCustomCssKeys.delete(t.id);
    }
    // Temporarily clear saved CSS while previewing so disabled/edited rules reflect accurately
    const savedKeys = insertedCustomCssKeys.get(t.id) || [];
    for (const k of savedKeys) await v.webContents.removeInsertedCSS(k).catch(() => {});
    insertedCustomCssKeys.delete(t.id);

    if (cssText && cssText.trim() && validateCustomCss(cssText).valid) {
      const k = await v.webContents.insertCSS(cssText).catch(() => null);
      if (k) previewCustomCssKeys.set(t.id, k);
    }
  }
}

async function clearPreviewCustomCssForHost(host) {
  const cleanHost = normalizeHost(host);
  if (!cleanHost) return;
  for (const t of state.tabs) {
    if (isInternalUrl(t.url) || normalizeHost(t.url) !== cleanHost) continue;
    const v = views.get(t.id);
    if (!v) continue;
    const prevPrev = previewCustomCssKeys.get(t.id);
    if (prevPrev) {
      await v.webContents.removeInsertedCSS(prevPrev).catch(() => {});
      previewCustomCssKeys.delete(t.id);
    }
    await syncCustomCssForView(t.id, v.webContents, t.url);
  }
}

function createViewForTab(tab) {
  if (isInternalUrl(tab.url)) return null;
  const ctx = activeCtx;
  const v = new WebContentsView({
    webPreferences: {
      partition: getPartition(tab.spaceId, tab.isPrivate, tab.id, currentProfileId),
      preload: path.join(__dirname, "preload-page.js"),
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: true
    }
  });

  const wc = v.webContents;
  wc.setBackgroundThrottling(true);
  attachShortcuts(wc, ctx);

  wc.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) withContext(ctx, () => createTab(url, { active: true, isPrivate: tab.isPrivate, spawnedFromLink: true }));
    return { action: "deny" };
  });

  wc.on("dom-ready", () => withContext(ctx, () => {
    syncScrollbarCssForView(tab.id, wc);
    syncCustomCssForView(tab.id, wc, tab.url);
  }));
  wc.on("did-fail-load", (_, code, description, url, isMainFrame) => {
    if (!isMainFrame || code === -3) return;
    withContext(ctx, () => {
      tab.connection = "failed"; tab.loadError = /^https:/i.test(url) ? "Secure connection failed: " + description + ". Check the address/certificate; HTTP-only sites require disabling HTTPS-first and explicitly entering http://." : "Navigation failed: " + description;
      toast(tab.loadError); broadcastState(true);
    });
  });
  wc.on("enter-html-full-screen", () => withContext(ctx, () => { isFullscreen = true; layoutViews(); broadcastState(true); }));
  wc.on("leave-html-full-screen", () => withContext(ctx, () => { isFullscreen = mainWin ? mainWin.isFullScreen() : false; layoutViews(); broadcastState(true); }));
  wc.on("page-title-updated", (_, title) => withContext(ctx, () => { tab.title = title; tab.unreadCount = extractUnreadCount(title); recordHistory(tab); broadcastState(); }));
  wc.on("page-favicon-updated", (_, favicons) => withContext(ctx, () => { if (favicons && favicons.length) { tab.favicon = favicons[0]; broadcastState(); } }));
  wc.on("did-navigate", (_, url) => withContext(ctx, () => {
    tab.url = url; tab.loadError = ""; tab.connection = /^https:/i.test(url) ? "HTTPS" : /^http:/i.test(url) ? "HTTP (not encrypted)" : ""; tab.progress = 0; tab.blockedCount = 0; tab.pipActive = false; tab.lastAccessed = Date.now();
    try { wc.setZoomFactor((!tab.isPrivate && state.zoomFactors[new URL(url).hostname]) || 1); } catch (e) {}
    syncCustomCssForView(tab.id, wc, url);
    recordHistory(tab);
    try {
      const host = new URL(url).hostname;
      if (state.alwaysTranslate[host] && !url.includes("translate.goog")) {
        const tl = state.settings.translateLang || "en";
        wc.loadURL(`https://translate.google.com/translate?sl=auto&tl=${encodeURIComponent(tl)}&u=${encodeURIComponent(url)}`).catch(() => {});
      }
    } catch (e) {}
    broadcastState();
  }));
  wc.on("did-navigate-in-page", (_, url, isMainFrame) => withContext(ctx, () => {
    if (isMainFrame) {
      tab.url = url;
      syncCustomCssForView(tab.id, wc, url);
      recordHistory(tab);
      broadcastState();
    }
  }));
  wc.on("media-started-playing", () => withContext(ctx, () => { tab.audible = true; tab.hadMedia = true; tab.lastAccessed = Date.now(); broadcastState(true); }));
  wc.on("media-paused", () => withContext(ctx, () => { tab.audible = false; tab.lastAccessed = Date.now(); broadcastState(true); }));
  wc.on("found-in-page", (_, result) => withContext(ctx, () => { if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send("argon:findResult", result); }));

  wc.loadURL(tab.url).catch(() => {});
  views.set(tab.id, v);
  tab.sleeping = false;
  return v;
}

function createTab(url = "argon://newtab", opts = {}) {
  const id = nextTabId++;
  const isNew = url === "argon://newtab";
  const isSet = url === "argon://settings";
  const isPdf = url === "argon://pdf";
  const tab = {
    id,
    spaceId: opts.spaceId || state.currentSpace,
    url,
    title: opts.title || (isNew ? (opts.isPrivate ? "Private Tab" : "New Tab") : (isSet ? "Settings" : (isPdf ? "PDF Viewer" : url.replace(/^https?:\/\//, "").split("/")[0]))),
    favicon: "",
    pinned: !!opts.pinned,
    pinScope: opts.pinScope || "space",
    pinFolderId: opts.pinFolderId || null,
    groupId: opts.groupId || null,
    isPrivate: !!opts.isPrivate,
    spawnedFromLink: !!opts.spawnedFromLink,
    neverSleep: !!opts.neverSleep,
    pipActive: false,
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
  if (!isInternalUrl(url) && opts.active !== false) { createViewForTab(tab); lastWebTabId = id; }
  else if (!isInternalUrl(url)) tab.sleeping = true;
  if (opts.active !== false) state.activeTabId = id;
  layoutViews(); broadcastState(true);
  return tab;
}

function navigateTab(id, url) {
  const tab = state.tabs.find(t => t.id === id);
  if (!tab) return;
  if (/\.pdf(\?.*)?$/i.test(url)) {
    loadPdfIntoViewer(url);
    return;
  }
  tab.url = url; tab.loadError = ""; tab.connection = "loading"; tab.blockedCount = 0; tab.pipActive = false; tab.lastAccessed = Date.now();
  if (isInternalUrl(url)) {
    tab.title = url === "argon://settings" ? "Settings" : (url === "argon://pdf" ? "PDF Viewer" : (tab.isPrivate ? "Private Tab" : "New Tab"));
    tab.favicon = ""; layoutViews(); broadcastState(true); return;
  }
  lastWebTabId = tab.id;
  tab.title = url.replace(/^https?:\/\//, "").split("/")[0];
  if (views.has(tab.id)) views.get(tab.id).webContents.loadURL(url).catch(() => {});
  else createViewForTab(tab);
  layoutViews(); broadcastState(true);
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
    state.currentSpace = tab.spaceId; savePersisted();
  }
  if (!isInternalUrl(tab.url)) {
    if (tab.sleeping || !views.has(tab.id)) createViewForTab(tab);
    lastWebTabId = tab.id;
  }
  tab.lastAccessed = Date.now();
  state.activeTabId = tab.id;
  layoutViews(); broadcastState(true);
}

function closeTab(id, closedReason = "manual") {
  const idx = state.tabs.findIndex(t => t.id === id);
  if (idx === -1) return;
  const tab = state.tabs[idx];
  if (tab.pinned && closedReason === "manual") { sleepTab(tab); return; }
  if (!isInternalUrl(tab.url) && !tab.isPrivate) {
    state.closedStack.push({
      url: tab.url,
      title: tab.title,
      spaceId: tab.spaceId,
      groupId: tab.groupId,
      favicon: tab.favicon,
      closedAt: Date.now(),
      closedReason
    });
    if (state.closedStack.length > 30) state.closedStack.shift();
    if (closedReason === "auto-inactive") savePersisted(true);
  }
  const v = views.get(id);
  if (v) {
    try { mainWin.contentView.removeChildView(v); } catch (e) {}
    try { v.webContents.removeAllListeners(); v.webContents.close(); } catch (e) {}
    views.delete(id); attachedSet.delete(id); insertedScrollbarKeys.delete(id); insertedCustomCssKeys.delete(id); previewCustomCssKeys.delete(id);
  }
  state.tabs.splice(idx, 1);
  if (tab.isPrivate && !state.tabs.some(t => t.isPrivate) && privatePartition) {
    closeGlance();
    const oldPartition = privatePartition; privatePartition = null;
    for (const d of state.downloads.filter(d => d.private)) { const item = downloadItems.get(d.id); if (item) item.cancel(); downloadItems.delete(d.id); }
    state.downloads = state.downloads.filter(d => !d.private);
    const ses = session.fromPartition(oldPartition);
    Promise.allSettled([ses.clearStorageData(), ses.clearCache(), ses.clearAuthCache()]);
  }
  if (state.splitTabId === id) state.splitTabId = null;
  if (state.activeTabId === id) {
    const remaining = state.tabs.filter(t => !t.pinned && t.spaceId === state.currentSpace);
    if (remaining.length) { activateTab(remaining[remaining.length - 1].id); return; }
    createTab("argon://newtab", { active: true }); return;
  }
  layoutViews(); broadcastState(true);
}

function reopenClosedTab(index = 0) {
  const i = state.closedStack.length - 1 - Number(index);
  const last = Number.isInteger(i) && i >= 0 && i < state.closedStack.length ? state.closedStack.splice(i,1)[0] : null;
  if (last) {
    savePersisted(true);
    createTab(last.url, { spaceId: state.spaces.some(s => s.id === last.spaceId) ? last.spaceId : state.currentSpace, title: last.title, groupId: last.groupId, active: true });
  } else toast("No recently closed tabs");
}

function sleepTab(tab, force = false) {
  if (tab.sleeping || tab.audible || isInternalUrl(tab.url) || tab.id === state.activeTabId || tab.id === state.splitTabId) return;
  if (!force && isTabKeptAwake(tab, state)) return;
  const v = views.get(tab.id);
  if (v) {
    try { mainWin.contentView.removeChildView(v); } catch (e) {}
    try { v.webContents.removeAllListeners(); v.webContents.close(); } catch (e) {}
    views.delete(tab.id); attachedSet.delete(tab.id); insertedScrollbarKeys.delete(tab.id); insertedCustomCssKeys.delete(tab.id); previewCustomCssKeys.delete(tab.id);
  }
  tab.sleeping = true;
  broadcastState();
}

async function freeRamNow() {
  let slept = 0;
  for (const t of state.tabs) {
    if (!t.sleeping && !isTabKeptAwake(t, state) && t.id !== state.activeTabId && t.id !== state.splitTabId && !isInternalUrl(t.url)) {
      sleepTab(t, false); slept++;
    }
  }
  try { await session.fromPartition(`persist:argon-p-${sanitizeProfileId(currentProfileId)}-shared`).clearCache(); } catch (e) {}
  toast(slept ? `Slept ${slept} background tab${slept > 1 ? "s" : ""} & cleared cache` : "Cache cleared — protected & active tabs kept awake");
  broadcastState(true);
}

function getRamUsageMB() {
  let totalKB = 0;
  for (const m of app.getAppMetrics()) if (m.memory && m.memory.workingSetSize) totalKB += m.memory.workingSetSize;
  return Math.round(totalKB / 1024);
}

function switchSpace(id) {
  if (!state.spaces.some(s => s.id === id)) return;
  state.currentSpace = id; state.splitTabId = null; savePersisted();
  const inSp = state.tabs.filter(t => !t.pinned && t.spaceId === id);
  if (inSp.length) activateTab([...inSp].sort((a, b) => b.lastAccessed - a.lastAccessed)[0].id);
  else createTab("argon://newtab", { spaceId: id, active: true });
}

function toggleSplit(targetTabId) {
  if (state.splitTabId && (!targetTabId || state.splitTabId === targetTabId)) {
    state.splitTabId = null; layoutViews(); broadcastState(true); return;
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
  layoutViews(); broadcastState(true);
}

function openGlance(url) {
  if (!/^https?:/i.test(url)) return;
  if (state.tabs.find(t => t.id === state.activeTabId)?.isPrivate) { toast("Open the link in a private tab instead"); createTab(url, { active: true, isPrivate: true }); return; }
  glanceUrl = url; glanceTitle = url.replace(/^https?:\/\//, "").split("/")[0];
  const ctx = activeCtx;
  if (!glanceView) {
    glanceView = new WebContentsView({
      webPreferences: {
        partition: getPartition(state.currentSpace, false, 0, currentProfileId),
        preload: path.join(__dirname, "preload-page.js"),
        contextIsolation: true, sandbox: true, backgroundThrottling: true
      }
    });
    const wc = glanceView.webContents;
    attachShortcuts(wc, ctx);
    wc.setWindowOpenHandler(({ url: u }) => { if (/^https?:/i.test(u)) wc.loadURL(u).catch(() => {}); return { action: "deny" }; });
    wc.on("page-title-updated", (_, title) => withContext(ctx, () => { glanceTitle = title; broadcastState(); }));
    wc.on("did-navigate", (_, u) => withContext(ctx, () => { glanceUrl = u; broadcastState(); }));
  }
  glanceView.webContents.loadURL(url).catch(() => {});
  layoutViews(); broadcastState(true);
}

function closeGlance() {
  if (!glanceView) return;
  try { mainWin.contentView.removeChildView(glanceView); } catch (e) {}
  try { glanceView.webContents.removeAllListeners(); glanceView.webContents.close(); } catch (e) {}
  glanceView = null; glanceUrl = ""; glanceTitle = "";
  layoutViews(); broadcastState(true);
}

function promoteGlance() {
  if (!glanceView) return;
  const u = glanceView.webContents.getURL() || glanceUrl;
  closeGlance();
  if (/^https?:/i.test(u)) createTab(u, { active: true });
}

/* Built-in PDF Viewer + SAN AI Font Converter */
async function openPdfFileDialog() {
  const res = await dialog.showOpenDialog(mainWin, {
    title: "Open PDF in Argon PDF Viewer",
    properties: ["openFile"],
    filters: [{ name: "PDF Documents", extensions: ["pdf"] }]
  });
  if (res.canceled || !res.filePaths.length) return;
  await loadPdfIntoViewer(res.filePaths[0]);
}

async function loadPdfIntoViewer(fileOrUrl) {
  try {
    let buf, title, srcUrl;
    if (/^https?:/i.test(fileOrUrl)) {
      toast("Loading PDF...");
      buf = await httpGetBuffer(fileOrUrl, 25000);
      title = decodeURIComponent(fileOrUrl.split("/").pop().split("?")[0] || "Document.pdf");
      srcUrl = `data:application/pdf;base64,${buf.toString("base64")}`;
    } else {
      buf = fs.readFileSync(fileOrUrl);
      title = path.basename(fileOrUrl);
      srcUrl = "file:///" + fileOrUrl.replace(/\\/g, "/");
    }
    const pages = extractPdfText(buf);
    state.pdfTab = { title, srcUrl, pages, filePath: fileOrUrl };
    const existing = state.tabs.find(t => t.url === "argon://pdf" && t.spaceId === state.currentSpace);
    if (existing) { existing.title = title; activateTab(existing.id); }
    else createTab("argon://pdf", { active: true, title });
    if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send("argon:pdfData", state.pdfTab);
  } catch (e) {
    toast("Failed to open PDF: " + e.message);
  }
}

async function exportSanAiPdf(htmlBody, title) {
  const res = await dialog.showSaveDialog(mainWin, {
    title: "Export SAN AI Font PDF",
    defaultPath: (title || "document").replace(/\.pdf$/i, "") + "-SAN-AI.pdf",
    filters: [{ name: "PDF Document", extensions: ["pdf"] }]
  });
  if (res.canceled || !res.filePath) return;
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
  try {
    const fullHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
      body { font-family: "Segoe UI Variable", "Inter", -apple-system, BlinkMacSystemFont, sans-serif; color: #111113; line-height: 1.72; padding: 36px 48px; font-size: 13.5pt; letter-spacing: -0.005em; }
      h1 { font-size: 20pt; font-weight: 700; margin-bottom: 18px; border-bottom: 1px solid #e4e4e7; padding-bottom: 10px; }
      p { margin-bottom: 12px; }
    </style></head><body><h1>${String(title || "Document").replace(/</g, "&lt;")}</h1>${htmlBody}</body></html>`;
    await win.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(fullHtml));
    const pdfBuf = await win.webContents.printToPDF({ printBackground: true, pageSize: "A4" });
    fs.writeFileSync(res.filePath, pdfBuf);
    toast("Exported SAN AI Font PDF!");
    shell.showItemInFolder(res.filePath);
  } catch (e) {
    toast("Export failed: " + e.message);
  } finally {
    win.destroy();
  }
}

/* Page Tools — always target the active web tab or lastWebTabId (so they work from Settings too!) */
async function runReaderMode() {
  const tab = getTargetWebTab();
  if (!tab) return toast("Open a web page first");
  const v = views.get(tab.id);
  try {
    const data = await v.webContents.executeJavaScript(`(() => {
      const url = location.href;
      const isMd = /\\.md(\\?|$)/i.test(url) || document.contentType === "text/markdown" || (document.body.children.length === 1 && document.body.firstElementChild.tagName === "PRE");
      if (isMd) return { title: document.title || url.split("/").pop(), isMarkdown: true, text: document.body.innerText || "" };
      const root = document.querySelector("article, main, [role='main'], .post-content, .entry-content") || document.body;
      const blocks = [...root.querySelectorAll("h1,h2,h3,h4,p,li,blockquote,pre")].map(el => ({
        tag: el.tagName.toLowerCase(),
        text: (el.innerText || "").trim()
      })).filter(b => b.text.length > 18 || /^h[1-4]$/.test(b.tag));
      return { title: document.title || location.hostname, host: location.hostname, isMarkdown: false, blocks: blocks.slice(0, 220) };
    })()`);
    overlayOpen = true; layoutViews();
    mainWin.webContents.send("argon:readerData", data);
  } catch (e) { toast("Couldn't extract page content"); }
}

async function captureActivePage() {
  const tab = getTargetWebTab();
  if (!tab) return toast("Open a web page to capture");
  try {
    const img = await views.get(tab.id).webContents.capturePage();
    const dir = path.join(app.getPath("pictures"), "Argon Captures");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `argon-${Date.now()}.png`), img.toPNG());
    toast("Saved capture to Pictures/Argon Captures");
  } catch (e) { toast("Capture failed"); }
}

function adjustZoom(delta) {
  const tab = getTargetWebTab();
  if (!tab) return;
  const v = views.get(tab.id);
  try {
    const host = new URL(tab.url).hostname;
    const next = delta === 0 ? 1 : Math.max(0.5, Math.min(2.5, Math.round((v.webContents.getZoomFactor() + delta) * 10) / 10));
    v.webContents.setZoomFactor(next); tab.zoom = next;
    if (!tab.isPrivate) { if (next === 1) delete state.zoomFactors[host]; else state.zoomFactors[host] = next; savePersisted(); }
    broadcastState(true);
    toast(`Zoom ${Math.round(next * 100)}%`);
  } catch (e) {}
}

function translateActivePage(alwaysForSite = false) {
  const tab = getTargetWebTab();
  if (!tab) return toast("Open a web page first");
  const v = views.get(tab.id);
  try {
    const host = new URL(tab.url).hostname;
    if (alwaysForSite) { state.alwaysTranslate[host] = true; savePersisted(); }
    const tl = state.settings.translateLang || "en";
    activateTab(tab.id);
    v.webContents.loadURL(`https://translate.google.com/translate?sl=auto&tl=${encodeURIComponent(tl)}&u=${encodeURIComponent(tab.url)}`).catch(() => {});
  } catch (e) {}
}

function toggleDarkenActive() {
  const tab = getTargetWebTab();
  if (!tab) return toast("Open a web page first");
  const v = views.get(tab.id);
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
  const tab = getTargetWebTab();
  if (!tab) return toast("Open a web page first");
  activateTab(tab.id);
  setTimeout(() => {
    const v = views.get(tab.id);
    if (v) v.webContents.send("argon:startHideMode");
  }, 80);
}

function undoHideElement() {
  const tab = getTargetWebTab();
  if (!tab) return toast("Open a web page first");
  const v = views.get(tab.id);
  try {
    const host = new URL(tab.url).hostname;
    const arr = state.hiddenSelectors[host] || [];
    if (!arr.length) return toast("Nothing to undo on this site");
    arr.pop(); savePersisted();
    v.webContents.send("argon:applyHidden", arr);
    toast(`Restored hidden element on ${host}`);
  } catch (e) {}
}

function togglePiP() {
  const tab = getTargetWebTab();
  if (!tab) return toast("Open a web page with video first");
  views.get(tab.id).webContents.executeJavaScript(`(async () => {
    if (document.pictureInPictureElement) { await document.exitPictureInPicture(); return "exited"; }
    const vid = [...document.querySelectorAll("video")].find(x => x.readyState > 0);
    if (vid && vid.requestPictureInPicture) { await vid.requestPictureInPicture(); return "entered"; }
    return "none";
  })()`).then(r => { if (r === "none") toast("No playing video found for PiP"); }).catch(() => {});
}

function openDevTools() {
  const tab = getTargetWebTab();
  if (tab) views.get(tab.id).webContents.openDevTools({ mode: "detach" });
  else toast("Open a web page first");
}

function toggleBookmarkForActive() {
  const tab = getTargetWebTab();
  if (!tab) return;
  const idx = state.bookmarks.findIndex(b => b.url === tab.url);
  if (idx !== -1) { state.bookmarks.splice(idx, 1); toast("Removed bookmark"); }
  else { state.bookmarks.unshift({ title: tab.title || tab.url, url: tab.url, addedAt: Date.now() }); toast("Bookmarked"); }
  savePersisted(); broadcastState(true);
}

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
    if (tMatch && lMatch) items.push({ title: tMatch[1].replace(/<[^>]+>/g, "").trim().slice(0, 80), url: lMatch[1].trim() });
  }
  f.feedItems = items; savePersisted(); broadcastState(true);
}

// Address bar & search suggestions (Issue 6: '>' commands are handled directly by the unified Command Registry in chrome.js)
async function fetchSuggestions(query) {
  const q = String(query || "").trim();
  const out = [];
  if (!q || q.startsWith(">")) return out;
  const ql = q.toLowerCase();
  const privateMode = !!state.tabs.find(t => t.id === state.activeTabId)?.isPrivate;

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
  for (const h of privateMode ? [] : state.history) {
    if (out.some(x => x.url === h.url)) continue;
    if ((h.title || "").toLowerCase().includes(ql) || (h.url || "").toLowerCase().includes(ql)) {
      out.push({ kind: "history", label: h.title || h.url, sub: h.url, url: h.url });
      if (out.length >= 6) break;
    }
  }

  if (state.settings.searchSuggestions && !privateMode) {
    try {
      const eng = state.settings.searchEngine || "duckduckgo";
      let api = `https://duckduckgo.com/ac/?q=${encodeURIComponent(q)}&type=list`;
      if (!["duckduckgo","google","bing"].includes(eng)) return out.slice(0,9);
      if (eng === "bing") api = `https://api.bing.com/osjson.aspx?query=${encodeURIComponent(q)}`;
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

/* Extensions (scoped per-profile session — Issue 5) */
async function loadAllSavedExtensions() {
  const ses = session.fromPartition(`persist:argon-p-${sanitizeProfileId(currentProfileId)}-shared`);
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
  if (!extId) { toast("Invalid Chrome Web Store URL or Extension ID"); return { ok: false }; }
  toast("Downloading extension from Chrome Web Store...");
  try {
    const crxUrl = `https://clients2.google.com/service/update2/crx?response=redirect&prodversion=134.0.0.0&acceptformat=crx2,crx3&x=id%3D${extId}%26uc`;
    const buf = await httpGetBuffer(crxUrl, 25000);
    const dest = path.join(EXT_DIR, extId);
    if (fs.existsSync(dest)) fs.rmSync(dest, { recursive: true, force: true });
    extractCrxOrZip(buf, dest);
    if (!fs.existsSync(path.join(dest, "manifest.json"))) throw new Error("No manifest.json in archive");
    if (!state.extensionPaths.includes(dest)) state.extensionPaths.push(dest);
    savePersisted(); await loadAllSavedExtensions();
    const loaded = state.loadedExtensions.find(e => e.path === dest);
    toast(`Installed ${loaded ? loaded.name : extId}`);
    return { ok: true };
  } catch (e) { toast(`Install failed: ${e.message}`); return { ok: false }; }
}

/* Real Multi-Profile Browser Importer + HTML Bookmarks Import/Export */
function importChromiumBookmarks(browserId) {
  const local = process.env.LOCALAPPDATA || "";
  const roaming = process.env.APPDATA || "";
  const userDataDirs = {
    chrome: path.join(local, "Google", "Chrome", "User Data"),
    edge: path.join(local, "Microsoft", "Edge", "User Data"),
    brave: path.join(local, "BraveSoftware", "Brave-Browser", "User Data"),
    arc: path.join(local, "Packages", "TheBrowserCompany.Arc_ttt1ap7aakyb4", "LocalCache", "Local", "Arc", "User Data"),
    vivaldi: path.join(local, "Vivaldi", "User Data"),
    opera: path.join(roaming, "Opera Software", "Opera Stable")
  };
  const base = userDataDirs[browserId];
  if (!base || !fs.existsSync(base)) return { ok: false, count: 0, msg: `No ${browserId} profile found on this PC.` };

  const candidates = [path.join(base, "Bookmarks"), path.join(base, "Default", "Bookmarks")];
  try {
    for (const entry of fs.readdirSync(base)) {
      if (/^Profile \d+$/i.test(entry)) candidates.push(path.join(base, entry, "Bookmarks"));
    }
  } catch (e) {}

  let added = 0;
  for (const p of candidates) {
    if (!fs.existsSync(p)) continue;
    try {
      const raw = JSON.parse(fs.readFileSync(p, "utf8"));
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
    } catch (e) {}
  }
  savePersisted(); broadcastState(true);
  return { ok: true, count: added, msg: added ? `Imported ${added} bookmarks from ${browserId}.` : `No new bookmarks found in ${browserId}.` };
}

async function importHtmlBookmarks() {
  const res = await dialog.showOpenDialog(mainWin, {
    title: "Import Bookmarks HTML (Chrome, Firefox, Zen, Safari, Edge)",
    properties: ["openFile"],
    filters: [{ name: "Bookmarks HTML", extensions: ["html", "htm"] }]
  });
  if (res.canceled || !res.filePaths.length) return;
  try {
    const html = fs.readFileSync(res.filePaths[0], "utf8");
    const re = /<A\s+[^>]*HREF=["'](https?:\/\/[^"']+)["'][^>]*>([^<]*)<\/A>/gi;
    let m, added = 0;
    while ((m = re.exec(html))) {
      const url = m[1].trim(), title = (m[2] || url).trim();
      if (!state.bookmarks.some(b => b.url === url)) {
        state.bookmarks.push({ title, url, addedAt: Date.now() });
        added++;
      }
    }
    savePersisted(); broadcastState(true);
    toast(`Imported ${added} bookmarks from HTML`);
  } catch (e) { toast("Failed to import HTML bookmarks"); }
}

async function exportHtmlBookmarks() {
  const res = await dialog.showSaveDialog(mainWin, {
    title: "Export Argon Bookmarks",
    defaultPath: "argon-bookmarks.html",
    filters: [{ name: "Bookmarks HTML", extensions: ["html"] }]
  });
  if (res.canceled || !res.filePath) return;
  const rows = state.bookmarks.map(b => `    <DT><A HREF="${b.url.replace(/"/g, "&quot;")}">${(b.title || b.url).replace(/</g, "&lt;")}</A>`).join("\n");
  const doc = `<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\n<TITLE>Argon Bookmarks</TITLE>\n<H1>Argon Bookmarks</H1>\n<DL><p>\n${rows}\n</DL><p>\n`;
  fs.writeFileSync(res.filePath, doc, "utf8");
  toast(`Exported ${state.bookmarks.length} bookmarks`);
}

function openWindowForProfile(profileId = profileRegistry.activeProfileId, opts = {}) {
  const pid = sanitizeProfileId(profileId);
  if (!profileRegistry.profiles.some(p => p.id === pid)) return null;
  profileRegistry.activeProfileId = pid;
  saveProfileRegistry();

  if (!opts.forceNew) {
    for (const ctx of windowContexts.values()) {
      if (ctx.profileId === pid && ctx.mainWin && !ctx.mainWin.isDestroyed()) {
        if (ctx.mainWin.isMinimized()) ctx.mainWin.restore();
        ctx.mainWin.focus();
        return ctx.mainWin;
      }
    }
  }

  const ctx = createProfileContext(pid);
  return withContext(ctx, () => {
    loadPersisted();
    const isGlass = state.settings.glass !== "solid";
    const win = new BrowserWindow({
      width: 1340,
      height: 860,
      minWidth: 820,
      minHeight: 540,
      frame: false,
      backgroundColor: isGlass ? "#00000000" : (state.settings.theme === "light" ? "#f2f2f4" : "#0c0c0e"),
      backgroundMaterial: state.settings.glass === "solid" ? "none" : (state.settings.glass === "frosted" ? "mica" : "acrylic"),
      icon: path.join(__dirname, "../assets/icon.png"),
      webPreferences: {
        preload: path.join(__dirname, "preload-chrome.js"),
        contextIsolation: true,
        sandbox: true
      }
    });
    mainWin = win;
    ctx.mainWin = win;
    windowContexts.set(win.id, ctx);

    attachShortcuts(win.webContents, ctx);
    win.loadFile(path.join(__dirname, "chrome.html"));
    win.on("resize", () => withContext(ctx, layoutViews));
    win.on("maximize", () => withContext(ctx, layoutViews));
    win.on("unmaximize", () => withContext(ctx, layoutViews));
    win.on("enter-full-screen", () => withContext(ctx, () => { isFullscreen = true; layoutViews(); broadcastState(true); }));
    win.on("leave-full-screen", () => withContext(ctx, () => { isFullscreen = mainWin ? mainWin.isFullScreen() : false; layoutViews(); broadcastState(true); }));
    win.on("closed", () => {
      withContext(ctx, () => {
        savePersisted(true);
        if (syncWatcher) { try { syncWatcher.close(); } catch (e) {} syncWatcher = null; }
        for (const v of views.values()) {
          try { v.webContents.removeAllListeners(); v.webContents.close(); } catch (e) {}
        }
        views.clear();
        if (glanceView) {
          try { glanceView.webContents.removeAllListeners(); glanceView.webContents.close(); } catch (e) {}
          glanceView = null;
        }
      });
      windowContexts.delete(win.id);
      if (activeCtx === ctx) {
        const next = [...windowContexts.values()][0] || null;
        if (next) bindContext(next);
        else activeCtx = null;
      }
    });

    win.webContents.once("did-finish-load", () => withContext(ctx, () => {
      applyWindowMaterial();
      startSyncWatcher();
      const showStartupPicker = !!opts.askProfileOnStartup;
      const isFirstRun = !state.settings.onboarded && !showStartupPicker;
      if (isFirstRun || showStartupPicker) overlayOpen = true;
      createTab("argon://newtab", { spaceId: state.currentSpace, active: true });
      loadAllSavedExtensions().then(() => withContext(ctx, () => {
        const uboId = "ddkjiahejlhfcafbddmgiahcphecmpfh";
        const hasUbo = state.extensionPaths.some(p => p.includes(uboId)) || state.loadedExtensions.some(e => /ublock/i.test(e.name));
        if (!state.settings.uboAutoInstalled && !hasUbo) {
          state.settings.uboAutoInstalled = true;
          savePersisted();
          installChromeStoreExtension(uboId).catch(() => {});
        }
      }));
      state.pinFolders.filter(f => f.feedUrl).forEach(f => refreshLiveFolder(f.id));
      if (showStartupPicker) {
        setTimeout(() => { if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send("argon:command", "profileStartup"); }, 120);
      } else if (isFirstRun) {
        setTimeout(() => { if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send("argon:command", "onboarding"); }, 120);
      }
    }));

    return win;
  });
}

function createMainWindow() {
  loadProfileRegistry();
  const ask = !!profileRegistry.askOnStartup && profileRegistry.profiles.length > 1;
  return openWindowForProfile(profileRegistry.activeProfileId, { askProfileOnStartup: ask });
}

// Background Lifecycle Manager: Idle Tab Sleeping (Issue 3) + Safe Automatic Tab Closing (Issue 4)
let lastLifecycleTick = Date.now();
let wakeGraceUntil = 0;
setInterval(() => {
  const now = Date.now();
  // Detect OS sleep/hibernation wake jump (> 2 min between 45s ticks) and grant 60s grace period
  if (now - lastLifecycleTick > 120000) {
    wakeGraceUntil = now + 60000;
    for (const ctx of windowContexts.values()) {
      const act = ctx.state.tabs.find(t => t.id === ctx.state.activeTabId);
      if (act) act.lastAccessed = now;
      const spl = ctx.state.tabs.find(t => t.id === ctx.state.splitTabId);
      if (spl) spl.lastAccessed = now;
    }
  }
  lastLifecycleTick = now;

  for (const ctx of windowContexts.values()) {
    withContext(ctx, () => {
      const mins = state.settings.lowRamMode ? Math.min(Number(state.settings.sleepMinutes) || 5, 3) : Number(state.settings.sleepMinutes);
      const autoCloseMins = state.settings.autoCloseEnabled ? (Number(state.settings.autoCloseMinutes) || 0) : 0;
      const thresholdMs = autoCloseMins * 60000;
      let autoClosedCount = 0;

      for (const t of [...state.tabs]) {
        if (thresholdMs > 0 && now >= wakeGraceUntil && isTabEligibleForAutoClose(t, now, thresholdMs, state, downloadItems)) {
          closeTab(t.id, "auto-inactive");
          autoClosedCount++;
          continue;
        }
        if (mins && !t.pinned && !t.sleeping && !isTabKeptAwake(t, state) && (now - t.lastAccessed) > mins * 60000) {
          sleepTab(t, false);
        }
      }
      if (autoClosedCount > 0) {
        toast(`Closed ${autoClosedCount} inactive tab${autoClosedCount > 1 ? "s" : ""} · Undo (Ctrl+Shift+T)`);
      }
    });
  }
}, 45000);

// IPC Handlers (routed to the calling BrowserWindow's ProfileContext)
ipcMain.handle("argon:getState", (e) => withContext(contextForEvent(e), () => publicState()));
ipcMain.handle("argon:getRamUsage", () => getRamUsageMB());
ipcMain.handle("argon:freeRamNow", (e) => withContext(contextForEvent(e), () => freeRamNow()));
ipcMain.handle("argon:createTab", (e, url, opts) => withContext(contextForEvent(e), () => createTab(url, opts)));
ipcMain.handle("argon:newWindow", (e) => withContext(contextForEvent(e), () => { openWindowForProfile(currentProfileId, { forceNew: true }); }));
ipcMain.handle("argon:navigateTab", (e, id, url) => withContext(contextForEvent(e), () => navigateTab(id, url)));
ipcMain.handle("argon:activateTab", (e, id) => withContext(contextForEvent(e), () => activateTab(id)));
ipcMain.handle("argon:closeTab", (e, id) => withContext(contextForEvent(e), () => closeTab(id, "manual")));
ipcMain.handle("argon:closeOtherTabs", (e, keepId) => withContext(contextForEvent(e), () => {
  const keep = state.tabs.find(t => t.id === keepId);
  if (!keep) return;
  for (const t of [...state.tabs]) {
    if (t.id !== keepId && !t.pinned && t.spaceId === keep.spaceId) closeTab(t.id, "manual");
  }
}));
ipcMain.handle("argon:closeInactiveNow", (e) => withContext(contextForEvent(e), () => {
  const eligible = getEligibleInactiveTabs();
  if (!eligible.length) { toast("No eligible inactive tabs to close"); return 0; }
  for (const t of eligible) closeTab(t.id, "auto-inactive");
  toast(`Closed ${eligible.length} inactive tab${eligible.length > 1 ? "s" : ""} · Undo (Ctrl+Shift+T)`);
  return eligible.length;
}));
ipcMain.handle("argon:duplicateTab", (e, id) => withContext(contextForEvent(e), () => {
  const t = state.tabs.find(x => x.id === id);
  if (t) createTab(t.url, { spaceId: t.spaceId, isPrivate: t.isPrivate, active: true });
}));
ipcMain.handle("argon:moveTabToSpace", (e, id, spaceId) => withContext(contextForEvent(e), () => {
  const t = state.tabs.find(x => x.id === id);
  if (t && state.spaces.some(s => s.id === spaceId)) {
    t.spaceId = spaceId;
    if (state.activeTabId === id) switchSpace(spaceId);
    else broadcastState(true);
  }
}));
ipcMain.handle("argon:reorderTabs", (e, fromId, toId) => withContext(contextForEvent(e), () => {
  const fi = state.tabs.findIndex(t => t.id === fromId);
  const ti = state.tabs.findIndex(t => t.id === toId);
  if (fi === -1 || ti === -1 || fi === ti) return;
  const [moved] = state.tabs.splice(fi, 1);
  state.tabs.splice(ti, 0, moved);
  broadcastState(true);
}));
ipcMain.handle("argon:sleepTabNow", (e, id) => withContext(contextForEvent(e), () => {
  const t = state.tabs.find(x => x.id === id);
  if (t) { sleepTab(t, true); toast(`Slept "${t.title}"`); }
}));
ipcMain.handle("argon:reopenClosed", (e, index) => withContext(contextForEvent(e), () => reopenClosedTab(index)));
ipcMain.handle("argon:clearClosed", (e) => withContext(contextForEvent(e), () => { state.closedStack = []; savePersisted(true); broadcastState(true); }));
ipcMain.handle("argon:chromeEditing", (event, value) => withContext(contextForEvent(event), () => { if (event.sender === mainWin.webContents) chromeEditing = !!value; }));
ipcMain.handle("argon:pinTab", (e, id, pinned, scope, folderId) => withContext(contextForEvent(e), () => {
  const t = state.tabs.find(x => x.id === id);
  if (t && !t.isPrivate) { t.pinned = !!pinned; if (scope) t.pinScope = scope; t.pinFolderId = folderId || null; broadcastState(true); }
}));
ipcMain.handle("argon:muteTab", (e, id) => withContext(contextForEvent(e), () => {
  const t = state.tabs.find(x => x.id === id);
  const v = views.get(id);
  if (t && v) { t.muted = !t.muted; v.webContents.setAudioMuted(t.muted); broadcastState(true); }
}));
ipcMain.handle("argon:nav", (e, action, index) => withContext(contextForEvent(e), () => {
  const tab = getTargetWebTab();
  if (!tab) return;
  const wc = views.get(tab.id).webContents;
  if (action === "back") {
    if (wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
    else if (tab.spawnedFromLink) closeTab(tab.id);
  } else if (action === "forward" && wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
  else if (action === "reload") wc.reload();
  else if (action === "goto" && typeof index === "number") wc.navigationHistory.goToIndex(index);
}));
ipcMain.handle("argon:getNavHistory", (e) => withContext(contextForEvent(e), () => {
  const tab = getTargetWebTab();
  if (!tab) return [];
  const nh = views.get(tab.id).webContents.navigationHistory;
  const out = [];
  for (let i = 0; i < nh.length(); i++) {
    const entry = nh.getEntryAtIndex(i);
    out.push({ index: i, title: entry.title || entry.url, url: entry.url, active: i === nh.getActiveIndex() });
  }
  return out;
}));
ipcMain.handle("argon:toggleMedia", (e, id) => withContext(contextForEvent(e), () => {
  const v = views.get(id);
  if (v) v.webContents.executeJavaScript("document.querySelectorAll('video,audio').forEach(m=>m.paused?m.play():m.pause())").catch(() => {});
}));
ipcMain.handle("argon:switchSpace", (e, id) => withContext(contextForEvent(e), () => switchSpace(id)));
ipcMain.handle("argon:addSpace", (e, name, color, emoji, isolated) => withContext(contextForEvent(e), () => {
  const sp = { id: "s" + Date.now(), name: String(name || "Space").slice(0, 24), color: color || "#e4e4e7", emoji: String(emoji || "").slice(0, 4), isolated: !!isolated };
  state.spaces.push(sp); savePersisted(); switchSpace(sp.id);
}));
ipcMain.handle("argon:updateSpace", (e, id, patch) => withContext(contextForEvent(e), () => {
  const sp = state.spaces.find(s => s.id === id);
  if (!sp || !patch) return;
  if (patch.name) sp.name = String(patch.name).slice(0, 24);
  if (patch.color) sp.color = patch.color;
  if (patch.emoji !== undefined) sp.emoji = String(patch.emoji).slice(0, 4);
  if (typeof patch.isolated === "boolean") sp.isolated = patch.isolated;
  savePersisted(); broadcastState(true);
}));
ipcMain.handle("argon:deleteSpace", (e, id) => withContext(contextForEvent(e), () => {
  if (state.spaces.length <= 1) return;
  state.spaces = state.spaces.filter(s => s.id !== id);
  if (state.currentSpace === id) state.currentSpace = state.spaces[0].id;
  savePersisted(); switchSpace(state.currentSpace);
}));
ipcMain.handle("argon:toggleSplit", (e, tabId) => withContext(contextForEvent(e), () => toggleSplit(tabId)));
ipcMain.handle("argon:setSplitRatio", (e, ratio) => withContext(contextForEvent(e), () => { state.splitRatios[state.currentSpace] = Math.max(0.22, Math.min(0.78, Number(ratio) || 0.5)); savePersisted(); layoutViews(); }));
ipcMain.handle("argon:openGlance", (e, url) => withContext(contextForEvent(e), () => openGlance(url)));
ipcMain.handle("argon:closeGlance", (e) => withContext(contextForEvent(e), () => closeGlance()));
ipcMain.handle("argon:promoteGlance", (e) => withContext(contextForEvent(e), () => promoteGlance()));
ipcMain.handle("argon:glanceNav", (e, action) => withContext(contextForEvent(e), () => {
  if (!glanceView) return;
  const wc = glanceView.webContents;
  if (action === "back" && wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
  else if (action === "forward" && wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
  else if (action === "reload") wc.reload();
}));

// Privacy & Ad Blocker
ipcMain.handle("argon:toggleSiteAdBlock", (e, host) => withContext(contextForEvent(e), () => {
  if (!host) return;
  if (state.adBlockPausedSites.includes(host)) { state.adBlockPausedSites = state.adBlockPausedSites.filter(h => h !== host); toast(`Ad Blocker enabled on ${host}`); }
  else { state.adBlockPausedSites.push(host); toast(`Ad Blocker paused on ${host}`); }
  savePersisted();
  const tab = getTargetWebTab();
  if (tab) views.get(tab.id).webContents.reload();
  broadcastState(true);
}));
ipcMain.handle("argon:addCustomBlockDomain", (e, domain) => withContext(contextForEvent(e), () => {
  const clean = String(domain || "").trim().toLowerCase().replace(/^https?:\/\//, "").split("/")[0];
  if (!clean || !clean.includes(".")) return;
  if (!state.customBlockedDomains.includes(clean)) { state.customBlockedDomains.push(clean); savePersisted(); broadcastState(true); toast(`Blocking ${clean}`); }
}));
ipcMain.handle("argon:removeCustomBlockDomain", (e, domain) => withContext(contextForEvent(e), () => {
  state.customBlockedDomains = state.customBlockedDomains.filter(d => d !== domain);
  savePersisted(); broadcastState(true);
}));
ipcMain.handle("argon:clearBrowsingData", (e) => withContext(contextForEvent(e), async () => {
  state.history = [];
  const pid = sanitizeProfileId(currentProfileId);
  for (const sp of state.spaces) {
    const part = sp.isolated ? `persist:argon-p-${pid}-space-${sp.id}` : `persist:argon-p-${pid}-shared`;
    const ses = session.fromPartition(part);
    await ses.clearCache().catch(() => {});
    await ses.clearStorageData().catch(() => {});
  }
  savePersisted(); broadcastState(true); toast("Cleared cookies, cache, storage & history");
}));
ipcMain.handle("argon:installUBlock", (e, variant) => withContext(contextForEvent(e), () => installChromeStoreExtension(variant === "classic" ? "cjpalhdlnbpafiamejdnhcphjbkeiagm" : "ddkjiahejlhfcafbddmgiahcphecmpfh")));

// Custom CSS Per Website IPC Handlers (Issue 2)
ipcMain.handle("argon:getCustomCss", (e, host) => withContext(contextForEvent(e), () => {
  const clean = normalizeHost(host);
  return clean && Array.isArray(state.customCss[clean]) ? state.customCss[clean] : [];
}));
ipcMain.handle("argon:saveCustomCss", (e, host, rules) => withContext(contextForEvent(e), async () => {
  const clean = normalizeHost(host);
  if (!clean || !Array.isArray(rules)) return { ok: false, error: "Invalid domain or rules" };
  const sanitized = [];
  for (const r of rules) {
    if (!r || typeof r.css !== "string") continue;
    const v = validateCustomCss(r.css);
    if (!v.valid) return { ok: false, error: v.error };
    if (r.css.trim()) {
      sanitized.push({
        id: String(r.id || ("cc_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5))),
        name: String(r.name || "Custom Rule").slice(0, 40),
        css: r.css,
        enabled: r.enabled !== false
      });
    }
  }
  if (sanitized.length) state.customCss[clean] = sanitized;
  else delete state.customCss[clean];
  savePersisted();
  await clearPreviewCustomCssForHost(clean);
  broadcastState(true);
  toast(`Saved Custom CSS for ${clean}`);
  return { ok: true };
}));
ipcMain.handle("argon:previewCustomCss", (e, host, cssText) => withContext(contextForEvent(e), async () => {
  await applyPreviewCustomCssForHost(host, cssText);
  return { ok: true };
}));
ipcMain.handle("argon:clearPreviewCustomCss", (e, host) => withContext(contextForEvent(e), async () => {
  await clearPreviewCustomCssForHost(host);
  return { ok: true };
}));

// Folders & Groups
ipcMain.handle("argon:addPinFolder", (e, name, feedUrl) => withContext(contextForEvent(e), async () => {
  const f = { id: "pf_" + Date.now(), spaceId: state.currentSpace, name: String(name || "Folder").slice(0, 24), collapsed: false, feedUrl: feedUrl || "", feedItems: [] };
  state.pinFolders.push(f); savePersisted(); broadcastState(true);
  if (f.feedUrl) await refreshLiveFolder(f.id);
}));
ipcMain.handle("argon:togglePinFolder", (e, id) => withContext(contextForEvent(e), () => { const f = state.pinFolders.find(x => x.id === id); if (f) { f.collapsed = !f.collapsed; savePersisted(); broadcastState(true); } }));
ipcMain.handle("argon:deletePinFolder", (e, id) => withContext(contextForEvent(e), () => { state.pinFolders = state.pinFolders.filter(x => x.id !== id); state.tabs.forEach(t => { if (t.pinFolderId === id) t.pinFolderId = null; }); savePersisted(); broadcastState(true); }));
ipcMain.handle("argon:refreshLiveFolder", (e, id) => withContext(contextForEvent(e), () => refreshLiveFolder(id)));
ipcMain.handle("argon:addTabGroup", (e, name, color, tabIds) => withContext(contextForEvent(e), () => {
  const g = { id: "tg_" + Date.now(), spaceId: state.currentSpace, name: String(name || "Group").slice(0, 24), color: color || "#a1a1aa", collapsed: false };
  state.tabGroups.push(g);
  if (Array.isArray(tabIds)) tabIds.forEach(tid => { const t = state.tabs.find(x => x.id === tid); if (t) t.groupId = g.id; });
  savePersisted(); broadcastState(true);
}));
ipcMain.handle("argon:toggleTabGroup", (e, id) => withContext(contextForEvent(e), () => { const g = state.tabGroups.find(x => x.id === id); if (g) { g.collapsed = !g.collapsed; savePersisted(); broadcastState(true); } }));
ipcMain.handle("argon:assignTabGroup", (e, tabId, groupId) => withContext(contextForEvent(e), () => { const t = state.tabs.find(x => x.id === tabId); if (t) { t.groupId = groupId || null; broadcastState(true); } }));

// Page Tools & PDF Viewer
ipcMain.handle("argon:suggest", (e, q) => withContext(contextForEvent(e), () => fetchSuggestions(q)));
function validSearchTemplate(value) {
  try { return typeof value === "string" && value.includes("%s") && new URL(value.replace("%s","test")).protocol === "https:"; } catch { return false; }
}
ipcMain.handle("argon:saveSearchConfig", (event, config) => withContext(contextForEvent(event), () => {
  if (event.sender !== mainWin.webContents || !config || !Array.isArray(config.providers) || !Array.isArray(config.shortcuts)) return false;
  const valid = list => list.length <= 50 && list.every(x => x && typeof x.name === "string" && x.name.trim() && typeof x.kw === "string" && /^[a-z0-9_-]+$/i.test(x.kw) && validSearchTemplate(x.url)) && new Set(list.map(x => x.kw.toLowerCase())).size === list.length;
  if (!valid(config.providers) || !valid(config.shortcuts)) return false;
  state.settings.customProviders = config.providers; state.siteShortcuts = config.shortcuts;
  if (state.settings.searchEngine.startsWith("custom:") && !config.providers.some(x => "custom:"+x.kw === state.settings.searchEngine)) state.settings.searchEngine = "duckduckgo";
  savePersisted(); broadcastState(true); return true;
}));
ipcMain.handle("argon:toggleReader", (e) => withContext(contextForEvent(e), () => runReaderMode()));
ipcMain.handle("argon:capturePage", (e) => withContext(contextForEvent(e), () => captureActivePage()));
ipcMain.handle("argon:zoom", (e, delta) => withContext(contextForEvent(e), () => adjustZoom(delta)));
ipcMain.handle("argon:resetSiteZoom", (e, host) => withContext(contextForEvent(e), () => { if (typeof host !== "string") return; delete state.zoomFactors[host]; savePersisted(true); for (const t of state.tabs) { try { if (!t.isPrivate && new URL(t.url).hostname === host) views.get(t.id)?.webContents.setZoomFactor(1); } catch {} } broadcastState(true); }));
ipcMain.handle("argon:translatePage", (e, always) => withContext(contextForEvent(e), () => translateActivePage(always)));
ipcMain.handle("argon:toggleDarkenPage", (e) => withContext(contextForEvent(e), () => toggleDarkenActive()));
ipcMain.handle("argon:startHideElement", (e) => withContext(contextForEvent(e), () => startHideElement()));
ipcMain.handle("argon:undoHideElement", (e) => withContext(contextForEvent(e), () => undoHideElement()));
ipcMain.handle("argon:togglePiP", (e) => withContext(contextForEvent(e), () => togglePiP()));
ipcMain.handle("argon:openDevTools", (e) => withContext(contextForEvent(e), () => openDevTools()));
ipcMain.handle("argon:findInPage", (e, text, opts) => withContext(contextForEvent(e), () => { const t = getTargetWebTab(); if (t && text) views.get(t.id).webContents.findInPage(text, opts || {}); }));
ipcMain.handle("argon:stopFind", (e) => withContext(contextForEvent(e), () => { const t = getTargetWebTab(); if (t) views.get(t.id).webContents.stopFindInPage("clearSelection"); }));
ipcMain.handle("argon:openPdfDialog", (e) => withContext(contextForEvent(e), () => openPdfFileDialog()));
ipcMain.handle("argon:loadPdfFile", (e, p) => withContext(contextForEvent(e), () => loadPdfIntoViewer(p)));
ipcMain.handle("argon:exportSanAiPdf", (e, htmlBody, title) => withContext(contextForEvent(e), () => exportSanAiPdf(htmlBody, title)));

// Bookmarks, History, Downloads, Extensions
ipcMain.handle("argon:toggleBookmark", (e) => withContext(contextForEvent(e), () => toggleBookmarkForActive()));
ipcMain.handle("argon:removeBookmark", (e, url) => withContext(contextForEvent(e), () => { state.bookmarks = state.bookmarks.filter(b => b.url !== url); savePersisted(); broadcastState(true); }));
ipcMain.handle("argon:clearHistory", (e, since = 0) => withContext(contextForEvent(e), () => { state.history = state.history.filter(h => h.visitedAt < since); savePersisted(true); broadcastState(true); toast("History cleared"); }));
ipcMain.handle("argon:removeHistory", (e, url) => withContext(contextForEvent(e), () => { state.history = state.history.filter(h => h.url !== url); savePersisted(true); broadcastState(true); }));
ipcMain.handle("argon:downloadAction", (event, id, action) => withContext(contextForEvent(event), () => {
  if (event.sender !== mainWin.webContents) return;
  const d = state.downloads.find(x => x.id === id); if (!d) return;
  const item = downloadItems.get(id);
  const selected = state.tabs.find(t => t.id === state.activeTabId); if (!!selected?.isPrivate !== !!d.private) return;
  if (action === "pause" && item && !item.isPaused()) item.pause();
  if (action === "resume" && item && item.canResume()) item.resume();
  if (action === "cancel" && item) item.cancel();
  if (action === "retry" && !item && /^https?:\/\//i.test(d.url)) {
    const active = state.tabs.find(t => t.id === state.activeTabId);
    if (!!active?.isPrivate === !!d.private) session.fromPartition(getPartition(active?.spaceId || state.currentSpace, !!d.private, 0, currentProfileId)).downloadURL(d.url);
  }
  if (action === "open" && d.state === "completed" && d.savePath) shell.openPath(d.savePath);
  if (action === "reveal" && d.state === "completed" && d.savePath) shell.showItemInFolder(d.savePath);
  broadcastState(true);
}));
ipcMain.handle("argon:clearDownloads", (e) => withContext(contextForEvent(e), () => { const priv = !!state.tabs.find(t => t.id === state.activeTabId)?.isPrivate; state.downloads = state.downloads.filter(d => d.private !== priv || downloadItems.has(d.id)); savePersisted(true); broadcastState(true); }));
ipcMain.handle("argon:openDownload", (_, p) => { if (p) shell.openPath(p); });
ipcMain.handle("argon:showDownload", (_, p) => { if (p) shell.showItemInFolder(p); });
ipcMain.handle("argon:openChromeWebStore", (e) => withContext(contextForEvent(e), () => createTab("https://chromewebstore.google.com/", { active: true })));
ipcMain.handle("argon:installStoreExtension", (e, input) => withContext(contextForEvent(e), () => installChromeStoreExtension(input)));
ipcMain.handle("argon:loadExtension", (e) => withContext(contextForEvent(e), async () => {
  const res = await dialog.showOpenDialog(mainWin, { properties: ["openDirectory"], title: "Select unpacked Chrome extension folder" });
  if (res.canceled || !res.filePaths.length) return;
  const dir = res.filePaths[0];
  if (!state.extensionPaths.includes(dir)) state.extensionPaths.push(dir);
  savePersisted(); await loadAllSavedExtensions(); toast("Loaded extension");
}));
ipcMain.handle("argon:removeExtension", (e, id) => withContext(contextForEvent(e), async () => {
  const ext = state.loadedExtensions.find(x => x.id === id);
  if (ext) { state.extensionPaths = state.extensionPaths.filter(p => p !== ext.path); savePersisted(); await loadAllSavedExtensions(); toast(`Removed ${ext.name}`); }
}));

// Real Import & Sync
ipcMain.handle("argon:importBrowser", (e, browserId) => withContext(contextForEvent(e), () => { const r = importChromiumBookmarks(browserId); toast(r.msg); return r; }));
ipcMain.handle("argon:importHtmlBookmarks", (e) => withContext(contextForEvent(e), () => importHtmlBookmarks()));
ipcMain.handle("argon:exportHtmlBookmarks", (e) => withContext(contextForEvent(e), () => exportHtmlBookmarks()));
ipcMain.handle("argon:pickSyncFolder", (e) => withContext(contextForEvent(e), async () => {
  const res = await dialog.showOpenDialog(mainWin, { properties: ["openDirectory"], title: "Choose Sync Folder (Dropbox, OneDrive, iCloud Drive, or Local)" });
  if (res.canceled || !res.filePaths.length) return;
  state.settings.syncFolder = res.filePaths[0];
  mergeFromSyncFolder(true);
  startSyncWatcher();
  toast("Live Folder Sync connected");
}));
ipcMain.handle("argon:syncNow", (e) => withContext(contextForEvent(e), () => mergeFromSyncFolder(false)));

ipcMain.handle("argon:pickWallImage", (e) => withContext(contextForEvent(e), async () => {
  const res = await dialog.showOpenDialog(mainWin, { properties: ["openFile"], filters: [{ name: "Images & GIFs", extensions: ["png", "jpg", "jpeg", "webp", "gif"] }] });
  if (res.canceled || !res.filePaths.length) return null;
  try {
    const buf = fs.readFileSync(res.filePaths[0]);
    const ext = path.extname(res.filePaths[0]).slice(1).toLowerCase() || "png";
    const mime = ext === "jpg" ? "jpeg" : (ext === "gif" ? "gif" : ext);
    const dataUrl = `data:image/${mime};base64,${buf.toString("base64")}`;
    state.settings.newTabWallImage = dataUrl; state.settings.newTabWall = "image";
    savePersisted(); broadcastState(true); return dataUrl;
  } catch (err) { return null; }
}));

// Keep Awake / Never Sleep IPC Handlers (Issue 3)
ipcMain.handle("argon:toggleKeepAwake", (e, host) => withContext(contextForEvent(e), () => {
  const clean = normalizeHost(host);
  if (!clean) return;
  if (state.keepAwakeDomains.includes(clean)) {
    state.keepAwakeDomains = state.keepAwakeDomains.filter(d => d !== clean);
    toast(`Allowed ${clean} to sleep`);
  } else {
    state.keepAwakeDomains.push(clean);
    toast(`Keeping ${clean} awake`);
  }
  savePersisted(); broadcastState(true);
}));
ipcMain.handle("argon:toggleTabNeverSleep", (e, tabId) => withContext(contextForEvent(e), () => {
  const t = state.tabs.find(x => x.id === tabId);
  if (!t) return;
  t.neverSleep = !t.neverSleep;
  toast(t.neverSleep ? `Keeping "${t.title}" awake` : `Allowed "${t.title}" to sleep`);
  broadcastState(true);
}));

// Browser Profiles IPC Handlers (Issue 5)
ipcMain.handle("argon:createProfile", (e, name, iconStr, color) => {
  const id = "prof_" + Date.now();
  const prof = {
    id,
    name: String(name || "New Profile").trim().slice(0, 28) || "New Profile",
    icon: String(iconStr || "👤").trim().slice(0, 4) || "👤",
    color: /^#[0-9a-f]{6}$/i.test(String(color || "")) ? color : "#3b82f6",
    createdAt: Date.now()
  };
  profileRegistry.profiles.push(prof);
  saveProfileRegistry();
  openWindowForProfile(id, { forceNew: true });
  for (const ctx of windowContexts.values()) withContext(ctx, () => broadcastState(true));
  return prof;
});
ipcMain.handle("argon:updateProfile", (_, id, patch) => {
  const prof = profileRegistry.profiles.find(p => p.id === id);
  if (!prof || !patch) return;
  if (patch.name) prof.name = String(patch.name).trim().slice(0, 28);
  if (patch.icon !== undefined) prof.icon = String(patch.icon).trim().slice(0, 4) || "👤";
  if (patch.color && /^#[0-9a-f]{6}$/i.test(patch.color)) prof.color = patch.color;
  saveProfileRegistry();
  for (const ctx of windowContexts.values()) withContext(ctx, () => broadcastState(true));
});
ipcMain.handle("argon:switchProfile", (_, id, openInNewWindow = false) => {
  if (!profileRegistry.profiles.some(p => p.id === id)) return;
  openWindowForProfile(id, { forceNew: !!openInNewWindow });
  for (const ctx of windowContexts.values()) withContext(ctx, () => broadcastState(true));
});
ipcMain.handle("argon:deleteProfile", async (_, id) => {
  if (profileRegistry.profiles.length <= 1) return { ok: false, msg: "Cannot delete the only profile" };
  const pid = sanitizeProfileId(id);
  const idx = profileRegistry.profiles.findIndex(p => p.id === pid);
  if (idx === -1) return { ok: false, msg: "Profile not found" };

  // Close any open windows belonging to this profile first
  for (const ctx of [...windowContexts.values()]) {
    if (ctx.profileId === pid && ctx.mainWin && !ctx.mainWin.isDestroyed()) {
      ctx.mainWin.close();
    }
  }
  profileRegistry.profiles.splice(idx, 1);
  if (profileRegistry.activeProfileId === pid) {
    profileRegistry.activeProfileId = profileRegistry.profiles[0].id;
  }
  saveProfileRegistry();
  try {
    await session.fromPartition(`persist:argon-p-${pid}-shared`).clearStorageData().catch(() => {});
    fs.rmSync(profileDir(pid), { recursive: true, force: true });
  } catch (e) {}
  if (!windowContexts.size) openWindowForProfile(profileRegistry.activeProfileId);
  for (const ctx of windowContexts.values()) withContext(ctx, () => broadcastState(true));
  return { ok: true };
});
ipcMain.handle("argon:setAskProfileOnStartup", (_, val) => {
  profileRegistry.askOnStartup = !!val;
  saveProfileRegistry();
  for (const ctx of windowContexts.values()) withContext(ctx, () => broadcastState(true));
});

function applySettingEffects(k, v) {
  if (k === "glass" || k === "theme") applyWindowMaterial();
  if (k === "layout") hoverExpanded = false;
  if (k === "glanceTrigger") { for (const view of views.values()) view.webContents.send("argon:glanceTrigger", v); }
  if (k === "darkenLightPages") { for (const view of views.values()) view.webContents.send("argon:applyDarken", !!v); }
  if (k === "cosmeticAdBlock") { for (const view of views.values()) view.webContents.send("argon:applyCosmeticAds", !!v); }
  if (k === "killPageAnimations") { for (const view of views.values()) view.webContents.send("argon:applyKillAnimations", !!v); }
  if (k === "customScrollbar") { for (const [id, view] of views.entries()) syncScrollbarCssForView(id, view.webContents); }
}

ipcMain.handle("argon:saveSetting", (e, k, v) => withContext(contextForEvent(e), () => { const prior=state.settings[k]; state.settings[k]=v; if (!savePersisted()) { state.settings[k]=prior; throw new Error("Could not save local settings"); } applySettingEffects(k,v); layoutViews(); broadcastState(true); }));
ipcMain.handle("argon:saveSettingsBatch", (e, patch) => withContext(contextForEvent(e), () => {
  if (!patch || typeof patch !== "object") return;
  for (const [k, v] of Object.entries(patch)) { state.settings[k] = v; applySettingEffects(k, v); }
  savePersisted(); layoutViews(); broadcastState(true);
}));
ipcMain.handle("argon:applyPreset", (e, preset) => withContext(contextForEvent(e), () => {
  hoverExpanded = false;
  if (preset === "arc") Object.assign(state.settings, { layout: "sidebar", sidebarSide: "left", roundedCard: true, glass: "liquid", theme: "dark", roomy: false });
  else if (preset === "top") Object.assign(state.settings, { layout: "top", roundedCard: false, glass: "translucent" });
  else if (preset === "minimal") Object.assign(state.settings, { layout: "sidebar", roundedCard: true, glass: "solid", theme: "dark", bookmarksMode: "off" });
  savePersisted(); applyWindowMaterial(); layoutViews(); broadcastState(true);
}));
ipcMain.handle("argon:setSidebarWidth", (e, w) => withContext(contextForEvent(e), () => { state.settings.sidebarWidth = Math.max(180, Math.min(420, Number(w) || 244)); layoutViews(); }));
ipcMain.handle("argon:setHoverExpand", (e, expanded) => withContext(contextForEvent(e), () => { if (state.settings.layout !== "icons") return; hoverExpanded = !!expanded; layoutViews(); }));
ipcMain.handle("argon:setOverlayOpen", (e, open) => withContext(contextForEvent(e), () => { overlayOpen = !!open; layoutViews(); }));
ipcMain.handle("argon:winControl", (e, cmd) => withContext(contextForEvent(e), () => {
  if (!mainWin) return;
  if (cmd === "min") mainWin.minimize();
  else if (cmd === "max") mainWin.isMaximized() ? mainWin.unmaximize() : mainWin.maximize();
  else if (cmd === "close") mainWin.close();
  else if (cmd === "fullscreen") mainWin.setFullScreen(!mainWin.isFullScreen());
}));

ipcMain.handle("argon:getPageConfig", (e, host) => withContext(contextForWebContents(e.sender), () => ({
  glanceTrigger: state.settings.glanceTrigger,
  hiddenSelectors: state.hiddenSelectors[host] || [],
  darken: !!state.settings.darkenLightPages || !!state.darkenSites[host],
  cosmeticAdBlock: !!state.settings.adBlock && !!state.settings.cosmeticAdBlock && !state.adBlockPausedSites.includes(host),
  killPageAnimations: !!state.settings.killPageAnimations,
  lazyLoadMedia: !!state.settings.lazyLoadMedia
})));

ipcMain.on("argon:glance", (e, url) => withContext(contextForWebContents(e.sender), () => openGlance(url)));
ipcMain.on("argon:swipeBack", (e) => withContext(contextForWebContents(e.sender), () => {
  const tab = getTargetWebTab();
  if (!tab) return;
  const v = views.get(tab.id);
  if (v.webContents.navigationHistory.canGoBack()) v.webContents.navigationHistory.goBack();
  else if (tab.spawnedFromLink) closeTab(tab.id);
}));
ipcMain.on("argon:hideSelector", (event, { host, selector }) => withContext(contextForWebContents(event.sender), () => {
  if (!host || !selector) return;
  if (!state.hiddenSelectors[host]) state.hiddenSelectors[host] = [];
  if (!state.hiddenSelectors[host].includes(selector)) state.hiddenSelectors[host].push(selector);
  savePersisted();
  event.sender.send("argon:applyHidden", state.hiddenSelectors[host]);
  toast(`Hidden element on ${host}`);
}));
ipcMain.on("argon:progress", (event, pct) => withContext(contextForWebContents(event.sender), () => {
  for (const [id, v] of views.entries()) {
    if (v.webContents === event.sender) {
      const t = state.tabs.find(x => x.id === id);
      if (t) { t.progress = pct; if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send("argon:progress", { id, pct }); }
      break;
    }
  }
}));
ipcMain.on("argon:pipState", (event, active) => withContext(contextForWebContents(event.sender), () => {
  for (const [id, v] of views.entries()) {
    if (v.webContents === event.sender) {
      const t = state.tabs.find(x => x.id === id);
      if (t) { t.pipActive = !!active; broadcastState(true); }
      break;
    }
  }
}));

app.whenReady().then(createMainWindow);
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
