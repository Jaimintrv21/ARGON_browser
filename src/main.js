const { app, BrowserWindow, WebContentsView, ipcMain, session, dialog, shell, safeStorage, nativeTheme, screen, Tray, Menu, nativeImage } = require("electron");
const path = require("path");
const fs = require("fs");
const https = require("https");
const http = require("http");
const zlib = require("zlib");
const dns = require("dns");
const net = require("net");

// Phase 3 modular services
const { hostOf: normalizeHost } = require("./lib/url-policy");
const { resolveLocalPdf } = require("./lib/local-pdf");
const { runPageTool } = require("./lib/mcp-page-tools");
const { readSyncFile, toSyncable } = require("./lib/sync-schema");
const { hostOfSender, isSafeSelector, hiddenFor, addHidden } = require("./lib/hide-rules");
const { sidebarLayout, sidebarMode, expandedBounds, expandedWidth, topInset, EXPANDED_DEFAULT, EXPANDED_MIN, EXPANDED_MAX, TOP_BAR_H } = require("./lib/sidebar-layout");
const { summarize: summarizeMemory } = require("./lib/mem-metrics");
const ramMode = require("./lib/ram-mode");
// Issue #59: state is written atomically and read with a backup fallback, and the catch
// blocks in these paths report instead of swallowing.
const { writeJsonAtomic, readJsonWithBackup, logError } = require("./lib/atomic-json");
// Issue #58: plain folder sync is opt-in only, and never carries keys, tokens or custom CSS.
const syncPolicy = require("./lib/sync-policy");
// Issue #51 R6: the per-page config depends only on the host and on settings, so compute it
// once per host instead of on every navigation.
const { createPageConfigCache } = require("./lib/page-config-cache");
// Issue #52 R7/R9: one sleep policy, and pressure judged from Argon own footprint as well as
// from free system RAM.
const memoryPressure = require("./lib/memory-pressure");
// Issue #50 R5: an isolated space gets its extensions when it first has a tab, not at startup.
const extSessions = require("./lib/extension-sessions");
const passkeysSvc = require("./services/passkeys");
const passwordMgrSvc = require("./services/password-managers");
const biometricsSvc = require("./services/biometrics");
const trackingSvc = require("./services/tracking-protection");
const e2eeSyncSvc = require("./services/e2ee-sync");
const mcpSvc = require("./services/mcp-server");
const handoffSvc = require("./services/handoff");
const extMgr = require("./services/extensions-manager");

const USER_DATA = app.getPath("userData");
const LEGACY_DATA_FILE = path.join(USER_DATA, "argon-state.json");
const LEGACY_EXT_DIR = path.join(USER_DATA, "extensions");
const PROFILES_DIR = path.join(USER_DATA, "profiles");
const PROFILES_FILE = path.join(USER_DATA, "profiles.json");

// Windows taskbar grouping, pinning & notifications require a stable AppUserModelId (Loop 6)
try {
  if (process.platform === "win32" && typeof app.setAppUserModelId === "function") {
    app.setAppUserModelId(app.isPackaged ? "com.argon.browser" : process.execPath);
  }
} catch (e) {}

// SEC-04: dangerous file extensions that require a confirmation dialog before opening
const DANGEROUS_EXTENSIONS = new Set([
  "exe", "msi", "bat", "cmd", "com", "scr", "ps1", "psm1",
  "vbs", "vbe", "js", "jse", "wsf", "wsh", "hta", "lnk",
  "url", "jar", "reg", "dll", "appx", "msix", "iso", "img"
]);

// SEC-04: check that a resolved path is inside the downloads directory
function isInsideDownloadsDir(filePath) {
  const downloadsDir = app.getPath("downloads");
  const resolved = path.resolve(filePath);
  const resolvedDir = path.resolve(downloadsDir);
  // Case-insensitive comparison on Windows
  if (process.platform === "win32") {
    return resolved.toLowerCase().startsWith(resolvedDir.toLowerCase() + path.sep) ||
           resolved.toLowerCase() === resolvedDir.toLowerCase();
  }
  return resolved.startsWith(resolvedDir + path.sep) || resolved === resolvedDir;
}

function resolveAppIconPath(preferPng = false) {
  const fileName = (process.platform === "win32" && !preferPng) ? "icon.ico" : "icon.png";
  const candidates = [
    process.resourcesPath ? path.join(process.resourcesPath, "app.asar.unpacked", "assets", fileName) : "",
    process.resourcesPath ? path.join(process.resourcesPath, "assets", fileName) : "",
    path.join(__dirname, "..", "assets", fileName),
    path.join(__dirname, "..", "assets", "icon.png")
  ].filter(Boolean);
  for (const p of candidates) {
    try { if (fs.existsSync(p)) return p; } catch (e) {}
  }
  return path.join(__dirname, "..", "assets", fileName);
}

function loadAppIconNativeImage(preferPng = false) {
  const candidates = [
    resolveAppIconPath(preferPng),
    resolveAppIconPath(true),
    path.join(__dirname, "..", "assets", "icon.png"),
    path.join(__dirname, "..", "assets", "icon-1024.png"),
    path.join(__dirname, "..", "assets", "icon.ico")
  ];
  for (const p of candidates) {
    try {
      if (!p || !fs.existsSync(p)) continue;
      const img = nativeImage.createFromPath(p);
      if (img && !img.isEmpty()) return img;
    } catch (e) { /* Issue #59: try the next icon path. A missing icon is cosmetic. */ }
  }
  return null;
}

// Read-only local Windows PC Desktop Wallpaper loader (ZERO registry edits, ZERO network!)
let cachedSysWall = { path: "", mtimeMs: 0, dataUrl: "" };
function detectImageMime(buf) {
  if (!buf || buf.length < 12) return "";
  if (buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) return "image/jpeg";
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47) return "image/png";
  if (buf[0] === 0x42 && buf[1] === 0x4D) return "image/bmp";
  if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  return "";
}

let desktopFit = "fill";
function readDesktopFit(changed) {
  if (process.platform !== "win32") return;
  require("node:child_process").execFile("reg.exe", ["query", "HKCU\\Control Panel\\Desktop"], {windowsHide:true, timeout:2500}, (error,out) => {
    if (error) return;
    const style = out.match(/WallpaperStyle\s+REG_SZ\s+(\d+)/i)?.[1];
    desktopFit = /TileWallpaper\s+REG_SZ\s+1\b/i.test(out) ? "tile" :
      ({"0":"center","2":"stretch","6":"fit","10":"fill"}[style] || "fill");
    changed();
  });
}
function wallpaperGeometry(win) {
  const content = win.getContentBounds();
  const display = screen.getDisplayMatching(content);
  const {x,y,width,height} = display.bounds;
  return {left:x-content.x, top:y-content.y,width,height,scale:display.scaleFactor,fit:desktopFit};
}
function readSystemWallpaperDataUrl(force = false) {
  if (process.platform !== "win32") return "";
  try {
    const appData = process.env.APPDATA || "";
    const candidates = [
      path.join(appData, "Microsoft", "Windows", "Themes", "TranscodedWallpaper")
    ];
    const cachedDir = path.join(appData, "Microsoft", "Windows", "Themes", "CachedFiles");
    if (fs.existsSync(cachedDir)) {
      const files = fs.readdirSync(cachedDir)
        .map(f => path.join(cachedDir, f))
        .filter(fp => { try { return fs.statSync(fp).isFile(); } catch { return false; } })
        .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
      if (files.length) candidates.push(files[0]);
    }
    for (const fp of candidates) {
      if (!fs.existsSync(fp)) continue;
      const st = fs.statSync(fp);
      if (!st.isFile() || st.size === 0 || st.size > 14 * 1024 * 1024) continue;
      if (!force && cachedSysWall.path === fp && cachedSysWall.mtimeMs === st.mtimeMs && cachedSysWall.dataUrl) {
        return cachedSysWall.dataUrl;
      }
      let dataUrl = "";
      try {
        const ni = nativeImage.createFromPath(fp);
        if (ni && !ni.isEmpty()) {
          const sz = ni.getSize();
          const scaled = sz.width > 1920 ? ni.resize({ width: 1920 }) : ni;
          const jpg = scaled.toJPEG(88);
          if (jpg && jpg.length) dataUrl = `data:image/jpeg;base64,${jpg.toString("base64")}`;
        }
      } catch (e) {}
      if (!dataUrl) {
        const buf = fs.readFileSync(fp);
        const mime = detectImageMime(buf) || "image/jpeg";
        dataUrl = `data:${mime};base64,${buf.toString("base64")}`;
      }
      cachedSysWall = { path: fp, mtimeMs: st.mtimeMs, dataUrl };
      return dataUrl;
    }
  } catch (e) {}
  return "";
}

function resolveBundledExtDir(extId) {
  const candidates = [
    process.resourcesPath ? path.join(process.resourcesPath, "app.asar.unpacked", "bundled-extensions", extId) : "",
    process.resourcesPath ? path.join(process.resourcesPath, "bundled-extensions", extId) : "",
    path.join(__dirname, "..", "bundled-extensions", extId)
  ].filter(Boolean);
  for (const p of candidates) {
    try { if (fs.existsSync(path.join(p, "manifest.json"))) return p; } catch (e) {}
  }
  return "";
}

let appTray = null;
function ensureSystemTray() {
  if (appTray) return;
  try {
    const icPath = resolveAppIconPath(process.platform !== "win32");
    const img = nativeImage.createFromPath(icPath);
    if (img.isEmpty()) return;
    appTray = new Tray(process.platform === "darwin" ? img.resize({ width: 16, height: 16 }) : img);
    appTray.setToolTip("Argon Browser");
    const menu = Menu.buildFromTemplate([
      { label: "Show Argon", click: () => { if (mainWin && !mainWin.isDestroyed()) { if (mainWin.isMinimized()) mainWin.restore(); mainWin.show(); mainWin.focus(); } else createMainWindow(); } },
      { label: "New Tab", click: () => { if (mainWin && !mainWin.isDestroyed()) { mainWin.show(); withContext(activeCtx, () => createTab("argon://newtab", { active: true })); } } },
      { type: "separator" },
      { label: "Quit Argon", click: () => app.quit() }
    ]);
    appTray.setContextMenu(menu);
    appTray.on("double-click", () => {
      if (mainWin && !mainWin.isDestroyed()) { if (mainWin.isMinimized()) mainWin.restore(); mainWin.show(); mainWin.focus(); }
    });
  } catch (e) {}
}


// --- Ultra-Low-RAM Chromium Engine Flags ---
// Use Chromium's adaptive heap and process limits instead of forcing four renderers.
// Issue #49 R3: read before the app is ready, because Chromium features are chosen here.
const preBackForwardCache = ramMode.readBackForwardCache([
  path.join(PROFILES_DIR, "default", "argon-state.json"),
  LEGACY_DATA_FILE
]);
app.commandLine.appendSwitch("disk-cache-size", String(64 * 1024 * 1024));
// Issue #49 R3: Low RAM mode turns BackForwardCache off. The default keeps it on, because
// measurement put the saving inside run-to-run noise (see src/lib/ram-mode.js).
for (const [name, value] of ramMode.featureSwitches({ backForwardCache: preBackForwardCache })) {
  app.commandLine.appendSwitch(name, value);
}
app.commandLine.appendSwitch("force-webrtc-ip-handling-policy", "disable_non_proxied_udp");

try {
  const preFile = fs.existsSync(path.join(PROFILES_DIR, "default", "argon-state.json"))
    ? path.join(PROFILES_DIR, "default", "argon-state.json")
    : LEGACY_DATA_FILE;
  if (fs.existsSync(preFile)) {
    const pre = JSON.parse(fs.readFileSync(preFile, "utf8"));
    // SEC-12: removed CDP port switch (exposes all data to local processes; agents use MCP server)
  }
} catch (e) {}

// New profiles start with zero Workspace Tags — only a "+" button shows in Section 3.
const DEFAULT_SPACES = [];

const DEFAULT_SHORTCUTS = [
  { kw: "yt", name: "YouTube", url: "https://www.youtube.com/results?search_query=%s" },
  { kw: "gh", name: "GitHub", url: "https://github.com/search?q=%s" },
  { kw: "w", name: "Wikipedia", url: "https://en.wikipedia.org/w/index.php?search=%s" },
  { kw: "rd", name: "Reddit", url: "https://www.reddit.com/search/?q=%s" },
  { kw: "amz", name: "Amazon", url: "https://www.amazon.com/s?k=%s" }
];

const REQUIRED_DOCK = ["ublock", "bitwarden", "settings"];
const DEFAULT_SETTINGS = {
  onboarded: false,
  theme: "system",          // "light" | "dark" | "system"
  glass: "liquid",          // "liquid" | "translucent" | "solid"
  lgBlur: 0,                // Fixed at 0px in Liquid Glass
  lgLensStrength: 100,      // Fixed at 100% in Liquid Glass (with safe fallback when unsupported/dark)
  translucentTransparency: 100, // 100% default for Clean Translucent
  translucentFrost: 25,     // 25 on 0-100 scale -> 10px blur radius (0-40px)
  lgBlurPx: 0,              // Fixed 0px
  translucentFrostPx: 10,   // Fixed 10px (25/100 * 40px)
  v092GlassDefaultsMigrated: true,
  v093BlurPxMigrated: true,
  v094GlassDefaultsMigrated: true,
  translucentReadability: true,
  solidColor: "",           // Legacy single solid fallback
  solidColorSameInBoth: false,
  solidColorLight: "#E7EAEE",
  solidColorDark: "#14171B",
  ambientBackdrop: "pc-wallpaper",
  pcWallpaperMigrated: true,
  ambientCustomColor: "#2B4C6F",
  ambientImage: "",
  iconStyle: "rounded",       // "rounded" | "outlined" | "sharp"
  iconWeight: 400,            // 100..700
  iconFill: false,
  preinstalledDone: false,
  extDockOrder: [],
  uboAutoInstalled: false,
  accentShade: "blue-gray", // "blue-gray" | "graphite" | "slate" | "silver" | "warm" | "custom"
  customAccent: "",
  cornerRadius: 14,
  cardPadding: 8,
  fontFamily: "system",     // "system" | "serif" | "mono"
  uiDensity: "default",
  customScrollbar: true,
  layout: "sidebar",        // "sidebar" | "icons" | "top"
  sidebarSide: "left",
  autoUpdateExtensions: true,
  sidebarWidth: EXPANDED_DEFAULT,
  dockItems: ["ublock", "dock", "split", "bitwarden", "customize", "settings"],
  extraDockOpen: false,
  sidebarAutoHide: false,
  roundedCard: true,
  tabDisplay: "both",
  roomy: false,
  readProgress: true,
  pressGive: true,
  tabNumbers: false,
  dimSleep: true,
  lowRamMode: true,
  // Issue #49 R3. Separate from lowRamMode, which shortens the sleep timer: this one controls
  // the Chromium BackForwardCache. On by default, because measurement put the saving inside
  // run-to-run noise (see src/lib/ram-mode.js and docs/perf/baseline-v0.9.6.md).
  backForwardCache: true,
  killPageAnimations: true,
  lazyLoadMedia: true,
  // Issue #52 R7: was 5, which paused tabs people were still using. memory-pressure.js owns
  // the number so the pressure rule and this default cannot drift apart.
  sleepMinutes: memoryPressure.DEFAULT_SLEEP_MINUTES,
  // Issue #52 R9: pause background tabs once Argon own private bytes pass this. 0 turns the
  // budget trigger off and leaves only the free-system-RAM one.
  memoryBudgetMB: 1500,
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
  newTabWall: "minimal",    // "minimal" | "solid" | "image"
  newTabWallColor: "#0C0E11",
  ntBgSameInBoth: false,
  ntBgColorLight: "#FFFFFF",
  ntBgColorDark: "#0C0E11",
  ntPastelMode: false,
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
  // Issue #58: end-to-end encrypted sync is the supported mode. This writes a readable copy
  // into the sync folder instead, and is off unless the user turns it on knowingly.
  allowUnencryptedSync: false,
  syncCustomCss: false,
  lastSyncAt: 0,
  developerTools: false,
  codingAgents: false,
  commandAliases: {},
  // Phase 3 secure defaults
  trackingPreset: "standard",           // "standard" | "strict" | "custom"
  blockThirdPartyCookies: true,
  fingerprintingProtection: false,
  passkeys: { ...passkeysSvc.DEFAULT_PASSKEY_CONFIG },
  disabledPasswordManagers: [],
  auth: { ...biometricsSvc.DEFAULT_AUTH_SETTINGS },
  syncPaused: false,
  mcpEnabled: false,
  mcpPort: mcpSvc.DEFAULT_MCP_PORT,
  handoffEnabled: false,
  handoffAllowLan: false,
  handoffPort: handoffSvc.DEFAULT_HANDOFF_PORT
};

const STRIP_PARAMS = new Set([
  "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "utm_id",
  "fbclid", "gclid", "dclid", "gbraid", "wbraid", "msclkid", "yclid",
  "mc_cid", "mc_eid", "igshid", "si", "ref_src", "_hsenc", "_hsmi", "spm", "vero_id"
]);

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
  profiles: [{ id: "default", name: "Personal", icon: "👤", color: "#475E75", status: "active", statusNote: "Ready to browse", createdAt: Date.now() }],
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
  } catch (e) { logError("profiles.load", e); }

  // Migrate legacy single-profile userData/argon-state.json into profiles/default/ cleanly
  const defDir = profileDir("default");
  fs.mkdirSync(defDir, { recursive: true });
  const defData = profileDataFile("default");
  if (!fs.existsSync(defData) && fs.existsSync(LEGACY_DATA_FILE)) {
    try { fs.copyFileSync(LEGACY_DATA_FILE, defData); } catch (e) { logError("profiles.migrateState", e); }
  }
  const defExt = profileExtDir("default");
  if (!fs.existsSync(defExt) && fs.existsSync(LEGACY_EXT_DIR)) {
    try { fs.cpSync(LEGACY_EXT_DIR, defExt, { recursive: true }); } catch (e) { logError("profiles.migrateExtensions", e); }
  }
  saveProfileRegistry();
}

function saveProfileRegistry() {
  fs.mkdirSync(PROFILES_DIR, { recursive: true });
  const res = writeJsonAtomic(PROFILES_FILE, profileRegistry);
  if (!res.ok) logError("profiles.save", res.error);
  return res.ok;
}

function makeFreshState() {
  return {
    spaces: structuredClone(DEFAULT_SPACES),
    currentSpace: "",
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
    extensionMeta: {},
    installedApps: [],
    preinstalledRemoved: [],
    lastPdfDownload: null,
    pdfTab: null,
    // Phase 3 state (never stores plaintext passwords or biometric templates)
    permissionDecisions: {},
    sitePrivacy: {},
    customFilterListRaw: "",
    customFilterDomains: [],
    authPassphraseRecord: null,
    syncMeta: {
      enabled: false,
      deviceId: "",
      devices: [],
      localPrivateKeyWrapped: null,
      wrappedMsk: null,
      localMskWrapped: null,
      keyEpoch: 1,
      lastSyncAt: 0,
      categories: [...e2eeSyncSvc.ALLOWED_CATEGORIES],
      categorySeqs: {},
      categoryHashes: {}
    },
    mcpClients: [],
    handoffIdentityWrapped: null,
    handoffPairedDevices: []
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
    previewCustomCssKeys: new Map(),
    // Phase 3 runtime services (isolated per profile/window)
    passkeyService: new passkeysSvc.PasskeyService(),
    authService: new biometricsSvc.BiometricAuthService(),
    trackingTracker: new trackingSvc.TrackingProtectionTracker(),
    e2eeSync: new e2eeSyncSvc.E2EESyncService(),
    mcpServer: null,
    handoffService: null,
    consoleLogs: new Map(),
    e2eeWriteLock: 0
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
  // SEC-03: removed insecure fallback — reject unknown senders
  return null;
}

function contextForWebContents(wc) {
  for (const ctx of windowContexts.values()) {
    if (ctx.mainWin && !ctx.mainWin.isDestroyed() && ctx.mainWin.webContents === wc) return ctx;
    if (ctx.glanceView && ctx.glanceView.webContents === wc) return ctx;
    for (const v of ctx.views.values()) {
      if (v.webContents === wc) return ctx;
    }
  }
  // SEC-03: removed insecure activeCtx / first-window fallback — reject unknown senders
  return null;
}


/* ==========================================================================
   PHASE 3 HELPERS: safeStorage, Auth Gate, E2EE Sync, MCP & Handoff Runtime
   ========================================================================== */
function sealSecretLocally(obj) {
  const json = JSON.stringify(obj);
  try {
    if (safeStorage && typeof safeStorage.isEncryptionAvailable === "function" && safeStorage.isEncryptionAvailable()) {
      return { enc: "safeStorage", data: safeStorage.encryptString(json).toString("base64") };
    }
  } catch (e) {}
  return { enc: "unavailable", data: null };
}

function unsealSecretLocally(wrapped) {
  if (!wrapped || typeof wrapped !== "object") return null;
  if (wrapped.enc === "safeStorage" && wrapped.data) {
    try {
      if (safeStorage && typeof safeStorage.isEncryptionAvailable === "function" && safeStorage.isEncryptionAvailable()) {
        const plain = safeStorage.decryptString(Buffer.from(wrapped.data, "base64"));
        return JSON.parse(plain);
      }
    } catch (e) { return null; }
  }
  return null;
}

function enforceAuthGate(ctx, opKey) {
  if (!ctx || !ctx.authService) return { ok: true };
  if (ctx.authService.requiresAuth(opKey, ctx.state.settings.auth)) {
    return { ok: false, authRequired: true, opKey, error: "Authentication required for this protected operation." };
  }
  return { ok: true };
}

function getEffectiveMasterKey(ctx) {
  if (!ctx || !ctx.state.syncMeta?.localMskWrapped) return null;
  const unsealed = unsealSecretLocally(ctx.state.syncMeta.localMskWrapped);
  if (!unsealed || typeof unsealed.msk !== "string") return null;
  return Buffer.from(unsealed.msk, "base64");
}

function getSyncDevicePrivate(ctx) {
  if (!ctx || !ctx.state.syncMeta?.localPrivateKeyWrapped) return null;
  const unsealed = unsealSecretLocally(ctx.state.syncMeta.localPrivateKeyWrapped);
  return unsealed && unsealed.privateKey ? unsealed.privateKey : null;
}

function ensureSyncInitialized(ctx, deviceName = "Argon Desktop") {
  const sm = ctx.state.syncMeta;
  if (sm.enabled && sm.deviceId && sm.wrappedMsk && getEffectiveMasterKey(ctx)) {
    return { ok: true, alreadyInitialized: true, recoveryCode: null, deviceId: sm.deviceId };
  }
  const dev = e2eeSyncSvc.generateDeviceIdentity(deviceName);
  const msk = e2eeSyncSvc.generateMasterKey();
  const recoveryCode = e2eeSyncSvc.generateRecoveryCode();
  const wrappedMsk = e2eeSyncSvc.wrapMasterKeyWithRecovery(msk, recoveryCode);
  const localMskWrapped = sealSecretLocally({ msk: msk.toString("base64") });
  const localPrivateKeyWrapped = sealSecretLocally({ privateKey: dev.privateKey });

  if (localMskWrapped.enc !== "safeStorage" || localPrivateKeyWrapped.enc !== "safeStorage") {
    return { ok: false, error: "OS keychain encryption (safeStorage) is unavailable on this device; refusing to store plaintext sync keys on disk." };
  }

  sm.enabled = true;
  sm.deviceId = dev.deviceId;
  sm.devices = [{ deviceId: dev.deviceId, name: dev.name, publicKey: dev.publicKey, status: "authorized", pairedAt: dev.pairedAt, lastSeen: dev.lastSeen }];
  sm.localPrivateKeyWrapped = localPrivateKeyWrapped;
  sm.localMskWrapped = localMskWrapped;
  sm.wrappedMsk = wrappedMsk;
  sm.keyEpoch = Number(sm.keyEpoch) || 1;
  sm.categorySeqs = {};
  sm.categoryHashes = {};
  ctx.e2eeSync.status = e2eeSyncSvc.SYNC_STATES.LOCAL_ENCRYPTED;
  withContext(ctx, () => { savePersisted(true); broadcastState(true); });
  return { ok: true, recoveryCode, deviceId: dev.deviceId };
}

function applyMergedSyncCategory(ctx, cat, merged) {
  if (cat === "bookmarks" && Array.isArray(merged)) ctx.state.bookmarks = merged;
  else if (cat === "spaces" && Array.isArray(merged) && merged.length) ctx.state.spaces = merged;
  else if (cat === "pinFolders" && Array.isArray(merged)) ctx.state.pinFolders = merged;
  else if (cat === "tabGroups" && Array.isArray(merged)) ctx.state.tabGroups = merged;
  else if (cat === "siteShortcuts" && Array.isArray(merged)) ctx.state.siteShortcuts = merged;
  else if (cat === "searchConfig" && merged && typeof merged === "object") {
    if (merged.searchEngine) ctx.state.settings.searchEngine = merged.searchEngine;
    if (Array.isArray(merged.customProviders)) ctx.state.settings.customProviders = merged.customProviders;
  } else if (cat === "preferences" && merged && typeof merged === "object") {
    for (const [k, v] of Object.entries(merged)) {
      if (v !== undefined) ctx.state.settings[k] = v;
    }
  }
}

function runE2EESyncCycle(ctx) {
  const sm = ctx.state.syncMeta;
  if (!sm?.enabled) return { ok: false, error: "Encrypted sync is not enabled" };
  if (ctx.state.settings.syncPaused) {
    ctx.e2eeSync.status = e2eeSyncSvc.SYNC_STATES.WAITING;
    return { ok: false, error: "Synchronization is paused" };
  }
  const folder = ctx.state.settings.syncFolder;
  const transport = new e2eeSyncSvc.LocalFolderTransport(folder);
  if (!transport.isAvailable()) {
    ctx.e2eeSync.status = e2eeSyncSvc.SYNC_STATES.UNAVAILABLE;
    return { ok: false, error: "Choose a valid Syncthing / sync folder first" };
  }
  const msk = getEffectiveMasterKey(ctx);
  const privKey = getSyncDevicePrivate(ctx);
  const myDev = sm.devices.find(d => d.deviceId === sm.deviceId);
  if (!msk || !privKey || !myDev) {
    ctx.e2eeSync.status = e2eeSyncSvc.SYNC_STATES.LOCAL_ENCRYPTED;
    return { ok: false, error: "Sync keys unavailable in OS keychain; restore using recovery code" };
  }
  if (myDev.status === "revoked") {
    ctx.e2eeSync.status = e2eeSyncSvc.SYNC_STATES.REVOKED;
    return { ok: false, error: "This device has been revoked" };
  }

  ctx.e2eeSync.status = e2eeSyncSvc.SYNC_STATES.SYNCING;
  ctx.e2eeSync.lastError = "";
  let pushed = 0, pulled = 0, conflicts = 0, rejected = 0;

  try {
    const pkgs = transport.listPackages(ctx.profileId);
    for (const pkg of pkgs) {
      if (pkg.corrupt) { rejected++; continue; }
      const env = pkg.envelope;
      if (env.deviceId === sm.deviceId) continue;
      const dec = e2eeSyncSvc.decryptSyncEnvelope(env, msk, sm.devices, sm.keyEpoch);
      if (!dec.ok) { rejected++; continue; }

      const cat = dec.header.category;
      const localData = e2eeSyncSvc.extractSyncCategories(ctx.state, [cat])[cat];
      const localSeq = sm.categorySeqs[cat] || 0;
      const localHash = sm.categoryHashes[cat] || "";
      const res = ctx.e2eeSync.detectAndMergeCategory(cat, localData, localSeq, localHash, dec);
      if (res.conflict) {
        if (!ctx.e2eeSync.conflicts.some(c => c.category === cat && c.remoteHash === res.conflictRecord.remoteHash)) {
          ctx.e2eeSync.conflicts.push(res.conflictRecord);
        }
        conflicts++;
      } else if (res.changed) {
        applyMergedSyncCategory(ctx, cat, res.merged);
        sm.categorySeqs[cat] = Math.max(localSeq, dec.header.seq);
        sm.categoryHashes[cat] = dec.header.payloadHash;
        pulled++;
      }
      const peer = sm.devices.find(d => d.deviceId === env.deviceId);
      if (peer) peer.lastSeen = Date.now();
    }

    const catsData = e2eeSyncSvc.extractSyncCategories(ctx.state, sm.categories);
    ctx.e2eeWriteLock = Date.now() + 2000;
    for (const [cat, data] of Object.entries(catsData)) {
      const nextSeq = (sm.categorySeqs[cat] || 0) + 1;
      const env = e2eeSyncSvc.encryptSyncEnvelope({
        masterKey: msk,
        device: { deviceId: myDev.deviceId, privateKey: privKey },
        profileId: ctx.profileId,
        category: cat,
        seq: nextSeq,
        parentHash: sm.categoryHashes[cat] || "",
        keyEpoch: sm.keyEpoch,
        data
      });
      const wr = transport.writePackage(env);
      if (wr.ok) {
        sm.categorySeqs[cat] = nextSeq;
        sm.categoryHashes[cat] = env.payloadHash;
        pushed++;
      }
    }

    sm.lastSyncAt = Date.now();
    ctx.e2eeSync.status = conflicts > 0 ? e2eeSyncSvc.SYNC_STATES.CONFLICT : e2eeSyncSvc.SYNC_STATES.SYNCED;
    withContext(ctx, () => { savePersisted(true); broadcastState(true); });
    return { ok: true, pushed, pulled, conflicts, rejected };
  } catch (err) {
    ctx.e2eeSync.status = e2eeSyncSvc.SYNC_STATES.UNAVAILABLE;
    ctx.e2eeSync.lastError = err.message;
    withContext(ctx, () => broadcastState(true));
    return { ok: false, error: err.message };
  }
}

// SEC-14: a busy port is shown to the user; Argon never moves to another port on its own.
function reportMcpStart(res) {
  if (!res.ok) toast(`Argon MCP Server could not start: ${res.error}`);
  return res;
}

function ensureMcpServer(ctx) {
  if (ctx.mcpServer) return ctx.mcpServer;
  ctx.mcpServer = new mcpSvc.ArgonMcpServer({
    getClients: () => ctx.state.mcpClients || [],
    onActivityChange: () => withContext(ctx, () => broadcastState()),
    executeTool: async (toolName, args) => {
      return await withContext(ctx, async () => {
        const getSafeActive = () => {
          const t = getTargetWebTab();
          if (!t || t.isPrivate) return null;
          return t;
        };
        if (toolName === "argon_get_current_tab") {
          const t = getSafeActive();
          if (!t) return { available: false, reason: "No active non-private web tab" };
          let host = ""; try { host = new URL(t.url).hostname; } catch (e) {}
          return { id: t.id, title: t.title, url: t.url, host, spaceId: t.spaceId };
        }
        if (toolName === "argon_list_tabs") {
          return {
            tabs: state.tabs.filter(t => !t.isPrivate && !isInternalUrl(t.url)).map(t => ({
              id: t.id, title: t.title, url: t.url, spaceId: t.spaceId, pinned: t.pinned, active: t.id === state.activeTabId
            }))
          };
        }
        if (toolName === "argon_inspect_accessibility") {
          const t = getSafeActive();
          if (!t) throw new Error("No active non-private web tab");
          return await runPageTool(views.get(t.id).webContents, toolName, args);
        }
        if (toolName === "argon_capture_screenshot") {
          const t = getSafeActive();
          if (!t) throw new Error("No active non-private web tab");
          const img = await views.get(t.id).webContents.capturePage();
          let host = ""; try { host = new URL(t.url).hostname; } catch (e) {}
          return { host, mimeType: "image/png", base64: img.toPNG().toString("base64") };
        }
        if (toolName === "argon_get_diagnostics") {
          const t = getSafeActive();
          if (!t) throw new Error("No active non-private web tab");
          let host = ""; try { host = new URL(t.url).hostname; } catch (e) {}
          return { host, logs: (ctx.consoleLogs.get(t.id) || []).slice(0, 30) };
        }
        if (toolName === "argon_navigate") {
          const t = getSafeActive();
          if (!t) throw new Error("No active non-private web tab");
          if (classifyUrl(args.url) === "deny") throw new Error("Blocked URL scheme: " + String(args.url).split(":")[0]);
          navigateTab(t.id, args.url);
          return { ok: true, navigatedTo: args.url, host: new URL(args.url).hostname };
        }
        if (toolName === "argon_click_selector" || toolName === "argon_fill_field") {
          const t = getSafeActive();
          if (!t) throw new Error("No active non-private web tab");
          const res = await runPageTool(views.get(t.id).webContents, toolName, args, async message => (await dialog.showMessageBox(mainWin, {
            type: "question", buttons: ["Allow", "Block"], defaultId: 1, cancelId: 1, title: "MCP action", message
          })).response === 0);
          if (!res.ok) throw new Error(res.err);
          const done = toolName === "argon_fill_field" ? "filled" : "clicked";
          return { ok: true, [done]: String(args.selector).slice(0, 200), host: new URL(t.url).hostname };
        }
        if (toolName === "argon_create_tab") {
          const u = args.url || "argon://newtab";
          if (classifyUrl(u) === "deny") throw new Error("Blocked URL scheme: " + String(u).split(":")[0]);
          const created = createTab(u, { active: true, isPrivate: false });
          return { ok: true, tabId: created.id, url: created.url };
        }
        if (toolName === "argon_close_tab") {
          const tid = Number(args.tabId);
          const target = state.tabs.find(x => x.id === tid);
          if (!target || target.isPrivate) throw new Error("Tab not found or protected private tab");
          closeTab(tid, "manual");
          return { ok: true, closedTabId: tid };
        }
        if (toolName === "argon_download_url") {
          await validateFetchUrl(args.url);
          const ses = session.fromPartition(getPartition(state.currentSpace, false, 0, currentProfileId));
          ses.downloadURL(args.url);
          let host = ""; try { host = new URL(args.url).hostname; } catch (e) {}
          toast(`MCP started download from ${host}`);
          return { ok: true, startedDownload: args.url, host };
        }
        throw new Error("Unsupported tool");
      });
    }
  });
  return ctx.mcpServer;
}

function getOrCreateHandoffIdentity(ctx) {
  let idObj = unsealSecretLocally(ctx.state.handoffIdentityWrapped);
  if (idObj && idObj.deviceId && idObj.signPrivateKey && idObj.dhPrivateKey) return idObj;
  idObj = handoffSvc.generateHandoffIdentity();
  const sealed = sealSecretLocally(idObj);
  if (sealed.enc === "safeStorage") {
    ctx.state.handoffIdentityWrapped = sealed;
    withContext(ctx, () => savePersisted(true));
  }
  return idObj;
}

function ensureHandoffService(ctx) {
  if (ctx.handoffService) return ctx.handoffService;
  ctx.handoffService = new handoffSvc.HandoffService({
    getIdentity: () => getOrCreateHandoffIdentity(ctx),
    getPairedDevices: () => ctx.state.handoffPairedDevices || [],
    onIncoming: (item) => {
      withContext(ctx, () => {
        toast(`Incoming tab from ${item.senderName}: ${item.host}`);
        broadcastState(true);
      });
    }
  });
  return ctx.handoffService;
}

function loadPersisted() {
  try {
    // Issue #59: a truncated live file falls back to the .bak rather than silently
    // resetting to defaults, which looked to the user like losing everything.
    const loaded = readJsonWithBackup(DATA_FILE);
    if (!loaded.ok && !loaded.missing) logError("state.load", loaded.error);
    if (loaded.ok) {
      if (loaded.source === "backup") logError("state.load", "live file unreadable, recovered from backup");
      const raw = loaded.data;
      if (Array.isArray(raw.spaces)) state.spaces = raw.spaces;
      if (raw.currentSpace && state.spaces.some(s => s.id === raw.currentSpace)) state.currentSpace = raw.currentSpace;
      else state.currentSpace = state.spaces.length ? state.spaces[0].id : "";
      if (raw.settings) {
        state.settings = { ...DEFAULT_SETTINGS, ...raw.settings };
        if (!["blue-gray", "graphite", "slate", "silver", "warm", "custom"].includes(state.settings.accentShade)) {
          state.settings.accentShade = "blue-gray";
        }
        if (!["liquid", "translucent", "solid"].includes(state.settings.glass)) {
          state.settings.glass = "translucent";
        }
        if (!raw.settings.pcWallpaperMigrated && (!raw.settings.ambientBackdrop || raw.settings.ambientBackdrop === "ambient")) {
          state.settings.ambientBackdrop = "pc-wallpaper";
          state.settings.pcWallpaperMigrated = true;
        }
        if (!raw.settings.v092GlassDefaultsMigrated) {
          state.settings.lgBlur = 0;
          state.settings.lgLensStrength = 0;
          state.settings.translucentFrost = 30;
          state.settings.translucentTransparency = 65;
          state.settings.v092GlassDefaultsMigrated = true;
        }
        if (!raw.settings.v094GlassDefaultsMigrated) {
          state.settings.ambientBackdrop = "pc-wallpaper";
          state.settings.lgBlur = 0;
          state.settings.lgBlurPx = 0;
          state.settings.lgLensStrength = 100;
          state.settings.translucentTransparency = 100;
          state.settings.translucentFrost = 25;
          state.settings.translucentFrostPx = 10;
          state.settings.translucentReadability = true;
          state.settings.v094GlassDefaultsMigrated = true;
        }
        state.settings.ambientBackdrop = "pc-wallpaper";
        state.settings.lgBlur = 0;
        state.settings.lgBlurPx = 0;
        state.settings.lgLensStrength = 100;
        if (!raw.settings.v093BlurPxMigrated) {
          if (Number(raw.settings.lgBlur) > 0 && Number.isFinite(Number(raw.settings.lgBlur))) {
            state.settings.lgBlurPx = Math.max(0, Math.min(40, Math.round((Number(raw.settings.lgBlur) / 100) * 24)));
          }
          if (Number(raw.settings.translucentFrost) >= 0 && Number.isFinite(Number(raw.settings.translucentFrost))) {
            state.settings.translucentFrostPx = Math.max(0, Math.min(40, Math.round((Number(raw.settings.translucentFrost) / 100) * 40)));
          }
          state.settings.v093BlurPxMigrated = true;
        }
        if (state.settings.lgBlurPx !== null && state.settings.lgBlurPx !== undefined) {
          const bp = Number(state.settings.lgBlurPx);
          state.settings.lgBlurPx = Number.isFinite(bp) ? Math.max(0, Math.min(40, Math.round(bp))) : null;
        }
        if (state.settings.translucentFrostPx !== null && state.settings.translucentFrostPx !== undefined) {
          const fp = Number(state.settings.translucentFrostPx);
          state.settings.translucentFrostPx = Number.isFinite(fp) ? Math.max(0, Math.min(40, Math.round(fp))) : null;
        }
        if (!["system", "serif", "mono"].includes(state.settings.fontFamily)) {
          state.settings.fontFamily = "system";
        }
        if (!Array.isArray(state.settings.dockItems)) {
          state.settings.dockItems = [...DEFAULT_SETTINGS.dockItems];
        } else {
          // Preserve custom ordering while replacing retired buttons.
          state.settings.dockItems = migrateDockItems(state.settings.dockItems);
        }
        if (raw.settings.solidColor && !raw.settings.solidColorLight && !raw.settings.solidColorDark) {
          state.settings.solidColorLight = raw.settings.solidColor;
          state.settings.solidColorDark = raw.settings.solidColor;
          state.settings.solidColorSameInBoth = true;
        }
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
      if (raw.extensionMeta && typeof raw.extensionMeta === "object") state.extensionMeta = raw.extensionMeta;
      if (Array.isArray(raw.installedApps)) state.installedApps = raw.installedApps;
      if (Array.isArray(raw.preinstalledRemoved)) state.preinstalledRemoved = raw.preinstalledRemoved;
      if (raw.sitePrivacy && typeof raw.sitePrivacy === "object") state.sitePrivacy = raw.sitePrivacy;
      if (typeof raw.customFilterListRaw === "string") state.customFilterListRaw = raw.customFilterListRaw;
      if (Array.isArray(raw.customFilterDomains)) state.customFilterDomains = raw.customFilterDomains;
      if (raw.authPassphraseRecord && typeof raw.authPassphraseRecord === "object") state.authPassphraseRecord = raw.authPassphraseRecord;
      if (raw.syncMeta && typeof raw.syncMeta === "object") state.syncMeta = { ...state.syncMeta, ...raw.syncMeta };
      if (Array.isArray(raw.mcpClients)) state.mcpClients = raw.mcpClients;
      if (raw.handoffIdentityWrapped) state.handoffIdentityWrapped = raw.handoffIdentityWrapped;
      if (Array.isArray(raw.handoffPairedDevices)) state.handoffPairedDevices = raw.handoffPairedDevices;
    }
  } catch (e) { logError("state.load", e); }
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
    extensionPaths: state.extensionPaths,
    extensionMeta: state.extensionMeta,
    installedApps: state.installedApps,
    preinstalledRemoved: state.preinstalledRemoved,
    sitePrivacy: state.sitePrivacy,
    customFilterListRaw: state.customFilterListRaw,
    customFilterDomains: state.customFilterDomains,
    authPassphraseRecord: state.authPassphraseRecord,
    syncMeta: state.syncMeta,
    mcpClients: state.mcpClients,
    handoffIdentityWrapped: state.handoffIdentityWrapped,
    handoffPairedDevices: state.handoffPairedDevices
  };
}

function syncFileNameForProfile(pid) {
  return pid === "default" ? "argon-sync.json" : `argon-sync-${pid}.json`;
}

function savePersisted(skipSyncWrite = false) {
  try {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    const payload = buildPersistPayload();
    const res = writeJsonAtomic(DATA_FILE, payload);
    if (!res.ok) { logError("state.save", res.error); return false; }
  } catch (e) { logError("state.save", e); return false; }
  try {
    const payload = buildPersistPayload();
    if (!skipSyncWrite && syncPolicy.shouldWritePlain(state.settings) && fs.existsSync(state.settings.syncFolder)) {
      syncWriteLock = Date.now() + 1500;
      const syncPayload = {
        ...syncPolicy.sanitizePlainPayload(toSyncable(payload)),
        updatedAt: Date.now()
      };
      const res = writeJsonAtomic(path.join(state.settings.syncFolder, syncFileNameForProfile(currentProfileId)), syncPayload);
      if (!res.ok) { logError("sync.write", res.error); return false; }
      state.settings.lastSyncAt = syncPayload.updatedAt;
    }
  } catch (e) { logError("sync.write", e); }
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
    const inc = readSyncFile(p);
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
  } catch (e) { toast("Folder Sync ignored an invalid sync file"); return false; }
}

// Issue #58: a folder may still hold readable argon-sync*.json files from before plain sync
// became opt-in. Offer to move them into encrypted sync. Nothing is deleted until an
// encrypted file is actually present: losing someone's bookmarks to a cleanup is worse than
// leaving a readable file behind.
async function migratePlainSyncFiles() {
  const folder = state.settings.syncFolder;
  if (!folder) return { action: "none" };
  const plan = syncPolicy.planPlainMigration({ folder, settings: state.settings });
  if (plan.action !== "offer-encrypt") return plan;

  const names = plan.files.map(f => path.basename(f)).join(", ");
  const encryptedReady = !!state.syncMeta?.enabled;
  const choice = await dialog.showMessageBox(mainWin && !mainWin.isDestroyed() ? mainWin : undefined, {
    type: "warning",
    buttons: encryptedReady ? ["Keep them", "Encrypt and remove"] : ["OK"],
    defaultId: 0,
    cancelId: 0,
    title: "Unencrypted sync files",
    message: "This sync folder holds readable copies of your bookmarks and settings.",
    detail: encryptedReady
      ? names + " can be read by anything with access to this folder. Argon can encrypt your data and remove the plain copies."
      : names + " can be read by anything with access to this folder. Set up encrypted sync first, then Argon can replace them."
  });
  if (!encryptedReady || choice.response !== 1) return { ...plan, action: "kept" };

  const cycle = runE2EESyncCycle(activeCtx);
  if (!cycle || cycle.ok === false) {
    logError("sync.migrate", (cycle && cycle.error) || "encrypted sync did not run");
    return { ...plan, action: "failed" };
  }
  const removed = [];
  for (const file of plan.files) {
    if (!syncPolicy.canRemovePlain(folder, file)) continue;
    try { fs.rmSync(file, { force: true }); removed.push(file); }
    catch (e) { logError("sync.migrate", e); }
  }
  return { ...plan, action: "migrated", removed };
}

function startSyncWatcher() {
  if (syncWatcher) { try { syncWatcher.close(); } catch (e) { logError("sync.watchClose", e); } syncWatcher = null; }
  const f = state.settings.syncFolder;
  if (!f || !fs.existsSync(f)) return;
  const targetName = syncFileNameForProfile(currentProfileId);
  const ctx = activeCtx;
  try {
    syncWatcher = fs.watch(f, (ev, filename) => {
      if (!filename) return;
      if (filename === targetName && Date.now() > (ctx ? ctx.syncWriteLock : syncWriteLock)) {
        setTimeout(() => withContext(ctx, () => mergeFromSyncFolder(true)), 300);
      } else if (filename.startsWith(e2eeSyncSvc.SYNC_FILE_PREFIX) && filename.endsWith(".enc.json") && !filename.includes(".tmp.") && Date.now() > (ctx ? ctx.e2eeWriteLock : 0)) {
        setTimeout(() => withContext(ctx, () => {
          if (state.syncMeta?.enabled && !state.settings.syncPaused) runE2EESyncCycle(ctx);
        }), 450);
      }
    });
  } catch (e) { logError("sync.watch", e); }
}

function toast(msg) {
  if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send("argon:toast", msg);
}

function resolveEffectiveTheme(themePref = state.settings.theme) {
  if (themePref === "light") return "light";
  if (themePref === "dark") return "dark";
  try { return nativeTheme && nativeTheme.shouldUseDarkColors ? "dark" : "light"; }
  catch (e) { return "dark"; }
}

// Liquid Glass (macOS vibrancy / Win Acrylic + SVG lensing) | Translucent (Acrylic / vibrancy) | Solid
function getThemeWindowBgColor() {
  return resolveEffectiveTheme() === "light" ? "#F3F4F6" : "#0C0E11";
}

function applyWindowMaterial() {
  if (!mainWin || mainWin.isDestroyed()) return;
  try {
    const g = state.settings.glass;
    if (g === "solid") {
      if (process.platform === "win32" && typeof mainWin.setBackgroundMaterial === "function") {
        mainWin.setBackgroundMaterial("none");
      }
      if (process.platform === "darwin" && typeof mainWin.setVibrancy === "function") {
        mainWin.setVibrancy(null);
      }
      // Solid Color applies strictly to the SIDEBAR — the window frame keeps the app theme background!
      mainWin.setBackgroundColor(getThemeWindowBgColor());
    } else {
      mainWin.setBackgroundColor("#00000000");
      if (process.platform === "win32" && typeof mainWin.setBackgroundMaterial === "function") {
        mainWin.setBackgroundMaterial("acrylic");
      }
      if (process.platform === "darwin" && typeof mainWin.setVibrancy === "function") {
        mainWin.setVibrancy(g === "liquid" ? "sidebar" : "under-window");
      }
    }
  } catch (e) {}
}

/* ── SEC-08: SSRF guard ───────────────────────────────────── */
const MAX_RESPONSE_BYTES = 1_048_576; // 1 MB: feeds and suggestion replies

// Loopback, private, link-local/metadata, CGNAT, multicast and reserved ranges.
// BlockList also applies the IPv4 rules to IPv4-mapped IPv6 addresses.
const BLOCKED_ADDRESSES = new net.BlockList();
for (const [range, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.168.0.0", 16], ["224.0.0.0", 4], ["240.0.0.0", 4]]) {
  BLOCKED_ADDRESSES.addSubnet(range, bits, "ipv4");
}
for (const [range, bits] of [["::", 128], ["::1", 128], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8]]) {
  BLOCKED_ADDRESSES.addSubnet(range, bits, "ipv6");
}

function isBlockedIP(ip) {
  const family = net.isIP(String(ip || ""));
  return !family || BLOCKED_ADDRESSES.check(ip, family === 6 ? "ipv6" : "ipv4");
}

// Same contract as dns.lookup (including { all: true }), but refuses non-public answers.
function safeLookup(hostname, options, cb) {
  dns.lookup(hostname, options, (err, address, family) => {
    if (err) return cb(err);
    const list = Array.isArray(address) ? address : [{ address }];
    const bad = list.find(a => isBlockedIP(a.address));
    if (bad) return cb(new Error("Blocked IP for host " + hostname + ": " + bad.address));
    cb(null, address, family);
  });
}

async function validateFetchUrl(urlStr) {
  let parsed;
  try { parsed = new URL(urlStr); } catch (e) { throw new Error("Invalid URL"); }
  if (parsed.protocol !== "https:") throw new Error("Only HTTPS URLs allowed");
  const hostname = parsed.hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(hostname)) {
    if (isBlockedIP(hostname)) throw new Error("Blocked IP address: " + hostname);
  } else {
    await new Promise((resolve, reject) => safeLookup(hostname, { all: true }, err => err ? reject(err) : resolve()));
  }
  return parsed;
}
/* ── end SEC-08 guard ─────────────────────────────────────── */

const ALLOWED_REDIRECT_HOSTS = new Set([
  "clients2.google.com",
  "clients2.googleusercontent.com"
]);
const MAX_DOWNLOAD_BYTES = 64 * 1024 * 1024; // 64 MB: extension packages

// opts.maxBytes lowers the size cap. opts.anyRedirectHost lets feeds move host;
// each hop is still HTTPS-only and address-checked.
function httpGetBuffer(url, timeoutMs = 15000, redirects = 0, opts = {}) {
  return new Promise((resolve, reject) => {
    if (redirects > 6) return reject(new Error("Too many redirects"));
    if (!url.startsWith("https:")) return reject(new Error("HTTPS only — not https"));
    try {
      const parsedUrl = new URL(url);
      const literal = parsedUrl.hostname.replace(/^\[|\]$/g, "");
      // Node does not call `lookup` for IP literals, so check them here.
      if (net.isIP(literal) && isBlockedIP(literal)) return reject(new Error("Blocked IP address: " + literal));
      const allowedHosts = opts.allowedHosts || new Set([parsedUrl.hostname, ...ALLOWED_REDIRECT_HOSTS]);
      const maxBytes = opts.maxBytes || MAX_DOWNLOAD_BYTES;
      const req = https.get(url, {
        headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36" },
        timeout: timeoutMs,
        lookup: safeLookup
      }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          const redirectUrl = new URL(res.headers.location, url);
          if (redirectUrl.protocol !== "https:") return reject(new Error("HTTPS only — redirect not https"));
          if (!opts.anyRedirectHost && !allowedHosts.has(redirectUrl.hostname)) return reject(new Error(`Redirect to disallowed host: ${redirectUrl.hostname}`));
          return httpGetBuffer(redirectUrl.toString(), timeoutMs, redirects + 1, { ...opts, allowedHosts }).then(resolve, reject);
        }
        if (res.statusCode !== 200) return reject(new Error(`HTTP ${res.statusCode}`));
        const chunks = [];
        let totalSize = 0;
        res.on("data", c => {
          totalSize += c.length;
          if (totalSize > maxBytes) { req.destroy(); return reject(new Error(`Response body exceeds ${maxBytes} bytes — abort`)); }
          chunks.push(c);
        });
        res.on("end", () => resolve(Buffer.concat(chunks)));
      });
      req.on("error", reject);
      req.on("timeout", () => { req.destroy(); reject(new Error("Timeout")); });
    } catch (e) { reject(e); }
  });
}

async function httpGetText(url, timeoutMs = 2500, opts = {}) {
  try { return (await httpGetBuffer(url, timeoutMs, 0, { maxBytes: MAX_RESPONSE_BYTES, ...opts })).toString("utf8"); }
  catch (e) { return ""; }
}

const MAX_ZIP_ENTRIES       = 5000;
const MAX_ZIP_TOTAL_BYTES   = 200 * 1024 * 1024;  // 200 MB total uncompressed
const MAX_ZIP_FILE_BYTES    = 50  * 1024 * 1024;   // 50 MB per file
const MAX_ZIP_RATIO         = 100;                 // compression ratio cap
const RESERVED_NAMES = new Set(["CON","PRN","AUX","NUL",
  "COM1","COM2","COM3","COM4","COM5","COM6","COM7","COM8","COM9",
  "LPT1","LPT2","LPT3","LPT4","LPT5","LPT6","LPT7","LPT8","LPT9"]);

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
  if (totalEntries > MAX_ZIP_ENTRIES) throw new Error(`Dangerous zip: ${totalEntries} entries exceeds cap of ${MAX_ZIP_ENTRIES}`);
  let cdOffset = z.readUInt32LE(eocd + 16);
  if (cdOffset >= z.length) throw new Error("Dangerous zip: central directory offset out of bounds");
  const destResolved = path.resolve(destDir) + path.sep;
  fs.mkdirSync(destDir, { recursive: true });
  let totalUncompressed = 0;
  for (let i = 0; i < totalEntries; i++) {
    if (cdOffset + 46 > z.length) throw new Error("Dangerous zip: truncated central directory");
    if (z.readUInt32LE(cdOffset) !== 0x02014b50) throw new Error("Dangerous zip: bad central directory signature");
    const method = z.readUInt16LE(cdOffset + 10);
    const compSize = z.readUInt32LE(cdOffset + 20);
    const uncompSize = z.readUInt32LE(cdOffset + 24);
    const nameLen = z.readUInt16LE(cdOffset + 28);
    const extraLen = z.readUInt16LE(cdOffset + 30);
    const commentLen = z.readUInt16LE(cdOffset + 32);
    const externalAttr = z.readUInt32LE(cdOffset + 38);
    const localOffset = z.readUInt32LE(cdOffset + 42);

    // Bounds-check localOffset
    if (localOffset + 30 >= z.length) throw new Error("Dangerous zip: local header offset out of bounds");

    const name = z.subarray(cdOffset + 46, cdOffset + 46 + nameLen).toString("utf8");
    cdOffset += 46 + nameLen + extraLen + commentLen;

    // Reject symlink-flag entries (Unix symlink: upper byte of externalAttr has 0xa0)
    const isSymlink = ((externalAttr >> 16) & 0xf0) === 0xa0;
    if (isSymlink) throw new Error(`Dangerous zip: symlink entry blocked — ${name}`);

    const safeName = name.replace(/\\/g, "/").replace(/^\/+/, "");

    // Reject empty names
    if (!safeName) throw new Error("Dangerous zip: empty entry name");

    // Reject names containing ":" (drive letters, alternate data streams)
    if (safeName.includes(":")) throw new Error(`Dangerous zip: colon in entry name blocked — ${safeName}`);

    // Reject Windows reserved device names
    const baseName = path.basename(safeName).split(".")[0].toUpperCase();
    if (RESERVED_NAMES.has(baseName)) throw new Error(`Dangerous zip: reserved device name blocked — ${safeName}`);

    // Reject names ending in dot or space (Windows trailing char issues)
    if (/[.\s]$/.test(safeName.replace(/\/+$/, ""))) throw new Error(`Dangerous zip: trailing dot/space blocked — ${safeName}`);

    // Path traversal check: resolve and verify within destDir
    const targetPath = path.resolve(destDir, safeName);
    if (!targetPath.startsWith(destResolved)) throw new Error(`Dangerous zip: path traversal blocked — ${safeName}`);

    if (safeName.endsWith("/")) { fs.mkdirSync(targetPath, { recursive: true }); continue; }

    const lNameLen = z.readUInt16LE(localOffset + 26);
    const lExtraLen = z.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;

    // Bounds-check data region
    if (dataStart + compSize > z.length) throw new Error("Dangerous zip: compressed data exceeds buffer bounds");

    const compData = z.subarray(dataStart, dataStart + compSize);
    let outData;
    if (method === 0) {
      outData = compData;
    } else if (method === 8) {
      outData = zlib.inflateRawSync(compData, { maxOutputLength: MAX_ZIP_FILE_BYTES });
    } else {
      throw new Error(`Dangerous zip: unsupported compression method ${method}`);
    }

    // Per-file size cap
    if (outData.length > MAX_ZIP_FILE_BYTES) throw new Error(`Dangerous zip: file too large (${outData.length} bytes) — ${safeName}`);

    // Compression ratio cap
    if (compData.length > 0 && outData.length / compData.length > MAX_ZIP_RATIO) {
      throw new Error(`Dangerous zip: compression ratio ${(outData.length / compData.length).toFixed(1)}:1 exceeds cap — bomb detected`);
    }

    // Total uncompressed size cap
    totalUncompressed += outData.length;
    if (totalUncompressed > MAX_ZIP_TOTAL_BYTES) throw new Error(`Dangerous zip: total uncompressed size exceeds ${MAX_ZIP_TOTAL_BYTES} bytes`);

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

  // Set real Chromium UA without Electron/app tokens so Chrome Web Store & web apps work natively
  const chromeUa = extMgr.buildChromeUserAgent();
  if (typeof ses.setUserAgent === "function") {
    try { ses.setUserAgent(chromeUa); } catch (e) {}
  }

  // Feature 1: Chromium WebAuthn FIDO2/CTAP2 device permissions (origin validation untouched)
  passkeysSvc.configureSessionWebAuthn(
    ses,
    () => (activeCtx ? activeCtx.state.settings.passkeys : state.settings.passkeys),
    (wc) => {
      const ctx = wc ? contextForWebContents(wc) : activeCtx;
      return ctx ? ctx.state.settings.blockNotifications : state.settings.blockNotifications;
    },
    (ev) => {
      const ctx = activeCtx || [...windowContexts.values()][0];
      if (ctx?.passkeyService) ctx.passkeyService.recordEvent(ev);
    }
  );

  // SEC-05: Permission sets — default-deny with explicit allow/prompt categories
  const PROMPT_PERMISSIONS = new Set([
    "media", "geolocation", "notifications", "clipboard-read",
    "display-capture", "midi", "midi-sysex", "camera", "microphone"
  ]);
  const AUTO_ALLOW_PERMISSIONS = new Set([
    "fullscreen", "pointerLock", "clipboard-sanitized-write", "window-management"
  ]);
  const DEVICE_PERMISSIONS = new Set([
    "hid", "serial", "usb", "bluetooth"
  ]);

  ses.setPermissionRequestHandler((wc, perm, cb, details) => {
    const ctx = contextForWebContents(wc);
    const blockNotif = ctx ? ctx.state.settings.blockNotifications : state.settings.blockNotifications;
    const st = ctx ? ctx.state : state;
    const {tab} = wc ? findTabAndContextByWcId(wc.id) : { tab: null };

    // Only a granted capture protects the tab from sleeping (SEC-21)
    if (tab && (perm === "media" || perm === "display-capture")) {
      const reply = cb;
      cb = granted => { if (granted) tab.mediaActive = true; reply(granted); };
    }

    // 1. Notifications blocked by user setting
    if (perm === "notifications" && blockNotif) return cb(false);

    // 2. Auto-allow low-risk permissions
    if (AUTO_ALLOW_PERMISSIONS.has(perm)) return cb(true);

    // 3. Deny device permissions (HID/serial/USB/Bluetooth) unless granted by chooser
    if (DEVICE_PERMISSIONS.has(perm)) return cb(false);

    // 4. Determine requesting origin for per-origin decisions
    const requestingUrl = (details && details.requestingUrl) || (wc && wc.getURL ? wc.getURL() : "");
    let origin = "";
    try { origin = new URL(requestingUrl).origin; } catch {}
    if (!origin || origin === "null") return cb(false);

    // 5. Cross-origin iframe check: if request is NOT from main frame, deny
    const isMainFrame = details ? details.isMainFrame !== false : true;
    if (!isMainFrame) {
      // Sub-frame requests from a different origin are denied
      const topUrl = wc && wc.getURL ? wc.getURL() : "";
      let topOrigin = "";
      try { topOrigin = new URL(topUrl).origin; } catch {}
      if (origin !== topOrigin) return cb(false);
    }

    // 6. Check if permission needs prompting
    if (!PROMPT_PERMISSIONS.has(perm)) return cb(false); // Unknown permission: default deny

    // 7. Check stored per-origin decisions (skip for private tabs)
    if (!st.permissionDecisions) st.permissionDecisions = {};
    const isPrivateTab = tab && tab.isPrivate;
    if (!isPrivateTab && st.permissionDecisions[origin] && st.permissionDecisions[origin][perm] !== undefined) {
      return cb(st.permissionDecisions[origin][perm]);
    }

    // 8. Show permission prompt in privileged UI (dialog.showMessageBox)
    const permLabels = {
      media: "camera and microphone", camera: "camera", microphone: "microphone",
      geolocation: "your location", notifications: "notifications",
      "clipboard-read": "clipboard contents", "display-capture": "screen sharing",
      midi: "MIDI devices", "midi-sysex": "MIDI system-exclusive access"
    };
    const permLabel = permLabels[perm] || perm;
    dialog.showMessageBox(mainWin, {
      type: "question",
      buttons: ["Allow", "Block"],
      defaultId: 1,
      cancelId: 1,
      title: "Permission Request",
      message: `${origin}\nwants to access ${permLabel}.`,
      detail: "This permission can be changed later in Settings.",
      checkboxLabel: "Remember this decision",
      checkboxChecked: false
    }).then(({ response, checkboxChecked }) => {
      const granted = response === 0;
      // Store decision per-origin if checkbox checked and NOT private tab
      if (checkboxChecked && !isPrivateTab) {
        if (!st.permissionDecisions[origin]) st.permissionDecisions[origin] = {};
        st.permissionDecisions[origin][perm] = granted;
        if (!isPrivate) savePersisted(true);
      }
      cb(granted);
    }).catch(() => cb(false));
  });

  // SEC-05: Permission check handler in main.js — default-deny, consistent with request handler
  ses.setPermissionCheckHandler((wc, permission, requestingOrigin) => {
    // Auto-allow low-risk permissions
    if (AUTO_ALLOW_PERMISSIONS.has(permission)) return true;
    // Deny device permissions unless explicitly granted
    if (DEVICE_PERMISSIONS.has(permission)) return false;
    // For prompted permissions, check stored decisions
    if (PROMPT_PERMISSIONS.has(permission)) {
      const ctx = wc ? contextForWebContents(wc) : null;
      const st = ctx ? ctx.state : state;
      if (!st.permissionDecisions) return false;
      let origin = "";
      try { origin = new URL(requestingOrigin).origin; } catch {}
      if (!origin || origin === "null") return false;
      const {tab} = wc ? findTabAndContextByWcId(wc.id) : { tab: null };
      if (tab && tab.isPrivate) return false; // Private tabs never have stored grants
      return !!(st.permissionDecisions[origin] && st.permissionDecisions[origin][permission]);
    }
    // Block notifications if setting is on
    if (permission === "notifications") {
      const ctx = wc ? contextForWebContents(wc) : null;
      const blockNotif = ctx ? ctx.state.settings.blockNotifications : state.settings.blockNotifications;
      return !blockNotif;
    }
    // Default deny for unknown permissions
    return false;
  });

  ses.webRequest.onBeforeSendHeaders({ urls: ["http://*/*", "https://*/*"] }, (details, cb) => {
    details.requestHeaders["Sec-GPC"] = "1";
    details.requestHeaders["DNT"] = "1";

    if (extMgr.isChromeWebStoreHost(details.url)) {
      details.requestHeaders["User-Agent"] = extMgr.buildChromeUserAgent();
      const ch = extMgr.buildChromeClientHints();
      for (const [hk, hv] of Object.entries(ch)) details.requestHeaders[hk] = hv;
    }

    const found = details.webContentsId ? findTabAndContextByWcId(details.webContentsId) : { ctx: activeCtx, tab: null };
    const st = found.ctx ? found.ctx.state : state;
    const tabHost = found.tab?.url ? normalizeHost(found.tab.url) : "";
    const policy = trackingSvc.getEffectiveSitePolicy(tabHost, st.settings, st.sitePrivacy, st.adBlockPausedSites);

    if (policy.fingerprinting) {
      trackingSvc.stripHighEntropyClientHints(details.requestHeaders);
    }
    if (policy.thirdPartyCookies && details.resourceType !== "mainFrame") {
      const ref = details.referrer || details.requestHeaders["Referer"] || details.requestHeaders["referer"] || "";
      if (trackingSvc.isCrossSiteRequest(details.url, ref) && !trackingSvc.isSameVendorEcosystem(details.url, ref)) {
        const cls = trackingSvc.classifyRequest(details.url, st.customBlockedDomains, st.customFilterDomains, policy.fingerprinting);
        if (cls.blocked || details.resourceType === "image" || details.resourceType === "ping" || policy.preset === "strict") {
          for (const k of Object.keys(details.requestHeaders)) {
            if (k.toLowerCase() === "cookie") delete details.requestHeaders[k];
          }
        }
      }
    }
    cb({ requestHeaders: details.requestHeaders });
  });

  ses.webRequest.onHeadersReceived({ urls: ["http://*/*", "https://*/*"] }, (details, cb) => {
    const found = details.webContentsId ? findTabAndContextByWcId(details.webContentsId) : { ctx: activeCtx, tab: null };
    const st = found.ctx ? found.ctx.state : state;
    const tabHost = found.tab?.url ? normalizeHost(found.tab.url) : "";
    const policy = trackingSvc.getEffectiveSitePolicy(tabHost, st.settings, st.sitePrivacy, st.adBlockPausedSites);

    if (policy.thirdPartyCookies && details.resourceType !== "mainFrame") {
      const ref = details.referrer || "";
      if (trackingSvc.isCrossSiteRequest(details.url, ref) && !trackingSvc.isSameVendorEcosystem(details.url, ref)) {
        const headers = details.responseHeaders || {};
        for (const k of Object.keys(headers)) {
          if (k.toLowerCase() === "set-cookie") delete headers[k];
        }
        return cb({ responseHeaders: headers });
      }
    }
    cb({});
  });

  ses.webRequest.onBeforeRequest({ urls: ["http://*/*", "https://*/*"] }, (details, cb) => {
    const found = details.webContentsId ? findTabAndContextByWcId(details.webContentsId) : { ctx: activeCtx, tab: null };
    const st = found.ctx ? found.ctx.state : state;
    const tab = found.tab;
    const tabHost = tab?.url ? normalizeHost(tab.url) : "";
    const policy = trackingSvc.getEffectiveSitePolicy(tabHost, st.settings, st.sitePrivacy, st.adBlockPausedSites);

    if (policy.trackers && details.resourceType !== "mainFrame") {
      const cls = trackingSvc.classifyRequest(details.url, st.customBlockedDomains,
        st.customFilterDomains,
        policy.fingerprinting
      );
      if (cls.blocked) {
        st.totalBlocked++;
        if (tab) {
          tab.blockedCount = (tab.blockedCount || 0) + 1;
          if (found.ctx?.trackingTracker) found.ctx.trackingTracker.recordBlock(tab.id, cls);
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
      const navPolicy = trackingSvc.getEffectiveSitePolicy(u.hostname, st.settings, st.sitePrivacy, st.adBlockPausedSites);
      if (navPolicy.httpsUpgrade && u.protocol === "http:" && u.hostname !== "localhost" && u.hostname !== "127.0.0.1") {
        u.protocol = "https:"; changed = true;
      }
      if (navPolicy.stripParams) {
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
          if (st === "completed") {
            if (/\.pdf$/i.test(dl.filename || "") && dl.savePath) {
              state.lastPdfDownload = { filename: dl.filename, savePath: dl.savePath, ts: Date.now() };
              broadcastState(true);
            }
            if (!isPrivate) toast(`Downloaded ${dl.filename}`);
          }
        });
      });
    });
  });
}

// Profile-scoped session partitioning (Issue 5)
function migrateDockItems(items) {
  const renamed = new Map([["adblock","ublock"], ["shield","ublock"], ["passwords","bitwarden"]]);
  return [...new Set([...items.filter(x => x !== "vpn").map(x => renamed.get(x) || x), ...REQUIRED_DOCK])];
}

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
// normalizeHost — now imported as hostOf from ./lib/url-policy.js (CLEAN-03)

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
  if (tab.neverSleep || tab.pipActive || tab.audible || tab.formEdited || tab.mediaActive) return true;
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
    setupProfileChosen: !!activeCtx?.setupProfileChosen,
    activeProfile,
    resolvedTheme: resolveEffectiveTheme(),
    profiles: profileRegistry.profiles,
    askProfileOnStartup: !!profileRegistry.askOnStartup,
    preinstallStatuses,
    sidebarMode: sidebarMode(state.settings, { fullscreen: isFullscreen, revealed: hoverExpanded }),
    sidebarWidth: mainWin && !mainWin.isDestroyed() ? computeEffectiveSidebarWidth(mainWin.getContentSize()[0]) : EXPANDED_DEFAULT,
    sidebarBounds: expandedBounds(mainWin && !mainWin.isDestroyed() ? mainWin.getContentSize()[0] : 1340),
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
    extensionMeta: state.extensionMeta,
    installedApps: state.installedApps,
    unsupportedChromeApis: extMgr.ELECTRON_UNSUPPORTED_CHROME_APIS,
    isFullscreen,
    isMaximized: mainWin && !mainWin.isDestroyed() ? mainWin.isMaximized() : false,
    preinstallStatus: currentPreinstallStatus,
    lastPdfDownload: state.lastPdfDownload,
    wallpaperGeometry: mainWin && !mainWin.isDestroyed() ? wallpaperGeometry(mainWin) : null,
    systemWallpaper: readSystemWallpaperDataUrl(false),
    pdfTab: state.pdfTab,
    glance: glanceView ? { open: true, url: glanceUrl, title: glanceTitle } : { open: false, url: "", title: "" },
    // Phase 3 public snapshots (no plaintext keys, tokens, or passwords)
    sitePrivacy: state.sitePrivacy,
    customFilterListRaw: state.customFilterListRaw,
    customFilterCount: (state.customFilterDomains || []).length,
    blockedLogsByTab: activeCtx?.trackingTracker ? Object.fromEntries([...activeCtx.trackingTracker.tabLogs.entries()]) : {},
    passkeyStatus: activeCtx?.passkeyService ? activeCtx.passkeyService.getStatus(state.settings.passkeys, state.loadedExtensions) : null,
    passwordManagers: passwordMgrSvc.getProviderStatuses(state.loadedExtensions, state.settings.disabledPasswordManagers),
    authStatus: activeCtx?.authService ? activeCtx.authService.getPublicStatus(state.settings.auth, Boolean(state.authPassphraseRecord), null) : null,
    syncStatus: activeCtx?.e2eeSync ? activeCtx.e2eeSync.getPublicStatus(state.syncMeta, state.settings.syncFolder, state.settings.syncPaused) : null,
    mcpStatus: activeCtx?.mcpServer ? activeCtx.mcpServer.getPublicStatus(state.mcpClients) : { running: false, port: Number(state.settings.mcpPort) || mcpSvc.DEFAULT_MCP_PORT, endpoint: `http://127.0.0.1:${Number(state.settings.mcpPort) || mcpSvc.DEFAULT_MCP_PORT}/mcp`, protocolVersion: mcpSvc.MCP_PROTOCOL_VERSION, permissionKeys: mcpSvc.PERMISSION_KEYS, activeSessions: [], clients: (state.mcpClients || []).map(c => ({ id: c.id, name: c.name, tokenPreview: c.tokenPreview, permissions: c.permissions, revoked: Boolean(c.revoked), createdAt: c.createdAt, expiresAt: c.expiresAt || 0, lastUsedAt: c.lastUsedAt, lastAction: c.lastAction })), auditLog: [] },
    handoffStatus: activeCtx?.handoffService ? activeCtx.handoffService.getPublicStatus(state.handoffPairedDevices) : { running: false, port: Number(state.settings.handoffPort) || handoffSvc.DEFAULT_HANDOFF_PORT, lanIp: handoffSvc.getLocalLanIp(), kdeAvailable: false, kdeDevices: [], pairedDevices: (state.handoffPairedDevices || []).map(d => ({ deviceId: d.deviceId, name: d.name, platform: d.platform || "", address: d.address || "", status: d.status || "authorized", pairedAt: d.pairedAt || 0 })), discovered: [], incomingQueue: [], history: [] }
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

/**
 * URL-scheme allow-list (SEC-09).
 * Returns "allow" (safe to load), "internal" (argon:// or empty),
 * or "deny" (blocked scheme).
 * @param {string} url
 * @param {{ userInitiated?: boolean }} [opts]
 */
function classifyUrl(url, opts) {
  if (!url) return "internal";
  const s = String(url);
  if (/^argon:\/\//i.test(s)) return "internal";
  if (/^https?:/i.test(s)) return "allow";
  if (/^file:/i.test(s)) return (opts && opts.userInitiated) ? "allow" : "deny";
  if (/^view-source:/i.test(s)) return (opts && opts.userInitiated) ? "allow" : "deny";
  // Always deny dangerous or unnecessary schemes
  return "deny";
}

function getTargetWebTab() {
  const act = state.tabs.find(t => t.id === state.activeTabId);
  if (act && !isInternalUrl(act.url) && views.has(act.id)) return act;
  if (lastWebTabId) {
    const prev = state.tabs.find(t => t.id === lastWebTabId);
    if (prev && !isInternalUrl(prev.url) && views.has(prev.id)) return prev;
  }
  return state.tabs.find(t => !isInternalUrl(t.url) && views.has(t.id)) || null;
}

// Both numbers come from src/lib/sidebar-layout.js and from nowhere else (Issue #38).
function currentSidebarLayout(winW, S = state.settings) {
  return sidebarLayout(S, winW, { fullscreen: isFullscreen, revealed: hoverExpanded });
}
function computeEffectiveSidebarWidth(winW, S = state.settings) {
  return currentSidebarLayout(winW, S).width;
}

// Dynamic layout including true edge-to-edge Fullscreen (F11 + HTML5 video fullscreen)
function layoutViews() {
  if (!mainWin || mainWin.isDestroyed()) return;
  const [winW, winH] = mainWin.getContentSize();
  const S = state.settings;
  const { mode, width: sidebarW, resizer: resizerW } = sidebarLayout(S, winW, { fullscreen: isFullscreen, revealed: hoverExpanded });
  const isTop = mode === "top";
  const topBarH = topInset(mode);
  const bmBarH = isFullscreen ? 0 : (S.bookmarksMode === "bar" ? 30 : 0);
  const rawPad = Number(S.cardPadding);
  const safePad = Number.isFinite(rawPad) ? Math.max(0, Math.min(32, rawPad)) : 8;
  const pad = isFullscreen ? 0 : (S.roundedCard ? safePad : 0);
  const rawRad = Number(S.cornerRadius);
  const safeRad = Number.isFinite(rawRad) ? Math.max(0, Math.min(32, rawRad)) : 14;
  const viewRadius = (isFullscreen || !S.roundedCard) ? 0 : safeRad;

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
    const fv = views.get(desired[0]);
    fv.setBounds({ x: 0, y: 0, width: winW, height: winH });
    if (typeof fv.setBorderRadius === "function") try { fv.setBorderRadius(0); } catch (e) {}
    return;
  }

  const isRight = !isTop && S.sidebarSide === "right";
  const areaX = isRight ? pad : sidebarW + resizerW + pad;
  const areaY = topBarH + bmBarH + pad;
  const areaW = Math.max(200, winW - sidebarW - resizerW - pad * 2);
  const areaH = Math.max(200, winH - topBarH - bmBarH - pad * 2);

  if (desired.length === 2) {
    const gap = 8;
    const ratio = Math.max(0.22, Math.min(0.78, state.splitRatios[state.currentSpace] || 0.5));
    const w1 = Math.floor((areaW - gap) * ratio);
    const w2 = areaW - gap - w1;
    const v0 = views.get(desired[0]);
    const v1 = views.get(desired[1]);
    v0.setBounds({ x: areaX, y: areaY, width: w1, height: areaH });
    v1.setBounds({ x: areaX + w1 + gap, y: areaY, width: w2, height: areaH });
    if (typeof v0.setBorderRadius === "function") try { v0.setBorderRadius(viewRadius); } catch (e) {}
    if (typeof v1.setBorderRadius === "function") try { v1.setBorderRadius(viewRadius); } catch (e) {}
  } else {
    const v0 = views.get(desired[0]);
    v0.setBounds({ x: areaX, y: areaY, width: areaW, height: areaH });
    if (typeof v0.setBorderRadius === "function") try { v0.setBorderRadius(viewRadius); } catch (e) {}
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
      if ((mod && k === "l") || (input.alt && k === "d") || k === "f6") {
        event.preventDefault();
        mainWin.webContents.send("argon:command", "editAddress");
        return;
      }
      if (mod && k === "k") { event.preventDefault(); mainWin.webContents.send("argon:command", "palette"); return; }
      if (mod && !input.shift && (k === "t" || k === "n")) { event.preventDefault(); createTab("argon://newtab", { active: true }); return; }
      if (mod && input.shift && k === "m") { event.preventDefault(); openWindowForProfile(currentProfileId); return; }
      if (mod && !input.shift && k === "o") { event.preventDefault(); openPdfFileDialog(state.tabs.find(t => t.id === state.activeTabId)?.url === "argon://pdf"); return; }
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
      if (mod && input.shift && k === "e" && state.tabs.find(t => t.id === state.activeTabId)?.url === "argon://pdf") {
        event.preventDefault(); mainWin.webContents.send("argon:command", "saveWord"); return;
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
      if (mod && k === "u") { event.preventDefault(); const t = getTargetWebTab(); if (t) createTab("view-source:" + t.url, { active: true, userInitiated: true }); return; }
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
  if (preinstallRetryTimer) clearTimeout(preinstallRetryTimer);
  if (appTray) { try { appTray.destroy(); } catch (e) {} appTray = null; }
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
  } catch (e) { /* Issue #59: the view is gone mid-navigation. Expected, and cosmetic. */ }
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
  } catch (e) { /* Issue #59: the view is gone mid-navigation. Expected, and cosmetic. */ }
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
  // Issue #50 R5: this space may not have had a tab when extensions were loaded. Kick the load
  // off now; the view does not wait for it, so the very first page in a freshly opened isolated
  // space can render before its content blocker is in place.
  if (!tab.isPrivate) {
    const space = state.spaces.find(sp => sp.id === tab.spaceId);
    if (space && space.isolated) {
      extLoaderFor(currentProfileId).ensureSpaceLoaded(space)
        .catch(err => logError("extensions.loadSpace", err));
    }
  }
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
  try { v.setBackgroundColor(resolveEffectiveTheme() === "light" ? "#FFFFFF" : "#14171B"); } catch (e) {}
  wc.setBackgroundThrottling(true);
  attachShortcuts(wc, ctx);

  wc.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) withContext(ctx, () => createTab(url, { active: true, isPrivate: tab.isPrivate, spawnedFromLink: true }));
    return { action: "deny" };
  });

  const resume = tab.sleeping && tab.savedPosition;
  delete tab.savedPosition;
  wc.once("did-finish-load", () => {
    if (resume && wc.getURL() === resume.url) {
      wc.setZoomFactor(resume.zoom);
      wc.send("argon:restoreScroll", resume.x, resume.y);
    }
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
  wc.on("page-favicon-updated", (_, favicons) => withContext(ctx, () => {
    const pick = Array.isArray(favicons) ? favicons.find(u => typeof u === "string" && /^https?:/i.test(u)) || favicons[0] : "";
    tab.favicon = pick || "";
    broadcastState();
  }));
  wc.on("did-navigate", (_, url) => withContext(ctx, () => {
    let prevOrigin = "";
    let nextOrigin = "";
    try { if (tab.url && /^https?:/i.test(tab.url)) prevOrigin = new URL(tab.url).origin; } catch (e) {}
    try { if (url && /^https?:/i.test(url)) nextOrigin = new URL(url).origin; } catch (e) {}
    if (prevOrigin !== nextOrigin) tab.favicon = "";
    tab.formEdited = false;
    tab.mediaActive = false;
    delete tab.savedPosition;
    tab.url = url; tab.loadError = ""; tab.connection = /^https:/i.test(url) ? "HTTPS" : /^http:/i.test(url) ? "HTTP (not encrypted)" : ""; tab.progress = 0; tab.blockedCount = 0; tab.pipActive = false; tab.lastAccessed = Date.now(); tab.isPdf = /\.pdf(\?.*|#.*)?$/i.test(url); if (tab.isPdf) { try { tab.title = decodeURIComponent(url.split("/").pop().split("?")[0].split("#")[0] || "Document.pdf"); } catch (e) {} } if (ctx?.trackingTracker) ctx.trackingTracker.clearTab(tab.id);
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
  wc.on("console-message", (_, level, message) => withContext(ctx, () => {
    if (level < 2 || tab.isPrivate) return;
    const redacted = String(message || "").replace(/(bearer\s+)[a-z0-9._-]+/gi, "$1[REDACTED]").replace(/(password|token|secret)=([^&\s]+)/gi, "$1=[REDACTED]").slice(0, 240);
    let logs = ctx.consoleLogs.get(tab.id);
    if (!logs) { logs = []; ctx.consoleLogs.set(tab.id, logs); }
    logs.unshift({ level: level === 3 ? "error" : "warning", message: redacted, ts: Date.now() });
    if (logs.length > 30) logs.pop();
  }));
  wc.on("found-in-page", (_, result) => withContext(ctx, () => { if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send("argon:findResult", result); }));

  wc.loadURL(tab.url).catch(() => {});
  views.set(tab.id, v);
  extTab.added(v.webContents);
  tab.sleeping = false;
  return v;
}

function createTab(url = "argon://newtab", opts = {}) {
  const verdict = classifyUrl(url, opts);
  if (verdict === "deny") { console.warn("[SEC-09] blocked createTab for scheme:", url); return createTab("argon://newtab", { ...opts, active: opts.active }); }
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

function navigateTab(id, url, opts) {
  const verdict = classifyUrl(url, opts);
  if (verdict === "deny") { console.warn("[SEC-09] blocked navigateTab for scheme:", url); return; }
  const tab = state.tabs.find(t => t.id === id);
  if (!tab) return;
  if (/\.pdf(\?.*|#.*)?$/i.test(url) || /^file:\/\/\/.*\.pdf/i.test(url)) {
    try { tab.title = decodeURIComponent(url.split("/").pop().split("?")[0].split("#")[0] || "Document.pdf"); } catch (e) { tab.title = "Document.pdf"; }
    tab.isPdf = true;
  } else {
    tab.isPdf = false;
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
  closeActiveExtPopup();
  const tab = state.tabs.find(t => t.id === id);
  if (!tab) return;
  if (glanceView) closeGlance();
  if ((!tab.pinned || tab.pinScope === "space") && tab.spaceId !== state.currentSpace) {
    state.currentSpace = tab.spaceId; savePersisted();
  }
  if (!isInternalUrl(tab.url)) {
    if (tab.sleeping || !views.has(tab.id)) createViewForTab(tab);
    lastWebTabId = tab.id;
    const activeView = views.get(tab.id);
    if (activeView) extTab.selected(activeView.webContents);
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
    const goingView = views.get(id);
    if (goingView) extTab.removed(goingView.webContents);
    views.delete(id); attachedSet.delete(id); insertedScrollbarKeys.delete(id); insertedCustomCssKeys.delete(id); previewCustomCssKeys.delete(id); if (activeCtx?.trackingTracker) activeCtx.trackingTracker.clearTab(id); if (activeCtx?.consoleLogs) activeCtx.consoleLogs.delete(id);
  }
  state.tabs.splice(idx, 1);
  // Issue #50 R5: if that was the space last tab, let the next one load its extensions again.
  forgetEmptyExtensionSpaces();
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
  if (tab.formEdited || tab.mediaActive || tab.pipActive || hasActiveDownloadForTab(tab.id)) return false;
  if (tab.sleeping || tab.audible || isInternalUrl(tab.url) || tab.id === state.activeTabId || tab.id === state.splitTabId) return;
  if (!force && isTabKeptAwake(tab, state)) return;
  const v = views.get(tab.id);
  if (v) {
    try { mainWin.contentView.removeChildView(v); } catch (e) {}
    try { v.webContents.removeAllListeners(); v.webContents.close(); } catch (e) {}
    const sleepingView = views.get(tab.id);
    if (sleepingView) extTab.removed(sleepingView.webContents);
    views.delete(tab.id); attachedSet.delete(tab.id); insertedScrollbarKeys.delete(tab.id); insertedCustomCssKeys.delete(tab.id); previewCustomCssKeys.delete(tab.id);
  }
  tab.sleeping = true;
  broadcastState();
  return true;
}

async function freeRamNow() {
  let slept = 0;
  for (const t of state.tabs) {
    if (!t.sleeping && !isTabKeptAwake(t, state) && t.id !== state.activeTabId && t.id !== state.splitTabId && !isInternalUrl(t.url)) {
      if (sleepTab(t, false)) slept++;
    }
  }
  toast(slept ? `Paused ${slept} background tab${slept > 1 ? "s" : ""}` : "No tabs can be paused right now.");
  broadcastState(true);
}

// Issue #48 R2: private bytes is what a tab really adds; working set counts shared pages and
// overstated it. summarize() says which metric the platform actually gave.
function getRamUsageMB() {
  return summarizeMemory(app.getAppMetrics()).privateMB;
}

function getRamUsageDetail() {
  const s = summarizeMemory(app.getAppMetrics());
  return { metric: s.metric, privateMB: s.privateMB, workingSetMB: s.workingSetMB, processes: s.processes, byType: s.byType };
}

function switchSpace(id) {
  if (id !== "" && !state.spaces.some(s => s.id === id)) return;
  state.currentSpace = id || ""; state.splitTabId = null; savePersisted();
  const inSp = id ? state.tabs.filter(t => !t.pinned && t.spaceId === id) : state.tabs.filter(t => !t.pinned);
  if (inSp.length) activateTab([...inSp].sort((a, b) => b.lastAccessed - a.lastAccessed)[0].id);
  else createTab("argon://newtab", { spaceId: id || "", active: true });
}

function toggleSplit(targetTabId) {
  if (state.splitTabId && (!targetTabId || state.splitTabId === targetTabId)) {
    state.splitTabId = null; layoutViews(); broadcastState(true); return;
  }
  const curTab = state.tabs.find(t => t.id === state.activeTabId);
  if (!curTab || isInternalUrl(curTab.url)) {
    const existingWeb = state.tabs.find(t => !isInternalUrl(t.url) && t.spaceId === state.currentSpace) || state.tabs.find(t => !isInternalUrl(t.url));
    if (existingWeb) {
      if (existingWeb.sleeping || !views.has(existingWeb.id)) createViewForTab(existingWeb);
      state.activeTabId = existingWeb.id;
    } else {
      const primaryWeb = createTab("https://example.com", { active: true });
      createViewForTab(primaryWeb);
    }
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
async function openPdfFileDialog(tools = false) {
  const owner = activeCtx;
  const res = await dialog.showOpenDialog(mainWin, {
    title: "Open PDF in Argon PDF Viewer",
    properties: ["openFile"],
    filters: [{ name: "PDF Documents", extensions: ["pdf"] }]
  });
  if (res.canceled || !res.filePaths.length) return;
  await withContext(owner, () => loadPdfIntoViewer(res.filePaths[0], {sanAiOnly:tools}));
}

async function loadPdfIntoViewer(fileOrUrl, opts = {}) {
  try {
    const raw = String(fileOrUrl || "").trim();
    if (!raw) return;
    let targetUrl, title, local = null;
    if (/^https?:/i.test(raw)) {
      targetUrl = raw;
      try {
        title = decodeURIComponent(path.basename(new URL(raw).pathname) || "Document.pdf");
      } catch (e) {
        title = "Document.pdf";
      }
    } else {
      local = resolveLocalPdf(raw);
      if (!local) return toast("That file is not a PDF.");
      targetUrl = local.url;
      title = path.basename(local.filePath);
    }

    if (opts.sanAiOnly) {
      if (!local) return toast("Choose a local PDF file.");
      state.pdfTab = { title, srcUrl: local.url, pages:[], filePath:local.filePath };
      const existing = state.tabs.find(t => t.url === "argon://pdf");
      if (existing) { existing.title = title; existing.spaceId = state.currentSpace; activateTab(existing.id); }
      else createTab("argon://pdf", { active: true, title });
      if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send("argon:pdfData", state.pdfTab);
      return;
    }

    // Open natively inside a full Chromium WebContentsView tab (zoom, search, thumbnails, rotate, print, download, copy!)
    const created = createTab(targetUrl, { active: true, title, userInitiated: !!local });
    created.isPdf = true;
    // Native tabs keep their own document. Never replace the converter source.
    state.lastPdfDownload = null;
    broadcastState(true);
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
    const font = (await fs.promises.readFile(require.resolve("@fontsource/inter/files/inter-latin-400-normal.woff2"))).toString("base64");
    const fullHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
      @font-face { font-family: "ArgonInter"; src: url(data:font/woff2;base64,${font}) format("woff2"); }
      body { font-family: "ArgonInter", "Segoe UI Variable", -apple-system, BlinkMacSystemFont, sans-serif; color: #0B0B0F; line-height: 1.72; padding: 36px 48px; font-size: 13pt; letter-spacing: -0.005em; }
      h1 { font-family: "Sora", "Segoe UI Variable", "Inter", sans-serif; font-size: 20pt; font-weight: 600; color: #0B0B0F; margin-bottom: 18px; border-bottom: 2px solid #475E75; padding-bottom: 10px; }
      p { margin-bottom: 12px; white-space: pre-wrap; } p + p { break-before: page; }
      footer { margin-top: 28px; padding-top: 10px; border-top: 1px solid #E5E7EB; font-size: 9pt; color: #475E75; letter-spacing: 0.04em; }
    </style></head><body><h1>${String(title || "Document").replace(/</g, "&lt;")}</h1>${htmlBody}<footer>Argon Browser &middot; Browse with clarity.</footer></body></html>`;
    await win.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(fullHtml));
    await win.webContents.executeJavaScript("document.fonts.ready.then(() => true)");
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
    const arr = hiddenFor(state.hiddenSelectors, host);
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
  if (state.settings.developerTools !== true) return;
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
  if (!f.feedUrl.startsWith("https:")) { console.warn("[SEC-08] blocked non-HTTPS feedUrl:", f.feedUrl); return; }
  const xml = await httpGetText(f.feedUrl, 4000, { anyRedirectHost: true });
  if (!xml) return;
  const items = [];
  const itemRe = /<(?:item|entry)[\s>]([\s\S]*?)<\/(?:item|entry)>/gi;
  let m;
  while ((m = itemRe.exec(xml)) && items.length < 10) {
    const block = m[1];
    const tMatch = block.match(/<title[^>]*>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i);
    const lMatch = block.match(/<link[^>]*href=["']([^"']+)["']/i) || block.match(/<link[^>]*>([^<]+)<\/link>/i);
    if (tMatch && lMatch) {
      const itemUrl = lMatch[1].trim();
      if (!/^https?:/i.test(itemUrl)) { console.warn("[SEC-08] dropped non-http feed item URL:", itemUrl); continue; }
      items.push({ title: tMatch[1].replace(/<[^>]+>/g, "").trim().slice(0, 80), url: itemUrl });
    }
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

/* Extensions & Web Apps Manager (Loop 5 — Electron 35 session.extensions API) */
const stagedExtensions = new Map();
let activeExtPopupWin = null;
let currentPreinstallStatus = { active: false, done: 0, total: 0, current: "", pendingRetries: [] };
// One state per built-in extension, so the dock can say which one failed (Issue #41).
let preinstallStatuses = [];
let preinstallRetryTimer = null;
const webAppWindows = new Map();

function buildExtRecord(loadedExt, dir, info, prevMeta = {}) {
  const perms = info?.permissions || [];
  const hostPerms = info?.hostPermissions || [];
  const extId = loadedExt?.id || prevMeta.id || path.basename(dir);
  return {
    id: extId,
    name: info?.name || loadedExt?.name || extId,
    description: info?.description || prevMeta.description || "",
    version: info?.version || loadedExt?.version || "0.0.0",
    path: dir,
    enabled: prevMeta.enabled !== false,
    allowInPrivate: Boolean(prevMeta.allowInPrivate),
    pinnedToDock: prevMeta.pinnedToDock !== false,
    source: prevMeta.source || (dir.startsWith(EXT_DIR) ? "store" : "unpacked"),
    storeId: prevMeta.storeId || (/^[a-p]{32}$/.test(path.basename(dir)) ? path.basename(dir) : ""),
    manifestVersion: info?.manifestVersion || 2,
    permissions: perms,
    hostPermissions: hostPerms,
    permissionSummary: extMgr.summarizeHumanPermissions(perms, hostPerms),
    popup: info?.popup || "",
    optionsPage: info?.optionsPage || "",
    hasBackground: Boolean(info?.hasBackground),
    hasContentScripts: Boolean(info?.hasContentScripts),
    hasCommands: Boolean(info?.hasCommands),
    hasContextMenus: Boolean(info?.hasContextMenus),
    iconDataUrl: info?.iconDataUrl || prevMeta.iconDataUrl || "",
    iconsBySize: info?.iconsBySize || prevMeta.iconsBySize || {},
    updateUrl: info?.updateUrl || prevMeta.updateUrl || "",
    latestVersion: prevMeta.latestVersion || "",
    updateAvailable: Boolean(prevMeta.updateAvailable)
  };
}

function getAllExtensionListForUi() {
  return Object.values(state.extensionMeta || {}).filter(x => x && x.id && x.path);
}

async function unloadExtensionFromSession(ses, extId) {
  if (!ses || !extId) return;
  try {
    if (ses.extensions?.removeExtension) await ses.extensions.removeExtension(extId);
    else if (typeof ses.removeExtension === "function") ses.removeExtension(extId);
  } catch (e) { console.warn("Extension could not be unloaded", extId, e.message); }
}

function isolatedExtensionSessions() {
  const prefix = "persist:argon-p-" + sanitizeProfileId(currentProfileId) + "-space-";
  // Issue #50 R5: only spaces that actually have a tab. An isolated workspace nobody has
  // opened was loading every extension into a session with nothing in it.
  return [...new Set([
    ...extSessions.spacesNeedingExtensions({ spaces: state.spaces, tabs: state.tabs })
      .map(sp => session.fromPartition(prefix + sp.id)),
    ...Array.from(views.values()).filter(v => !v.webContents.isDestroyed())
      .map(v => v.webContents.session).filter(ses => ses.isPersistent())
  ])].filter(ses => ses !== session.fromPartition("persist:argon-p-" + sanitizeProfileId(currentProfileId) + "-shared"));
}

// Issue #50 R5: an isolated space's extensions are loaded the first time it has a tab. One
// loader per profile, because the partition name contains the profile id.
const extLoaders = new Map();
function extLoaderFor(profileId) {
  const key = sanitizeProfileId(profileId);
  let loader = extLoaders.get(key);
  if (!loader) {
    loader = extSessions.createLazyLoader({
      profileId: key,
      loadInto: async (partition) => {
        const ses = session.fromPartition(partition);
        configureSession(ses, false);
        for (const dir of state.extensionPaths) {
          const meta = Object.values(state.extensionMeta).find(x => x.path === dir);
          if (meta && meta.enabled === false) continue;
          await loadExtensionIntoSession(ses, dir);
        }
      }
    });
    extLoaders.set(key, loader);
  }
  return loader;
}

// A space whose last tab is gone may have its session torn down, so the next tab must load
// again rather than trust a stale "already done".
function forgetEmptyExtensionSpaces() {
  const occupied = new Set(state.tabs.map(t => t.spaceId));
  const loader = extLoaderFor(currentProfileId);
  for (const sp of state.spaces) {
    if (sp.isolated && !occupied.has(sp.id)) loader.forgetSpace(sp.id);
  }
}

const { attachExtensionHost } = require("./services/chrome-extension-host");

// Issue #41: Electron implements almost none of the chrome.* APIs on its own.
// A missing module must not stop the browser from starting, so this is a soft require.
let ElectronChromeExtensions = null;
try {
  ({ ElectronChromeExtensions } = require("electron-chrome-extensions"));
} catch (err) {
  console.warn("[EXT-41] chrome extension APIs unavailable:", err.message);
}

/** The chrome.* host attached to whatever session this web contents belongs to. */
function extHostFor(wc) {
  if (!ElectronChromeExtensions || !wc) return null;
  try {
    if (typeof wc.isDestroyed === "function" && wc.isDestroyed()) return null;
    return ElectronChromeExtensions.fromSession(wc.session) || null;
  } catch (err) {
    return null;
  }
}

const extTab = {
  added(wc) { const h = extHostFor(wc); if (h && mainWin) try { h.addTab(wc, mainWin); } catch (e) {} },
  selected(wc) { const h = extHostFor(wc); if (h) try { h.selectTab(wc); } catch (e) {} },
  removed(wc) { const h = extHostFor(wc); if (h) try { h.removeTab(wc); } catch (e) {} }
};

/** Argon's tab model, in the shape chrome-extension-host.js expects. */
const extensionApp = {
  createTab: (url, opts) => { const t = createTab(url, opts); return t ? t.id : null; },
  webContentsForTab: (id) => { const v = views.get(id); return v ? v.webContents : null; },
  tabIdFor: (wc) => { for (const [id, v] of views) if (v.webContents === wc) return id; return null; },
  tabRecordFor: (wc) => {
    const id = extensionApp.tabIdFor(wc);
    return id == null ? null : (state.tabs.find(t => t.id === id) || null);
  },
  activateTab: (id) => activateTab(id),
  closeTab: (id, reason) => closeTab(id, reason),
  window: () => mainWin,
  // chrome.permissions.request at runtime is a real decision, so it is put to the user
  // rather than granted quietly. No window to ask in means no.
  reviewPermissions: async (extension, permissions) => {
    const asked = []
      .concat(permissions && permissions.permissions ? permissions.permissions : [])
      .concat(permissions && permissions.origins ? permissions.origins : []);
    if (!mainWin || mainWin.isDestroyed() || !asked.length) return false;
    const name = (extension && extension.name) || (extension && extension.id) || "An extension";
    const { response } = await dialog.showMessageBox(mainWin, {
      type: "question",
      buttons: ["Deny", "Allow"],
      defaultId: 0,
      cancelId: 0,
      title: "Extension permission request",
      message: name + " is asking for more access",
      detail: asked.join("\n")
    });
    return response === 1;
  }
};

function attachExtensionApis(ses) {
  if (!ElectronChromeExtensions) return null;
  return attachExtensionHost(ses, {
    Extensions: ElectronChromeExtensions,
    app: extensionApp,
    onError: (err) => console.warn("[EXT-41] chrome API host failed:", err.message)
  });
}

async function loadExtensionIntoSession(ses, dir) {
  attachExtensionApis(ses);
  const loaded = (ses.extensions?.getAllExtensions?.() ?? ses.getAllExtensions?.() ?? []).find(ext => ext.path && path.resolve(ext.path) === path.resolve(dir));
  if (loaded) return loaded;
  if (ses.extensions?.loadExtension) return await ses.extensions.loadExtension(dir, { allowFileAccess: false });
  return await ses.loadExtension(dir, { allowFileAccess: false });
}

async function loadAllSavedExtensions() {
  const ctx = activeCtx, profile = state;
  const shared = session.fromPartition(`persist:argon-p-${sanitizeProfileId(currentProfileId)}-shared`);
  const spaces = isolatedExtensionSessions();
  const loaded = [];
  profile.loadedExtensions = loaded;
  await Promise.allSettled([...profile.extensionPaths].map(async dir => {
    const prev = Object.values(profile.extensionMeta).find(x => x.path === dir);
    if (prev?.enabled === false) return;
    try {
      const info = extMgr.inspectExtensionManifest(dir);
      if (!info.ok) throw new Error(info.error || "Missing extension files");
      const ext = await loadExtensionIntoSession(shared, dir);
      const rec = buildExtRecord(ext, dir, info, { ...prev, id: ext.id });
      if (prev && prev.id !== ext.id) delete profile.extensionMeta[prev.id];
      profile.extensionMeta[ext.id] = rec;
      rec.health = "Loaded";
      if (rec.allowInPrivate) rec.health += " · Private tabs unavailable";
      for (const ses of spaces) {
        try { await loadExtensionIntoSession(ses, dir); }
        catch (err) {
          rec.health = "Could not load in one or more workspaces";
          console.warn(rec.name, err.message);
        }
      }
      loaded.push(rec);
    } catch (err) {
      if (prev) prev.health = "Could not load. Check the extension files.";
      console.warn("Extension load failed", path.basename(dir), err.message);
    }
  }));
  profile.loadedExtensions = loaded.sort((a,b) => profile.extensionPaths.indexOf(a.path)-profile.extensionPaths.indexOf(b.path));
  withContext(ctx, () => { savePersisted(true); broadcastState(true); });
}

async function stageCrxFromStore(input) {
  const extId = parseChromeExtensionId(input);
  if (!extId) return { ok: false, error: "Invalid Chrome Web Store URL or Extension ID" };
  toast("Fetching extension package from Chrome Web Store...");
  try {
    const crxUrl = extMgr.buildCrxDownloadUrl(extId);
    const buf = await httpGetBuffer(crxUrl, 25000);
    const {verifyCrx3} = require("./services/builtin-update.cjs");
    const verifiedPayload = verifyCrx3(buf, extId);
    const stageId = "stg_" + Date.now() + "_" + extId.slice(0, 6);
    const stageDir = path.join(EXT_DIR, ".staging", stageId);
    if (fs.existsSync(stageDir)) fs.rmSync(stageDir, { recursive: true, force: true });
    extractCrxOrZip(verifiedPayload, stageDir);
    const info = extMgr.inspectExtensionManifest(stageDir);
    if (!info.ok) {
      fs.rmSync(stageDir, { recursive: true, force: true });
      return { ok: false, error: info.error };
    }
    const staged = { stageId, dir: stageDir, storeId: extId, source: "store", info };
    stagedExtensions.set(stageId, staged);
    return {
      ok: true,
      stageId,
      storeId: extId,
      source: "store",
      name: info.name,
      description: info.description,
      version: info.version,
      manifestVersion: info.manifestVersion,
      iconDataUrl: info.iconDataUrl,
      permissionSummary: extMgr.summarizeHumanPermissions(info.permissions, info.hostPermissions),
      rawPermissions: [...info.permissions, ...info.hostPermissions]
    };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

async function stageLocalCrxFile() {
  const res = await dialog.showOpenDialog(mainWin, {
    title: "Install Local Chrome Extension (.crx / .zip)",
    properties: ["openFile"],
    filters: [{ name: "Chrome Extension Archive", extensions: ["crx", "zip"] }]
  });
  if (res.canceled || !res.filePaths.length) return { ok: false, canceled: true };
  try {
    const filePath = res.filePaths[0];
    const buf = fs.readFileSync(filePath);
    const stageId = "stg_crx_" + Date.now();
    const stageDir = path.join(EXT_DIR, ".staging", stageId);
    if (fs.existsSync(stageDir)) fs.rmSync(stageDir, { recursive: true, force: true });
    extractCrxOrZip(buf, stageDir);
    const info = extMgr.inspectExtensionManifest(stageDir);
    if (!info.ok) {
      fs.rmSync(stageDir, { recursive: true, force: true });
      return { ok: false, error: info.error };
    }
    const localWarning = "⚠ Unverified source: this extension was loaded from a local file and has not been signature-checked.";
    const staged = { stageId, dir: stageDir, storeId: "", source: "crx", info, warning: localWarning, unverified: true };
    stagedExtensions.set(stageId, staged);
    return {
      ok: true,
      stageId,
      storeId: "",
      source: "crx",
      name: info.name,
      description: info.description,
      version: info.version,
      manifestVersion: info.manifestVersion,
      iconDataUrl: info.iconDataUrl,
      permissionSummary: extMgr.summarizeHumanPermissions(info.permissions, info.hostPermissions),
      rawPermissions: [...info.permissions, ...info.hostPermissions]
    };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

async function confirmStagedExtension(stageId, automatic = false) {
  const stg = stagedExtensions.get(stageId);
  if (!stg || path.dirname(stg.dir) !== path.join(EXT_DIR, ".staging") || !fs.existsSync(stg.dir)) return { ok: false, error: "Staged package expired" };
  stagedExtensions.delete(stageId);
  const folderName = stg.storeId || ("local_" + Date.now());
  const dest = path.join(EXT_DIR, folderName);
  const backup = stg.dir + ".previous";
  const ctx = activeCtx, profile = state;
  const previous = Object.values(profile.extensionMeta).find(x => x.path === dest);
  const shared = session.fromPartition(`persist:argon-p-${sanitizeProfileId(currentProfileId)}-shared`);
  const targets = [shared, ...isolatedExtensionSessions()];
  let moved = false, replaced = false;
  try {
    fs.mkdirSync(EXT_DIR, { recursive: true });
    if (previous) await Promise.all(targets.map(s => unloadExtensionFromSession(s, previous.id)));
    if (fs.existsSync(dest)) {
      fs.renameSync(dest, backup);
      replaced = true;
    }
    fs.renameSync(stg.dir, dest);
    moved = true;
    const ext = await loadExtensionIntoSession(shared, dest);
    const rec = buildExtRecord(ext, dest, stg.info, {
      ...previous, id: ext.id, source: stg.source, storeId: stg.storeId, enabled: true
    });
    if (!profile.extensionPaths.includes(dest)) profile.extensionPaths.push(dest);
    if (previous && previous.id !== ext.id) delete profile.extensionMeta[previous.id];
    profile.extensionMeta[ext.id] = rec;
    if (!profile.settings.extDockOrder.includes(ext.id)) profile.settings.extDockOrder.push(ext.id);
    await withContext(ctx, () => loadAllSavedExtensions());
    if (replaced) fs.promises.rm(backup,{recursive:true,force:true}).catch(err => console.warn(err.message));
    withContext(ctx, () => toast(automatic ? `Updated ${rec.name}` : `Installed ${rec.name}`));
    return { ok: true, extension: rec };
  } catch (e) {
    try {
      if (moved) fs.renameSync(dest, stg.dir);
      if (replaced) fs.renameSync(backup, dest);
      if (previous?.enabled) await withContext(ctx, () => loadAllSavedExtensions());
    } catch (err) { console.warn("Could not restore extension", err.message); }
    if (!automatic) withContext(ctx, () => toast("Could not install the extension."));
    return { ok: false, error: e.message };
  }
}

function cancelStagedExtension(stageId) {
  const stg = stagedExtensions.get(stageId);
  stagedExtensions.delete(stageId);
  if (stg?.dir && fs.existsSync(stg.dir)) {
    try { fs.rmSync(stg.dir, { recursive: true, force: true }); } catch (e) { logError("extensions.cancelStaged", e); }
  }
  return { ok: true };
}


function copyDirRecursive(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, ent.name);
    const to = path.join(dest, ent.name);
    if (ent.isDirectory()) copyDirRecursive(from, to);
    else fs.copyFileSync(from, to);
  }
}

// Issue #41: one extension's failure must not hide the others, and the dock must show
// which one failed instead of an empty button.
async function installOnePreinstalled(item) {
  const bundledSrc = item.bundleable ? resolveBundledExtDir(item.id) : "";
  if (bundledSrc) {
    try {
      const dest = path.join(EXT_DIR, item.id);
      fs.mkdirSync(EXT_DIR, { recursive: true });
      if (fs.existsSync(dest)) fs.rmSync(dest, { recursive: true, force: true });
      copyDirRecursive(bundledSrc, dest);
      const info = extMgr.inspectExtensionManifest(dest);
      if (info.ok) {
        const ses = session.fromPartition(`persist:argon-p-${sanitizeProfileId(currentProfileId)}-shared`);
        const ext = await loadExtensionIntoSession(ses, dest);
        if (!state.extensionPaths.includes(dest)) state.extensionPaths.push(dest);
        state.extensionMeta[ext.id] = buildExtRecord(ext, dest, info, { id: ext.id, source: "bundled", storeId: item.id, pinnedToDock: true, enabled: true });
        if (!state.settings.extDockOrder.includes(ext.id)) state.settings.extDockOrder.push(ext.id);
        return { version: ext.version || "" };
      }
    } catch (e) { console.warn("Bundled extension failed", item.name, e.message); }
  }
  const res = await installChromeStoreExtension(item.id);
  if (!res || !res.ok) throw new Error((res && res.error) || "Install did not finish");
  return { version: res.version || "" };
}

async function ensurePreinstalledExtensions(attempt = 0) {
  if (preinstallRetryTimer) { clearTimeout(preinstallRetryTimer); preinstallRetryTimer = null; }
  const removed = new Set(Array.isArray(state.preinstalledRemoved) ? state.preinstalledRemoved : []);
  const targets = extMgr.PREINSTALLED_EXTENSIONS.filter(item => {
    if (removed.has(item.id)) return false;
    const already = Object.values(state.extensionMeta || {}).some(e => e.storeId === item.id || e.id === item.id) ||
      state.extensionPaths.some(p => p.includes(item.id));
    return !already;
  });

  if (!targets.length) {
    state.settings.preinstalledDone = true;
    currentPreinstallStatus = { active: false, done: 0, total: 0, current: "", pendingRetries: [] };
    preinstallStatuses = [];
    savePersisted(true);
    broadcastState(true);
    return;
  }

  currentPreinstallStatus = { active: true, done: 0, total: targets.length, current: targets[0].name, pendingRetries: [] };
  broadcastState(true);

  // Two at a time: fast on a good link, and still polite to the store.
  const results = await extMgr.runWithConcurrency(targets.map(t => t.id), 2, async (id) => {
    const item = targets.find(t => t.id === id);
    currentPreinstallStatus = { ...currentPreinstallStatus, current: item.name };
    broadcastState();
    return installOnePreinstalled(item);
  });
  const statuses = results.map(r => extMgr.extensionStatus(r));
  const failedIds = new Set(statuses.filter(st => st.state === "failed").map(st => st.id));
  const failed = targets.filter(t => failedIds.has(t.id));
  preinstallStatuses = statuses;
  savePersisted(true);
  await loadAllSavedExtensions();

  if (failed.length && attempt < 4) {
    const delays = [3000, 10000, 30000, 60000];
    const waitMs = delays[attempt] || 60000;
    currentPreinstallStatus = { active: false, done: targets.length - failed.length, total: targets.length, current: "", pendingRetries: failed.map(f => f.name) };
    broadcastState(true);
    preinstallRetryTimer = setTimeout(() => {
      if (activeCtx) withContext(activeCtx, () => ensurePreinstalledExtensions(attempt + 1));
    }, waitMs);
  } else {
    state.settings.preinstalledDone = true;
    currentPreinstallStatus = { active: false, done: targets.length, total: targets.length, current: "", pendingRetries: [] };
    savePersisted(true);
    broadcastState(true);
  }
}

async function installChromeStoreExtension(input) {
  const staged = await stageCrxFromStore(input);
  if (!staged.ok) {
    toast(`Install failed: ${staged.error}`);
    return { ok: false, error: staged.error };
  }
  return await confirmStagedExtension(staged.stageId);
}

function checkCrxRedirectVersion(extId) {
  return new Promise((resolve) => {
    const url = extMgr.buildCrxDownloadUrl(extId);
    try {
      const req = https.get(url, { method: "GET", timeout: 8000 }, (res) => {
        const loc = res.headers.location || "";
        req.destroy();
        resolve(extMgr.parseVersionFromCrxFilenameOrHeader(loc, ""));
      });
      req.on("error", () => resolve(""));
      req.on("timeout", () => { req.destroy(); resolve(""); });
    } catch (e) {
      resolve("");
    }
  });
}

async function updateBuiltins(ctx) {
  const profile = ctx.state;
  const enabled = () => profile.settings.autoUpdateExtensions !== false && ctx.mainWin && !ctx.mainWin.isDestroyed();
  if (!enabled() || ctx.updatingBuiltins) return;
  ctx.updatingBuiltins = true;
  try {
    for (const {id} of extMgr.PREINSTALLED_EXTENSIONS) {
      const rec = Object.values(profile.extensionMeta).find(x => x.storeId === id && x.enabled);
      if (!rec || rec.path !== path.join(ctx.extDir,id) || !enabled()) continue;
      const stageId = require("node:crypto").randomUUID();
      const dir = path.join(ctx.extDir, ".staging", stageId);
      try {
        const latest = await checkCrxRedirectVersion(id);
        if (latest && extMgr.compareVersions(latest,rec.version)<=0) continue;
        const buf = await httpGetBuffer(extMgr.buildCrxDownloadUrl(id),25000);
        if (!enabled() || profile.extensionMeta[rec.id] !== rec || !rec.enabled) continue;
        const {verifyCrx3} = require("./services/builtin-update.cjs");
        extractCrxOrZip(verifyCrx3(buf,id),dir);
        const info = extMgr.inspectExtensionManifest(dir);
        if (!info.ok) throw Error(info.error);
        if (extMgr.compareVersions(info.version,rec.version)<=0) continue;
        if (["permissions","hostPermissions"].some(k => info[k].some(p => !rec[k]?.includes(p)))) {
          console.warn("Manual permission review required",id);
          continue;
        }
        stagedExtensions.set(stageId,{stageId,dir,storeId:id,source:"store",info});
        const result = await withContext(ctx, () => confirmStagedExtension(stageId,true));
        if (!result.ok) throw Error(result.error);
      } catch (err) {
        console.warn("Skipped built-in update",id,err.message);
      } finally {
        if (stagedExtensions.has(stageId)) stagedExtensions.delete(stageId);
        await fs.promises.rm(dir,{recursive:true,force:true}).catch(e=>console.warn(e.message));
      }
    }
  } finally { ctx.updatingBuiltins = false; }
}

function scheduleBuiltinUpdates(ctx) {
  if (ctx.updateInterval || !ctx.mainWin || ctx.mainWin.isDestroyed()) return;
  const check = () => updateBuiltins(ctx).catch(err => console.warn(err.message));
  const first = setTimeout(check, 1500);
  ctx.updateInterval = setInterval(check, 24 * 60 * 60 * 1000);
  ctx.mainWin.once("closed", () => {
    clearTimeout(first);
    clearInterval(ctx.updateInterval);
    ctx.updateInterval = null;
  });
}

async function checkExtensionUpdates() {
  let checked = 0, updates = 0;
  for (const rec of getAllExtensionListForUi()) {
    const sid = rec.storeId || (/^[a-p]{32}$/.test(rec.id) ? rec.id : "");
    if (!sid) continue;
    checked++;
    const latest = await checkCrxRedirectVersion(sid);
    if (latest) {
      rec.latestVersion = latest;
      rec.updateAvailable = extMgr.compareVersions(latest, rec.version) > 0;
      if (rec.updateAvailable) updates++;
    }
  }
  savePersisted(true);
  broadcastState(true);
  toast(updates ? `${updates} extension update(s) available` : `Checked ${checked} store extension(s) — up to date`);
  return { ok: true, checked, updates };
}

function closeActiveExtPopup() {
  if (activeExtPopupWin && !activeExtPopupWin.isDestroyed()) {
    try { activeExtPopupWin.close(); } catch (e) {}
  }
  activeExtPopupWin = null;
}

function openExtensionPopupWindow(extId, anchor = null) {
  const active = state.tabs.find(t => t.id === state.activeTabId);
  if (active?.isPrivate) {
    toast("Extensions are unavailable in private tabs.");
    return {ok:false, error:"Private tab"};
  }
  const rec = state.extensionMeta[extId];
  if (!rec || !rec.enabled) { toast("Extension is still loading or disabled"); return { ok: false, error: "Extension is disabled or not found" }; }
  if (!rec.popup) return { ok: false, error: "This extension has no popup UI" };

  const popupFile = path.join(rec.path, String(rec.popup).split("?")[0].split("#")[0]);
  if (!fs.existsSync(popupFile)) {
    toast(`${rec.name} popup file missing`);
    return { ok: false, error: "Popup HTML file not found in extension directory" };
  }
  if (!state.loadedExtensions.some(e => e.id === extId)) {
    toast(`${rec.name} is still initializing — please try again in a moment`);
    return { ok: false, error: "Extension not yet loaded in session" };
  }

  closeActiveExtPopup();

  const contentBounds = mainWin ? mainWin.getContentBounds() : { x: 0, y: 0, width: 1280, height: 800 };
  const disp = screen ? screen.getDisplayMatching(contentBounds) : null;
  const workArea = disp ? disp.workArea : contentBounds;
  const layout = state.settings.layout || "sidebar";
  const sidebarSide = state.settings.sidebarSide || "left";
  const initAnchor = anchor ? { ...anchor, sidebarWidth: expandedWidth(state.settings, contentBounds.width) } : null;

  const initBounds = extMgr.computeAnchoredPopupBounds({
    contentBounds,
    workArea,
    anchor: initAnchor,
    popupWidth: 360,
    popupHeight: 460,
    layout,
    sidebarSide
  });

  const isLight = resolveEffectiveTheme() === "light";
  const popupWin = new BrowserWindow({
    width: initBounds.width,
    height: initBounds.height,
    x: initBounds.x,
    y: initBounds.y,
    frame: false,
    show: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    roundedCorners: true,
    hasShadow: true,
    parent: mainWin || undefined,
    backgroundColor: isLight ? "#FFFFFF" : "#14171B",
    webPreferences: {
      session: views.get(active?.id)?.webContents.session || session.fromPartition(getPartition(state.currentSpace, false, 0, currentProfileId)),
      contextIsolation: true,
      sandbox: true
    }
  });
  activeExtPopupWin = popupWin;

  popupWin.webContents.on("before-input-event", (event, input) => {
    if (input.type === "keyDown" && input.key === "Escape") {
      event.preventDefault();
      closeActiveExtPopup();
    }
  });

  const measureAndPosition = async () => {
    if (popupWin.isDestroyed()) return;
    try {
      const dims = await popupWin.webContents.executeJavaScript(`
        (() => {
          const b = document.body;
          const d = document.documentElement;
          const w = Math.max(b ? b.scrollWidth : 0, d ? d.scrollWidth : 0, b ? Math.ceil(b.getBoundingClientRect().width) : 0);
          const h = Math.max(b ? b.scrollHeight : 0, d ? d.scrollHeight : 0, b ? Math.ceil(b.getBoundingClientRect().height) : 0);
          return { w, h };
        })()
      `, true).catch(() => null);
      if (popupWin.isDestroyed()) return;
      const curContent = mainWin && !mainWin.isDestroyed() ? mainWin.getContentBounds() : contentBounds;
      const curDisp = screen ? screen.getDisplayMatching(curContent) : disp;
      const curWa = curDisp ? curDisp.workArea : workArea;
      const desiredW = dims && dims.w >= 200 ? dims.w + 2 : 360;
      const desiredH = dims && dims.h >= 120 ? dims.h + 2 : 460;
      const next = extMgr.computeAnchoredPopupBounds({
        contentBounds: curContent,
        workArea: curWa,
        anchor: initAnchor,
        popupWidth: desiredW,
        popupHeight: desiredH,
        layout,
        sidebarSide
      });
      popupWin.setBounds(next, false);
      if (desiredW <= 800 && desiredH <= 600) {
        popupWin.webContents.insertCSS("html, body { overflow-x: hidden; }").catch(err => logError("extensions.popupCss", err));
      }
    } catch (e) { logError("extensions.popup", e); }
  };
  const popupUrl = `chrome-extension://${encodeURIComponent(extId)}/${rec.popupFull || rec.popup}`;
  const owner = activeCtx;
  const label = "popup " + extId + " " + popupWin.id;
  const wc = popupWin.webContents;
  const live = () => activeExtPopupWin === popupWin && !popupWin.isDestroyed();
  const localPage = html => "data:text/html;charset=utf-8," + encodeURIComponent(
    '<meta http-equiv="Content-Security-Policy" content="default-src none; style-src \'unsafe-inline\'">' +
    '<style>body{margin:24px;font:16px system-ui;color:' + (isLight ? "#222" : "#eee") +
    '}i{display:block;background:currentColor;opacity:.14;height:18px;border-radius:8px;margin:20px 0}a{color:inherit}</style>' + html);
  let done = false, waitingForRetry = false;
  const fail = reason => {
    if (!live() || done) return;
    done = true;
    clearTimeout(timeout);
    wc.stop();
    console.warn(label, reason);
    withContext(owner, () => toast("Extension did not respond. Retry from the panel."));
    popupWin.loadURL(localPage('<p>Extension unavailable</p><a href="https://retry.invalid/">Retry opening</a>'))
      .then(() => { waitingForRetry = true; }).catch(() => popupWin.close());
  };
  wc.on("will-navigate", (event,url) => {
    if (url !== "https://retry.invalid/") return;
    event.preventDefault();
    if (waitingForRetry && live()) withContext(owner, () => openExtensionPopupWindow(extId,anchor));
  });
  const timeout = setTimeout(() => fail("timeout"), 4000);
  console.time(label + " load");
  console.time(label + " first paint");
  popupWin.show();
  popupWin.loadURL(localPage('<p>Loading extension…</p><i></i><i></i><i></i>')).then(async () => {
    if (!live() || done) return;
    await popupWin.loadURL(popupUrl);
    if (!live() || done) return;
    console.timeEnd(label + " load");
    const paint = await wc.executeJavaScript(`new Promise(resolve => {
      function check() {
        const body = document.body;
        const busy = document.querySelector('[aria-busy="true"],[role="progressbar"],.spinner,.loading-spinner');
        if (busy?.getClientRects().length || !(body?.innerText.trim() || body?.querySelector("input,button,canvas,img,svg,iframe"))) {
          setTimeout(check, 80);
        } else requestAnimationFrame(() => requestAnimationFrame(() => resolve(performance.getEntriesByType("paint")[0]?.startTime)));
      }
      check();
    })`);
    if (!live() || done) return;
    console.timeEnd(label + " first paint");
    if (paint != null) console.log(label, "document first paint (ms)", paint);
    done = true;
    clearTimeout(timeout);
    measureAndPosition();
    setTimeout(() => { if (live()) measureAndPosition(); }, 250);
  }).catch(err => fail(err.message));
  popupWin.on("blur", () => { if (live()) closeActiveExtPopup(); });
  popupWin.on("closed", () => {
    clearTimeout(timeout);
    if (activeExtPopupWin === popupWin) activeExtPopupWin = null;
  });
  return { ok: true };
}

function launchWebAppWindow(appId) {
  const entry = (state.installedApps || []).find(a => a.id === appId);
  if (!entry) return { ok: false, error: "App not found" };
  const existing = webAppWindows.get(appId);
  if (existing && !existing.isDestroyed()) {
    existing.focus();
    return { ok: true };
  }
  const appWin = new BrowserWindow({
    width: 1120,
    height: 760,
    title: entry.name,
    autoHideMenuBar: true,
    backgroundColor: resolveEffectiveTheme() === "light" ? "#FFFFFF" : "#14171B",
    icon: resolveAppIconPath(),
    webPreferences: {
      partition: getPartition(state.currentSpace, false, 0, currentProfileId),
      contextIsolation: true,
      sandbox: true
    }
  });
  webAppWindows.set(appId, appWin);
  appWin.loadURL(entry.url).catch(() => {});
  appWin.on("closed", () => webAppWindows.delete(appId));
  return { ok: true };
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
  ctx.setupProfileChosen = !!opts.setupProfileChosen;
  return withContext(ctx, () => {
    loadPersisted();
    const isGlass = state.settings.glass !== "solid";
    const win = new BrowserWindow({
      width: 1340,
      height: 860,
      minWidth: 820,
      minHeight: 540,
      frame: false,
      movable: true,
      resizable: true,
      backgroundColor: isGlass ? "#00000000" : getThemeWindowBgColor(),
      ...(process.platform === "win32" ? { backgroundMaterial: state.settings.glass === "solid" ? "none" : "acrylic" } : {}),
      ...(process.platform === "darwin" && state.settings.glass !== "solid" ? { vibrancy: state.settings.glass === "liquid" ? "sidebar" : "under-window", visualEffectState: "active" } : {}),
      icon: loadAppIconNativeImage() || resolveAppIconPath(),
      webPreferences: {
        preload: path.join(__dirname, "preload-chrome.js"),
        additionalArguments: ["--argon-version=" + app.getVersion()],
        contextIsolation: true,
        sandbox: true
      }
    });
    mainWin = win;
    ctx.mainWin = win;
    windowContexts.set(win.id, ctx);

    attachShortcuts(win.webContents, ctx);
    win.loadFile(path.join(__dirname, "chrome.html"), {
      query: {
        theme: String(state.settings.theme || "system"),
        glass: String(state.settings.glass || "liquid"),
        accent: String(state.settings.accentShade || "blue-gray"),
        layout: String(state.settings.layout || "sidebar"),
        ambient: String(state.settings.ambientBackdrop || "pc-wallpaper")
      }
    });
    // SEC-02: Prevent the privileged UI window from navigating to untrusted content.
    // If a file drop, crafted link, or script manages to trigger navigation, these
    // guards ensure the UI window stays on chrome.html and never loads attacker HTML.
    win.webContents.on("will-navigate", (e) => e.preventDefault());
    win.webContents.on("will-frame-navigate", (e) => e.preventDefault());
    win.webContents.on("will-redirect", (e) => e.preventDefault());
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-attach-webview", (e) => e.preventDefault());

    win.on("resize", () => withContext(ctx, () => { closeActiveExtPopup(); layoutViews(); broadcastState(); }));
    win.on("move", () => closeActiveExtPopup());
    const reposition = () => {
      if (!win.isDestroyed()) win.webContents.send("argon:wallpaperBounds",wallpaperGeometry(win));
    };
    for (const event of ["move","resize","maximize","unmaximize"]) win.on(event,reposition);
    readDesktopFit(reposition);
    win.on("focus", () => readDesktopFit(reposition));
    win.on("focus", () => withContext(ctx, () => { const prev = cachedSysWall.mtimeMs; readSystemWallpaperDataUrl(false); if (cachedSysWall.mtimeMs !== prev) broadcastState(true); }));
    win.on("hide", () => closeActiveExtPopup());
    win.on("maximize", () => withContext(ctx, () => { layoutViews(); broadcastState(true); }));
    win.on("unmaximize", () => withContext(ctx, () => { layoutViews(); broadcastState(true); }));
    win.on("enter-full-screen", () => withContext(ctx, () => { isFullscreen = true; layoutViews(); broadcastState(true); }));
    win.on("leave-full-screen", () => withContext(ctx, () => { isFullscreen = mainWin ? mainWin.isFullScreen() : false; layoutViews(); broadcastState(true); }));
    win.on("closed", () => {
      withContext(ctx, () => {
        savePersisted(true);
        if (syncWatcher) { try { syncWatcher.close(); } catch (e) { logError("sync.watchClose", e); } syncWatcher = null; }
        if (ctx.mcpServer) { ctx.mcpServer.stop().catch(() => {}); }
        if (ctx.handoffService) { ctx.handoffService.stop().catch(() => {}); }
        if (activeExtPopupWin && !activeExtPopupWin.isDestroyed()) activeExtPopupWin.close();
        for (const aw of webAppWindows.values()) { if (aw && !aw.isDestroyed()) aw.close(); }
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
    try {
      const ni = loadAppIconNativeImage();
      if (ni && typeof win.setIcon === "function") win.setIcon(ni);
      if (process.platform === "win32" && app.isPackaged && typeof win.setAppDetails === "function") {
        win.setAppDetails({ appId: "com.argon.browser", appIconPath: resolveAppIconPath(false), relaunchDisplayName: "Argon Browser" });
      }
    } catch (e) {}
    ensureSystemTray();
      startSyncWatcher();
      if (state.settings.developerTools === true && state.settings.mcpEnabled) ensureMcpServer(ctx).start(state.settings.mcpPort).then(res => withContext(ctx, () => { reportMcpStart(res); broadcastState(true); }));
      if (state.settings.handoffEnabled) ensureHandoffService(ctx).startListener(state.settings.handoffPort, state.settings.handoffAllowLan).then(() => withContext(ctx, () => broadcastState(true)));
      ensureHandoffService(ctx).refreshKdeConnect().then(() => withContext(ctx, () => broadcastState(true)));
      const showStartupPicker = !!opts.askProfileOnStartup && state.settings.onboarded;
      const isFirstRun = !state.settings.onboarded && !showStartupPicker;
      if (isFirstRun || showStartupPicker) overlayOpen = true;
      createTab("argon://newtab", { spaceId: state.currentSpace, active: true });
      loadAllSavedExtensions().then(() => withContext(ctx, () => {
        ensurePreinstalledExtensions(0).catch(err => console.warn(err.message)).finally(() => scheduleBuiltinUpdates(ctx));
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
  const os = require("node:os");
  // Issue #52 R9: free system RAM alone missed the case where the machine is roomy but Argon
  // itself has grown large, which is the case a browser can actually do something about.
  const assessment = memoryPressure.assess({
    freeBytes: os.freemem(),
    totalBytes: os.totalmem(),
    privateKB: getRamUsageDetail().privateMB * 1024,
    budgetMB: Number(state.settings.memoryBudgetMB)
  });

  for (const ctx of windowContexts.values()) {
    withContext(ctx, () => {
      const mins = memoryPressure.sleepMinutesFor(state.settings, assessment.level);
      const autoCloseMins = state.settings.autoCloseEnabled ? (Number(state.settings.autoCloseMinutes) || 0) : 0;
      const thresholdMs = autoCloseMins * 60000;
      let autoClosedCount = 0;

      for (const t of [...state.tabs]) {
        if (thresholdMs > 0 && now >= wakeGraceUntil && isTabEligibleForAutoClose(t, now, thresholdMs, state, downloadItems)) {
          closeTab(t.id, "auto-inactive");
          autoClosedCount++;
          continue;
        }
        if (mins && now >= wakeGraceUntil && !t.pinned && !t.sleeping && !isTabKeptAwake(t, state) && (now - t.lastAccessed) > mins * 60000) {
          sleepTab(t, false);
        }
      }
      if (autoClosedCount > 0) {
        toast(`Closed ${autoClosedCount} inactive tab${autoClosedCount > 1 ? "s" : ""} · Undo (Ctrl+Shift+T)`);
      }
    });
  }
}, 45000);

// ── SEC-03: IPC sender verification wrappers ──

/** Channels that page-content (preload-page.js) is allowed to call. */
const PAGE_CHANNELS = new Set([
  "argon:getPageConfig",
  "argon:glance",
  "argon:hideSelector",
  "argon:progress",
  "argon:pipState",
  "argon:swipeBack",
  "argon:formEdited",
  "argon:scrollPosition",
  "argon:cwsRequestInstall",
]);

/**
 * Determine whether a webContents belongs to a known tab view
 * (as opposed to the chrome UI webContents).
 */
function isKnownTabView(wc) {
  for (const ctx of windowContexts.values()) {
    for (const v of ctx.views.values()) {
      if (v.webContents === wc) return true;
    }
  }
  return false;
}

/**
 * Determine whether a webContents is the chrome UI of a known window.
 */
function isChromeUI(wc) {
  for (const ctx of windowContexts.values()) {
    if (ctx.mainWin && !ctx.mainWin.isDestroyed() && ctx.mainWin.webContents === wc) return true;
  }
  return false;
}

/**
 * secureHandle(channel, policy, fn)
 * Wraps ipcMain.handle with sender verification.
 *   policy "ui"   – sender must be chrome UI webContents (top frame, packaged URL)
 *   policy "page" – sender must be a known tab view AND channel in PAGE_CHANNELS
 *   policy "any"  – either chrome UI or known tab view (for channels like getRamUsage
 *                   that have no event sender or are safe for any in-app caller)
 */
function secureHandle(channel, policy, fn) {
  ipcMain.handle(channel, (event, ...args) => {
    if (policy === "ui") {
      if (!event.senderFrame || !event.senderFrame.url.startsWith("file://")) return;
      if (!isChromeUI(event.sender)) return;
    } else if (policy === "page") {
      if (!PAGE_CHANNELS.has(channel)) return;
      if (!isKnownTabView(event.sender)) return;
    }
    // policy "any" skips sender checks (safe channels like getRamUsage)
    return fn(event, ...args);
  });
}

/**
 * secureOn(channel, policy, fn)
 * Same as secureHandle but for ipcMain.on (fire-and-forget messages).
 */
function secureOn(channel, policy, fn) {
  ipcMain.on(channel, (event, ...args) => {
    if (policy === "ui") {
      if (!event.senderFrame || !event.senderFrame.url.startsWith("file://")) return;
      if (!isChromeUI(event.sender)) return;
    } else if (policy === "page") {
      if (!PAGE_CHANNELS.has(channel)) return;
      if (!isKnownTabView(event.sender)) return;
    }
    return fn(event, ...args);
  });
}

// IPC Handlers (routed to the calling BrowserWindow's ProfileContext)
secureHandle("argon:getState", "ui", (e) => withContext(contextForEvent(e), () => publicState()));
secureHandle("argon:getRamUsage", "any", () => getRamUsageMB());
secureHandle("argon:getRamDetail", "ui", () => getRamUsageDetail());
secureHandle("argon:freeRamNow", "ui", (e) => withContext(contextForEvent(e), () => freeRamNow()));
secureHandle("argon:createTab", "ui", (e, url, opts) => withContext(contextForEvent(e), () => createTab(url, opts)));
secureHandle("argon:newWindow", "ui", (e) => withContext(contextForEvent(e), () => { openWindowForProfile(currentProfileId, { forceNew: true }); }));
secureHandle("argon:navigateTab", "ui", (e, id, url) => withContext(contextForEvent(e), () => navigateTab(id, url)));
secureHandle("argon:activateTab", "ui", (e, id) => withContext(contextForEvent(e), () => activateTab(id)));
secureHandle("argon:closeTab", "ui", (e, id) => withContext(contextForEvent(e), () => closeTab(id, "manual")));
secureHandle("argon:closeOtherTabs", "ui", (e, keepId) => withContext(contextForEvent(e), () => {
  const keep = state.tabs.find(t => t.id === keepId);
  if (!keep) return;
  for (const t of [...state.tabs]) {
    if (t.id !== keepId && !t.pinned && t.spaceId === keep.spaceId) closeTab(t.id, "manual");
  }
}));
secureHandle("argon:closeInactiveNow", "ui", (e) => withContext(contextForEvent(e), () => {
  const eligible = getEligibleInactiveTabs();
  if (!eligible.length) { toast("No eligible inactive tabs to close"); return 0; }
  for (const t of eligible) closeTab(t.id, "auto-inactive");
  toast(`Closed ${eligible.length} inactive tab${eligible.length > 1 ? "s" : ""} · Undo (Ctrl+Shift+T)`);
  return eligible.length;
}));
secureHandle("argon:duplicateTab", "ui", (e, id) => withContext(contextForEvent(e), () => {
  const t = state.tabs.find(x => x.id === id);
  if (t) createTab(t.url, { spaceId: t.spaceId, isPrivate: t.isPrivate, active: true });
}));
secureHandle("argon:moveTabToSpace", "ui", (e, id, spaceId) => withContext(contextForEvent(e), () => {
  const t = state.tabs.find(x => x.id === id);
  if (t && state.spaces.some(s => s.id === spaceId)) {
    t.spaceId = spaceId;
    if (state.activeTabId === id) switchSpace(spaceId);
    else broadcastState(true);
  }
}));
secureHandle("argon:reorderTabs", "ui", (e, fromId, toId) => withContext(contextForEvent(e), () => {
  const fi = state.tabs.findIndex(t => t.id === fromId);
  const ti = state.tabs.findIndex(t => t.id === toId);
  if (fi === -1 || ti === -1 || fi === ti) return;
  const [moved] = state.tabs.splice(fi, 1);
  state.tabs.splice(ti, 0, moved);
  broadcastState(true);
}));
secureHandle("argon:sleepTabNow", "ui", (e, id) => withContext(contextForEvent(e), () => {
  const t = state.tabs.find(x => x.id === id);
  if (t) toast(sleepTab(t, true) ? "Tab paused" : "This tab is in use.");
}));
secureHandle("argon:reopenClosed", "ui", (e, index) => withContext(contextForEvent(e), () => reopenClosedTab(index)));
secureHandle("argon:clearClosed", "ui", (e) => withContext(contextForEvent(e), () => { state.closedStack = []; savePersisted(true); broadcastState(true); }));
secureHandle("argon:chromeEditing", "ui", (event, value) => withContext(contextForEvent(event), () => { if (event.sender === mainWin.webContents) chromeEditing = !!value; }));
secureHandle("argon:pinTab", "ui", (e, id, pinned, scope, folderId) => withContext(contextForEvent(e), () => {
  const t = state.tabs.find(x => x.id === id);
  if (t && !t.isPrivate) { t.pinned = !!pinned; if (scope) t.pinScope = scope; t.pinFolderId = folderId || null; broadcastState(true); }
}));
secureHandle("argon:muteTab", "ui", (e, id) => withContext(contextForEvent(e), () => {
  const t = state.tabs.find(x => x.id === id);
  const v = views.get(id);
  if (t && v) { t.muted = !t.muted; v.webContents.setAudioMuted(t.muted); broadcastState(true); }
}));
secureHandle("argon:nav", "ui", (e, action, index) => withContext(contextForEvent(e), () => {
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
secureHandle("argon:getNavHistory", "ui", (e) => withContext(contextForEvent(e), () => {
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
secureHandle("argon:toggleMedia", "ui", (e, id) => withContext(contextForEvent(e), () => {
  const v = views.get(id);
  if (v) v.webContents.executeJavaScript("document.querySelectorAll('video,audio').forEach(m=>m.paused?m.play():m.pause())").catch(() => {});
}));
secureHandle("argon:switchSpace", "ui", (e, id) => withContext(contextForEvent(e), () => switchSpace(id)));
secureHandle("argon:addSpace", "ui", (e, name, color, emoji, isolated) => withContext(contextForEvent(e), () => {
  const sp = { id: "s" + Date.now(), name: String(name || "Space").slice(0, 24), color: color || "#e4e4e7", emoji: String(emoji || "").slice(0, 4), isolated: !!isolated };
  state.spaces.push(sp); savePersisted(); switchSpace(sp.id); if (sp.isolated) return loadAllSavedExtensions();
}));
secureHandle("argon:updateSpace", "ui", (e, id, patch) => withContext(contextForEvent(e), () => {
  const sp = state.spaces.find(s => s.id === id);
  if (!sp || !patch) return;
  if (patch.name) sp.name = String(patch.name).slice(0, 24);
  if (patch.color) sp.color = patch.color;
  if (patch.emoji !== undefined) sp.emoji = String(patch.emoji).slice(0, 4);
  if (typeof patch.isolated === "boolean") { sp.isolated = patch.isolated; if (sp.isolated) return loadAllSavedExtensions(); }
  savePersisted(); broadcastState(true);
}));
secureHandle("argon:deleteSpace", "ui", (e, id) => withContext(contextForEvent(e), () => {
  state.spaces = state.spaces.filter(s => s.id !== id);
  // Preserve every tab instead of orphaning it — untag tabs from deleted tag
  for (const t of state.tabs) {
    if (t.spaceId === id) t.spaceId = state.spaces.length ? state.spaces[0].id : "";
  }
  if (state.currentSpace === id) state.currentSpace = state.spaces.length ? state.spaces[0].id : "";
  savePersisted();
  if (state.currentSpace) switchSpace(state.currentSpace);
  else broadcastState(true);
}));
secureHandle("argon:reorderSpaces", "ui", (e, fromId, toId) => withContext(contextForEvent(e), () => {
  const fi = state.spaces.findIndex(s => s.id === fromId);
  const ti = state.spaces.findIndex(s => s.id === toId);
  if (fi === -1 || ti === -1 || fi === ti) return;
  const [moved] = state.spaces.splice(fi, 1);
  state.spaces.splice(ti, 0, moved);
  savePersisted();
  broadcastState(true);
}));
secureHandle("argon:getNetworkPrivacyStatus", "ui", (e) => withContext(contextForEvent(e), async () => {
  const ses = session.fromPartition(getPartition(state.currentSpace, false, 0, currentProfileId));
  let proxyInfo = "DIRECT";
  try { proxyInfo = await ses.resolveProxy("https://example.com"); } catch (err) {}
  const vpnExts = (state.loadedExtensions || []).filter(ext => /vpn|proton|mullvad|windscribe|warp|wireguard/i.test(ext.name || ""));
  return {
    webrtcPolicy: "disable_non_proxied_udp",
    httpsFirst: Boolean(state.settings.httpsFirst),
    proxyInfo: String(proxyInfo || "DIRECT"),
    proxyActive: proxyInfo && !/^DIRECT$/i.test(proxyInfo.trim()),
    vpnExtensions: vpnExts
  };
}));
secureHandle("argon:toggleSplit", "ui", (e, tabId) => withContext(contextForEvent(e), () => toggleSplit(tabId)));
secureHandle("argon:setSplitRatio", "ui", (e, ratio) => withContext(contextForEvent(e), () => { state.splitRatios[state.currentSpace] = Math.max(0.22, Math.min(0.78, Number(ratio) || 0.5)); savePersisted(); layoutViews(); }));
secureHandle("argon:openGlance", "ui", (e, url) => withContext(contextForEvent(e), () => openGlance(url)));
secureHandle("argon:closeGlance", "ui", (e) => withContext(contextForEvent(e), () => closeGlance()));
secureHandle("argon:promoteGlance", "ui", (e) => withContext(contextForEvent(e), () => promoteGlance()));
secureHandle("argon:glanceNav", "ui", (e, action) => withContext(contextForEvent(e), () => {
  if (!glanceView) return;
  const wc = glanceView.webContents;
  if (action === "back" && wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
  else if (action === "forward" && wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
  else if (action === "reload") wc.reload();
}));

// Privacy & Ad Blocker
secureHandle("argon:toggleSiteAdBlock", "ui", (e, host) => withContext(contextForEvent(e), () => {
  if (!host) return;
  if (state.adBlockPausedSites.includes(host)) { state.adBlockPausedSites = state.adBlockPausedSites.filter(h => h !== host); toast(`Ad Blocker enabled on ${host}`); }
  else { state.adBlockPausedSites.push(host); toast(`Ad Blocker paused on ${host}`); }
  savePersisted();
  const tab = getTargetWebTab();
  if (tab) views.get(tab.id).webContents.reload();
  broadcastState(true);
}));
secureHandle("argon:addCustomBlockDomain", "ui", (e, domain) => withContext(contextForEvent(e), () => {
  const clean = String(domain || "").trim().toLowerCase().replace(/^https?:\/\//, "").split("/")[0];
  if (!clean || !clean.includes(".")) return;
  if (!state.customBlockedDomains.includes(clean)) { state.customBlockedDomains.push(clean); savePersisted(); broadcastState(true); toast(`Blocking ${clean}`); }
}));
secureHandle("argon:removeCustomBlockDomain", "ui", (e, domain) => withContext(contextForEvent(e), () => {
  state.customBlockedDomains = state.customBlockedDomains.filter(d => d !== domain);
  savePersisted(); broadcastState(true);
}));
secureHandle("argon:clearBrowsingData", "ui", (e) => withContext(contextForEvent(e), async () => {
  state.history = [];
  const pid = sanitizeProfileId(currentProfileId);
  const parts = new Set([`persist:argon-p-${pid}-shared`]);
  for (const sp of state.spaces) {
    if (sp.isolated) parts.add(`persist:argon-p-${pid}-space-${sp.id}`);
  }
  for (const part of parts) {
    const ses = session.fromPartition(part);
    await ses.clearCache().catch(() => {});
    await ses.clearStorageData().catch(() => {});
  }
  savePersisted(); broadcastState(true); toast("Cleared cookies, cache, storage & history");
}));
secureHandle("argon:installUBlock", "ui", (e, variant) => withContext(contextForEvent(e), () => installChromeStoreExtension(variant === "classic" ? "cjpalhdlnbpafiamejdnhcphjbkeiagm" : "ddkjiahejlhfcafbddmgiahcphecmpfh")));

// Custom CSS Per Website IPC Handlers (Issue 2)
secureHandle("argon:getCustomCss", "ui", (e, host) => withContext(contextForEvent(e), () => {
  const clean = normalizeHost(host);
  return clean && Array.isArray(state.customCss[clean]) ? state.customCss[clean] : [];
}));
secureHandle("argon:saveCustomCss", "ui", (e, host, rules) => withContext(contextForEvent(e), async () => {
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
secureHandle("argon:previewCustomCss", "ui", (e, host, cssText) => withContext(contextForEvent(e), async () => {
  await applyPreviewCustomCssForHost(host, cssText);
  return { ok: true };
}));
secureHandle("argon:clearPreviewCustomCss", "ui", (e, host) => withContext(contextForEvent(e), async () => {
  await clearPreviewCustomCssForHost(host);
  return { ok: true };
}));

// Folders & Groups
secureHandle("argon:addPinFolder", "ui", (e, name, feedUrl) => withContext(contextForEvent(e), async () => {
  const f = { id: "pf_" + Date.now(), spaceId: state.currentSpace, name: String(name || "Folder").slice(0, 24), collapsed: false, feedUrl: feedUrl || "", feedItems: [] };
  state.pinFolders.push(f); savePersisted(); broadcastState(true);
  if (f.feedUrl) await refreshLiveFolder(f.id);
}));
secureHandle("argon:togglePinFolder", "ui", (e, id) => withContext(contextForEvent(e), () => { const f = state.pinFolders.find(x => x.id === id); if (f) { f.collapsed = !f.collapsed; savePersisted(); broadcastState(true); } }));
secureHandle("argon:deletePinFolder", "ui", (e, id) => withContext(contextForEvent(e), () => { state.pinFolders = state.pinFolders.filter(x => x.id !== id); state.tabs.forEach(t => { if (t.pinFolderId === id) t.pinFolderId = null; }); savePersisted(); broadcastState(true); }));
secureHandle("argon:refreshLiveFolder", "ui", (e, id) => withContext(contextForEvent(e), () => refreshLiveFolder(id)));
secureHandle("argon:addTabGroup", "ui", (e, name, color, tabIds) => withContext(contextForEvent(e), () => {
  const g = { id: "tg_" + Date.now(), spaceId: state.currentSpace, name: String(name || "Group").slice(0, 24), color: color || "#a1a1aa", collapsed: false };
  state.tabGroups.push(g);
  if (Array.isArray(tabIds)) tabIds.forEach(tid => { const t = state.tabs.find(x => x.id === tid); if (t) t.groupId = g.id; });
  savePersisted(); broadcastState(true);
}));
secureHandle("argon:toggleTabGroup", "ui", (e, id) => withContext(contextForEvent(e), () => { const g = state.tabGroups.find(x => x.id === id); if (g) { g.collapsed = !g.collapsed; savePersisted(); broadcastState(true); } }));
secureHandle("argon:assignTabGroup", "ui", (e, tabId, groupId) => withContext(contextForEvent(e), () => { const t = state.tabs.find(x => x.id === tabId); if (t) { t.groupId = groupId || null; broadcastState(true); } }));

// Page Tools & PDF Viewer
secureHandle("argon:suggest", "ui", (e, q) => withContext(contextForEvent(e), () => fetchSuggestions(q)));
function validSearchTemplate(value) {
  try { return typeof value === "string" && value.includes("%s") && new URL(value.replace("%s","test")).protocol === "https:"; } catch { return false; }
}
secureHandle("argon:saveSearchConfig", "ui", (event, config) => withContext(contextForEvent(event), () => {
  if (event.sender !== mainWin.webContents || !config || !Array.isArray(config.providers) || !Array.isArray(config.shortcuts)) return false;
  const valid = list => list.length <= 50 && list.every(x => x && typeof x.name === "string" && x.name.trim() && typeof x.kw === "string" && /^[a-z0-9_-]+$/i.test(x.kw) && validSearchTemplate(x.url)) && new Set(list.map(x => x.kw.toLowerCase())).size === list.length;
  if (!valid(config.providers) || !valid(config.shortcuts)) return false;
  state.settings.customProviders = config.providers; state.siteShortcuts = config.shortcuts;
  if (state.settings.searchEngine.startsWith("custom:") && !config.providers.some(x => "custom:"+x.kw === state.settings.searchEngine)) state.settings.searchEngine = "duckduckgo";
  savePersisted(); broadcastState(true); return true;
}));
secureHandle("argon:toggleReader", "ui", (e) => withContext(contextForEvent(e), () => runReaderMode()));
secureHandle("argon:capturePage", "ui", (e) => withContext(contextForEvent(e), () => captureActivePage()));
secureHandle("argon:zoom", "ui", (e, delta) => withContext(contextForEvent(e), () => adjustZoom(delta)));
secureHandle("argon:resetSiteZoom", "ui", (e, host) => withContext(contextForEvent(e), () => { if (typeof host !== "string") return; delete state.zoomFactors[host]; savePersisted(true); for (const t of state.tabs) { try { if (!t.isPrivate && new URL(t.url).hostname === host) views.get(t.id)?.webContents.setZoomFactor(1); } catch {} } broadcastState(true); }));
secureHandle("argon:translatePage", "ui", (e, always) => withContext(contextForEvent(e), () => translateActivePage(always)));
secureHandle("argon:toggleDarkenPage", "ui", (e) => withContext(contextForEvent(e), () => toggleDarkenActive()));
secureHandle("argon:startHideElement", "ui", (e) => withContext(contextForEvent(e), () => startHideElement()));
secureHandle("argon:undoHideElement", "ui", (e) => withContext(contextForEvent(e), () => undoHideElement()));
secureHandle("argon:togglePiP", "ui", (e) => withContext(contextForEvent(e), () => togglePiP()));
secureHandle("argon:openDevTools", "ui", (e) => withContext(contextForEvent(e), () => openDevTools()));
secureHandle("argon:findInPage", "ui", (e, text, opts) => withContext(contextForEvent(e), () => { const t = getTargetWebTab(); if (t && text) views.get(t.id).webContents.findInPage(text, opts || {}); }));
secureHandle("argon:stopFind", "ui", (e) => withContext(contextForEvent(e), () => { const t = getTargetWebTab(); if (t) views.get(t.id).webContents.stopFindInPage("clearSelection"); }));
const pdfJobs = new Map();
secureHandle("argon:cancelPdf", "ui", (event) => {
  const job = pdfJobs.get(event.sender.id);
  if (job) job.cancel();
});
secureHandle("argon:convertPdf", "ui", async (event, options = {}) => {
  const ctx = contextForEvent(event);
  const win = ctx?.mainWin;
  if (!win || event.sender !== win.webContents) return {error:"INVALID"};
  const id = event.sender.id;
  if (pdfJobs.has(id)) return {error:"BUSY"};
  const data = ctx.state.pdfTab;
  if (!data?.filePath || !/\.pdf$/i.test(data.filePath) || !path.isAbsolute(data.filePath)) return {error:"LOCAL"};
  const word = options.word === true;
  const {createPdfWorker} = require("./services/pdf-worker");
  const worker = createPdfWorker({file:data.filePath, word, password:options.password, ocr:options.ocr === true});
  const result = await new Promise(resolve => {
    const cancel = () => resolve({error:"CANCEL"});
    pdfJobs.set(id,{cancel});
    win.once("closed",cancel);
    worker.on("message", msg => {
      if (msg.page) {
        if (!win.isDestroyed()) win.webContents.send("argon:pdfProgress",msg.page,msg.total);
      } else resolve(msg);
    });
    worker.once("error", () => resolve({error:"INVALID"}));
    worker.once("exit", () => resolve({error:"INVALID"}));
    worker.once("exit", () => win.removeListener("closed",cancel));
  }).finally(async () => {
    pdfJobs.delete(id);
    await worker.terminate();
  });
  if (result.error) return result;
  if (win.isDestroyed() || ctx.state.pdfTab !== data) return {error:"CANCEL"};
  if (!word) return {pages:result.pages};
  const destination = await dialog.showSaveDialog(win, {
    title:"Save as Word", filters:[{name:"Word document",extensions:["docx"]}],
    defaultPath:path.join(ctx.pdfFolder || path.dirname(data.filePath),path.basename(data.filePath).replace(/\.pdf$/i,"-converted.docx"))
  });
  if (destination.canceled || !destination.filePath) return {error:"CANCEL"};
  if (!/\.docx$/i.test(destination.filePath)) return {error:"WRITE"};
  await fs.promises.writeFile(destination.filePath,result.bytes);
  ctx.pdfFolder = path.dirname(destination.filePath);
  return {ok:true};
});

secureHandle("argon:openPdfTools", "ui", e => withContext(contextForEvent(e), () => openPdfFileDialog(true)));
secureHandle("argon:openPdfDialog", "ui", (e) => withContext(contextForEvent(e), () => openPdfFileDialog()));
secureHandle("argon:openPdfPath", "ui", (e, filePath) => withContext(contextForEvent(e), () => loadPdfIntoViewer(filePath)));
secureHandle("argon:openPdfSanAi", "ui", (e, urlOrPath) => withContext(contextForEvent(e), () => loadPdfIntoViewer(urlOrPath, { sanAiOnly: true })));
secureHandle("argon:pickAmbientImage", "ui", (e) => withContext(contextForEvent(e), async () => {
  const res = await dialog.showOpenDialog(mainWin, {
    title: "Choose Ambient Backdrop Image",
    properties: ["openFile"],
    filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp", "gif"] }]
  });
  if (res.canceled || !res.filePaths.length) return { ok: false, canceled: true };
  try {
    const fp = res.filePaths[0];
    const ext = path.extname(fp).toLowerCase().slice(1);
    const mime = ext === "jpg" ? "jpeg" : ext;
    const dataUrl = `data:image/${mime};base64,${fs.readFileSync(fp).toString("base64")}`;
    state.settings.ambientImage = dataUrl;
    state.settings.ambientBackdrop = "user-image";
    savePersisted();
    broadcastState(true);
    return { ok: true, dataUrl };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}));
secureHandle("argon:getPreinstallStatus", "ui", () => currentPreinstallStatus);
secureHandle("argon:getSystemWallpaper", "ui", () => readSystemWallpaperDataUrl(false));
secureHandle("argon:refreshSystemWallpaper", "ui", (e) => withContext(contextForEvent(e), () => {
  const url = readSystemWallpaperDataUrl(true);
  broadcastState(true);
  return { ok: Boolean(url), dataUrl: url };
}));
secureHandle("argon:retryPreinstallExtensions", "ui", (e) => withContext(contextForEvent(e), () => ensurePreinstalledExtensions(0)));
secureHandle("argon:loadPdfFile", "ui", (e, p) => withContext(contextForEvent(e), () => loadPdfIntoViewer(p)));
secureHandle("argon:exportSanAiPdf", "ui", (e, htmlBody, title) => withContext(contextForEvent(e), () => exportSanAiPdf(htmlBody, title)));

// Bookmarks, History, Downloads, Extensions
secureHandle("argon:toggleBookmark", "ui", (e) => withContext(contextForEvent(e), () => toggleBookmarkForActive()));
secureHandle("argon:removeBookmark", "ui", (e, url) => withContext(contextForEvent(e), () => { state.bookmarks = state.bookmarks.filter(b => b.url !== url); savePersisted(); broadcastState(true); }));
secureHandle("argon:clearHistory", "ui", (e, since = 0) => withContext(contextForEvent(e), () => { state.history = state.history.filter(h => h.visitedAt < since); savePersisted(true); broadcastState(true); toast("History cleared"); }));
secureHandle("argon:removeHistory", "ui", (e, url) => withContext(contextForEvent(e), () => { state.history = state.history.filter(h => h.url !== url); savePersisted(true); broadcastState(true); }));
secureHandle("argon:downloadAction", "ui", (event, id, action) => withContext(contextForEvent(event), () => {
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
secureHandle("argon:clearDownloads", "ui", (e) => withContext(contextForEvent(e), () => { const priv = !!state.tabs.find(t => t.id === state.activeTabId)?.isPrivate; state.downloads = state.downloads.filter(d => d.private !== priv || downloadItems.has(d.id)); savePersisted(true); broadcastState(true); }));
// SEC-04: accept download ID, look up savePath from state, validate path containment, warn on dangerous extensions
secureHandle("argon:openDownload", "ui", async (e, downloadId) => {
  const d = withContext(contextForEvent(e), () => state.downloads.find(x => x.id === downloadId));
  if (!d || d.state !== "completed" || !d.savePath) return;
  const resolved = path.resolve(d.savePath);
  if (!isInsideDownloadsDir(resolved)) return;
  if (!fs.existsSync(resolved)) return;
  const ext = path.extname(resolved).replace(/^\./, "").toLowerCase();
  if (DANGEROUS_EXTENSIONS.has(ext)) {
    const { response } = await dialog.showMessageBox(mainWin, {
      type: "warning",
      buttons: ["Open", "Cancel"],
      defaultId: 1,
      cancelId: 1,
      title: "Open potentially dangerous file?",
      message: `"${path.basename(resolved)}" is a ${ext.toUpperCase()} file and could harm your computer.`,
      detail: "Only open files from sources you trust."
    });
    if (response !== 0) return;
  }
  shell.openPath(resolved);
});
secureHandle("argon:showDownload", "ui", (e, downloadId) => {
  const d = withContext(contextForEvent(e), () => state.downloads.find(x => x.id === downloadId));
  if (!d || d.state !== "completed" || !d.savePath) return;
  const resolved = path.resolve(d.savePath);
  if (!isInsideDownloadsDir(resolved)) return;
  if (!fs.existsSync(resolved)) return;
  shell.showItemInFolder(resolved);
});
secureHandle("argon:openChromeWebStore", "ui", (e) => withContext(contextForEvent(e), () => createTab("https://chromewebstore.google.com/", { active: true })));
secureHandle("argon:installStoreExtension", "ui", (e, input) => withContext(contextForEvent(e), () => installChromeStoreExtension(input)));
secureHandle("argon:loadExtension", "ui", (e) => withContext(contextForEvent(e), async () => {
  if (state.settings.developerTools !== true) return { ok: false, error: "Enable Developer Tools in About first." };
  const res = await dialog.showOpenDialog(mainWin, { properties: ["openDirectory"], title: "Select unpacked Chrome extension folder" });
  if (res.canceled || !res.filePaths.length) return;
  const dir = res.filePaths[0];
  if (!state.extensionPaths.includes(dir)) state.extensionPaths.push(dir);
  savePersisted(); await loadAllSavedExtensions(); toast(state.loadedExtensions.some(x => x.path === res.filePaths[0]) ? "Loaded extension" : "Extension could not load. Check its files.");
}));
secureHandle("argon:stageStoreExtension", "ui", (e, input) => withContext(contextForEvent(e), () => stageCrxFromStore(input)));
secureHandle("argon:stageCrxFile", "ui", (e) => withContext(contextForEvent(e), () => stageLocalCrxFile()));
secureHandle("argon:confirmStagedExtension", "ui", (e, stageId) => withContext(contextForEvent(e), () => confirmStagedExtension(stageId)));
secureHandle("argon:cancelStagedExtension", "ui", (e, stageId) => withContext(contextForEvent(e), () => cancelStagedExtension(stageId)));
secureHandle("argon:toggleExtensionEnabled", "ui", (e, extId, enabled) => withContext(contextForEvent(e), async () => {
  const rec = state.extensionMeta[extId];
  if (!rec) return { ok: false };
  rec.enabled = Boolean(enabled);
  const ses = session.fromPartition(`persist:argon-p-${sanitizeProfileId(currentProfileId)}-shared`);
  if (!rec.enabled) {
    await Promise.all([ses, ...isolatedExtensionSessions()].map(target => unloadExtensionFromSession(target, extId)));
    if (privatePartition) await unloadExtensionFromSession(session.fromPartition(privatePartition), extId);
  }
  savePersisted();
  await loadAllSavedExtensions();
  if (rec.enabled && !state.loadedExtensions.some(x => x.id === extId)) {
    toast("Could not enable " + rec.name);
    return { ok: false, error: "Extension failed to load" };
  }
  toast(`${rec.enabled ? "Enabled" : "Disabled"} ${rec.name}`);
  return { ok: true };
}));
secureHandle("argon:toggleExtensionPrivate", "ui", (e, extId, allow) => withContext(contextForEvent(e), async () => {
  const rec = state.extensionMeta[extId];
  if (!rec) return { ok: false };
  if (allow) {
    toast("Extensions cannot run in private tabs in this version.");
    return {ok:false,error:"Private tabs use temporary storage."};
  }
  rec.allowInPrivate = false;
  if (privatePartition) await unloadExtensionFromSession(session.fromPartition(privatePartition), extId);
  savePersisted();
  broadcastState(true);
  return { ok: true };
}));
secureHandle("argon:toggleExtensionPinned", "ui", (e, extId, pinned) => withContext(contextForEvent(e), () => {
  const rec = state.extensionMeta[extId];
  if (!rec) return { ok: false };
  rec.pinnedToDock = Boolean(pinned);
  savePersisted();
  broadcastState(true);
  return { ok: true };
}));
secureHandle("argon:reorderDockExtensions", "ui", (e, orderList) => withContext(contextForEvent(e), () => {
  state.settings.extDockOrder = Array.isArray(orderList) ? orderList.map(String) : [];
  savePersisted();
  broadcastState(true);
  return { ok: true };
}));
secureHandle("argon:checkExtensionUpdates", "ui", (e) => withContext(contextForEvent(e), () => checkExtensionUpdates()));
secureHandle("argon:openExtensionPopup", "ui", (e, extId, boundsHint) => withContext(contextForEvent(e), () => openExtensionPopupWindow(extId, boundsHint)));
secureHandle("argon:openExtensionOptions", "ui", (e, extId) => withContext(contextForEvent(e), () => {
  const rec = state.extensionMeta[extId];
  if (!rec || !rec.optionsPage) return { ok: false, error: "No options page declared" };
  createTab(`chrome-extension://${encodeURIComponent(extId)}/${rec.optionsPage}`, { active: true, title: `${rec.name} Options` });
  return { ok: true };
}));
secureHandle("argon:removeExtension", "ui", (e, id) => withContext(contextForEvent(e), async () => {
  const rec = state.extensionMeta[id] || state.loadedExtensions.find(x => x.id === id);
  if (!rec) return { ok: false };
  const ses = session.fromPartition(`persist:argon-p-${sanitizeProfileId(currentProfileId)}-shared`);
  await Promise.all([ses, ...isolatedExtensionSessions()].map(target => unloadExtensionFromSession(target, id)));
  if (privatePartition) await unloadExtensionFromSession(session.fromPartition(privatePartition), id);
  const sid = rec.storeId || (/^[a-p]{32}$/.test(rec.id) ? rec.id : "");
  if (sid && !state.preinstalledRemoved.includes(sid)) state.preinstalledRemoved.push(sid);
  state.extensionPaths = state.extensionPaths.filter(p => p !== rec.path);
  delete state.extensionMeta[id];
  state.settings.extDockOrder = (state.settings.extDockOrder || []).filter(x => x !== id);
  savePersisted();
  await loadAllSavedExtensions();
  toast(`Removed ${rec.name}`);
  return { ok: true };
}));
secureHandle("argon:installSiteAsApp", "ui", (e, tabId) => withContext(contextForEvent(e), () => {
  const t = state.tabs.find(x => x.id === tabId) || getTargetWebTab();
  if (!t || !/^https?:/i.test(t.url || "")) return { ok: false, error: "Open an HTTP/HTTPS website first" };
  try {
    const entry = extMgr.normalizeWebAppEntry({ name: t.title, url: t.url, favicon: t.favicon });
    if (state.installedApps.some(a => a.origin === entry.origin)) {
      return { ok: false, error: "This website is already installed as an app" };
    }
    state.installedApps.push(entry);
    savePersisted();
    broadcastState(true);
    toast(`Installed "${entry.name}" as app`);
    return { ok: true, app: entry };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}));
secureHandle("argon:launchWebApp", "ui", (e, appId) => withContext(contextForEvent(e), () => launchWebAppWindow(appId)));
secureHandle("argon:removeWebApp", "ui", (e, appId) => withContext(contextForEvent(e), () => {
  state.installedApps = state.installedApps.filter(a => a.id !== appId);
  savePersisted();
  broadcastState(true);
  return { ok: true };
}));
secureOn("argon:cwsRequestInstall", "page", (event, extId) => withContext(contextForWebContents(event.sender), () => {
  if (!extId || !/^[a-p]{32}$/i.test(String(extId))) return;
  const current = event.sender.getURL();
  if (!current.startsWith("https://chromewebstore.google.com/detail/") ||
      parseChromeExtensionId(current) !== String(extId).toLowerCase()) return;
  if (mainWin && !mainWin.isDestroyed()) {
    mainWin.webContents.send("argon:command", "cwsInstall", String(extId).toLowerCase());
  }
}));

// Real Import & Sync
secureHandle("argon:importBrowser", "ui", (e, browserId) => withContext(contextForEvent(e), () => { const r = importChromiumBookmarks(browserId); toast(r.msg); return r; }));
secureHandle("argon:importHtmlBookmarks", "ui", (e) => withContext(contextForEvent(e), () => importHtmlBookmarks()));
secureHandle("argon:exportHtmlBookmarks", "ui", (e) => withContext(contextForEvent(e), () => exportHtmlBookmarks()));
secureHandle("argon:pickSyncFolder", "ui", (e) => withContext(contextForEvent(e), async () => {
  const res = await dialog.showOpenDialog(mainWin, { properties: ["openDirectory"], title: "Choose Sync Folder (Dropbox, OneDrive, iCloud Drive, or Local)" });
  if (res.canceled || !res.filePaths.length) return;
  state.settings.syncFolder = res.filePaths[0];
  mergeFromSyncFolder(true);
  startSyncWatcher();
  migratePlainSyncFiles().catch(e => logError("sync.migrate", e));
  toast("Live Folder Sync connected");
}));
secureHandle("argon:syncNow", "ui", (e) => withContext(contextForEvent(e), () => mergeFromSyncFolder(false)));

secureHandle("argon:pickWallImage", "ui", (e) => withContext(contextForEvent(e), async () => {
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
secureHandle("argon:toggleKeepAwake", "ui", (e, host) => withContext(contextForEvent(e), () => {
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
secureHandle("argon:toggleTabNeverSleep", "ui", (e, tabId) => withContext(contextForEvent(e), () => {
  const t = state.tabs.find(x => x.id === tabId);
  if (!t) return;
  t.neverSleep = !t.neverSleep;
  toast(t.neverSleep ? `Keeping "${t.title}" awake` : `Allowed "${t.title}" to sleep`);
  broadcastState(true);
}));

// Browser Profiles IPC Handlers (Issue 5)
function registerProfile(name, iconStr, color, avatarImage) {
  const id = "prof_" + Date.now();
  const prof = {
    id,
    name: String(name || "New Profile").trim().slice(0, 28) || "New Profile",
    icon: String(iconStr || "👤").trim().slice(0, 4) || "👤",
    color: /^#[0-9a-f]{6}$/i.test(String(color || "")) ? color : "#475E75",
    avatarImage: (typeof avatarImage === "string" && /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,/i.test(avatarImage) && avatarImage.length <= 7 * 1024 * 1024) ? avatarImage : "",
    status: "active",
    statusNote: "",
    createdAt: Date.now()
  };
  profileRegistry.profiles.push(prof);
  saveProfileRegistry();
  return prof;
}
secureHandle("argon:createProfile", "ui", (e, ...args) => {
  const prof = registerProfile(...args);
  openWindowForProfile(prof.id, {forceNew:true});
  for (const ctx of windowContexts.values()) withContext(ctx, () => broadcastState(true));
  return prof;
});
secureHandle("argon:setupProfile", "ui", (event, id, name) => {
  const ctx = contextForEvent(event);
  if (!ctx || ctx.mainWin.webContents !== event.sender) return false;
  if (!id && typeof name === "string" && name.trim()) id = registerProfile(name).id;
  if (!profileRegistry.profiles.some(p=>p.id===id)) return false;
  if (ctx.profileId === id) return true;
  const target = openWindowForProfile(id,{setupProfileChosen:true});
  if (!target) return false;
  const closeSource = () => { if (!ctx.mainWin?.isDestroyed() && ctx.mainWin) ctx.mainWin.close(); };
  if (target.webContents.isLoading()) target.webContents.once("did-finish-load",closeSource);
  else setImmediate(closeSource);
  return true;
});
secureHandle("argon:updateProfile", "ui", (_, id, patch) => {
  const prof = profileRegistry.profiles.find(p => p.id === id);
  if (!prof || !patch) return;
  if (patch.name) prof.name = String(patch.name).trim().slice(0, 28);
  if (patch.icon !== undefined) prof.icon = String(patch.icon).trim().slice(0, 4) || "👤";
  if (patch.color && /^#[0-9a-f]{6}$/i.test(patch.color)) prof.color = patch.color;
  if (patch.status && ["active", "focus", "away", "busy"].includes(patch.status)) prof.status = patch.status;
  if (typeof patch.statusNote === "string") prof.statusNote = patch.statusNote.trim().slice(0, 80);
  if (patch.avatarImage === "") prof.avatarImage = "";
  else if (typeof patch.avatarImage === "string" && /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,/i.test(patch.avatarImage) && patch.avatarImage.length <= 7 * 1024 * 1024) prof.avatarImage = patch.avatarImage;
  saveProfileRegistry();
  for (const ctx of windowContexts.values()) withContext(ctx, () => broadcastState(true));
});
secureHandle("argon:switchProfile", "ui", (_, id, openInNewWindow = false) => {
  if (!profileRegistry.profiles.some(p => p.id === id)) return;
  openWindowForProfile(id, { forceNew: !!openInNewWindow });
  for (const ctx of windowContexts.values()) withContext(ctx, () => broadcastState(true));
});
secureHandle("argon:deleteProfile", "ui", async (_, id) => {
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
secureHandle("argon:pickProfileAvatar", "ui", (e) => withContext(contextForEvent(e), async () => {
  const res = await dialog.showOpenDialog(mainWin, {
    title: "Choose Profile Photo or GIF",
    properties: ["openFile"],
    filters: [{ name: "Images & Animated GIFs", extensions: ["png", "jpg", "jpeg", "webp", "gif", "svg"] }]
  });
  if (res.canceled || !res.filePaths.length) return { ok: false, canceled: true };
  try {
    const fp = res.filePaths[0];
    const st = fs.statSync(fp);
    if (st.size > 5 * 1024 * 1024) return { ok: false, error: "File too large (max 5 MB)" };
    const ext = path.extname(fp).slice(1).toLowerCase();
    const mime = ext === "jpg" ? "image/jpeg" : (ext === "svg" ? "image/svg+xml" : `image/${ext}`);
    const dataUrl = `data:${mime};base64,${fs.readFileSync(fp).toString("base64")}`;
    return { ok: true, dataUrl };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}));
secureHandle("argon:setAskProfileOnStartup", "ui", (_, val) => {
  profileRegistry.askOnStartup = !!val;
  saveProfileRegistry();
  for (const ctx of windowContexts.values()) withContext(ctx, () => broadcastState(true));
});

function applySettingEffects(k, v) {
  if (k === "developerTools" && v !== true) {
    state.settings.codingAgents = false;
    state.settings.mcpEnabled = false;
    const ctx = activeCtx;
    if (ctx?.mcpServer) ctx.mcpServer.stop().catch(err => console.warn("Could not stop local server", err.message));
    for (const view of views.values()) {
      const wc = view.webContents;
      if (!wc.isDestroyed() && wc.isDevToolsOpened()) wc.closeDevTools();
    }
    // SEC-12: removed CDP port toast (switch no longer exists)
    savePersisted(true);
  }
  if (["glass", "theme", "solidColor", "solidColorLight", "solidColorDark", "solidColorSameInBoth"].includes(k)) applyWindowMaterial();
  if (k === "layout") hoverExpanded = false;
  if (k === "glanceTrigger") { for (const view of views.values()) view.webContents.send("argon:glanceTrigger", v); }
  if (k === "darkenLightPages") { for (const view of views.values()) view.webContents.send("argon:applyDarken", !!v); }
  if (k === "cosmeticAdBlock") { for (const view of views.values()) view.webContents.send("argon:applyCosmeticAds", !!v); }
  if (k === "killPageAnimations") { for (const view of views.values()) view.webContents.send("argon:applyKillAnimations", !!v); }
  if (k === "customScrollbar") { for (const [id, view] of views.entries()) syncScrollbarCssForView(id, view.webContents); }
}

secureHandle("argon:saveSetting", "ui", (e, k, v) => withContext(contextForEvent(e), () => { const prior=state.settings[k]; if (k === "accentShade" && !["blue-gray","graphite","slate","silver","warm","custom"].includes(v)) v = "blue-gray"; if (k === "glass" && !["liquid","translucent","solid"].includes(v)) v = "translucent"; state.settings[k]=v; if (!savePersisted()) { state.settings[k]=prior; throw new Error("Could not save local settings"); } pageConfigCache.invalidateAll(); applySettingEffects(k,v); layoutViews(); broadcastState(true); }));
secureHandle("argon:saveSettingsBatch", "ui", (e, patch) => withContext(contextForEvent(e), () => {
  if (!patch || typeof patch !== "object") return;
  for (let [k, v] of Object.entries(patch)) { if (k === "accentShade" && !["blue-gray","graphite","slate","silver","warm","custom"].includes(v)) v = "blue-gray"; if (k === "glass" && !["liquid","translucent","solid"].includes(v)) v = "translucent"; state.settings[k] = v; applySettingEffects(k, v); }
  savePersisted(); pageConfigCache.invalidateAll(); layoutViews(); broadcastState(true);
}));
secureHandle("argon:applyPreset", "ui", (e, preset) => withContext(contextForEvent(e), () => {
  hoverExpanded = false;
  if (preset === "arc") Object.assign(state.settings, { layout: "sidebar", sidebarSide: "left", roundedCard: true, glass: "liquid", lgBlur: 0, lgBlurPx: 0, lgLensStrength: 100, translucentTransparency: 100, translucentFrost: 25, translucentFrostPx: 10, translucentReadability: true, ambientBackdrop: "pc-wallpaper", theme: "system", accentShade: "blue-gray", roomy: false });
  else if (preset === "top") Object.assign(state.settings, { layout: "top", roundedCard: false, glass: "translucent", lgBlur: 0, lgBlurPx: 0, lgLensStrength: 100, translucentTransparency: 100, translucentFrost: 25, translucentFrostPx: 10, translucentReadability: true, ambientBackdrop: "pc-wallpaper" });
  else if (preset === "minimal") Object.assign(state.settings, { layout: "sidebar", roundedCard: true, glass: "solid", lgBlur: 0, lgBlurPx: 0, lgLensStrength: 100, translucentTransparency: 100, translucentFrost: 25, translucentFrostPx: 10, translucentReadability: true, ambientBackdrop: "pc-wallpaper", theme: "dark", bookmarksMode: "off" });
  savePersisted(); pageConfigCache.invalidateAll(); applyWindowMaterial(); layoutViews(); broadcastState(true);
}));
secureHandle("argon:setSidebarWidth", "ui", (e, w) => withContext(contextForEvent(e), () => { state.settings.sidebarWidth = Math.max(EXPANDED_MIN, Math.min(EXPANDED_MAX, Number(w) || EXPANDED_DEFAULT)); layoutViews(); }));
secureHandle("argon:setHoverExpand", "ui", (e, expanded) => withContext(contextForEvent(e), () => { if (sidebarMode(state.settings) !== "compact") return; hoverExpanded = !!expanded; layoutViews(); broadcastState(); }));
secureHandle("argon:setOverlayOpen", "ui", (e, open) => withContext(contextForEvent(e), () => { overlayOpen = !!open; layoutViews(); }));
secureHandle("argon:winControl", "ui", (e, cmd) => withContext(contextForEvent(e), () => {
  if (!mainWin) return;
  if (cmd === "min") mainWin.minimize();
  else if (cmd === "max") mainWin.isMaximized() ? mainWin.unmaximize() : mainWin.maximize();
  else if (cmd === "close") mainWin.close();
  else if (cmd === "fullscreen") mainWin.setFullScreen(!mainWin.isFullScreen());
}));

const pageConfigCache = createPageConfigCache({ compute: (host) => computePageConfig(host) });

function computePageConfig(host) {
  const pol = trackingSvc.getEffectiveSitePolicy(host, state.settings, state.sitePrivacy, state.adBlockPausedSites);
  return {
    glanceTrigger: state.settings.glanceTrigger,
    hiddenSelectors: hiddenFor(state.hiddenSelectors, host).filter(isSafeSelector),
    darken: !!state.settings.darkenLightPages || !!state.darkenSites[host],
    cosmeticAdBlock: !!pol.trackers && !!state.settings.cosmeticAdBlock,
    fingerprinting: !!pol.fingerprinting,
    killPageAnimations: !!state.settings.killPageAnimations,
    lazyLoadMedia: !!state.settings.lazyLoadMedia
  };
}

secureHandle("argon:getPageConfig", "page", (e) => withContext(contextForWebContents(e.sender), () => {
  return pageConfigCache.get(hostOfSender(e));
}));

secureOn("argon:glance", "page", (e, url) => withContext(contextForWebContents(e.sender), () => openGlance(url)));
secureOn("argon:swipeBack", "page", (e) => withContext(contextForWebContents(e.sender), () => {
  const tab = getTargetWebTab();
  if (!tab) return;
  const v = views.get(tab.id);
  if (v.webContents.navigationHistory.canGoBack()) v.webContents.navigationHistory.goBack();
  else if (tab.spawnedFromLink) closeTab(tab.id);
}));
secureOn("argon:hideSelector", "page", (event, payload) => withContext(contextForWebContents(event.sender), () => {
  const host = hostOfSender(event);
  const list = addHidden(state.hiddenSelectors, host, payload?.selector);
  if (!list) return;
  savePersisted();
  pageConfigCache.invalidate(host);
  event.sender.send("argon:applyHidden", list);
  toast(`Hidden element on ${host}`);
}));
secureOn("argon:progress", "page", (event, pct) => withContext(contextForWebContents(event.sender), () => {
  for (const [id, v] of views.entries()) {
    if (v.webContents === event.sender) {
      const t = state.tabs.find(x => x.id === id);
      if (t) { t.progress = pct; if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send("argon:progress", { id, pct }); }
      break;
    }
  }
}));
secureOn("argon:formEdited", "page", event => {
  const {tab} = findTabAndContextByWcId(event.sender.id);
  if (tab) tab.formEdited = true;
});
secureOn("argon:scrollPosition", "page", (event, x, y) => {
  const {tab} = findTabAndContextByWcId(event.sender.id);
  if (tab && Number.isFinite(x) && Number.isFinite(y)) {
    tab.savedPosition = {url:tab.url, x, y, zoom:event.sender.getZoomFactor()};
  }
});
secureOn("argon:pipState", "page", (event, active) => withContext(contextForWebContents(event.sender), () => {
  for (const [id, v] of views.entries()) {
    if (v.webContents === event.sender) {
      const t = state.tabs.find(x => x.id === id);
      if (t) { t.pipActive = !!active; broadcastState(true); }
      break;
    }
  }
}));


/* ==========================================================================
   PHASE 3 IPC HANDLERS (Features 1-7)
   ========================================================================== */

// Feature 1: Passkeys
secureHandle("argon:getPasskeyStatus", "ui", (e) => withContext(contextForEvent(e), () =>
  activeCtx.passkeyService.getStatus(state.settings.passkeys, state.loadedExtensions)
));
secureHandle("argon:savePasskeyConfig", "ui", (e, patch) => withContext(contextForEvent(e), () => {
  state.settings.passkeys = passkeysSvc.sanitizePasskeyConfig({ ...state.settings.passkeys, ...(patch || {}) });
  savePersisted(true); broadcastState(true);
  return state.settings.passkeys;
}));

// Feature 2: Password Managers (Bitwarden & KeePassXC)
secureHandle("argon:getPasswordManagers", "ui", (e) => withContext(contextForEvent(e), () =>
  passwordMgrSvc.getProviderStatuses(state.loadedExtensions, state.settings.disabledPasswordManagers)
));
secureHandle("argon:installPasswordManager", "ui", (e, providerId) => withContext(contextForEvent(e), async () => {
  const spec = passwordMgrSvc.KNOWN_PROVIDERS[providerId];
  if (!spec) return { ok: false, error: "Unknown provider" };
  state.settings.disabledPasswordManagers = (state.settings.disabledPasswordManagers || []).filter(x => x !== providerId);
  savePersisted(true);
  return await installChromeStoreExtension(spec.storeId);
}));
secureHandle("argon:togglePasswordManager", "ui", (e, providerId, enabled) => withContext(contextForEvent(e), () => {
  const gate = enforceAuthGate(activeCtx, "passwordManagerConfig");
  if (!gate.ok) return gate;
  const set = new Set(state.settings.disabledPasswordManagers || []);
  if (enabled) set.delete(providerId); else set.add(providerId);
  state.settings.disabledPasswordManagers = [...set];
  savePersisted(true); broadcastState(true);
  return { ok: true };
}));
secureHandle("argon:getKeePassManifestGuide", "ui", () => passwordMgrSvc.buildWindowsHostExportInstructions());

// Feature 3: Biometric & Local OS Authentication
secureHandle("argon:getAuthStatus", "ui", (e) => withContext(contextForEvent(e), async () => {
  const osInfo = await biometricsSvc.checkOsAuthAvailability();
  return activeCtx.authService.getPublicStatus(state.settings.auth, Boolean(state.authPassphraseRecord), osInfo);
}));
secureHandle("argon:saveAuthSettings", "ui", (e, patch) => withContext(contextForEvent(e), () => {
  const gate = enforceAuthGate(activeCtx, "sensitiveSettings");
  if (!gate.ok) return gate;
  state.settings.auth = biometricsSvc.sanitizeAuthSettings({ ...state.settings.auth, ...(patch || {}) });
  savePersisted(true); broadcastState(true);
  return { ok: true, settings: state.settings.auth };
}));
secureHandle("argon:setAuthPassphrase", "ui", (e, passphrase) => withContext(contextForEvent(e), () => {
  const gate = enforceAuthGate(activeCtx, "sensitiveSettings");
  if (!gate.ok) return gate;
  try {
    state.authPassphraseRecord = biometricsSvc.hashPassphrase(passphrase);
    savePersisted(true); broadcastState(true);
    toast("Fallback passphrase configured");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}));
secureHandle("argon:unlockWithOs", "ui", (e, reason) => withContext(contextForEvent(e), async () => {
  const res = await activeCtx.authService.unlockWithOs(reason || "Unlock Argon Browser", state.settings.auth);
  broadcastState(true);
  return res;
}));
secureHandle("argon:unlockWithPassphrase", "ui", (e, passphrase) => withContext(contextForEvent(e), () => {
  const res = activeCtx.authService.unlockWithPassphrase(passphrase, state.authPassphraseRecord, state.settings.auth);
  broadcastState(true);
  return res;
}));
secureHandle("argon:lockArgonAuth", "ui", (e) => withContext(contextForEvent(e), () => {
  activeCtx.authService.lock();
  broadcastState(true);
  toast("Argon local lock engaged");
  return { ok: true };
}));

// Feature 4: Advanced Tracking Protection
secureHandle("argon:setTrackingPreset", "ui", (e, preset) => withContext(contextForEvent(e), () => {
  if (!["standard", "strict", "custom"].includes(preset)) return { ok: false };
  state.settings.trackingPreset = preset;
  if (preset === "standard") {
    Object.assign(state.settings, { adBlock: true, blockThirdPartyCookies: true, fingerprintingProtection: false, httpsFirst: true, privacyStrip: true });
  } else if (preset === "strict") {
    Object.assign(state.settings, { adBlock: true, blockThirdPartyCookies: true, fingerprintingProtection: true, httpsFirst: true, privacyStrip: true });
  }
  savePersisted(true); broadcastState(true);
  toast(`Tracking Protection: ${preset}`);
  return { ok: true };
}));
secureHandle("argon:setSitePrivacy", "ui", (e, host, patch) => withContext(contextForEvent(e), () => {
  const clean = normalizeHost(host);
  if (!clean) return { ok: false };
  if (!patch) delete state.sitePrivacy[clean];
  else state.sitePrivacy[clean] = { ...(state.sitePrivacy[clean] || {}), ...patch };
  pageConfigCache.invalidate(clean);
  savePersisted(true);
  const tab = getTargetWebTab();
  if (tab && normalizeHost(tab.url) === clean) views.get(tab.id)?.webContents.reload();
  broadcastState(true);
  return { ok: true };
}));
secureHandle("argon:saveCustomFilterList", "ui", (e, rawText) => withContext(contextForEvent(e), () => {
  const parsed = trackingSvc.parseCustomFilterList(rawText, 2000);
  state.customFilterListRaw = String(rawText || "").slice(0, 120000);
  state.customFilterDomains = parsed.domains;
  savePersisted(true); broadcastState(true);
  toast(`Loaded ${parsed.count} filter domains (${parsed.ignored} ignored)`);
  return { ok: true, count: parsed.count, ignored: parsed.ignored };
}));

// Feature 5: End-to-End Encrypted Synchronization
secureHandle("argon:initE2EESync", "ui", (e, deviceName) => withContext(contextForEvent(e), () => {
  return ensureSyncInitialized(activeCtx, deviceName || "Argon Desktop");
}));
secureHandle("argon:runE2EESync", "ui", (e) => withContext(contextForEvent(e), () => {
  return runE2EESyncCycle(activeCtx);
}));
secureHandle("argon:setE2EESyncCategories", "ui", (e, categories) => withContext(contextForEvent(e), () => {
  const safe = (Array.isArray(categories) ? categories : []).filter(c => e2eeSyncSvc.ALLOWED_CATEGORIES.includes(c));
  state.syncMeta.categories = safe;
  savePersisted(true); broadcastState(true);
  return { ok: true, categories: safe };
}));
secureHandle("argon:setE2EESyncPaused", "ui", (e, paused) => withContext(contextForEvent(e), () => {
  state.settings.syncPaused = Boolean(paused);
  activeCtx.e2eeSync.status = paused ? e2eeSyncSvc.SYNC_STATES.WAITING : e2eeSyncSvc.SYNC_STATES.LOCAL_ENCRYPTED;
  savePersisted(true); broadcastState(true);
  return { ok: true };
}));
secureHandle("argon:exportSyncPairingBundle", "ui", (e) => withContext(contextForEvent(e), () => {
  const gate = enforceAuthGate(activeCtx, "syncKeyExport");
  if (!gate.ok) return gate;
  const sm = state.syncMeta;
  const myDev = sm.devices.find(d => d.deviceId === sm.deviceId);
  if (!myDev) return { ok: false, error: "Initialize E2EE Sync first" };
  return { ok: true, bundle: JSON.stringify({ proto: "argon-sync-device-v1", deviceId: myDev.deviceId, name: myDev.name, publicKey: myDev.publicKey, keyEpoch: sm.keyEpoch }) };
}));
secureHandle("argon:pairSyncDevice", "ui", (e, bundleJson) => withContext(contextForEvent(e), () => {
  try {
    const b = JSON.parse(String(bundleJson || ""));
    if (b.proto !== "argon-sync-device-v1" || !b.deviceId || !b.publicKey) {
      return { ok: false, error: "Invalid device pairing bundle" };
    }
    const exists = state.syncMeta.devices.find(d => d.deviceId === b.deviceId);
    if (exists) { exists.status = "authorized"; exists.name = String(b.name || exists.name).slice(0, 48); }
    else state.syncMeta.devices.push({ deviceId: String(b.deviceId).slice(0, 40), name: String(b.name || "Paired Device").slice(0, 48), publicKey: String(b.publicKey), status: "authorized", pairedAt: Date.now(), lastSeen: 0 });
    savePersisted(true); broadcastState(true);
    toast(`Authorized sync device "${b.name}"`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: "Malformed JSON pairing bundle" };
  }
}));
secureHandle("argon:revokeSyncDevice", "ui", (e, deviceId) => withContext(contextForEvent(e), () => {
  const gate = enforceAuthGate(activeCtx, "deviceRevocation");
  if (!gate.ok) return gate;
  const dev = state.syncMeta.devices.find(d => d.deviceId === deviceId);
  if (!dev) return { ok: false, error: "Device not found" };
  dev.status = "revoked";
  savePersisted(true); broadcastState(true);
  toast(`Revoked sync device "${dev.name}"`);
  return { ok: true };
}));
secureHandle("argon:rotateSyncKey", "ui", (e) => withContext(contextForEvent(e), () => {
  const gate = enforceAuthGate(activeCtx, "syncKeyExport");
  if (!gate.ok) return gate;
  const newMsk = e2eeSyncSvc.generateMasterKey();
  const recoveryCode = e2eeSyncSvc.generateRecoveryCode();
  const localWrapped = sealSecretLocally({ msk: newMsk.toString("base64") });
  if (localWrapped.enc !== "safeStorage") return { ok: false, error: "safeStorage unavailable; cannot rotate safely" };
  state.syncMeta.localMskWrapped = localWrapped;
  state.syncMeta.wrappedMsk = e2eeSyncSvc.wrapMasterKeyWithRecovery(newMsk, recoveryCode);
  state.syncMeta.keyEpoch = (Number(state.syncMeta.keyEpoch) || 1) + 1;
  state.syncMeta.categoryHashes = {};
  savePersisted(true); broadcastState(true);
  return { ok: true, recoveryCode, keyEpoch: state.syncMeta.keyEpoch };
}));
secureHandle("argon:resolveSyncConflict", "ui", (e, conflictId, choice) => withContext(contextForEvent(e), () => {
  const idx = activeCtx.e2eeSync.conflicts.findIndex(c => c.id === conflictId);
  if (idx === -1) return { ok: false, error: "Conflict not found" };
  const cf = activeCtx.e2eeSync.conflicts.splice(idx, 1)[0];
  if (choice === "remote") {
    applyMergedSyncCategory(activeCtx, cf.category, cf.remoteData);
    state.syncMeta.categorySeqs[cf.category] = Math.max(state.syncMeta.categorySeqs[cf.category] || 0, cf.remoteSeq || 0);
    if (cf.remoteHash) state.syncMeta.categoryHashes[cf.category] = cf.remoteHash;
  } else if (choice === "merge") {
    applyMergedSyncCategory(activeCtx, cf.category, e2eeSyncSvc.mergeCategoryData(cf.category, cf.localData, cf.remoteData));
    if (cf.remoteHash) state.syncMeta.categoryHashes[cf.category] = cf.remoteHash;
  }
  savePersisted(true); broadcastState(true);
  toast(`Resolved ${cf.category} conflict (${choice})`);
  return { ok: true };
}));

// Feature 6: Coding Agent Integration (Argon MCP Server)
secureHandle("argon:toggleMcpServer", "ui", (e, enabled, port) => withContext(contextForEvent(e), async () => {
  if (state.settings.developerTools !== true) return { ok: false, error: "Enable Developer Tools in About first." };
  const srv = ensureMcpServer(activeCtx);
  const nextPort = Number(port) || Number(state.settings.mcpPort) || mcpSvc.DEFAULT_MCP_PORT;
  state.settings.mcpPort = nextPort;
  if (enabled) {
    const res = reportMcpStart(await srv.start(nextPort));
    state.settings.mcpEnabled = res.ok;
    savePersisted(true); broadcastState(true);
    if (res.ok) toast(`Argon MCP Server listening on 127.0.0.1:${nextPort}`);
    return res;
  } else {
    await srv.stop();
    state.settings.mcpEnabled = false;
    savePersisted(true); broadcastState(true);
    toast("Argon MCP Server stopped");
    return { ok: true };
  }
}));
secureHandle("argon:createMcpClient", "ui", (e, name, permissions, options) => withContext(contextForEvent(e), () => {
  if (state.settings.developerTools !== true) return { ok: false, error: "Enable Developer Tools in About first." };
  const hasWrite = permissions && (permissions.navigate || permissions.interact || permissions.fill_forms || permissions.manage_tabs || permissions.downloads);
  if (hasWrite) {
    const gate = enforceAuthGate(activeCtx, "mcpWritePermissions");
    if (!gate.ok) return gate;
  }
  const { client, plainToken } = mcpSvc.createMcpClient(name, permissions || {}, options || {});
  state.mcpClients.push(client);
  savePersisted(true); broadcastState(true);
  return { ok: true, clientId: client.id, name: client.name, plainToken, tokenPreview: client.tokenPreview };
}));
secureHandle("argon:updateMcpClientPerms", "ui", (e, clientId, permissions) => withContext(contextForEvent(e), () => {
  if (state.settings.developerTools !== true) return { ok: false, error: "Enable Developer Tools in About first." };
  const hasWrite = permissions && (permissions.navigate || permissions.interact || permissions.fill_forms || permissions.manage_tabs || permissions.downloads);
  if (hasWrite) {
    const gate = enforceAuthGate(activeCtx, "mcpWritePermissions");
    if (!gate.ok) return gate;
  }
  const c = state.mcpClients.find(x => x.id === clientId);
  if (!c) return { ok: false, error: "Client not found" };
  c.permissions = mcpSvc.sanitizePermissions(permissions);
  savePersisted(true); broadcastState(true);
  return { ok: true };
}));
secureHandle("argon:revokeMcpClient", "ui", (e, clientId) => withContext(contextForEvent(e), () => {
  const c = state.mcpClients.find(x => x.id === clientId);
  if (!c) return { ok: false };
  c.revoked = true;
  if (activeCtx.mcpServer) activeCtx.mcpServer.activeSessions.delete(clientId);
  savePersisted(true); broadcastState(true);
  toast(`Revoked MCP client "${c.name}"`);
  return { ok: true };
}));

// Feature 7: Cross-Device Handoff
secureHandle("argon:toggleHandoff", "ui", (e, enabled, allowLan) => withContext(contextForEvent(e), async () => {
  const svc = ensureHandoffService(activeCtx);
  state.settings.handoffAllowLan = Boolean(allowLan);
  if (enabled) {
    const res = await svc.startListener(state.settings.handoffPort, state.settings.handoffAllowLan);
    state.settings.handoffEnabled = res.ok;
    savePersisted(true); broadcastState(true);
    return res;
  } else {
    await svc.stop();
    state.settings.handoffEnabled = false;
    savePersisted(true); broadcastState(true);
    return { ok: true };
  }
}));
secureHandle("argon:refreshKdeConnect", "ui", (e) => withContext(contextForEvent(e), async () => {
  const res = await ensureHandoffService(activeCtx).refreshKdeConnect();
  broadcastState(true);
  return res;
}));
secureHandle("argon:getHandoffPairingBundle", "ui", (e) => withContext(contextForEvent(e), () => {
  const idObj = getOrCreateHandoffIdentity(activeCtx);
  const bundle = handoffSvc.buildPairingBundle(idObj, state.settings.handoffPort, handoffSvc.getLocalLanIp());
  return { ok: true, bundle: JSON.stringify(bundle), pairingCode: bundle.pairingCode };
}));
secureHandle("argon:pairHandoffDevice", "ui", (e, bundleJson) => withContext(contextForEvent(e), () => {
  try {
    const b = JSON.parse(String(bundleJson || ""));
    if (b.proto !== "argon-handoff-v1" || !b.deviceId || !b.signPublicKey || !b.dhPublicKey) {
      return { ok: false, error: "Invalid handoff pairing bundle" };
    }
    if (b.expiresAt && Date.now() > Number(b.expiresAt)) {
      return { ok: false, error: "Pairing bundle expired — generate a new one on the peer device" };
    }
    const existing = state.handoffPairedDevices.find(d => d.deviceId === b.deviceId);
    if (existing) {
      Object.assign(existing, { name: String(b.name || existing.name).slice(0, 48), address: String(b.address || existing.address), signPublicKey: b.signPublicKey, dhPublicKey: b.dhPublicKey, status: "authorized" });
    } else {
      state.handoffPairedDevices.push({
        deviceId: String(b.deviceId).slice(0, 40),
        name: String(b.name || "Argon Device").slice(0, 48),
        platform: String(b.platform || ""),
        address: String(b.address || "127.0.0.1:47832"),
        signPublicKey: b.signPublicKey,
        dhPublicKey: b.dhPublicKey,
        status: "authorized",
        pairedAt: Date.now()
      });
    }
    savePersisted(true); broadcastState(true);
    toast(`Paired handoff device "${b.name}"`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: "Invalid JSON pairing bundle" };
  }
}));
secureHandle("argon:revokeHandoffDevice", "ui", (e, deviceId) => withContext(contextForEvent(e), () => {
  const gate = enforceAuthGate(activeCtx, "deviceRevocation");
  if (!gate.ok) return gate;
  const d = state.handoffPairedDevices.find(x => x.deviceId === deviceId);
  if (d) d.status = "revoked";
  savePersisted(true); broadcastState(true);
  return { ok: true };
}));
secureHandle("argon:sendTabHandoff", "ui", (e, tabId, targetDeviceId, transport = "argon") => withContext(contextForEvent(e), async () => {
  const tab = state.tabs.find(t => t.id === tabId) || getTargetWebTab();
  if (!tab) return { ok: false, error: "No tab selected" };
  if (tab.isPrivate) return { ok: false, error: "Private tabs are blocked from Cross-Device Handoff" };
  const uCheck = handoffSvc.validateHandoffUrl(tab.url);
  if (!uCheck.ok) return { ok: false, error: uCheck.error };

  const svc = ensureHandoffService(activeCtx);
  if (transport === "kdeconnect") {
    const res = await handoffSvc.sendViaKdeConnect(targetDeviceId, uCheck.url);
    svc.recordHistory({ direction: "out", status: res.ok ? "sent" : "failed", deviceName: `KDE Connect (${targetDeviceId})`, deviceId: targetDeviceId, url: uCheck.url, title: tab.title });
    broadcastState(true);
    if (res.ok) toast("Sent tab via KDE Connect");
    return res;
  }
  const peer = state.handoffPairedDevices.find(d => d.deviceId === targetDeviceId && d.status !== "revoked");
  if (!peer) return { ok: false, error: "Paired device not found or revoked" };
  const res = await svc.sendToArgonPeer(peer, { url: uCheck.url, title: tab.title, isPrivate: false });
  broadcastState(true);
  if (res.ok) toast(`Sent tab to ${peer.name}`);
  return res;
}));
secureHandle("argon:acceptIncomingHandoff", "ui", (e, msgId) => withContext(contextForEvent(e), () => {
  const svc = ensureHandoffService(activeCtx);
  const item = svc.incomingQueue.find(x => x.msgId === msgId);
  if (!item) return { ok: false };
  const uCheck = handoffSvc.validateHandoffUrl(item.url);
  svc.dismissIncoming(msgId);
  if (!uCheck.ok) { broadcastState(true); return { ok: false, error: uCheck.error }; }
  createTab(uCheck.url, { active: true, title: item.title });
  broadcastState(true);
  return { ok: true };
}));
secureHandle("argon:dismissIncomingHandoff", "ui", (e, msgId) => withContext(contextForEvent(e), () => {
  ensureHandoffService(activeCtx).dismissIncoming(msgId);
  broadcastState(true);
  return { ok: true };
}));

try {
  nativeTheme.on("updated", () => {
    for (const ctx of windowContexts.values()) {
      withContext(ctx, () => {
        if (state.settings.theme === "system") applyWindowMaterial();
        broadcastState(true);
      });
    }
  });
} catch (e) {}
// SEC-13: Single-instance lock — prevent profile state corruption from two processes
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on("second-instance", (_event, argv) => {
    // Still starting up: the first window is about to appear anyway.
    if (!app.isReady()) return;
    const urls = argv.filter(arg => arg.startsWith("https:") || arg.startsWith("http:"));
    // Closed to the tray (or no window left): bring one back, as the tray menu does.
    const target = mainWin && !mainWin.isDestroyed() ? mainWin : createMainWindow();
    if (!target) return;
    if (target.isMinimized()) target.restore();
    target.show();
    target.focus();
    withContext(windowContexts.get(target.id), () => { for (const url of urls) createTab(url, { active: true }); });
  });

  app.whenReady().then(createMainWindow);
}
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
