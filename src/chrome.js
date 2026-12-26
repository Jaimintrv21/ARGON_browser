const APP_VERSION = window.argon.appVersion;
const $ = id => document.getElementById(id);
const QUICK_COLORS = DS_NEUTRAL_PRESETS.slice(2).map(x => x.hex).concat(["#475E75", "#6A8299", "#067647", "#9A5B00", "#B42318"]);
const STATUS_META = {
  active: { label: "Active / Available" },
  focus: { label: "Focus Mode" },
  away: { label: "Away" },
  busy: { label: "Do Not Disturb" }
};
const STORE_BUTTONS = [
  { id: "ublock", label: "uBlock Origin Lite", el: "ublockBtn", storeId: "ddkjiahejlhfcafbddmgiahcphecmpfh", fallback: "shield" },
  { id: "bitwarden", label: "Bitwarden", el: "bitwardenBtn", storeId: "nngceckbapebfimnlniiiahkandclblb", fallback: "password" }
];
const DOCK_CATALOG = [
  ...STORE_BUTTONS,
  { id: "dock", label: "Dock", el: "dockMenuBtn" },
  { id: "split", label: "Split View", el: "splitBtn" },
  { id: "customize", label: "Customize Dock", el: "customizeDockBtn" },
  { id: "ram", label: "Free RAM", el: "ramBtn" },
  { id: "pdf", label: "PDF Viewer", el: "pdfBtn" },
  { id: "tools", label: "Page Tools", el: "toolsBtn" },
  { id: "search", label: "Command Bar", el: "pill" },
  { id: "extensions", label: "Extensions", el: "extDockBtn" },
  { id: "settings", label: "Settings", el: "cog" }
];
const REQUIRED_DOCK = ["ublock", "bitwarden", "settings"];
const DEFAULT_DOCK_ITEMS = ["ublock", "dock", "split", "bitwarden", "customize", "settings"];
let draggedSpaceId = null;
let cachedNetStatus = null;
let pendingStagedExt = null;
const QUICK_EMOJIS = ["🏠", "💼", "🔬", "🎨", "⚡", "🎮", "📚", "🔒", "🌍", "🎵"];
const PROFILE_EMOJIS = ["👤", "💼", "🔬", "🛡️", "🚀", "🎨", "📚", "⚡", "🌐", "🦊"];

let ST = null;
let selectedMediaTabId = null;
let sel = 0;
let items = [];
let ntSuggestItems = [];
let ntSel = -1;
let ntSuggestTimer = 0;
let ntRequest = 0;
let isolated = false;
let chosenColor = "#475E75";
let editingSpaceId = null;
let editingProfileId = null;
let profileChosenColor = "#475E75";
let profileChosenAvatar = "";
let rafQueued = false;
let activeSettingsSection = "Appearance";
let authRetryFn = null;
let cachedAuthOsInfo = null;
let authOsCheckInFlight = false;
let currentMcpBannerClientId = "";
let currentHandoffMsgId = "";
let folderDialogMode = "pinFolder";
let obStep = 0;
let toastTimer = 0;
let currentRamMB = 0;
let detectedCwsId = null;
let draggedTabId = null;

// Custom CSS Editor state (Issue 2)
let ccCurrentHost = "";
let ccRules = [];
let ccSelectedRuleId = "";
const unsavedCustomCssDrafts = {}; // host -> { rules, selectedId }

// PDF Viewer state
let pdfMode = "native";
let readingPages = null;
let pdfZoom = 100;
let pdfRot = 0;
let pdfInverted = false;
let pdfPaper = "dark";

function mk(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function btn(name, title, fn, cls = "mini") {
  const b = mk("button", cls);
  b.replaceChildren(icon(name));
  if (title) b.title = title;
  b.onclick = e => { e.stopPropagation(); fn(e); };
  return b;
}

function showToast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
}

function rgbToHex(r, g, b) {
  return "#" + [r, g, b].map(x => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, "0")).join("");
}

function analyzeWallImage(dataUrl) {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      try {
        const c = document.createElement("canvas");
        c.width = 48; c.height = 48;
        const ctx = c.getContext("2d");
        ctx.drawImage(img, 0, 0, 48, 48);
        const data = ctx.getImageData(0, 0, 48, 48).data;
        let rS = 0, gS = 0, bS = 0, cnt = 0;
        for (let i = 0; i < data.length; i += 4) { rS += data[i]; gS += data[i + 1]; bS += data[i + 2]; cnt++; }
        const r = rS / cnt, g = gS / cnt, b = bS / cnt;
        const theme = ((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255) > 0.54 ? "light" : "dark";
        const sr = theme === "light" ? (r * 0.25 + 245 * 0.75) : (r * 0.28 + 20 * 0.72);
        const sg = theme === "light" ? (g * 0.25 + 245 * 0.75) : (g * 0.28 + 20 * 0.72);
        const sb = theme === "light" ? (b * 0.25 + 248 * 0.75) : (b * 0.28 + 24 * 0.72);
        resolve({ theme, searchBarColor: rgbToHex(sr, sg, sb) });
      } catch (e) { resolve(null); }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

async function pickAndAnalyzeWallImage() {
  const dataUrl = await window.argon.pickWallImage();
  if (!dataUrl) return;
  if (ST?.settings?.autoThemeFromWall) {
    const res = await analyzeWallImage(dataUrl);
    if (res) {
      await window.argon.saveSettingsBatch({ theme: res.theme, searchBarColor: res.searchBarColor });
      showToast(`Matched ${res.theme} theme & search bar color from wallpaper`);
    }
  }
}

function resolveUrl(q) {
  q = String(q || "").trim();
  if (!q) return null;
  if (/^https?:\/\//i.test(q)) return q;
  const parts = q.split(/\s+/);
  if (parts.length >= 2 && ST?.siteShortcuts) {
    const sc = ST.siteShortcuts.find(s => s.kw.toLowerCase() === parts[0].toLowerCase());
    if (sc) return sc.url.replace("%s", encodeURIComponent(parts.slice(1).join(" ")));
  }
  if ((!/\s/.test(q) && /\.[a-z]{2,}(\/|:|$)/i.test(q)) || /^localhost(:|\/|$)/.test(q)) return "https://" + q;
  const eng = ST?.settings?.searchEngine || "duckduckgo";
  if (eng === "google") return "https://www.google.com/search?q=" + encodeURIComponent(q);
  if (eng === "brave") return "https://search.brave.com/search?q=" + encodeURIComponent(q);
  if (eng === "bing") return "https://www.bing.com/search?q=" + encodeURIComponent(q);
  if (eng === "kagi") return "https://kagi.com/search?q=" + encodeURIComponent(q);
  const custom = ST?.settings?.customProviders?.find(x => "custom:" + x.kw === eng);
  if (custom) return custom.url.replace("%s", encodeURIComponent(q));
  if (eng === "custom" && ST?.settings?.customSearchUrl) return ST.settings.customSearchUrl.replace("%s", encodeURIComponent(q));
  return "https://duckduckgo.com/?q=" + encodeURIComponent(q);
}

function runBarCommand(cmdId) {
  const cmd = getAllCommands().find(c => c.id === cmdId);
  if (cmd) {
    if (cmd.isAvailable && !cmd.isAvailable()) {
      showToast(`"${cmd.title}" requires an active web page`);
      return;
    }
    cmd.run();
    return;
  }
  if (cmdId === "pdf") window.argon.openPdfTools();
  else if (cmdId === "split") window.argon.toggleSplit();
  else if (cmdId === "reader") window.argon.toggleReader();
  else if (cmdId === "capture") window.argon.capturePage();
  else if (cmdId === "darken") window.argon.toggleDarkenPage();
  else if (cmdId === "hide") window.argon.startHideElement();
  else if (cmdId === "pip") window.argon.togglePiP();
  else if (cmdId === "translate") window.argon.translatePage(false);
  else if (cmdId === "freeram") window.argon.freeRamNow();
  else if (cmdId === "store") window.argon.openChromeWebStore();
  else if (cmdId === "private") window.argon.createTab("argon://newtab", { active: true, isPrivate: true });
  else if (cmdId === "devtools" && ST?.settings?.developerTools === true) window.argon.openDevTools();
  else if (cmdId === "settings") window.argon.createTab("argon://settings", { active: true });
}

/* ==========================================================================
   ISSUE 6: UNIFIED COMMAND REGISTRY (SHARED BY CTRL+K AND ADDRESS BAR)
   ========================================================================== */
function hasActiveWebTab() {
  const cur = ST?.tabs?.find(t => t.id === ST.activeTabId);
  if (cur && cur.url && /^https?:\/\//i.test(cur.url)) return true;
  return !!ST?.tabs?.some(t => t.url && /^https?:\/\//i.test(t.url));
}

const COMMAND_REGISTRY = [
  { id: "tab.new", title: "New Tab", desc: "Open a blank New Tab in the current Space", category: "Tabs", shortcut: "Ctrl+T", keywords: "new tab open blank", run: () => window.argon.createTab("argon://newtab", { active: true }) },
  { id: "win.new", title: "New Window", desc: "Open a new window in the active profile", category: "Tabs", shortcut: "Ctrl+Shift+M", keywords: "new window", run: () => window.argon.newWindow() },
  { id: "private", title: "New Private Tab", desc: "Open an isolated ephemeral private tab", category: "Tabs", shortcut: "Ctrl+Shift+N", keywords: "incognito private tab", run: () => window.argon.createTab("argon://newtab", { active: true, isPrivate: true }) },
  { id: "tab.close", title: "Close Current Tab", desc: "Close the active tab (or sleep if pinned)", category: "Tabs", shortcut: "Ctrl+W", keywords: "close tab", run: () => { if (ST?.activeTabId) window.argon.closeTab(ST.activeTabId); } },
  { id: "tab.closeOthers", title: "Close Other Tabs in Space", desc: "Close all unpinned tabs in this Space except current", category: "Tabs", shortcut: "", keywords: "close other tabs cleanup", run: () => { if (ST?.activeTabId) window.argon.closeOtherTabs(ST.activeTabId); } },
  { id: "tab.closeInactive", title: "Close Inactive Tabs Now", desc: "Close tabs exceeding your inactivity threshold", category: "Tabs", shortcut: "", keywords: "close inactive archive cleanup", run: () => window.argon.closeInactiveNow() },
  { id: "tab.reopenClosed", title: "Reopen Recently Closed Tab", desc: "Restore the most recently closed tab", category: "Tabs", shortcut: "Ctrl+Shift+T", keywords: "reopen restore undo closed tab", run: () => window.argon.reopenClosed() },
  { id: "tab.duplicate", title: "Duplicate Current Tab", desc: "Open a copy of the active tab", category: "Tabs", shortcut: "", keywords: "duplicate clone tab", run: () => { if (ST?.activeTabId) window.argon.duplicateTab(ST.activeTabId); } },
  { id: "tab.pinToggle", title: "Pin / Unpin Current Tab", desc: "Toggle pin status for the active tab", category: "Tabs", shortcut: "", keywords: "pin unpin tab", isAvailable: () => { const c = ST?.tabs?.find(t => t.id === ST.activeTabId); return !!c && !c.isPrivate; }, run: () => { const c = ST?.tabs?.find(t => t.id === ST.activeTabId); if (c && !c.isPrivate) window.argon.pinTab(c.id, !c.pinned, "space", null); } },
  { id: "tab.neverSleep", title: "Toggle Keep Awake (Never Sleep) on Current Tab", desc: "Prevent or allow idle sleeping on the active tab", category: "Tabs", shortcut: "", keywords: "never sleep keep awake freeze", isAvailable: hasActiveWebTab, run: () => { if (ST?.activeTabId) window.argon.toggleTabNeverSleep(ST.activeTabId); } },
  { id: "tab.groupNew", title: "Create Tab Group", desc: "Group the active tab into a collapsible group", category: "Tabs", shortcut: "", keywords: "tab group folder organize", run: () => openFolderDialog("tabGroup") },
  { id: "layout.toggleTop", title: "Toggle Vertical / Horizontal Top Tabs", desc: "Switch between Vertical Sidebar and Horizontal Top Tabs", category: "Layout", shortcut: "Ctrl+Shift+S", keywords: "vertical top horizontal tabs layout", run: () => window.argon.saveSetting("layout", ST?.settings?.layout === "top" ? "sidebar" : "top") },
  { id: "layout.toggleFold", title: "Fold / Unfold Sidebar", desc: "Toggle the compact icon rail vs the expanded sidebar", category: "Layout", shortcut: "Ctrl+B", keywords: "fold collapse expand sidebar rail", run: () => { delete document.body.dataset.hoverReveal; window.argon.saveSetting("layout", ST?.settings?.layout === "icons" ? "sidebar" : "icons"); } },
  { id: "split", title: "Toggle Split View", desc: "View two tabs side-by-side in one workspace", category: "Layout", shortcut: "Alt+S", keywords: "split view side by side", run: () => window.argon.toggleSplit() },
  { id: "layout.fullscreen", title: "Toggle Edge-to-Edge Fullscreen", desc: "Hide all browser chrome and expand page fullscreen", category: "Layout", shortcut: "F11", keywords: "fullscreen cinema", run: () => window.argon.winControl("fullscreen") },
  { id: "space.new", title: "Create New Space", desc: "Create a custom Space with optional cookie isolation", category: "Spaces & Profiles", shortcut: "", keywords: "new space workspace", run: () => openSpaceDialog(null) },
  { id: "profile.new", title: "Create New Browser Profile", desc: "Create an isolated profile with separate storage and settings", category: "Spaces & Profiles", shortcut: "", keywords: "new browser profile account", run: () => openProfileDialog(null) },
  { id: "nav.bookmarks", title: "Open Bookmarks", desc: "Browse and search saved bookmarks", category: "Navigation", shortcut: "Ctrl+D", keywords: "bookmarks favorites", run: () => openDrawer("bookmarks") },
  { id: "nav.history", title: "Open Browsing History", desc: "Search and manage local browsing history", category: "Navigation", shortcut: "Ctrl+H", keywords: "history visited", run: () => openDrawer("history") },
  { id: "nav.downloads", title: "Open Downloads", desc: "View and manage active and completed downloads", category: "Navigation", shortcut: "Ctrl+J", keywords: "downloads files", run: () => openDrawer("downloads") },
  { id: "settings", title: "Open Settings", desc: "Configure Appearance, Layout, RAM, Profiles & Shortcuts", category: "Navigation", shortcut: "Ctrl+,", keywords: "settings preferences options", run: () => window.argon.createTab("argon://settings", { active: true }) },
  { id: "pdf", title: "PDF tools and Word export", desc: "Open a local PDF to read or convert", category: "Page Tools", shortcut: "", keywords: "pdf viewer san ai font word docx", run: () => window.argon.openPdfTools() },
  { id: "page.customCss", title: "Custom CSS for Current Website", desc: "Edit and live-preview custom CSS scoped to this domain", category: "Page Tools", shortcut: "", keywords: "custom css style theme website", isAvailable: hasActiveWebTab, run: () => openCustomCssModal() },
  { id: "reader", title: "Reading Mode & Site Markdown", desc: "Extract clean article text or Markdown from active page", category: "Page Tools", shortcut: "Alt+R", keywords: "reading mode reader markdown", isAvailable: hasActiveWebTab, run: () => window.argon.toggleReader() },
  { id: "pip", title: "Picture-in-Picture", desc: "Pop out playing video into a floating always-on-top window", category: "Page Tools", shortcut: "Ctrl+Shift+P", keywords: "pip picture in picture floating video", isAvailable: hasActiveWebTab, run: () => window.argon.togglePiP() },
  { id: "translate", title: "Translate Current Page", desc: "Translate active webpage into your preferred language", category: "Page Tools", shortcut: "", keywords: "translate language", isAvailable: hasActiveWebTab, run: () => window.argon.translatePage(false) },
  { id: "capture", title: "Capture Page Screenshot", desc: "Save PNG capture to Pictures/Argon Captures", category: "Page Tools", shortcut: "Ctrl+Shift+C", keywords: "screenshot capture image png", isAvailable: hasActiveWebTab, run: () => window.argon.capturePage() },
  { id: "darken", title: "Darken Light Page", desc: "Toggle smart dark inversion on light-only websites", category: "Page Tools", shortcut: "", keywords: "darken dark mode invert", isAvailable: hasActiveWebTab, run: () => window.argon.toggleDarkenPage() },
  { id: "hide", title: "Hide Anything on Page", desc: "Click any page element to hide it permanently on this site", category: "Page Tools", shortcut: "Ctrl+Shift+H", keywords: "hide element zap blocker", isAvailable: hasActiveWebTab, run: () => window.argon.startHideElement() },
  { id: "freeram", title: "Free memory", desc: "Pause unused tabs without closing them", category: "Page Tools", shortcut: "", keywords: "free ram memory sleep cleanup", run: () => window.argon.freeRamNow() },
  { id: "store", title: "Open Chrome Web Store", desc: "Browse and install Chrome extensions in Argon", category: "Page Tools", shortcut: "", keywords: "chrome web store extensions", run: () => window.argon.openChromeWebStore() },
  { id: "devtools", title: "Web Inspector (DevTools)", desc: "Open Chromium Developer Tools for active page", category: "Page Tools", shortcut: "F12", keywords: "devtools inspector console", isAvailable: hasActiveWebTab, run: () => window.argon.openDevTools() },
  { id: "security.privacy", title: "Open Privacy & Security Settings", desc: "Tracking Protection, Password Managers, Biometrics & Passkeys", category: "Privacy & Security", shortcut: "", keywords: "privacy tracking passkey password biometric bitwarden keepassxc", run: () => { activeSettingsSection = "Privacy & Security"; window.argon.createTab("argon://settings", { active: true }); } },
  { id: "security.lock", title: "Lock Argon Local Authentication", desc: "Immediately require OS/biometric or passphrase unlock for protected actions", category: "Privacy & Security", shortcut: "", keywords: "lock auth biometric security", run: () => window.argon.lockArgonAuth() },
  { id: "sync.run", title: "Run End-to-End Encrypted Sync Now", desc: "Encrypt, sign, push, and merge authorized device packages", category: "Sync & Devices", shortcut: "", keywords: "sync e2ee encrypted syncthing", run: async () => { const r = await window.argon.runE2EESync(); showToast(r.ok ? `E2EE Sync complete (${r.pushed} pushed, ${r.pulled} pulled${r.conflicts ? `, ${r.conflicts} conflicts` : ""})` : (r.error || "Sync unavailable")); } },
  { id: "handoff.sendTab", title: "Send Current Tab to Paired Device…", desc: "Transfer active non-private tab via Argon Handoff or KDE Connect", category: "Sync & Devices", shortcut: "", keywords: "handoff send device kde connect mobile", isAvailable: hasActiveWebTab, run: () => { const c = ST?.tabs?.find(t => t.id === ST.activeTabId); openSendTabHandoffDialog(c); } },
  { id: "dev.mcp", title: "Open AI Agent Integration (MCP) Settings", desc: "Configure loopback MCP server, clients, permissions & audit log", category: "Developer Tools", shortcut: "", keywords: "mcp coding agent ai playwright developer", run: () => { activeSettingsSection = "Developer Tools"; window.argon.createTab("argon://settings", { active: true }); } }
];

function getAllCommands() {
  const list = COMMAND_REGISTRY.filter(cmd => ST?.settings?.developerTools === true || !["devtools", "dev.mcp"].includes(cmd.id));
  if (ST?.spaces) {
    for (const sp of ST.spaces) {
      list.push({
        id: `space.switch.${sp.id}`,
        title: `Switch to Space: ${sp.emoji ? sp.emoji + " " : ""}${sp.name}`,
        desc: sp.isolated ? "Isolated cookie Space" : "Shared cookie Space",
        category: "Spaces & Profiles",
        shortcut: "",
        keywords: `space switch ${sp.name}`,
        run: () => window.argon.switchSpace(sp.id)
      });
    }
  }
  if (ST?.profiles) {
    for (const prof of ST.profiles) {
      if (prof.id === ST.profileId) continue;
      list.push({
        id: `profile.switch.${prof.id}`,
        title: `Switch to Profile: ${prof.icon || "👤"} ${prof.name}`,
        desc: "Open or focus independent browser profile window",
        category: "Spaces & Profiles",
        shortcut: "",
        keywords: `profile switch account ${prof.name}`,
        run: () => window.argon.switchProfile(prof.id, false)
      });
    }
  }
  return list;
}

function searchCommands(rawQuery) {
  const q = String(rawQuery || "").replace(/^>/, "").trim().toLowerCase();
  const all = getAllCommands();
  const aliases = ST?.settings?.commandAliases || {};
  const aliasTargetId = q && aliases[q] ? aliases[q] : null;

  const scored = [];
  for (const cmd of all) {
    const avail = cmd.isAvailable ? !!cmd.isAvailable() : true;
    const hay = `${cmd.title} ${cmd.category} ${cmd.desc} ${cmd.keywords || ""}`.toLowerCase();
    let score = 0;
    if (aliasTargetId && cmd.id === aliasTargetId) score = 100;
    else if (!q) score = 10;
    else if (cmd.title.toLowerCase().startsWith(q)) score = 80;
    else if (cmd.title.toLowerCase().includes(q)) score = 60;
    else if (hay.includes(q)) score = 40;
    if (score > 0) scored.push({ cmd, avail, score });
  }
  scored.sort((a, b) => (b.score - a.score) || (Number(b.avail) - Number(a.avail)));
  return scored;
}

function scheduleRender() {
  if (rafQueued) return;
  rafQueued = true;
  requestAnimationFrame(() => { rafQueued = false; render(); });
}

function resolveThemeClient(themePref) {
  if (themePref === "light") return "light";
  if (themePref === "dark") return "dark";
  if (ST?.resolvedTheme === "light" || ST?.resolvedTheme === "dark") return ST.resolvedTheme;
  try { return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"; }
  catch (e) { return "dark"; }
}

function getOrderedInstalledExtensions() {
  const all = Object.values(ST?.extensionMeta || {}).filter(x => x && x.id && x.path);
  const order = Array.isArray(ST?.settings?.extDockOrder) ? ST.settings.extDockOrder : [];
  const rank = (id) => {
    const idx = order.indexOf(id);
    return idx === -1 ? 9999 : idx;
  };
  const sorted = all.sort((a, b) => rank(a.id) - rank(b.id) || String(a.name).localeCompare(String(b.name)));
  const seenIds = new Set();
  const seenStoreIds = new Set();
  return sorted.filter(ext => {
    if (seenIds.has(ext.id)) return false;
    const sid = ext.storeId || (/^[a-p]{32}$/i.test(ext.id) ? ext.id.toLowerCase() : "");
    if (sid && seenStoreIds.has(sid)) return false;
    seenIds.add(ext.id);
    if (sid) seenStoreIds.add(sid);
    return true;
  });
}

function pickExtIconForDpr(ext, cssSize = 20) {
  const dpr = (typeof window !== "undefined" && window.devicePixelRatio) ? window.devicePixelRatio : 1;
  const set = ext?.iconsBySize && typeof ext.iconsBySize === "object" ? ext.iconsBySize : {};
  const target = Math.round(cssSize * Math.max(1, dpr));
  const avail = Object.keys(set).map(Number).filter(n => n > 0 && set[String(n)]).sort((a, b) => a - b);
  if (avail.length) {
    const ge = avail.find(n => n >= target);
    return set[String(ge || avail[avail.length - 1])] || "";
  }
  return ext?.iconDataUrl || "";
}

function makeDockLetterAvatar(name) {
  return mk("span", "dock-letter-avatar", (String(name || "?").trim()[0] || "?").toUpperCase());
}

function openExtOverflowMenu(ev, overflowExts) {
  ev.preventDefault(); ev.stopPropagation();
  const rect = ev.currentTarget.getBoundingClientRect();
  showCtxMenu(rect.left, Math.max(12, rect.top - (overflowExts.length * 34 + 16)), overflowExts.map(ext => ({
    label: `${ext.name} (v${ext.version})`,
    run: () => {
      if (ext.popup) window.argon.openExtensionPopup(ext.id, { left: rect.left, top: rect.top, width: rect.width, height: rect.height });
      else if (ext.optionsPage) window.argon.openExtensionOptions(ext.id);
      else openExtDetailsModal(ext);
    }
  })));
}

function renderInstalledExtensionsDock() {
  const grid = $("extDockGrid");
  if (!grid) return;
  grid.querySelectorAll(".ext-dyn-btn").forEach(el => el.remove());

  const MAX_DOCK_BUTTONS = 9;
  const visibleBuiltins = [...grid.querySelectorAll(".dock-btn:not(.ext-dyn-btn)")].filter(el => !el.hidden);
  const all = getOrderedInstalledExtensions();
  const reserved = new Set();
  for (const item of STORE_BUTTONS) {
    const button = $(item.el);
    const ext = all.find(e => e.storeId === item.storeId || e.id === item.storeId);
    if (ext) reserved.add(ext.id);
    const name = ext ? item.label : "Install " + item.label;
    button.dataset.tooltip = name;
    button.setAttribute("aria-label", name);
    const src = ext && pickExtIconForDpr(ext);
    const holder = button.querySelector(".dock-ic");
    if (src) {
      const img = new Image(20, 20);
      img.src = src;
      img.alt = "";
      holder.replaceChildren(img);
    } else holder.replaceChildren(icon(item.fallback, {size:20}));
    button.onclick = async () => {
      if (!ext) return startStoreInstallWithPrompt(item.storeId);
      if (!ext.enabled || !ext.popup) return openExtDetailsModal(ext);
      const {left, top, width, height} = button.getBoundingClientRect();
      const result = await window.argon.openExtensionPopup(ext.id, {left, top, width, height});
      if (result?.error) showToast(result.error);
    };
  }
  const pinned = all.filter(e => !reserved.has(e.id) && e.enabled !== false && e.pinnedToDock !== false);
  if (!pinned.length) return;

  const remainingSlots = Math.max(0, MAX_DOCK_BUTTONS - visibleBuiltins.length);
  if (remainingSlots <= 0) return;

  const willOverflow = pinned.length > remainingSlots;
  const inlineCount = willOverflow ? Math.max(0, remainingSlots - 1) : pinned.length;
  const visible = pinned.slice(0, inlineCount);
  const overflow = willOverflow ? pinned.slice(inlineCount) : [];

  for (const ext of visible) {
    const b = mk("button", "dock-btn ext-dyn-btn ds-tooltip");
    b.type = "button";
    b.dataset.tooltip = ext.name;
    b.setAttribute("aria-label", ext.name);
    b.title = `${ext.name} (v${ext.version})${ext.popup ? " · Click to open popup" : " · Right-click for options"}`;

    const icWrap = mk("span", "dock-ic");
    const src = pickExtIconForDpr(ext, 20);
    if (src) {
      const img = new Image();
      img.src = src;
      img.alt = "";
      img.onerror = () => icWrap.replaceChildren(makeDockLetterAvatar(ext.name));
      icWrap.append(img);
    } else {
      icWrap.append(makeDockLetterAvatar(ext.name));
    }

    const shortName = /veepn/i.test(ext.name || "") ? "VeePN" : (String(ext.name || "").replace(/^Free VPN for Chrome\s*-\s*/i, "").replace(/Password Manager/i, "").replace(/Browser/i, "").trim().split(/\s+/)[0] || ext.name);
    b.append(icWrap, mk("span", "dock-txt", shortName));

    b.onclick = () => {
      const rect = b.getBoundingClientRect();
      if (ext.popup) {
        window.argon.openExtensionPopup(ext.id, {
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height
        });
      } else if (ext.optionsPage) {
        window.argon.openExtensionOptions(ext.id);
      } else {
        openExtDetailsModal(ext);
      }
    };
    b.oncontextmenu = (ev) => {
      ev.preventDefault(); ev.stopPropagation();
      const entries = [];
      if (ext.popup) {
        entries.push({
          label: "Open Popup",
          run: () => {
            const r = b.getBoundingClientRect();
            window.argon.openExtensionPopup(ext.id, { left: r.left, top: r.top, width: r.width, height: r.height });
          }
        });
      }
      if (ext.optionsPage) entries.push({ label: "Extension Options", run: () => window.argon.openExtensionOptions(ext.id) });
      entries.push({ label: "Details & Permissions", run: () => openExtDetailsModal(ext) });
      entries.push({ label: "Unpin from Dock", run: () => window.argon.toggleExtensionPinned(ext.id, false) });
      entries.push({ label: "Disable Extension", run: () => window.argon.toggleExtensionEnabled(ext.id, false) });
      entries.push({ label: "Remove Extension", run: () => window.argon.removeExtension(ext.id) });
      showCtxMenu(ev.clientX, Math.max(12, ev.clientY - 210), entries);
    };
    grid.append(b);
  }

  if (overflow.length) {
    const more = mk("button", "dock-btn ext-dyn-btn ds-tooltip");
    more.type = "button";
    more.dataset.tooltip = `${overflow.length} more extension(s)`;
    more.setAttribute("aria-label", `${overflow.length} more extensions`);
    const icWrap = mk("span", "dock-ic");
    icWrap.append(icon("more", { size: 20 }));
    more.append(icWrap, mk("span", "dock-txt", "More"));
    more.onclick = (ev) => openExtOverflowMenu(ev, overflow);
    grid.append(more);
  }
}

async function startStoreInstallWithPrompt(extIdOrUrl) {
  showToast("Inspecting extension package…");
  const staged = await window.argon.stageStoreExtension(extIdOrUrl);
  if (!staged || !staged.ok) {
    showToast(staged?.error || "Could not fetch extension");
    return;
  }
  openExtPermissionPrompt(staged);
}

async function startCrxInstallWithPrompt() {
  const staged = await window.argon.stageCrxFile();
  if (!staged || staged.canceled) return;
  if (!staged.ok) {
    showToast(staged.error || "Could not read CRX/ZIP file");
    return;
  }
  openExtPermissionPrompt(staged);
}

function openExtPermissionPrompt(staged) {
  pendingStagedExt = staged;
  const body = $("extPermBody");
  body.replaceChildren();
  const top = dsEl("div", "ext-row-left");
  const ic = dsEl("div", "ext-list-icon");
  if (staged.iconDataUrl) { const im = new Image(); im.src = staged.iconDataUrl; ic.append(im); }
  else ic.textContent = (staged.name || "?")[0].toUpperCase();
  const meta = dsEl("div", "ext-row-meta");
  meta.append(dsEl("div", "stitle", `${staged.name} (v${staged.version})`), dsEl("div", "sdesc", `Manifest V${staged.manifestVersion} · Source: ${staged.source === "store" ? "Chrome Web Store" : "Local CRX/ZIP"}`));
  top.append(ic, meta);
  body.append(top);
  const limited = (staged.rawPermissions || []).filter(x => ["proxy", "nativeMessaging", "declarativeNetRequest", "webRequestBlocking", "identity"].includes(x));
  body.append(dsEl("p", "p3-note", limited.length
    ? "Some requested features may not work in Argon: " + limited.join(", ")
    : "Argon supports some Chrome features. Check that this extension works after installing."));
  if (staged.description) body.append(dsEl("p", "p3-note", staged.description));

  body.append(dsEl("div", "p3-subhead", "Requested Permissions"));
  const pList = dsEl("div", "ext-perm-list");
  if (staged.permissionSummary?.length) {
    for (const line of staged.permissionSummary) pList.append(dsEl("div", "", "• " + line));
  } else {
    pList.append(dsEl("div", "", "• No elevated permissions requested."));
  }
  body.append(pList);
  openModal("extPermBack");
}

function openExtDetailsModal(ext) {
  $("extDetailTitle").textContent = `${ext.name} (v${ext.version})`;
  const body = $("extDetailBody");
  body.replaceChildren();

  const top = dsEl("div", "ext-row-left");
  const ic = dsEl("div", "ext-list-icon");
  if (ext.iconDataUrl) { const im = new Image(); im.src = ext.iconDataUrl; ic.append(im); }
  else ic.textContent = (ext.name || "?")[0].toUpperCase();
  const meta = dsEl("div", "ext-row-meta");
  meta.append(
    dsEl("div", "stitle", ext.name),
    dsEl("div", "sdesc", `ID: ${ext.id} · MV${ext.manifestVersion || 2} · ${ext.source || "local"}`)
  );
  top.append(ic, meta);
  body.append(top);
  body.append(dsEl("p", "p3-note", ext.enabled === false ? "Disabled" : ext.health || "Checking availability…"));
  if (ext.description) body.append(dsEl("p", "p3-note", ext.description));

  const g = dsEl("div", "sgroup");
  g.append(makeToggleRow("Enabled", "Load this extension into browsing sessions", ext.enabled !== false, (v) => window.argon.toggleExtensionEnabled(ext.id, v)));
  g.append(makeToggleRow("Pinned to Extensions Dock", "Show this extension's icon inside the sidebar dock", ext.pinnedToDock !== false, (v) => window.argon.toggleExtensionPinned(ext.id, v)));
  g.append(dsEl("p", "p3-note", "Extensions are unavailable in private tabs because their storage is temporary."));
  body.append(g);

  body.append(dsEl("div", "p3-subhead", "Permissions"));
  const pList = dsEl("div", "ext-perm-list");
  const perms = ext.permissionSummary || [];
  if (perms.length) perms.forEach(p => pList.append(dsEl("div", "", "• " + p)));
  else pList.append(dsEl("div", "", "• No elevated permissions listed."));
  body.append(pList);

  const acts = dsEl("div", "p3-actions");
  if (ext.popup && ext.enabled !== false) acts.append(dsButton("Open Popup", "primary", () => { closeModals(); window.argon.openExtensionPopup(ext.id); }));
  if (ext.optionsPage && ext.enabled !== false) acts.append(dsButton("Options", "secondary", () => { closeModals(); window.argon.openExtensionOptions(ext.id); }));
  if (ext.updateAvailable && ext.storeId) acts.append(dsButton(`Update to v${ext.latestVersion}`, "primary", async () => { closeModals(); await startStoreInstallWithPrompt(ext.storeId); }));
  acts.append(dsButton("Remove", "danger", () => { closeModals(); window.argon.removeExtension(ext.id); }));
  body.append(acts);
  openModal("extDetailBack");
}

function renderDockVisibility() {
  const raw = Array.isArray(ST?.settings?.dockItems)
    ? ST.settings.dockItems
    : DEFAULT_DOCK_ITEMS;
  const set = new Set([...raw, ...REQUIRED_DOCK]);
  for (const item of DOCK_CATALOG) {
    const el = $(item.el);
    if (el) el.hidden = !set.has(item.id);
  }
}

function getEffectiveSolidColor(s, resolved) {
  if (s.solidColorSameInBoth) return dsParseHex(s.solidColorLight || s.solidColor)?.hex6 || (resolved === "light" ? "#E7EAEE" : "#14171B");
  const raw = resolved === "light" ? s.solidColorLight : s.solidColorDark;
  return dsParseHex(raw)?.hex6 || (resolved === "light" ? "#E7EAEE" : "#14171B");
}

function getEffectiveNtBgColor(s, resolved) {
  const base = s.ntBgSameInBoth
    ? (s.ntBgColorLight || s.newTabWallColor || (resolved === "light" ? "#FFFFFF" : "#0C0E11"))
    : (resolved === "light" ? (s.ntBgColorLight || "#FFFFFF") : (s.ntBgColorDark || "#0C0E11"));
  const p = dsParseHex(base);
  const valid = p ? p.hex6 : (resolved === "light" ? "#FFFFFF" : "#0C0E11");
  return s.ntPastelMode ? dsSoftenToPastel(valid, resolved) : valid;
}

function deriveSolidCardHex(bgHex, isLightBg) {
  const p = dsParseHex(bgHex);
  if (!p) return isLightBg ? "#FFFFFF" : "#1D2229";
  if (isLightBg) {
    const r = Math.min(255, Math.round(p.r + (255 - p.r) * 0.48));
    const g = Math.min(255, Math.round(p.g + (255 - p.g) * 0.48));
    const b = Math.min(255, Math.round(p.b + (255 - p.b) * 0.48));
    return dsRgbToHex(r, g, b);
  }
  const r = Math.min(255, Math.round(p.r + (255 - p.r) * 0.08));
  const g = Math.min(255, Math.round(p.g + (255 - p.g) * 0.08));
  const b = Math.min(255, Math.round(p.b + (255 - p.b) * 0.08));
  return dsRgbToHex(r, g, b);
}

let desktopBounds, wallpaperFrame;
function positionWallpaper() {
  const img = $("ambientWallImg"), layer = $("ambientBackdrop"), sidebar = $("sidebar");
  const g = desktopBounds || ST?.wallpaperGeometry;
  if (!img || !g || !img.naturalWidth || !ST?.systemWallpaper || img.hidden) return;
  const iw = img.naturalWidth, ih = img.naturalHeight;
  const factor = g.fit === "fit" ? Math.min(g.width/iw,g.height/ih) :
    g.fit === "fill" ? Math.max(g.width/iw,g.height/ih) : 1/g.scale;
  const w = g.fit === "stretch" ? g.width : iw*factor;
  const h = g.fit === "stretch" ? g.height : ih*factor;
  const tiled = g.fit === "tile";
  const x = g.left + (tiled ? 0 : (g.width-w)/2);
  const y = g.top + (tiled ? 0 : (g.height-h)/2);
  Object.assign(layer.style,{backgroundImage:'url("' + img.src + '")',backgroundSize:w+"px "+h+"px",
    backgroundPosition:x+"px "+y+"px",backgroundRepeat:tiled ? "repeat" : "no-repeat",backgroundColor:"#000"});
  img.style.opacity = "0";
  const rect = sidebar.getBoundingClientRect();
  const sample = document.createElement("canvas");
  sample.width = sample.height = 4;
  const ctx = sample.getContext("2d");
  for (let a=0;a<4;a++) for (let b=0;b<4;b++) {
    let u=(rect.x+rect.width*(a+.5)/4-x)/w, v=(rect.y+rect.height*(b+.5)/4-y)/h;
    if (tiled) { u-=Math.floor(u); v-=Math.floor(v); }
    if (u>=0 && v>=0 && u<1 && v<1) ctx.drawImage(img,u*iw,v*ih,1,1,a,b,1,1);
  }
  const pixels = ctx.getImageData(0,0,4,4).data;
  const rgb = [0,1,2].map(k=>Math.round(pixels.reduce((s,n,i)=>s+(i%4===k?n:0),0)/16));
  sidebar.style.setProperty("--desktop-tint","rgba("+rgb.join(",")+",0.12)");
}
function queueWallpaper() {
  cancelAnimationFrame(wallpaperFrame);
  wallpaperFrame=requestAnimationFrame(positionWallpaper);
}
window.argon.onWallpaperBounds?.(bounds=>{desktopBounds=bounds;queueWallpaper();});
function applyAmbientBackdropLive(s) {
  const el = $("ambientBackdrop");
  const img = $("ambientWallImg");
  if (!el) return;

  const setWallImg = (src) => {
    if (!img) return;
    if (!src) {
      img.hidden = true;
      img.removeAttribute("src");
      img.style.filter = "";
      img.style.transform = "";
      return;
    }
    img.hidden = false;
    if (img.dataset.loadedSrc !== src) {
      img.dataset.loadedSrc = src;
      img.src = src;
    }
    img.onerror = () => {
      img.hidden = true;
      el.dataset.ambient = "desktop";
    };
    img.style.filter = "none";
    img.style.transform = "none";
  };

  el.style.backgroundImage = "";
  el.style.filter = "";
  el.style.transform = "";

  img.style.opacity = "";
  el.style.backgroundColor = "";
  img.onload = queueWallpaper;
  queueWallpaper();
  const chosenSrc = ST?.systemWallpaper || s?.ambientImage || s?.newTabWallImage || "";
  if (chosenSrc) {
    el.dataset.ambient = "pc-wallpaper";
    setWallImg(chosenSrc);
  } else {
    el.dataset.ambient = "desktop";
    setWallImg("");
  }
}

const SIDEBAR_INLINE_VARS = [
  "--sidebar-solid-bg", "--solid-sidebar-light", "--solid-sidebar-dark",
  "--sidebar-bg", "--sidebar-surface", "--sidebar-card-bg", "--sidebar-border",
  "--sidebar-fg", "--sidebar-fg-muted", "--sidebar-control-bg", "--sidebar-control-hover",
  "--sidebar-separator", "--sidebar-tab-hover", "--sidebar-tab-selected",
  "--sidebar-badge-bg", "--sidebar-badge-fg", "--sidebar-text-shadow"
];

function applyMaterialVarsLive(s, resolved) {
  // Write dynamic sidebar vars to document.body.style so body[data-glass] never shadows :root!
  const bs = document.body.style;
  const ds = document.documentElement.style;
  const safeGlass = ["liquid", "translucent", "solid"].includes(s.glass) ? s.glass : "liquid";

  // Task 1: Liquid Glass fixed at 0px blur & 100% refraction (with graceful fallback when unsupported/dark)
  bs.setProperty("--user-lg-blur", "0px");
  bs.setProperty("--lg-blur", "0px");
  bs.setProperty("--lg-lens-strength", "100");
  // Avoid continuous SVG displacement on a full-height surface.
  const sbEl = $("sidebar");
  if (sbEl) sbEl.dataset.refractFallback = "true";

  // Task 1: Clean Translucent defaults: transparency 100% (alpha 0), frost/blur 10px (25 on 0-100 scale), readability guard on
  const tr = 100, frPx = 10;
  const alpha = ((100 - tr) / 100).toFixed(3);
  const blurPx = frPx + "px";
  const satPct = Math.round(100 + (frPx / 40) * 110) + "%";
  const noiseOp = ((frPx / 40) * 0.036).toFixed(4);
  const guardOn = true;
  const guardAlpha = guardOn && tr > 75 ? (((tr - 75) / 25) * 0.22).toFixed(3) : "0";

  bs.setProperty("--user-fr-blur", blurPx);
  bs.setProperty("--translucent-transparency", String(tr));
  bs.setProperty("--translucent-frost", String(Math.round((frPx / 40) * 100)));
  bs.setProperty("--translucent-alpha", alpha);
  bs.setProperty("--translucent-blur", blurPx);
  bs.setProperty("--translucent-saturate", satPct);
  bs.setProperty("--translucent-noise", noiseOp);
  bs.setProperty("--translucent-guard-alpha", guardAlpha);

  for (const k of SIDEBAR_INLINE_VARS) ds.removeProperty(k);
  if (safeGlass === "solid") {
    const sc = getEffectiveSolidColor(s, resolved);
    const inkInfo = dsPickReadableInk(sc);
    const cardHex = deriveSolidCardHex(sc, inkInfo.isLightBg);
    const borderCol = inkInfo.isLightBg ? "rgba(20, 23, 26, 0.14)" : "rgba(241, 243, 245, 0.14)";
    const sepCol = inkInfo.isLightBg ? "rgba(20, 23, 26, 0.10)" : "rgba(241, 243, 245, 0.10)";
    const ctrlBg = inkInfo.isLightBg ? "rgba(20, 23, 26, 0.06)" : "rgba(255, 255, 255, 0.08)";
    const ctrlHover = inkInfo.isLightBg ? "rgba(20, 23, 26, 0.12)" : "rgba(255, 255, 255, 0.14)";
    const tabSel = inkInfo.isLightBg ? "rgba(20, 23, 26, 0.13)" : "rgba(255, 255, 255, 0.16)";
    const badgeBg = inkInfo.isLightBg ? "#14171A" : "#F1F3F5";
    const badgeFg = inkInfo.isLightBg ? "#FFFFFF" : "#0C0E11";

    bs.setProperty("--sidebar-solid-bg", sc);
    bs.setProperty("--solid-sidebar-light", sc);
    bs.setProperty("--solid-sidebar-dark", sc);
    bs.setProperty("--sidebar-bg", sc);
    bs.setProperty("--sidebar-surface", cardHex);
    bs.setProperty("--sidebar-card-bg", cardHex);
    bs.setProperty("--sidebar-border", borderCol);
    bs.setProperty("--sidebar-separator", sepCol);
    bs.setProperty("--sidebar-fg", inkInfo.ink);
    bs.setProperty("--sidebar-fg-muted", inkInfo.muted);
    bs.setProperty("--sidebar-control-bg", ctrlBg);
    bs.setProperty("--sidebar-control-hover", ctrlHover);
    bs.setProperty("--sidebar-tab-hover", ctrlBg);
    bs.setProperty("--sidebar-tab-selected", tabSel);
    bs.setProperty("--sidebar-badge-bg", badgeBg);
    bs.setProperty("--sidebar-badge-fg", badgeFg);
    bs.setProperty("--sidebar-text-shadow", "none");
  } else {
    for (const k of SIDEBAR_INLINE_VARS) bs.removeProperty(k);
  }

  applyAmbientBackdropLive(s);
}

function applyCustomAccentLive(s, resolved) {
  const ds = document.body.style;
  for (const k of ["--accent", "--accent-hover", "--accent-active", "--accent-soft", "--accent-contrast", "--focus-ring"]) document.documentElement.style.removeProperty(k);
  if (s.accentShade === "custom" && s.customAccent) {
    const p = dsParseHex(s.customAccent);
    if (p) {
      const inkInfo = dsPickReadableInk(p.hex6);
      ds.setProperty("--accent", p.hex6);
      ds.setProperty("--accent-hover", p.hex6);
      ds.setProperty("--accent-active", p.hex6);
      ds.setProperty("--accent-soft", `rgba(${p.r}, ${p.g}, ${p.b}, 0.16)`);
      ds.setProperty("--accent-contrast", inkInfo.ink);
      ds.setProperty("--focus-ring", `rgba(${p.r}, ${p.g}, ${p.b}, 0.50)`);
      return;
    }
  }
  for (const k of ["--accent", "--accent-hover", "--accent-active", "--accent-soft", "--accent-contrast", "--focus-ring"]) {
    ds.removeProperty(k);
  }
}

function applyNewTabBackgroundLive(s, resolved) {
  const nt = $("newtabView");
  if (!nt) return;
  const ds = document.documentElement.style;
  nt.style.backgroundImage = "";
  nt.style.backgroundColor = "";
  nt.style.backgroundSize = "";

  if (s.newTabWall === "image" && s.newTabWallImage) {
    nt.style.backgroundImage = `url("${s.newTabWallImage}")`;
    nt.style.backgroundSize = "cover";
    ds.removeProperty("--nt-bg");
    ds.removeProperty("--nt-fg");
    ds.removeProperty("--nt-muted");
    ds.removeProperty("--nt-input-bg");
    ds.removeProperty("--nt-input-border");
  } else {
    const bgHex = getEffectiveNtBgColor(s, resolved);
    const inkInfo = dsPickReadableInk(bgHex);
    ds.setProperty("--nt-bg", bgHex);
    ds.setProperty("--nt-fg", inkInfo.ink);
    ds.setProperty("--nt-muted", inkInfo.muted);
    ds.setProperty("--nt-input-bg", inkInfo.inputBg);
    ds.setProperty("--nt-input-border", inkInfo.border);
    if (s.newTabWall === "solid" || s.ntPastelMode || s.ntBgColorLight || s.ntBgColorDark) {
      nt.style.backgroundColor = bgHex;
    }
  }

  // User manual search bar override takes precedence if set
  if (s.searchBarColor && dsParseHex(s.searchBarColor)) {
    const p = dsParseHex(s.searchBarColor);
    const inkInfo = dsPickReadableInk(p.hex6);
    ds.setProperty("--nt-input-bg", p.hex6);
    ds.setProperty("--nt-fg", inkInfo.ink);
    ds.setProperty("--nt-muted", inkInfo.muted);
  }
}

function applySettings(s) {
  const safeGlass = ["liquid", "translucent", "solid"].includes(s.glass) ? s.glass : "liquid";
  const safeShade = ["blue-gray", "graphite", "slate", "silver", "warm", "custom"].includes(s.accentShade) ? s.accentShade : "blue-gray";
  const resolved = resolveThemeClient(s.theme);

  for (const [k, v] of Object.entries(s)) {
    if (typeof v !== "object" && k !== "newTabWallImage" && k !== "ambientImage" && document.body.dataset[k] !== String(v)) document.body.dataset[k] = String(v);
  }
  document.body.dataset.glass = safeGlass;
  document.body.dataset.sidebarStyle = safeGlass;
  document.body.dataset.accentShade = safeShade;
  document.body.dataset.resolvedTheme = resolved;
  document.documentElement.dataset.resolvedTheme = resolved;
  document.body.dataset.fullscreen = String(!!ST?.isFullscreen);
  document.body.dataset.maximized = String(!!ST?.isMaximized);
  const safeCornerRad = Number.isFinite(Number(s.cornerRadius)) ? Math.max(0, Math.min(32, Number(s.cornerRadius))) : 14;
  const safeCardPad = Number.isFinite(Number(s.cardPadding)) ? Math.max(0, Math.min(32, Number(s.cardPadding))) : 8;
  document.documentElement.style.setProperty("--page-radius", safeCornerRad + "px");
  document.documentElement.style.setProperty("--card-pad", safeCardPad + "px");
  const iStyle = ["rounded", "outlined", "sharp"].includes(s.iconStyle) ? s.iconStyle : "rounded";
  document.body.dataset.iconStyle = iStyle;
  document.body.style.setProperty("--icon-weight", String(Math.max(100, Math.min(700, Number(s.iconWeight) || 400))));
  document.body.style.setProperty("--icon-fill", s.iconFill ? "1" : "0");

  applyCustomAccentLive(s, resolved);
  applyMaterialVarsLive(s, resolved);
  applyNewTabBackgroundLive(s, resolved);
  document.body.dataset.tabDisplay = s.tabDisplay || "both";

  // Mode and width are computed once, in the main process (src/lib/sidebar-layout.js),
  // and broadcast with the state. The renderer only reflects them.
  document.body.dataset.sidebarMode = ST?.sidebarMode || "expanded";
  const sbW = Number(ST?.sidebarWidth);
  if (Number.isFinite(sbW) && sbW > 0) document.documentElement.style.setProperty("--sb-w", sbW + "px");

  renderDockVisibility();
}

try {
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (ev) => {
    if (ST?.settings?.theme === "system") {
      ST.resolvedTheme = ev.matches ? "dark" : "light";
      applySettings(ST.settings);
    }
  });
} catch (e) {}

window.addEventListener("resize", () => {
  if (ST?.settings) applySettings(ST.settings);
});

function visual(t) {
  const v = mk("span", "visual");
  if (ST.settings.tabDisplay === "letter") {
    v.classList.add("letter");
    v.textContent = Array.from((t.title || "?").trim())[0]?.toUpperCase() || "?";
    if (t.isPrivate) v.title = "Private tab";
    return v;
  }
  if (t.isPrivate) { v.replaceChildren(icon("lock")); return v; }
  if (t.url === "argon://newtab") { const im = new Image(); im.src = "../assets/argon-favicon.svg"; im.alt = ""; im.onerror = () => v.replaceChildren(icon("globe")); v.append(im); return v; }
  if (t.url === "argon://settings") { v.replaceChildren(icon("settings")); return v; }
  if (t.url === "argon://pdf" || t.isPdf || /\.pdf(\?.*|#.*)?$/i.test(t.url || "")) { v.replaceChildren(icon("pdf")); return v; }
  if (t.favicon && /^(https?|data):/.test(t.favicon)) {
    const i = new Image(); i.alt = ""; i.src = t.favicon; i.onload = () => { if (!i.naturalWidth) v.replaceChildren(icon("globe", { size: 16 })); }; i.onerror = () => v.replaceChildren(icon("globe", { size: 16 })); v.append(i);
  } else {
    v.replaceChildren(icon("globe"));
  }
  return v;
}

function showCtxMenu(x, y, entries) {
  const m = $("ctxMenu");
  m.replaceChildren(...entries.map(en => {
    const b = mk("button", "ctx-item", en.label);
    b.onclick = () => { hideCtxMenu(); en.run(); };
    return b;
  }));
  m.hidden = false;
  m.style.left = Math.min(x, window.innerWidth - 235) + "px";
  m.style.top = Math.max(8, Math.min(y, window.innerHeight - (entries.length * 31 + 16))) + "px";
}
function hideCtxMenu() { $("ctxMenu").hidden = true; }
window.addEventListener("click", hideCtxMenu);

function isTabProtectedClient(t) {
  if (!t) return false;
  if (t.neverSleep || t.pipActive) return true;
  try {
    const h = new URL(t.url).hostname.toLowerCase();
    return (ST?.keepAwakeDomains || []).some(d => h === d || h.endsWith("." + d));
  } catch (e) { return false; }
}

function openTabContextMenu(e, t) {
  e.preventDefault(); e.stopPropagation();
  const entries = [];
  if (!t.pinned) {
    entries.push({ label: "Pin to this Space", run: () => window.argon.pinTab(t.id, true, "space", null) });
    entries.push({ label: "Pin in Every Space", run: () => window.argon.pinTab(t.id, true, "global", null) });
  } else {
    entries.push({ label: t.pinScope === "global" ? "Make Space-only Pin" : "Keep in Every Space", run: () => window.argon.pinTab(t.id, true, t.pinScope === "global" ? "space" : "global", t.pinFolderId) });
    entries.push({ label: "Unpin", run: () => window.argon.pinTab(t.id, false) });
  }
  entries.push({ label: "Duplicate Tab", run: () => window.argon.duplicateTab(t.id) });
  entries.push({ label: "Pause tab", run: () => window.argon.sleepTabNow(t.id) });
  entries.push({ label: "Split View with this Tab", run: () => window.argon.toggleSplit(t.id) });
  if (t.url && /^https?:/i.test(t.url)) {
    entries.push({ label: "Peek in Glance", run: () => window.argon.openGlance(t.url) });
    entries.push({ label: "Custom CSS for this Site...", run: () => { try { openCustomCssModal(new URL(t.url).hostname); } catch (err) {} } });
    entries.push({ label: "Copy URL", run: () => { navigator.clipboard?.writeText(t.url); showToast("Copied URL"); } });
  }
  for (const sp of ST.spaces.filter(x => x.id !== t.spaceId)) {
    entries.push({ label: `Move to Space: ${sp.emoji ? sp.emoji + " " : ""}${sp.name}`, run: () => window.argon.moveTabToSpace(t.id, sp.id) });
  }
  for (const f of ST.pinFolders.filter(f => f.spaceId === ST.currentSpace && !f.feedUrl)) {
    entries.push({ label: `Move to Folder: ${f.name}`, run: () => window.argon.pinTab(t.id, true, "space", f.id) });
  }
  for (const g of ST.tabGroups.filter(g => g.spaceId === ST.currentSpace)) {
    entries.push({ label: `Add to Group: ${g.name}`, run: () => window.argon.assignTabGroup(t.id, g.id) });
  }
  if (t.groupId) entries.push({ label: "Remove from Tab Group", run: () => window.argon.assignTabGroup(t.id, null) });

  // Issue 3: Per-tab AND Per-site Never Sleep / Keep Awake controls
  if (t.url && /^https?:/i.test(t.url)) {
    entries.push({
      label: t.neverSleep ? "Allow this Tab to Sleep" : "Keep this Tab Awake (Never Sleep)",
      run: () => window.argon.toggleTabNeverSleep(t.id)
    });
    try {
      const host = new URL(t.url).hostname;
      if (host) {
        const awake = ST.keepAwakeDomains.includes(host);
        entries.push({ label: awake ? `Allow ${host} to Sleep` : `Always Keep ${host} Awake`, run: () => window.argon.toggleKeepAwake(host) });
      }
    } catch (err) {}
  }

  if (t.url && /^https?:/i.test(t.url) && !t.isPrivate) {
    entries.push({ label: "Install Site as App…", run: () => window.argon.installSiteAsApp(t.id) });
    entries.push({ label: "Send Tab to Device…", run: () => openSendTabHandoffDialog(t) });
  }
  entries.push({ label: "Close Other Tabs in Space", run: () => window.argon.closeOtherTabs(t.id) });
  entries.push({ label: "Close Tab", run: () => window.argon.closeTab(t.id) });
  showCtxMenu(e.clientX, e.clientY, entries);
}

function openSpaceContextMenu(e, s) {
  e.preventDefault(); e.stopPropagation();
  const entries = [
    { label: "Edit Space (Name / Color / Emoji)", run: () => openSpaceDialog(s) },
    { label: s.isolated ? "Switch to Shared Cookies" : "Enable Isolated Cookies", run: () => window.argon.updateSpace(s.id, { isolated: !s.isolated }) }
  ];
  entries.push({ label: `Delete Tag "${s.name}"`, run: () => window.argon.deleteSpace(s.id) });
  showCtxMenu(e.clientX, e.clientY, entries);
}

// Moving a focused input through a fragment loses selection and IME composition.
function refreshTabRows(list, indicator, rows) {
  const editor = list.querySelector(".tab-url-edit");
  const current = editor?.closest(".tab-item");
  const fresh = current && rows.querySelector(".tab-item.active");
  if (!fresh || fresh.dataset.id !== current.dataset.id) {
    list.replaceChildren(indicator, rows);
    return;
  }
  current.pendingRow = fresh;
  for (const child of Array.from(list.children)) {
    if (child !== current && child !== indicator) child.remove();
  }
  while (rows.firstChild !== fresh) list.insertBefore(rows.firstChild, current);
  fresh.remove();
  list.append(rows);
}

function renderTabRow(t, idx) {
  const keptAwake = isTabProtectedClient(t);
  const r = mk("div", "tab-item" + (t.id === ST.activeTabId ? " active" : "") + (t.sleeping ? " sleeping" : "") + (t.id === ST.splitTabId ? " split-peer" : "") + (t.isPrivate ? " private-tab" : "") + (keptAwake ? " never-sleep" : ""));
  r.dataset.id = t.id;
  if (ST?.settings?.layout === "icons" || keptAwake) r.title = (t.title || t.url || "New Tab") + (keptAwake ? " · Keep Awake active" : "");
  r.draggable = true;
  r.ondragstart = () => { draggedTabId = t.id; };
  r.ondragover = e => { e.preventDefault(); r.classList.add("drag-over"); };
  r.ondragleave = () => r.classList.remove("drag-over");
  r.ondrop = e => { e.preventDefault(); r.classList.remove("drag-over"); if (draggedTabId && draggedTabId !== t.id) window.argon.reorderTabs(draggedTabId, t.id); draggedTabId = null; };

  const pr = mk("div", "progress");
  pr.style.width = (t.progress || 0) + "%";
  const isActiveTab = t.id === ST.activeTabId;
  const mainCol = mk("div", "tab-main-col");
  const topRow = mk("div", "tab-main-top");
  topRow.append(visual(t), mk("span", "title", t.title || "New Tab"));
  mainCol.append(topRow);
  if (isActiveTab && t.url) {
    const urlSub = mk("div", "tab-url-sub", t.url);
    urlSub.title = `Click to edit · ${t.url}`;
    urlSub.onclick = (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (urlSub.parentNode && urlSub.parentNode.querySelector(".tab-url-edit")) return;
      const inp = document.createElement("input");
      inp.type = "text";
      inp.className = "tab-url-edit";
      inp.value = t.url || "";
      r.draggable = false;
      inp.setAttribute("aria-label", "Edit tab URL");
      let done = false;
      const finishEdit = () => {
        if (done) return;
        done = true;
        r.draggable = true;
        if (r.pendingRow) r.replaceWith(r.pendingRow);
        else if (inp.parentNode) inp.replaceWith(urlSub);
      };
      const cancelEdit = finishEdit;
      const commitEdit = () => {
        if (done) return;
        const nextUrl = inp.value.trim() === t.url ? null : resolveUrl(inp.value);
        finishEdit();
        if (nextUrl && nextUrl !== t.url) {
          window.argon.navigateTab(t.id, nextUrl);
        }
      };
      inp.onclick = (e2) => e2.stopPropagation();
      inp.ondblclick = (e2) => e2.stopPropagation();
      inp.oncontextmenu = e2 => e2.stopPropagation();
      inp.onauxclick = e2 => e2.stopPropagation();
      inp.onkeydown = (e2) => {
        if (e2.isComposing || e2.keyCode === 229) { e2.stopPropagation(); return; }
        if (e2.key === "Enter") { e2.preventDefault(); e2.stopPropagation(); commitEdit(); }
        else if (e2.key === "Escape") { e2.preventDefault(); e2.stopPropagation(); cancelEdit(); }
      };
      inp.onblur = cancelEdit;
      urlSub.replaceWith(inp);
      inp.focus();
      inp.select();
    };
    mainCol.append(urlSub);
  }
  r.append(pr, mk("span", "num", idx + 1), mainCol);

  if (keptAwake) {
    const badge = mk("span", "awake-badge");
    badge.replaceChildren(icon("awake"));
    badge.title = t.neverSleep ? "Keep Awake active on this tab · Click to allow sleeping" : "Keep Awake active for this website";
    badge.onclick = e => {
      e.stopPropagation();
      if (t.neverSleep) window.argon.toggleTabNeverSleep(t.id);
      else {
        try { window.argon.toggleKeepAwake(new URL(t.url).hostname); } catch (err) {}
      }
    };
    r.append(badge);
  }

  const a = mk("div", "actions");
  if (t.audible || t.muted) a.append(btn(t.muted ? "muted" : "volume", "Mute or unmute", () => window.argon.muteTab(t.id)));
  a.append(
    btn("split", "Split View", () => window.argon.toggleSplit(t.id), "mini hover-only"),
    btn("pin", "Pin to Space", () => window.argon.pinTab(t.id, true, "space", null), "mini hover-only"),
    btn("close", "Close", () => window.argon.closeTab(t.id))
  );
  r.append(a);
  r.onclick = () => window.argon.activateTab(t.id);
  r.oncontextmenu = e => openTabContextMenu(e, t);
  r.onauxclick = e => { if (e.button === 1) window.argon.closeTab(t.id); };
  return r;
}

/* Professional Player Card */
function getMediaTabs() { return ST ? ST.tabs.filter(t => t.audible || t.hadMedia) : []; }

function cycleMediaTab(direction) {
  const list = getMediaTabs();
  if (list.length <= 1) return;
  let idx = list.findIndex(t => t.id === selectedMediaTabId);
  if (idx === -1) idx = 0;
  selectedMediaTabId = list[(idx + direction + list.length) % list.length].id;
  renderPlayer();
}

function renderPlayer() {
  const list = getMediaTabs();
  if (!list.length) { $("media").hidden = true; selectedMediaTabId = null; return; }
  if (!list.some(t => t.id === selectedMediaTabId)) {
    const au = list.find(t => t.audible);
    selectedMediaTabId = au ? au.id : list[0].id;
  }
  const idx = list.findIndex(t => t.id === selectedMediaTabId);
  const cur = list[idx];
  $("media").hidden = false;
  $("mediaTitle").textContent = cur.title || "Playing Audio";
  let host = "Playing";
  try { host = new URL(cur.url).hostname.replace(/^www\./, ""); } catch (e) {}
  $("mediaSub").textContent = cur.audible ? `${host} · Playing` : `${host} · Paused`;

  if (cur.favicon && /^(https?|data):/.test(cur.favicon)) {
    const img = new Image(); img.src = cur.favicon; img.onerror = () => $("mediaArt").replaceChildren(icon("volume"));
    $("mediaArt").replaceChildren(img);
  } else {
    $("mediaArt").replaceChildren(icon("volume"));
  }
  $("mediaBtn").replaceChildren(icon(cur.audible ? "pause" : "play"));

  const multi = list.length > 1;
  $("mediaPrev").hidden = !multi;
  $("mediaNext").hidden = !multi;
  $("mediaDots").hidden = !multi;
  if (multi) {
    $("mediaDots").replaceChildren(...list.map((_, i) => mk("span", "p-dot" + (i === idx ? " active" : ""))));
  }
}

function renderSpaceChip(s) {
  const c = mk("button", "space-chip" + (s.id === ST.currentSpace ? " active" : ""));
  c.draggable = true;
  c.dataset.spaceId = s.id;
  c.ondragstart = () => { draggedSpaceId = s.id; };
  c.ondragover = e => { e.preventDefault(); c.classList.add("drag-over"); };
  c.ondragleave = () => c.classList.remove("drag-over");
  c.ondrop = e => {
    e.preventDefault();
    c.classList.remove("drag-over");
    if (draggedSpaceId && draggedSpaceId !== s.id) window.argon.reorderSpaces(draggedSpaceId, s.id);
    draggedSpaceId = null;
  };
  const dot = mk("span", "space-dot");
  dot.style.background = s.color || "var(--accent)";
  c.append(dot);
  if (s.emoji) { if (/^[a-z0-9_]+$/.test(s.emoji) && typeof icon === "function") c.append(icon(s.emoji, { size: 16 })); else c.append(mk("span", "space-em", s.emoji)); }
  c.append(document.createTextNode(s.name));
  c.title = `${s.name} (${s.isolated ? "Isolated cookies" : "Shared cookies"}) · Drag to reorder · Right-click to rename or delete`;
  c.onclick = () => window.argon.switchSpace(s.id);
  c.oncontextmenu = e => openSpaceContextMenu(e, s);
  return c;
}

/* Built-in PDF Viewer + SAN AI Font Renderer */
function renderPdfViewer() {
  const data = ST?.pdfTab;
  if (!data) {
    $("pdfTitle").textContent = "No PDF loaded — click Open PDF or press Ctrl+O";
    $("pdfFrame").src = "about:blank";
    $("pdfSanAiBody").innerHTML = "<p>Click <b>Open PDF</b> (or press <b>Ctrl+O</b>) to open a PDF document and read or export it in clean <b>SAN AI Font</b> typography.</p>";
    return;
  }
  $("pdfTitle").textContent = data.title || "Document.pdf";
  $("pdfZoomLbl").textContent = `${pdfZoom}%`;
  const isSan = pdfMode === "sanai";
  $("pdfFrame").hidden = isSan;
  $("pdfSanAi").hidden = !isSan;
  $("pdfSanAi").dataset.paper = pdfPaper;

  if (!isSan) {
    if ($("pdfFrame").dataset.loadedSrc !== data.srcUrl) {
      $("pdfFrame").src = data.srcUrl;
      $("pdfFrame").dataset.loadedSrc = data.srcUrl;
    }
    $("pdfFrame").classList.toggle("dark-invert", pdfInverted);
    $("pdfFrame").style.transform = `scale(${pdfZoom / 100}) rotate(${pdfRot}deg)`;
  } else {
    $("pdfSanAiBody").style.fontSize = Math.round(15.5 * (pdfZoom / 100)) + "px";
    const pages = readingPages || data.pages || [];
    if ($("pdfSanAiBody").renderedPages !== pages) {
      $("pdfSanAiBody").replaceChildren(...pages.map(p => mk("p", "", p)));
      $("pdfSanAiBody").renderedPages = pages;
    }
  }
}

function renderProfileAvatarNode(prof, sizePx = 20) {
  const wrap = document.createElement("span");
  wrap.className = "profile-avatar-clip";
  const fallback = () => {
    wrap.replaceChildren(
      (prof?.icon && /^[a-z0-9_]+$/.test(prof.icon) && typeof icon === "function")
        ? icon(prof.icon, { size: sizePx })
        : document.createTextNode(prof?.icon || "👤")
    );
  };
  if (prof?.avatarImage && /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,/i.test(prof.avatarImage)) {
    const img = new Image();
    img.className = "profile-avatar-img";
    img.src = prof.avatarImage;
    img.alt = prof.name || "Profile avatar";
    img.onerror = fallback;
    wrap.append(img);
  } else {
    fallback();
  }
  return wrap;
}

function renderProfileListRow() {
  const row = $("profileListRow");
  if (!row) return;
  const profiles = Array.isArray(ST?.profiles) ? ST.profiles : [];

  // New user (only 1 default profile) -> show "Create profile" pill button!
  if (profiles.length <= 1) {
    const btn = mk("button", "profile-create-pill");
    btn.type = "button";
    btn.setAttribute("aria-label", "Create profile");
    btn.append(icon("add", { size: 16 }), document.createTextNode("Create profile"));
    btn.onclick = () => openProfileDialog(null);
    row.replaceChildren(btn);
    return;
  }

  // Multiple profiles -> show ALL profiles as clickable avatar + name pills + compact "+" button
  const nodes = profiles.map(p => {
    const isCur = p.id === ST.profileId;
    const chip = mk("button", "profile-chip" + (isCur ? " active" : ""));
    chip.type = "button";
    chip.title = `${p.name}${isCur ? " (Active — right-click to edit photo/GIF)" : " — click to switch"}`;
    const mini = mk("span", "profile-mini-avatar");
    mini.append(renderProfileAvatarNode(p, 16));
    chip.append(mini, document.createTextNode(p.name));
    chip.onclick = () => { if (!isCur) window.argon.switchProfile(p.id, false); else openProfileDialog(p); };
    chip.oncontextmenu = (ev) => {
      ev.preventDefault(); ev.stopPropagation();
      const entries = [{ label: "Edit Profile (Photo / GIF)…", run: () => openProfileDialog(p) }];
      if (!isCur) entries.push({ label: `Open ${p.name} in New Window`, run: () => window.argon.switchProfile(p.id, true) });
      entries.push({ label: "Delete Profile", run: () => { if (confirm(`Delete profile "${p.name}"?`)) window.argon.deleteProfile(p.id); } });
      showCtxMenu(ev.clientX, ev.clientY, entries);
    };
    return chip;
  });

  const addBtn = mk("button", "profile-chip");
  addBtn.type = "button";
  addBtn.title = "Create profile";
  addBtn.setAttribute("aria-label", "Create profile");
  addBtn.append(icon("add", { size: 16 }));
  addBtn.onclick = () => openProfileDialog(null);
  nodes.push(addBtn);

  row.replaceChildren(...nodes);
}

function renderProfileButtons() {
  const prof = ST?.activeProfile || { id: "default", name: "Personal", icon: "👤", color: "#475E75", avatarImage: "", status: "active" };
  const statusKey = STATUS_META[prof.status] ? prof.status : "active";

  if ($("profileAvatar")) {
    const avDot = mk("span", "profile-avatar-dot " + statusKey);
    $("profileAvatar").replaceChildren(renderProfileAvatarNode(prof, 20), avDot);
    $("profileAvatar").style.borderColor = prof.color || "var(--sidebar-border)";
    $("profileAvatar").title = `${prof.name} (${STATUS_META[statusKey].label}) · Click to switch or edit photo/GIF`;
  }
  if ($("profileBtn")) $("profileBtn").textContent = prof.name || "Personal";
  if ($("profileStatusDot")) $("profileStatusDot").className = "status-dot " + statusKey;
  if ($("profileStatusLbl")) $("profileStatusLbl").textContent = STATUS_META[statusKey].label;

  renderProfileListRow();

  if ($("topProfileBtn")) {
    const mini = mk("span", "profile-mini-avatar");
    mini.append(renderProfileAvatarNode(prof, 16));
    $("topProfileBtn").replaceChildren(mini, mk("span", "profile-name", prof.name || "Personal"));
    $("topProfileBtn").title = `Profile: ${prof.name} · Click to switch or manage profiles`;
  }
}

function openProfileStatusMenu(e) {
  e.preventDefault(); e.stopPropagation();
  const rect = e.currentTarget.getBoundingClientRect();
  showCtxMenu(rect.left, rect.bottom + 6, Object.entries(STATUS_META).map(([key, meta]) => ({
    label: `${(ST?.activeProfile?.status || "active") === key ? "✓ " : ""}${meta.label}`,
    run: () => window.argon.updateProfile(ST.profileId, { status: key })
  })));
}

function openProfileMenu(e) {
  e.preventDefault(); e.stopPropagation();
  const rect = e.currentTarget.getBoundingClientRect();
  const entries = [];
  for (const p of (ST?.profiles || [])) {
    const isCur = p.id === ST.profileId;
    entries.push({
      label: `${isCur ? "✓ " : ""}${p.icon || "👤"} ${p.name}${isCur ? " (Active)" : ""}`,
      run: () => { if (!isCur) window.argon.switchProfile(p.id, false); }
    });
    if (!isCur) {
      entries.push({
        label: `   ↳ Open ${p.name} in New Window`,
        run: () => window.argon.switchProfile(p.id, true)
      });
    }
  }
  if (ST?.activeProfile) entries.push({ label: "Edit Active Profile (Photo / GIF)…", run: () => openProfileDialog(ST.activeProfile) });
  entries.push({ label: "+ Create profile…", run: () => openProfileDialog(null) });
  entries.push({
    label: "Manage Profiles in Settings",
    run: () => {
      activeSettingsSection = "Profiles";
      window.argon.createTab("argon://settings", { active: true });
    }
  });
  showCtxMenu(rect.left, rect.bottom + 6, entries);
}

let previousUi = null;
function render() {
  if (!ST) return;
  const s = ST.settings;
  // Large image strings are compared directly rather than serialized into every key.
  const {ambientImage, newTabWallImage, ...options} = s;
  const themeKey = JSON.stringify([options, ST.isFullscreen, ST.isMaximized, ST.resolvedTheme,
    window.innerWidth, ST.sidebarMode, ST.sidebarWidth]);
  if (!previousUi || previousUi.themeKey !== themeKey || previousUi.ambientImage !== ambientImage ||
      previousUi.newTabWallImage !== newTabWallImage || previousUi.wallpaper !== ST.systemWallpaper) {
    applySettings(s);
    previousUi = {themeKey, ambientImage, newTabWallImage, wallpaper:ST.systemWallpaper};
  }
  renderProfileButtons();
  railFocus.sync();

  if (!ST.settings.onboarded && !$("onboardBack").classList.contains("open") && !$("profileStartupBack").classList.contains("open")) {
    openOnboarding();
  }

  // Folded rail active Space pill (Issue 1)
  const activeSpace = ST.spaces.find(s => s.id === ST.currentSpace) || null;
  if ($("foldedSpacePill")) {
    if (activeSpace) {
      $("foldedSpacePill").textContent = activeSpace.emoji || activeSpace.name[0].toUpperCase();
      $("foldedSpacePill").style.borderColor = activeSpace.color || "var(--sidebar-border)";
      $("foldedSpacePill").title = `Tag: ${activeSpace.name} · Click to cycle · Right-click to edit`;
    } else {
      $("foldedSpacePill").textContent = "+";
      $("foldedSpacePill").style.borderColor = "var(--sidebar-border)";
      $("foldedSpacePill").title = "Create your first Workspace Tag";
    }
  }

  // Top Bookmarks Bar
  const showBmBar = ST.settings.bookmarksMode === "bar";
  $("bmBar").hidden = !showBmBar;
  if (showBmBar) {
    $("bmBar").replaceChildren(...(ST.bookmarks.length
      ? ST.bookmarks.slice(0, 20).map(b => {
          const c = mk("button", "bm-chip", b.title || b.url); c.title = b.url;
          c.onclick = () => window.argon.createTab(b.url, { active: true }); return c;
        })
      : [mk("span", "bm-chip", "Press Ctrl+D on any page to bookmark")]));
  }

  // Working Sidebar Bookmarks
  const showSbBm = ST.settings.bookmarksMode === "sidebar";
  $("sbBookmarks").hidden = !showSbBm;
  if (showSbBm) {
    $("sbBmList").replaceChildren(...(ST.bookmarks.length
      ? ST.bookmarks.slice(0, 25).map(b => {
          const row = mk("div", "sb-bm-row");
          row.append(mk("span", "", b.title || b.url), btn("close", "Remove", () => window.argon.removeBookmark(b.url)));
          row.title = b.url;
          row.onclick = () => window.argon.createTab(b.url, { active: true });
          return row;
        })
      : [mk("div", "sb-bm-row", "No bookmarks yet (Ctrl+D)")]));
  }

  // Pins
  const visiblePins = ST.tabs.filter(t => t.pinned && !t.pinFolderId && (t.pinScope === "global" || t.spaceId === ST.currentSpace));
  $("pins").style.display = visiblePins.length ? "grid" : "none";
  $("pins").replaceChildren(...visiblePins.map(t => {
    const p = mk("div", "pin-tile" + (t.id === ST.activeTabId ? " active" : ""));
    p.title = `${t.title || t.url} (${t.pinScope === "global" ? "All Spaces" : "This Space"})`;
    p.append(visual(t));
    if (t.unreadCount) p.append(mk("span", "pin-badge", t.unreadCount));
    if (t.pinScope === "global") p.append(mk("span", "pin-scope-dot"));
    p.onclick = () => window.argon.activateTab(t.id);
    p.oncontextmenu = e => openTabContextMenu(e, t);
    return p;
  }));

  // Pin Folders & Live Folders
  const spFolders = ST.pinFolders.filter(f => f.spaceId === ST.currentSpace);
  $("pinFolders").replaceChildren(...spFolders.map(f => {
    const wrap = mk("div", "pin-folder");
    const head = mk("div", "folder-head");
    const right = mk("div", "actions");
    if (f.feedUrl) right.append(btn("rss", "Refresh Live Folder", () => window.argon.refreshLiveFolder(f.id)));
    right.append(btn("close", "Delete folder", () => window.argon.deletePinFolder(f.id)));
    head.append(mk("span", "", (f.collapsed ? "\u25B8 " : "\u25BE ") + f.name), right);
    head.onclick = () => window.argon.togglePinFolder(f.id);
    wrap.append(head);
    if (!f.collapsed) {
      const itemsBox = mk("div", "folder-items");
      if (f.feedUrl) {
        const fl = f.feedItems || [];
        if (!fl.length) itemsBox.append(mk("div", "folder-link", "No feed items yet"));
        fl.forEach(fi => { const ln = mk("div", "folder-link", fi.title); ln.title = fi.url; ln.onclick = () => window.argon.createTab(fi.url, { active: true }); itemsBox.append(ln); });
      } else {
        const fp = ST.tabs.filter(t => t.pinned && t.pinFolderId === f.id);
        if (!fp.length) itemsBox.append(mk("div", "folder-link", "Right-click a tab to move here"));
        fp.forEach(t => { const ln = mk("div", "folder-link", t.title || t.url); ln.onclick = () => window.argon.activateTab(t.id); ln.oncontextmenu = e => openTabContextMenu(e, t); itemsBox.append(ln); });
      }
      wrap.append(itemsBox);
    }
    return wrap;
  }));

  // Tabs & Tab Groups (Shared underlying tab model for Sidebar & Top Bar — Issue 1)
  const activeTabObj = ST.tabs.find(t => t.id === ST.activeTabId);
  const spaceTabs = ST.tabs.filter(t => !t.pinned && (!ST.currentSpace || !ST.spaces.length || t.spaceId === ST.currentSpace));
  if (activeTabObj && !activeTabObj.pinned && !spaceTabs.some(t => t.id === activeTabObj.id)) {
    spaceTabs.unshift(activeTabObj);
  }
  const spGroups = ST.tabGroups.filter(g => g.spaceId === ST.currentSpace);
  const tabsEl = $("tabs"), L = $("liquid");
  // Ignore updates to unrelated windows, downloads and settings.
  const signature = JSON.stringify([ST.activeTabId, ST.splitTabId, ST.settings.layout, ST.settings.tabDisplay, ST.settings.iconStyle,
    ST.keepAwakeDomains, spGroups, spaceTabs.map(t => [t.id,t.url,t.title,t.favicon,t.sleeping,
      t.groupId,t.neverSleep,t.isPrivate,t.muted,t.audible,t.unreadCount,t.pipActive,t.isPdf])]);
  if (tabsEl.rowSignature !== signature) {
    const frag = document.createDocumentFragment();
    let visualIdx = 0;
    for (const g of spGroups) {
      const gTabs = spaceTabs.filter(t => t.groupId === g.id);
      const gh = mk("div", "group-head");
      const dot = mk("span", "space-dot"); dot.style.background = g.color || "#a1a1aa";
      gh.append(dot, document.createTextNode(`${g.collapsed ? "\u25B8" : "\u25BE"} ${g.name} (${gTabs.length})`));
      gh.onclick = () => window.argon.toggleTabGroup(g.id);
      frag.append(gh);
      if (!g.collapsed) for (const t of gTabs) frag.append(renderTabRow(t, visualIdx++));
    }
    for (const t of spaceTabs.filter(x => !x.groupId || !spGroups.some(g => g.id === x.groupId))) frag.append(renderTabRow(t, visualIdx++));

    refreshTabRows(tabsEl, L, frag);
    tabsEl.rowSignature = signature;
  }
  const progress = new Map(spaceTabs.map(t => [String(t.id), (t.progress || 0) + "%"]));
  for (const row of tabsEl.querySelectorAll(".tab-item")) {
    const bar = row.querySelector(".progress");
    const width = progress.get(row.dataset.id);
    if (bar && width && bar.style.width !== width) bar.style.width = width;
  }
  if ($("topTabCount")) $("topTabCount").textContent = String(spaceTabs.length);
  const act = tabsEl.querySelector(".tab-item.active");
  L.style.display = act ? "" : "none";
  if (act) { L.style.height = act.offsetHeight + "px"; L.style.transform = `translateY(${act.offsetTop}px)`; }

  // Horizontal Top Tabs Bar with full parity: Pinned Tabs, Collapsible Groups, Unread Badges, Drag-and-Drop (Issue 1)
  if (ST.settings.layout === "top") {
    $("topSpaces").replaceChildren(...ST.spaces.map(renderSpaceChip));
    $("topPins").replaceChildren(...visiblePins.map(t => {
      const tp = mk("div", "top-pin" + (t.id === ST.activeTabId ? " active" : ""));
      tp.title = `${t.title || t.url} (Pinned)`;
      tp.append(visual(t));
      if (t.unreadCount) tp.append(mk("span", "pin-badge", t.unreadCount));
      tp.onclick = () => window.argon.activateTab(t.id);
      tp.oncontextmenu = e => openTabContextMenu(e, t);
      return tp;
    }));

    const renderTopTabChip = (t) => {
      const tt = mk("div", "top-tab" + (t.id === ST.activeTabId ? " active" : "") + (t.sleeping ? " sleeping" : ""));
      tt.draggable = true;
      tt.ondragstart = () => { draggedTabId = t.id; };
      tt.ondragover = e => { e.preventDefault(); tt.classList.add("drag-over"); };
      tt.ondragleave = () => tt.classList.remove("drag-over");
      tt.ondrop = e => { e.preventDefault(); tt.classList.remove("drag-over"); if (draggedTabId && draggedTabId !== t.id) window.argon.reorderTabs(draggedTabId, t.id); draggedTabId = null; };
      tt.append(visual(t), mk("span", "tt-title", t.title || "New Tab"));
      if (t.unreadCount) tt.append(mk("span", "top-unread", t.unreadCount));
      tt.append(btn("close", "Close", () => window.argon.closeTab(t.id)));
      tt.onclick = () => window.argon.activateTab(t.id);
      tt.oncontextmenu = e => openTabContextMenu(e, t);
      tt.onauxclick = e => { if (e.button === 1) window.argon.closeTab(t.id); };
      return tt;
    };

    const topNodes = [];
    for (const g of spGroups) {
      const gTabs = spaceTabs.filter(t => t.groupId === g.id);
      const gc = mk("button", "top-group-chip");
      const dot = mk("span", "space-dot"); dot.style.background = g.color || "#a1a1aa";
      gc.append(dot, document.createTextNode(`${g.collapsed ? "\u25B8" : "\u25BE"} ${g.name} (${gTabs.length})`));
      gc.onclick = () => window.argon.toggleTabGroup(g.id);
      topNodes.push(gc);
      if (!g.collapsed) for (const t of gTabs) topNodes.push(renderTopTabChip(t));
    }
    for (const t of spaceTabs.filter(x => !x.groupId || !spGroups.some(g => g.id === x.groupId))) {
      topNodes.push(renderTopTabChip(t));
    }
    $("topTabs").replaceChildren(...topNodes);
  }

  const chips = [];
  if (ST.spaces.length > 0 && ST.tabs.some(t => !t.spaceId)) {
    const allBtn = mk("button", "space-chip" + (!ST.currentSpace ? " active" : ""), "All");
    allBtn.title = "Show untagged & all tabs";
    allBtn.onclick = () => window.argon.switchSpace("");
    chips.push(allBtn);
  }
  for (const s of ST.spaces) chips.push(renderSpaceChip(s));
  const add = mk("button", "space-chip add-tag-btn");
  add.replaceChildren(icon("add"));
  add.setAttribute("aria-label", "Add workspace tag");
  add.title = "New Workspace Tag";
  add.onclick = () => openSpaceDialog(null);
  chips.push(add);
  $("spaces").replaceChildren(...chips);

  renderPlayer();

  const cur = ST.tabs.find(t => t.id === ST.activeTabId);
  const cwsMatch = cur?.url && cur.url.match(/chromewebstore\.google\.com\/detail\/[^/]+\/([a-p]{32})/i);
  detectedCwsId = cwsMatch ? cwsMatch[1].toLowerCase() : null;
  $("cwsBanner").hidden = !detectedCwsId;
  renderInstalledExtensionsDock();

  // First-launch silent pre-installed extensions progress banner (Loop 3)
  const pis = ST.preinstallStatus;
  if ($("extInitBanner")) {
    if (pis && pis.active) {
      $("extInitBanner").hidden = false;
      $("extInitText").textContent = `Installing ${pis.current || "extensions"} (${pis.done}/${pis.total})…`;
    } else if (pis && Array.isArray(pis.pendingRetries) && pis.pendingRetries.length) {
      $("extInitBanner").hidden = false;
      $("extInitText").textContent = `Offline — will retry ${pis.pendingRetries.join(", ")}`;
    } else {
      $("extInitBanner").hidden = true;
    }
  }

  // Attachment PDF "Open in Argon" banner (Loop 4)
  if ($("pdfDlBanner")) {
    const lpd = ST.lastPdfDownload;
    $("pdfDlBanner").hidden = !lpd || !lpd.savePath;
    if (lpd && lpd.filename) $("pdfDlText").textContent = `Downloaded ${lpd.filename}`;
  }

  // Active AI Coding Agent (MCP) Indicator Banner (Feature 6)
  const activeMcp = ST.settings.developerTools ? ST.mcpStatus?.activeSessions || [] : [];
  if (activeMcp.length > 0) {
    currentMcpBannerClientId = activeMcp[0].clientId;
    $("mcpBannerText").textContent = `MCP: ${activeMcp[0].name} · ${activeMcp[0].action.replace(/^argon_/, "")}`;
    $("mcpBanner").hidden = false;
  } else {
    currentMcpBannerClientId = "";
    $("mcpBanner").hidden = true;
  }

  // Incoming Cross-Device Handoff Queue Banner (Feature 7 — explicit user click only)
  const incQ = ST.handoffStatus?.incomingQueue || [];
  if (incQ.length > 0) {
    currentHandoffMsgId = incQ[0].msgId;
    $("handoffBannerText").textContent = `From ${incQ[0].senderName}: ${incQ[0].host}`;
    $("handoffBannerText").title = incQ[0].url;
    $("handoffBanner").hidden = false;
  } else {
    currentHandoffMsgId = "";
    $("handoffBanner").hidden = true;
  }

  const gOpen = !!ST.glance?.open;
  $("glanceBack").hidden = !gOpen;
  if (gOpen) $("glanceTitle").textContent = ST.glance.title || ST.glance.url || "Peek";

  const isNewTab = cur && cur.url === "argon://newtab";
  const isSettings = cur && cur.url === "argon://settings";
  const isPdf = cur && cur.url === "argon://pdf";
  $("newtabView").hidden = !isNewTab;
  $("settingsView").hidden = !isSettings;
  $("pdfView").hidden = !isPdf;

  if (isNewTab) {
    $("ntPrivateBadge").hidden = !cur.isPrivate;
    const anyModalOpen = ["paletteBack", "onboardBack", "customCssBack", "profileBack", "profileStartupBack", "authModalBack", "p3DialogBack", "customizeDockBack", "extPermBack", "extDetailBack", "iconPickerBack"].some(id => $(id)?.classList.contains("open"));
    if (document.activeElement !== $("ntInput") && !anyModalOpen) {
      $("ntInput").value = ""; $("ntSuggest").hidden = true;
      setTimeout(() => $("ntInput").focus(), 20);
    }
  }
  if (isPdf) renderPdfViewer();
  if (isSettings) renderSettingsPage();
}

/* ==========================================================================
   ISSUE 2: CUSTOM CSS PER WEBSITE EDITOR & LIVE VALIDATION
   ========================================================================== */
function validateCustomCssClient(cssText) {
  const src = String(cssText || "");
  let depth = 0, inComment = false, quote = "";
  for (let i = 0; i < src.length; i++) {
    const ch = src[i], next = src[i + 1];
    if (inComment) { if (ch === "*" && next === "/") { inComment = false; i++; } continue; }
    if (quote) { if (ch === "\\") { i++; continue; } if (ch === quote) quote = ""; continue; }
    if (ch === "/" && next === "*") { inComment = true; i++; continue; }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === "{") depth++;
    else if (ch === "}") { depth--; if (depth < 0) return { valid: false, error: "Unexpected closing brace '}'" }; }
  }
  if (inComment) return { valid: false, error: "Unclosed CSS comment '/*'" };
  if (quote) return { valid: false, error: `Unclosed string quote (${quote})` };
  if (depth > 0) return { valid: false, error: `Unclosed opening brace '{' (${depth} remaining)` };
  return { valid: true, error: "" };
}

function getActiveWebHostClient() {
  const cur = ST?.tabs?.find(t => t.id === ST.activeTabId);
  if (cur && cur.url && /^https?:\/\//i.test(cur.url)) {
    try { return new URL(cur.url).hostname.toLowerCase(); } catch (e) {}
  }
  const anyWeb = [...(ST?.tabs || [])].reverse().find(t => t.url && /^https?:\/\//i.test(t.url));
  if (anyWeb) {
    try { return new URL(anyWeb.url).hostname.toLowerCase(); } catch (e) {}
  }
  return "";
}

function syncCustomCssEditorFields() {
  const selEl = $("ccRuleSelect");
  selEl.replaceChildren(...ccRules.map(r => {
    const opt = mk("option", "", `${r.enabled !== false ? "● " : "○ "}${r.name || "Untitled Rule"}`);
    opt.value = r.id;
    return opt;
  }));
  selEl.value = ccSelectedRuleId;
  const activeRule = ccRules.find(r => r.id === ccSelectedRuleId) || ccRules[0];
  if (activeRule) {
    $("ccRuleName").value = activeRule.name || "";
    $("ccEnabled").checked = activeRule.enabled !== false;
    $("ccEditor").value = activeRule.css || "";
  }
  updateCustomCssValidationAndPreview();
}

function updateCustomCssValidationAndPreview() {
  const activeRule = ccRules.find(r => r.id === ccSelectedRuleId);
  if (activeRule) {
    activeRule.name = $("ccRuleName").value;
    activeRule.enabled = $("ccEnabled").checked;
    activeRule.css = $("ccEditor").value;
  }
  unsavedCustomCssDrafts[ccCurrentHost] = { rules: structuredClone(ccRules), selectedId: ccSelectedRuleId };
  const statusEl = $("ccStatus");
  let firstError = "";
  for (const r of ccRules) {
    const res = validateCustomCssClient(r.css);
    if (!res.valid) { firstError = `${r.name || "Rule"}: ${res.error}`; break; }
  }
  if (firstError) {
    statusEl.textContent = firstError;
    statusEl.classList.add("error");
    return;
  }
  statusEl.textContent = "Valid CSS";
  statusEl.classList.remove("error");

  if ($("ccPreview").checked && ccCurrentHost) {
    const combined = ccRules.filter(r => r.enabled !== false && r.css.trim()).map(r => r.css).join("\n\n");
    window.argon.previewCustomCss(ccCurrentHost, combined);
  }
}

async function openCustomCssModal(explicitHost = "") {
  const host = (explicitHost || getActiveWebHostClient()).trim().toLowerCase();
  if (!host) { showToast("Open a web page first to edit Custom CSS"); return; }
  ccCurrentHost = host;
  $("ccHost").textContent = host;

  if (unsavedCustomCssDrafts[host]) {
    ccRules = structuredClone(unsavedCustomCssDrafts[host].rules);
    ccSelectedRuleId = unsavedCustomCssDrafts[host].selectedId;
  } else {
    const saved = await window.argon.getCustomCss(host);
    ccRules = Array.isArray(saved) && saved.length
      ? structuredClone(saved)
      : [{ id: "cc_" + Date.now(), name: "Default Style", css: "", enabled: true }];
    ccSelectedRuleId = ccRules[0].id;
  }
  openModal("customCssBack", () => {
    syncCustomCssEditorFields();
    $("ccEditor").focus();
  });
}

$("ccRuleSelect").onchange = () => {
  ccSelectedRuleId = $("ccRuleSelect").value;
  syncCustomCssEditorFields();
};
$("ccNewRule").onclick = () => {
  const id = "cc_" + Date.now();
  ccRules.push({ id, name: `Rule ${ccRules.length + 1}`, css: "", enabled: true });
  ccSelectedRuleId = id;
  syncCustomCssEditorFields();
  $("ccEditor").focus();
};
$("ccDeleteRule").onclick = () => {
  if (ccRules.length <= 1) {
    ccRules[0].css = "";
    syncCustomCssEditorFields();
    return;
  }
  ccRules = ccRules.filter(r => r.id !== ccSelectedRuleId);
  ccSelectedRuleId = ccRules[0].id;
  syncCustomCssEditorFields();
};
$("ccRuleName").oninput = updateCustomCssValidationAndPreview;
$("ccEnabled").onchange = updateCustomCssValidationAndPreview;
$("ccEditor").oninput = updateCustomCssValidationAndPreview;
$("ccEditor").onkeydown = e => {
  if (e.key === "Tab") {
    e.preventDefault();
    const ta = $("ccEditor");
    const s = ta.selectionStart, end = ta.selectionEnd;
    ta.value = ta.value.substring(0, s) + "  " + ta.value.substring(end);
    ta.selectionStart = ta.selectionEnd = s + 2;
    updateCustomCssValidationAndPreview();
  }
};
$("ccPreview").onchange = () => {
  if ($("ccPreview").checked) updateCustomCssValidationAndPreview();
  else if (ccCurrentHost) window.argon.clearPreviewCustomCss(ccCurrentHost);
};
$("ccReset").onclick = () => {
  const activeRule = ccRules.find(r => r.id === ccSelectedRuleId);
  if (activeRule) activeRule.css = "";
  syncCustomCssEditorFields();
};
$("ccSave").onclick = async () => {
  updateCustomCssValidationAndPreview();
  if ($("ccStatus").classList.contains("error")) {
    showToast("Fix CSS syntax error before saving");
    return;
  }
  const res = await window.argon.saveCustomCss(ccCurrentHost, ccRules);
  if (res && res.ok) {
    delete unsavedCustomCssDrafts[ccCurrentHost];
    closeModals();
  } else {
    showToast(res?.error || "Could not save Custom CSS");
  }
};
$("ccClose").onclick = () => {
  if (ccCurrentHost) window.argon.clearPreviewCustomCss(ccCurrentHost);
  closeModals();
};

/* ==========================================================================
   ISSUE 5: BROWSER PROFILES DIALOG & STARTUP PICKER
   ========================================================================== */
function buildProfileControls() {
  $("profileColors").replaceChildren(...QUICK_COLORS.map(c => {
    const b = mk("button", "color-swatch" + (c.toLowerCase() === profileChosenColor.toLowerCase() ? " active" : ""));
    b.style.background = c;
    b.onclick = () => { profileChosenColor = c; $("profileColorWheel").value = c; buildProfileControls(); };
    return b;
  }));
  $("profileEmojiQuick").replaceChildren(...PROFILE_EMOJIS.map(em => {
    const b = mk("button", "emoji-btn", em);
    b.type = "button";
    b.onclick = () => { $("profileEmoji").value = em; };
    return b;
  }));
}
buildProfileControls();
$("profileColorWheel").oninput = e => { profileChosenColor = e.target.value; buildProfileControls(); };

function syncProfileDialogPreview() {
  const prev = $("profileAvatarPreview");
  const clr = $("profileClearAvatarBtn");
  if (!prev) return;
  const mock = {
    name: $("profileName")?.value || "Profile",
    icon: $("profileEmoji")?.value.trim() || "👤",
    avatarImage: profileChosenAvatar || ""
  };
  prev.replaceChildren(renderProfileAvatarNode(mock, 24));
  prev.style.borderColor = profileChosenColor || "var(--border-strong)";
  if (clr) clr.hidden = !profileChosenAvatar;
}

function openProfileDialog(existingProfile) {
  editingProfileId = existingProfile ? existingProfile.id : null;
  $("profileDialogTitle").textContent = existingProfile ? "Edit Browser Profile" : "Create Profile";
  $("profileOk").textContent = existingProfile ? "Save Profile" : "Create Profile";
  $("profileName").value = existingProfile ? existingProfile.name : "";
  $("profileEmoji").value = existingProfile ? (existingProfile.icon || "👤") : "👤";
  profileChosenColor = existingProfile ? (existingProfile.color || "#475E75") : "#475E75";
  profileChosenAvatar = existingProfile ? (existingProfile.avatarImage || "") : "";
  $("profileColorWheel").value = profileChosenColor;
  buildProfileControls();
  syncProfileDialogPreview();
  if ($("profileEmojiQuick") && !$("profileEmojiQuick").querySelector(".ip-trigger")) {
    $("profileEmojiQuick").append(dsButton("Browse Icons…", "secondary", () => openIconPicker((name) => { $("profileEmoji").value = name; profileChosenAvatar = ""; syncProfileDialogPreview(); }), { className: "ip-trigger" }));
  }
  openModal("profileBack", () => $("profileName").focus());
}

if ($("profileUploadAvatarBtn")) {
  $("profileUploadAvatarBtn").onclick = async () => {
    const res = await window.argon.pickProfileAvatar();
    if (!res || res.canceled) return;
    if (!res.ok) { showToast(res.error || "Could not load image"); return; }
    profileChosenAvatar = res.dataUrl;
    syncProfileDialogPreview();
  };
}
if ($("profileClearAvatarBtn")) {
  $("profileClearAvatarBtn").onclick = () => {
    profileChosenAvatar = "";
    syncProfileDialogPreview();
  };
}
$("profileEmoji").oninput = syncProfileDialogPreview;

$("profileOk").onclick = async () => {
  const name = $("profileName").value.trim() || "Profile";
  const iconStr = $("profileEmoji").value.trim() || "👤";
  if (editingProfileId) {
    await window.argon.updateProfile(editingProfileId, { name, icon: iconStr, color: profileChosenColor, avatarImage: profileChosenAvatar });
    showToast(`Updated profile "${name}"`);
  } else {
    await window.argon.createProfile(name, iconStr, profileChosenColor, profileChosenAvatar);
    showToast(`Created profile "${name}"`);
  }
  closeModals();
};

function openProfileStartupModal() {
  openModal("profileStartupBack", () => {
    $("profileAskCheck").checked = !!ST?.askProfileOnStartup;
    $("profileStartupList").replaceChildren(...(ST?.profiles || []).map(p => {
      const row = mk("div", "srow");
      const left = mk("div", "");
      left.style.cssText = "display:flex;align-items:center;gap:10px;";
      const mini = mk("span", "profile-mini-avatar"); mini.style.width = "28px"; mini.style.height = "28px"; mini.append(renderProfileAvatarNode(p, 16));
      left.append(mini, mk("span", "stitle", p.name));
      const openBtn = mk("button", "chip-btn" + (p.id === ST.profileId ? " active" : ""), p.id === ST.profileId ? "Continue" : "Open");
      openBtn.onclick = () => {
        closeModals();
        if (p.id !== ST.profileId) window.argon.switchProfile(p.id, false);
      };
      row.append(left, openBtn);
      return row;
    }));
  });
}
$("profileAskCheck").onchange = () => window.argon.setAskProfileOnStartup($("profileAskCheck").checked);
$("profileStartupNew").onclick = () => openProfileDialog(null);

/* Player Swipe Left (Upper Sound Tab) / Swipe Right (Lower Sound Tab) */
(() => {
  let acc = 0, resetT = 0, cooldown = 0;
  $("media").addEventListener("wheel", e => {
    const dx = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : (e.shiftKey ? e.deltaY : 0);
    if (Math.abs(dx) < 8) return;
    e.stopPropagation();
    if (Date.now() < cooldown) return;
    acc += dx; clearTimeout(resetT); resetT = setTimeout(() => { acc = 0; }, 220);
    if (Math.abs(acc) > 55) { const dir = acc < 0 ? -1 : 1; acc = 0; cooldown = Date.now() + 240; cycleMediaTab(dir); }
  }, { passive: true });
  let dragX = null;
  $("media").addEventListener("pointerdown", e => { if (!e.target.closest("button")) dragX = e.clientX; });
  $("media").addEventListener("pointerup", e => { if (dragX === null) return; const diff = e.clientX - dragX; dragX = null; if (Math.abs(diff) > 26) cycleMediaTab(diff < 0 ? -1 : 1); });
})();

$("mediaPrev").onclick = e => { e.stopPropagation(); cycleMediaTab(-1); };
$("mediaNext").onclick = e => { e.stopPropagation(); cycleMediaTab(1); };
$("mediaBtn").onclick = e => { e.stopPropagation(); if (selectedMediaTabId) window.argon.toggleMedia(selectedMediaTabId); };
$("mediaInfo").onclick = () => { if (selectedMediaTabId) window.argon.activateTab(selectedMediaTabId); };

/* Sidebar Space Swipe */
(() => {
  let acc = 0, resetT = 0, cooldown = 0;
  $("sidebar").addEventListener("wheel", e => {
    if (e.target.closest("#media")) return;
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.4 && Math.abs(e.deltaX) > 12) {
      if (Date.now() < cooldown) return;
      acc += e.deltaX; clearTimeout(resetT); resetT = setTimeout(() => { acc = 0; }, 220);
      if (Math.abs(acc) > 90 && ST && ST.spaces.length > 1) {
        const dir = acc > 0 ? 1 : -1; acc = 0; cooldown = Date.now() + 340;
        const idx = ST.spaces.findIndex(s => s.id === ST.currentSpace);
        window.argon.switchSpace(ST.spaces[(idx + dir + ST.spaces.length) % ST.spaces.length].id);
      }
    }
  }, { passive: true });
})();

/* Compact rail keyboard walk: one tab stop, arrow keys move it (Issue #40). */
function createRailRovingFocus(getItems) {
  let index = 0;
  let managed = [];
  // Anything this stops managing goes back into the tab order, or expanding the sidebar
  // would leave its controls unreachable by Tab.
  const release = (keep) => {
    for (const el of managed) if (!keep.includes(el)) el.tabIndex = 0;
  };
  const sync = () => {
    const items = getItems();
    if (!items.length) { release(items); managed = items; return items; }
    release(items);
    index = Math.max(0, Math.min(index, items.length - 1));
    for (let i = 0; i < items.length; i++) items[i].tabIndex = i === index ? 0 : -1;
    managed = items;
    return items;
  };
  const moveTo = (next) => {
    const items = sync();
    if (!items.length) return false;
    index = next(index, items.length);
    sync();
    items[index].focus();
    return true;
  };
  return {
    sync,
    focusedIndex: () => index,
    setFocused(el) {
      const i = getItems().indexOf(el);
      if (i >= 0) { index = i; sync(); }
    },
    onKeyDown(e) {
      let handled = false;
      if (e.key === "ArrowDown" || e.key === "ArrowRight") handled = moveTo((i, n) => (i + 1) % n);
      else if (e.key === "ArrowUp" || e.key === "ArrowLeft") handled = moveTo((i, n) => (i - 1 + n) % n);
      else if (e.key === "Home") handled = moveTo(() => 0);
      else if (e.key === "End") handled = moveTo((i, n) => n - 1);
      if (handled) e.preventDefault();
      return handled;
    }
  };
}

const railFocus = createRailRovingFocus(() => {
  if (ST?.sidebarMode !== "compact") return [];
  return Array.from($("sidebar").querySelectorAll("button:not([disabled])"))
    .filter(el => !el.hidden && el.offsetParent !== null);
});
$("sidebar").addEventListener("keydown", e => railFocus.onKeyDown(e));
$("sidebar").addEventListener("focusin", e => railFocus.setFocused(e.target));

/* Smooth Debounced Hover Auto-Reveal when Folded (zero jitter/lag!) */
(() => {
  let enterT = 0, leaveT = 0;
  $("sidebar").addEventListener("mouseenter", () => {
    clearTimeout(leaveT);
    if (!ST?.settings?.sidebarAutoHide || ST.sidebarMode !== "compact") return;
    if (document.body.dataset.hoverReveal === "true") return;
    enterT = setTimeout(() => {
      document.body.dataset.hoverReveal = "true";
      window.argon.setHoverExpand(true);
    }, 120);
  });
  $("sidebar").addEventListener("mouseleave", () => {
    clearTimeout(enterT);
    if (!ST?.settings?.sidebarAutoHide || document.body.dataset.hoverReveal !== "true") return;
    leaveT = setTimeout(() => {
      delete document.body.dataset.hoverReveal;
      window.argon.setHoverExpand(false);
    }, 260);
  });
})();

/* Page Tools Quick Menu (always accessible right from the sidebar!) */
$("toolsBtn").onclick = e => {
  e.stopPropagation();
  const rect = $("toolsBtn").getBoundingClientRect();
  showCtxMenu(rect.left, rect.top - 320, [
    { label: "Custom CSS for this Site...", run: () => openCustomCssModal() },
    { label: "Reading Mode & Markdown (Alt+R)", run: () => window.argon.toggleReader() },
    { label: "Hide Anything on Page (Ctrl+Shift+H)", run: () => window.argon.startHideElement() },
    { label: "Undo Last Hidden Element", run: () => window.argon.undoHideElement() },
    { label: "Darken Light Page", run: () => window.argon.toggleDarkenPage() },
    { label: "Capture Screenshot (Ctrl+Shift+C)", run: () => window.argon.capturePage() },
    { label: "Translate Page", run: () => window.argon.translatePage(false) },
    { label: "Picture-in-Picture (Ctrl+Shift+P)", run: () => window.argon.togglePiP() },
    { label: "Bookmarks (Ctrl+D)", run: () => openDrawer("bookmarks") },
    { label: "Recently closed tabs", run: () => openDrawer("closed") },
    { label: "Site zoom settings", run: () => openDrawer("zoom") },
    { label: "Search providers and shortcuts", run: () => openDrawer("searchConfig") },
    { label: "History (Ctrl+H)", run: () => openDrawer("history") },
    { label: "Downloads (Ctrl+J)", run: () => openDrawer("downloads") },
    { label: "Fullscreen (F11)", run: () => window.argon.winControl("fullscreen") },
    ...(ST.settings.developerTools ? [{ label: "Web Inspector (F12)", run: () => window.argon.openDevTools() }] : [])
  ]);
};

/* Enhanced Privacy & Tracking Protection Shield Modal (Feature 4) */
function openShieldModal() {
  openModal("shieldBack", () => {
    const cur = ST.tabs.find(t => t.id === ST.activeTabId);
    let host = "";
    try { if (cur?.url && /^https?:/.test(cur.url)) host = new URL(cur.url).hostname.toLowerCase(); } catch (e) {}
    const ov = (host && ST.sitePrivacy && ST.sitePrivacy[host]) || {};
    const paused = host && (ST.adBlockPausedSites || []).includes(host);
    const preset = ST.settings.trackingPreset || "standard";

    $("shSiteHost").textContent = host ? (paused ? `${host} · Protection paused` : `${host}${ST.sitePrivacy?.[host] ? " · Custom override" : ""}`) : "Global defaults";
    $("shTabCount").textContent = String(cur?.blockedCount || 0);
    $("shTotalCount").textContent = String(ST.totalBlocked || 0);

    $("shieldPresetSeg").querySelectorAll("button").forEach(b => {
      b.classList.toggle("active", b.dataset.p === preset);
      b.onclick = async () => {
        await window.argon.setTrackingPreset(b.dataset.p);
        openShieldModal();
      };
    });

    const effTrackers = !paused && (typeof ov.trackers === "boolean" ? ov.trackers : (ST.settings.adBlock !== false));
    const effCookies = !paused && (typeof ov.thirdPartyCookies === "boolean" ? ov.thirdPartyCookies : (ST.settings.blockThirdPartyCookies !== false));
    const effFp = !paused && (typeof ov.fingerprinting === "boolean" ? ov.fingerprinting : Boolean(ST.settings.fingerprintingProtection));
    const effHttps = typeof ov.httpsUpgrade === "boolean" ? ov.httpsUpgrade : (ST.settings.httpsFirst !== false);

    const rows = [
      { title: "Block Trackers & Ads", desc: host ? `Per-site toggle for ${host}` : "200+ tracker networks & subdomain trackers", checked: effTrackers, on: v => host ? window.argon.setSitePrivacy(host, { trackers: v }) : window.argon.saveSettingsBatch({ trackingPreset: "custom", adBlock: v }) },
      { title: "Block 3rd-Party Cookies", desc: "Strips cross-site Cookie / Set-Cookie headers", checked: effCookies, on: v => host ? window.argon.setSitePrivacy(host, { thirdPartyCookies: v }) : window.argon.saveSettingsBatch({ trackingPreset: "custom", blockThirdPartyCookies: v }) },
      { title: "Fingerprinting Hardening", desc: "Blocks known fingerprinting hosts & strips high-entropy client hints", checked: effFp, on: v => host ? window.argon.setSitePrivacy(host, { fingerprinting: v }) : window.argon.saveSettingsBatch({ trackingPreset: "custom", fingerprintingProtection: v }) },
      { title: "Upgrade HTTP to HTTPS", desc: "Redirects insecure main-frame requests to HTTPS", checked: effHttps, on: v => host ? window.argon.setSitePrivacy(host, { httpsUpgrade: v }) : window.argon.saveSettingsBatch({ trackingPreset: "custom", httpsFirst: v }) }
    ];

    const box = $("shieldControls");
    box.replaceChildren(...rows.map(rw => {
      const r = mk("div", "srow");
      const t = mk("div"); t.append(mk("div", "stitle", rw.title), mk("div", "sdesc", rw.desc));
      const l = mk("label", "switch"), i = mk("input"); i.type = "checkbox"; i.checked = rw.checked;
      i.onchange = () => rw.on(i.checked);
      l.append(i, mk("span", "slider")); r.append(t, l); return r;
    }));

    if (host) {
      const r = mk("div", "srow");
      const t = mk("div"); t.append(mk("div", "stitle", "Site Override Controls"), mk("div", "sdesc", paused ? "Temporarily disabled on this site" : "Reset removes custom site rules"));
      const acts = mk("div", "p3-actions");
      const pBtn = mk("button", "chip-btn" + (paused ? "" : " active"), paused ? "Resume protection" : "Allow this site");
      pBtn.onclick = () => { window.argon.toggleSiteAdBlock(host); closeModals(); };
      acts.append(pBtn);
      if (ST.sitePrivacy?.[host]) {
        const rst = mk("button", "chip-btn", "Reset");
        rst.onclick = async () => { await window.argon.setSitePrivacy(host, null); closeModals(); };
        acts.append(rst);
      }
      r.append(t, acts); box.append(r);
    }

    // Blocked Resource Reasons
    const logs = (cur && ST.blockedLogsByTab && ST.blockedLogsByTab[cur.id]) || [];
    $("shBlockedWrap").hidden = logs.length === 0;
    if (logs.length) {
      $("shBlockedList").replaceChildren(...logs.slice(0, 18).map(entry => {
        const row = mk("div", "p3-log-row");
        const dom = mk("span", "p3-log-domain", entry.domain);
        dom.title = `Rule: ${entry.rule}`;
        const badge = mk("span", "p3-badge", entry.category);
        row.append(dom, badge);
        return row;
      }));
    }
  });
}

async function openHistoryPicker(e) {
  e.preventDefault();
  const entries = await window.argon.getNavHistory();
  if (!entries.length) return;
  showCtxMenu(e.clientX, e.clientY, entries.slice().reverse().map(en => ({
    label: (en.active ? "\u2022 " : "") + (en.title || en.url).slice(0, 40),
    run: () => window.argon.nav("goto", en.index)
  })));
}
$("back").oncontextmenu = openHistoryPicker;
$("tBack").oncontextmenu = openHistoryPicker;

/* New Tab Live Suggestions & Unified '>' Commands (Issue 6) */
function paintNtSuggest() {
  const box = $("ntSuggest");
  if (!ntSuggestItems.length) { box.hidden = true; return; }
  box.hidden = false;
  box.replaceChildren(...ntSuggestItems.map((it, i) => {
    const r = mk("button", "nt-srow" + (i === ntSel ? " sel" : ""));
    const left = mk("div", "prow-left");
    if (it.cat) left.append(mk("span", "pcat", it.cat));
    left.append(mk("span", "ptitle", it.label));
    r.append(left, mk("span", "sub", it.sub || ""));
    r.type = "button";
    r.onmousedown = e => e.preventDefault();
    r.onclick = () => executeNtSuggestion(it);
    return r;
  }));
}
function executeNtSuggestion(it) {
  ++ntRequest; clearTimeout(ntSuggestTimer); ntSuggestItems = []; ntSel = -1;
  $("ntSuggest").hidden = true;
  if (it.kind === "cmd") { runBarCommand(it.id); return; }
  const url = it.url || resolveUrl(it.query || it.label);
  if (url && ST.activeTabId) window.argon.navigateTab(ST.activeTabId, url);
}
$("ntInput").oninput = () => {
  const q = $("ntInput").value.trim(); const request = ++ntRequest; const tabId = ST?.activeTabId; ntSel = -1; clearTimeout(ntSuggestTimer); ntSuggestItems = []; $("ntSuggest").hidden = true;
  if (!q) { ntSuggestItems = []; $("ntSuggest").hidden = true; return; }
  if (q.startsWith(">")) {
    ntSuggestItems = searchCommands(q).slice(0, 14).map(({ cmd }) => ({
      kind: "cmd",
      id: cmd.id,
      cat: cmd.category,
      label: cmd.title,
      sub: cmd.shortcut || cmd.desc
    }));
    paintNtSuggest();
    return;
  }
  ntSuggestTimer = setTimeout(async () => {
    try {
      const results = await window.argon.suggest(q);
      if (request !== ntRequest || ST?.activeTabId !== tabId || $("ntInput").value.trim() !== q || $("newtabView").hidden) return;
      ntSuggestItems = results; paintNtSuggest();
    } catch (err) { /* keep manual search available */ }
  }, 130);
};
$("ntInput").onkeydown = e => {
  if (e.key === "ArrowDown" && ntSuggestItems.length) { e.preventDefault(); ntSel = (ntSel + 1) % ntSuggestItems.length; paintNtSuggest(); }
  else if (e.key === "ArrowUp" && ntSuggestItems.length) { e.preventDefault(); ntSel = ntSel <= 0 ? ntSuggestItems.length - 1 : ntSel - 1; paintNtSuggest(); }
  else if (e.key === "Escape") { ++ntRequest; clearTimeout(ntSuggestTimer); ntSuggestItems = []; ntSel = -1; $("ntSuggest").hidden = true; }
  else if (e.key === "Enter") {
    e.preventDefault(); ++ntRequest; clearTimeout(ntSuggestTimer);
    if (ntSel >= 0 && ntSuggestItems[ntSel]) executeNtSuggestion(ntSuggestItems[ntSel]);
    else {
      const q = $("ntInput").value.trim();
      if (q.startsWith(">") && ntSuggestItems[0]) { executeNtSuggestion(ntSuggestItems[0]); return; }
      const url = resolveUrl(q);
      if (url && ST.activeTabId) { ntSuggestItems = []; $("ntSuggest").hidden = true; window.argon.navigateTab(ST.activeTabId, url); }
    }
  }
};

/* Resizable Sidebar (Bug 7 — rAF throttled + detach WebContentsViews during drag) */
(() => {
  let dragging = false;
  let resizeRaf = 0;
  let pendingX = 0;
  let lastWidth = 0;

  // The bounds come from the main process, so the clamp lives in one place.
  const computeWidth = (clientX) => {
    const isRight = ST?.settings?.sidebarSide === "right";
    const { min, max } = ST?.sidebarBounds || { min: 0, max: Number.MAX_SAFE_INTEGER };
    return Math.max(min, Math.min(max, Math.round(isRight ? (window.innerWidth - clientX) : clientX)));
  };

  const applyFrame = () => {
    resizeRaf = 0;
    if (!dragging) return;
    lastWidth = computeWidth(pendingX);
    document.documentElement.style.setProperty("--sb-w", lastWidth + "px");
    window.argon.setSidebarWidth(lastWidth);
  };

  const finishResize = () => {
    if (!dragging) return;
    if (resizeRaf) { cancelAnimationFrame(resizeRaf); resizeRaf = 0; }
    dragging = false;
    delete document.body.dataset.resizing;
    document.body.style.cursor = "";
    if (lastWidth) window.argon.saveSetting("sidebarWidth", lastWidth);
    window.argon.setOverlayOpen(false);
  };

  $("resizer").onmousedown = (e) => {
    if (e.button !== 0 || ST?.sidebarMode !== "expanded" || document.body.dataset.hoverReveal === "true") return;
    e.preventDefault();
    dragging = true;
    pendingX = e.clientX;
    lastWidth = Number(ST?.sidebarWidth) || 0;
    document.body.dataset.resizing = "true";
    document.body.style.cursor = "col-resize";
    window.argon.setOverlayOpen(true);
  };
  window.addEventListener("mousemove", e => {
    if (!dragging) return;
    pendingX = e.clientX;
    if (!resizeRaf) resizeRaf = requestAnimationFrame(applyFrame);
  });
  window.addEventListener("mouseup", finishResize);
  window.addEventListener("blur", finishResize);
})();

/* PDF Viewer Controls */
$("pdfOpenBtn").onclick = () => window.argon.openPdfTools();
$("pdfModeSeg").onclick = e => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.m === "sanai" && !readingPages) return convertPdf(false,true);
  $("pdfModeSeg").querySelectorAll("button").forEach(x => x.classList.toggle("active", x === b));
  pdfMode = b.dataset.m; renderPdfViewer();
};
$("sanaiPaperSeg").onclick = e => {
  const b = e.target.closest("button"); if (!b) return;
  $("sanaiPaperSeg").querySelectorAll("button").forEach(x => x.classList.toggle("active", x === b));
  pdfPaper = b.dataset.p; renderPdfViewer();
};
$("pdfZoomIn").onclick = () => { pdfZoom = Math.min(200, pdfZoom + 15); renderPdfViewer(); };
$("pdfZoomOut").onclick = () => { pdfZoom = Math.max(50, pdfZoom - 15); renderPdfViewer(); };
$("pdfRotate").onclick = () => { pdfRot = (pdfRot + 90) % 360; renderPdfViewer(); };
$("pdfDark").onclick = () => { pdfInverted = !pdfInverted; renderPdfViewer(); };
$("pdfPrintBtn").onclick = () => window.print();
let convertingPdf = false;
function pdfPassword() {
  const box = $("pdfUnlock");
  box.returnValue = "";
  box.showModal();
  return new Promise(resolve => box.addEventListener("close", () => {
    const value = $("pdfPassword").value;
    $("pdfPassword").value = "";
    resolve(box.returnValue === "unlock" ? value : null);
  }, {once:true}));
}
async function convertPdf(word, preview = false) {
  if (convertingPdf) return;
  if (!ST.pdfTab) return showToast("Choose a PDF first.");
  const options = {word};
  const messages = {
    SIZE:"Try a smaller PDF (up to 100 MB and 500 pages).",
    INVALID:"Could not read this PDF. Try a different file.",
    LOCAL:"Save the PDF on your computer, then choose Open PDF.",
    EMPTY:"No readable text was found.",
    WRITE:"Use a file name ending in .docx.",
    BUSY:"A conversion is already running."
  };
  const progress = $("pdfProgress");
  convertingPdf = true;
  progress.removeAttribute("value");
  progress.hidden = $("pdfCancel").hidden = false;
  try {
    while (true) {
      const result = await window.argon.convertPdf(options);
      if (result.error === "PASSWORD") {
        if (options.password) showToast("Incorrect password. Please try again.");
        options.password = await pdfPassword();
        if (options.password === null) return;
        continue;
      }
      if (result.error === "SCAN" && !options.ocr) {
        if (!confirm("A page has no selectable text. Recognise English, Hindi and Gujarati locally? This takes longer and uses more memory.")) return;
        options.ocr = true;
        continue;
      }
      if (result.error === "CANCEL") return;
      if (result.error) return showToast(messages[result.error] || messages.INVALID);
      if (word) return showToast("Word document saved.");
      if (preview) {
        readingPages = result.pages;
        pdfMode = "sanai";
        $("pdfModeSeg").querySelectorAll("button").forEach(b => b.classList.toggle("active", b.dataset.m === pdfMode));
        renderPdfViewer();
        return;
      }
      const html = result.pages.map(text => {
        const node = document.createElement("p");
        node.textContent = text;
        return node.outerHTML;
      }).join("");
      await window.argon.exportSanAiPdf(html, ST.pdfTab.title);
      return;
    }
  } catch { showToast("Conversion failed. Check the file and destination folder."); }
  finally {
    convertingPdf = false;
    progress.hidden = $("pdfCancel").hidden = true;
  }
}
window.argon.onPdfProgress((page,total) => {
  $("pdfProgress").max = total;
  $("pdfProgress").value = page;
});
$("pdfCancel").onclick = () => window.argon.cancelPdf();
$("pdfWord").onclick = () => convertPdf(true);
$("pdfExportBtn").onclick = () => convertPdf(false);

/* Categorized Shortcuts Data for Redesigned Shortcuts Page */
const SHORTCUT_CATEGORIES = [
  {
    name: "Navigation",
    items: [
      ["New Tab", ["Ctrl", "N"]],
      ["New Tab (Alt)", ["Ctrl", "T"]],
      ["Address / Command", ["Ctrl", "K"]],
      ["Focus Address", ["Ctrl", "L"]],
      ["Reload / Hard", ["Ctrl", "R"]],
      ["Back / Forward", ["Alt", "← / →"]],
      ["Find on Page", ["Ctrl", "F"]],
      ["Fullscreen", ["F11"]]
    ]
  },
  {
    name: "Tabs & Spaces",
    items: [
      ["Close Tab", ["Ctrl", "W"]],
      ["Reopen Closed", ["Ctrl", "Shift", "T"]],
      ["Private Tab", ["Ctrl", "Shift", "N"]],
      ["New Profile Window", ["Ctrl", "Shift", "M"]],
      ["Next / Prev Tab", ["Ctrl", "Tab"]],
      ["Jump to Tab 1–9", ["Ctrl", "1..9"]],
      ["Jump to Space 1–9", ["Alt", "1..9"]],
      ["Switch Spaces", ["Swipe Sidebar"]]
    ]
  },
  {
    name: "Page Tools & PDF",
    items: [
      ["Open PDF Viewer", ["Ctrl", "O"]],
      ["Peek (Glance)", ["Shift", "Click"]],
      ["Split View", ["Alt", "S"]],
      ["Reading Mode", ["Alt", "R"]],
      ["Hide Anything", ["Ctrl", "Shift", "H"]],
      ["Capture Page", ["Ctrl", "Shift", "C"]],
      ["Picture-in-Picture", ["Ctrl", "Shift", "P"]],
      ["Per-Site Zoom", ["Ctrl", "+ / - / 0"]]
    ]
  },
  {
    name: "Layout and shortcuts",
    items: [
      ["Fold Sidebar", ["Ctrl", "B"]],
      ["Side / Top Tabs", ["Ctrl", "Shift", "S"]],
      ["Bookmark Page", ["Ctrl", "D"]],
      ["History / Downloads", ["Ctrl", "H / J"]],
      ["Print Page", ["Ctrl", "P"]],
      ["View Source", ["Ctrl", "U"]],
      ["Web Inspector", ["F12"]],
      ["Argon Settings", ["Ctrl", ","]]
    ]
  }
];

/* Full Settings Page */
const OLD_SETTING_NAMES = {
  "fontFamily": "Interface font",
  "uiDensity": "UI density",
  "cornerRadius": "Page frame corner radius",
  "iconStyle": "Icon style (Material Symbols)",
  "iconWeight": "Icon weight",
  "iconFill": "Filled icons",
  "cardPadding": "Page frame padding",
  "customScrollbar": "Minimal scrollbar",
  "pressGive": "Tactile spring press",
  "reduceMotion": "Reduce motion",
  "sidebarAutoHide": "Hover auto-reveal on Compact Rail",
  "tabNumbers": "Tab index badges",
  "ramLive": "Current browser RAM usage",
  "lowRamMode": "Aggressive Low-RAM Mode",
  "backForwardCache": "Back/forward cache (restart to apply)",
  "allowUnencryptedSync": "Write a readable, unencrypted copy to the sync folder",
  "memoryBudgetMB": "Pause background tabs once Argon passes this (0 = off)",
  "shareUsageStats": "Sends only install id, app version, OS and language",
  "killPageAnimations": "Kill webpage animations",
  "lazyLoadMedia": "Lazy-load webpage images & iframes",
  "keepAwakeInput": "Never Sleep / Keep Awake websites",
  "autoCloseMinutes": "Inactivity duration before closing",
  "closeInactiveBtn": "Manual inactive tab cleanup",
  "freeRamBtn": "Free RAM now",
  "newProfileBtn": "Create a new Browser Profile",
  "askProfileStartup": "Ask which profile to use at startup",
  "glanceTrigger": "Peek at a link (Glance)",
  "newSpaceBtn": "Create a new Workspace Tag",
  "addPinFolderBtn": "Pin folders & Live folders",
  "tipSpaces": "Tag controls",
  "customProviders": "Manage search providers and shortcuts",
  "darkenLightPages": "Darken pages that stay light",
  "toolPdf": "Built-in PDF Viewer & SAN AI Font",
  "toolReader": "Reading Mode & Site Markdown",
  "toolDevTools": "Web Inspector (DevTools)",
  "openCws": "Browse Chrome Web Store",
  "cwsInstallInput": "Install by Chrome Web Store URL or ID",
  "installCrx": "Install local .crx or .zip extension",
  "loadExt": "Load unpacked extension (Developer Mode)",
  "ghIssue": "Report a Bug or Request a Feature",
  "reOnboard": "First-run onboarding",
  "ghRepo": "GitHub Repository",
  "": `Argon Browser v${APP_VERSION}`
};
const SETTINGS_SECTIONS = {
  "Appearance": [
    ["fontFamily", "Interface font", "Choose the typeface for menus and controls.", "seg", [["system", "System"], ["serif", "Serif"], ["mono", "Mono"]]],
    ["uiDensity", "Control spacing", "Choose how much space sits between tabs and buttons.", "seg", [["compact", "Compact"], ["default", "Default"], ["comfortable", "Comfy"]]],
    ["cornerRadius", "Page corners", "Adjust how rounded the page corners look.", "seg", [[0, "0px"], [6, "6px"], [10, "10px"], [14, "14px"], [20, "20px"]]],
    ["iconStyle", "Icon style", "Choose rounded, outlined or sharp icons.", "seg", [["rounded", "Rounded"], ["outlined", "Outlined"], ["sharp", "Sharp"]]],
    ["iconWeight", "Icon thickness", "Choose how thick icon lines look.", "seg", [[200, "200"], [300, "300"], [400, "400"], [500, "500"], [600, "600"]]],
    ["iconFill", "Solid icons", "Fill in icons instead of showing outlines.", "toggle"],
    ["cardPadding", "Page margin", "Set the space around each page.", "seg", [[0, "0px"], [4, "4px"], [8, "8px"], [12, "12px"], [16, "16px"]]],
    ["customScrollbar", "Thin scrollbars", "Use slimmer scrollbars on pages and in menus.", "toggle"],
    ["pressGive", "Button feedback", "Buttons shrink slightly when pressed.", "toggle"],
    ["reduceMotion", "Reduce motion", "Limit movement when menus open and buttons change.", "toggle"]
  ],
  "Layout": [
    ["layout", "Sidebar layout", "Switch between Compact Rail, Full Vertical Sidebar, or optional Top Tabs", "seg", [["icons", "Compact Rail"], ["sidebar", "Full Sidebar"], ["top", "Top Tabs"]]],
    ["customizeDock", "Customize Dock & Sidebar Style", "Toggle visible Extensions Dock items and preview materials live", "btn", "Customize", () => openCustomizeDockModal()],
    ["sidebarSide", "Sidebar position", "Dock the vertical sidebar on the left or right edge", "seg", [["left", "Left"], ["right", "Right"]]],
    ["sidebarAutoHide", "Expand on hover", "Move over the narrow sidebar to see tab names.", "toggle"],
    ["roundedCard", "Rounded page frame", "Float web content inside a rounded surface card", "toggle"],
    ["tabDisplay", "Tab label style", "Icon + title, icon only, or monogram letter", "seg", [["both", "Icon + title"], ["favicon", "Icons"], ["letter", "Letters"]]],
    ["bookmarksMode", "Bookmarks bar", "Show bookmarks in Top Bar, inside Sidebar, or Hidden", "seg", [["off", "Hidden"], ["bar", "Top Bar"], ["sidebar", "Sidebar"]]],
    ["readProgress", "Reading progress fill", "Subtly fills the active tab as you scroll down a page", "toggle"],
    ["tabNumbers", "Show tab numbers", "Show each tab’s position beside its name.", "toggle"],
    ["mediaBar", "Media player card", "Show swipeable player card when audio or video plays", "toggle"]
  ],
  "Memory": [
    ["ramLive", "Memory use", "See how much memory Argon is using.", "ramStat"],
    ["lowRamMode", "Save memory", "Pause idle tabs sooner to free memory.", "toggle"],
    ["backForwardCache", "Instant back", "Keep the last page in memory so Back is instant.", "toggle"],
    ["killPageAnimations", "Stop page animations", "Reduce movement on websites.", "toggle"],
    ["lazyLoadMedia", "Load images when needed", "Delay loading images and embedded pages until they come into view.", "toggle"],
    ["sleepMinutes", "Sleep idle tabs", "Unload unused background tabs to free memory", "seg", [[2, "2 min"], [5, "5 min"], [15, "15 min"], [30, "30 min"], [0, "Never"]]],
    ["memoryBudgetMB", "Memory budget", "Pause background tabs once Argon uses more than this.", "seg", [[0, "Off"], [1000, "1 GB"], [1500, "1.5 GB"], [2500, "2.5 GB"]]],
    ["dimSleep", "Dim sleeping tabs", "Visually soften unloaded tabs in the tab list", "toggle"],
    ["keepAwakeInput", "Always keep sites active", "Keep selected websites running in the background.", "keepAwakeInput"],
    ["autoCloseEnabled", "Automatic tab closing", "Close eligible inactive tabs (protects Pinned, Never Sleep, Audio, PiP & Downloads)", "toggle"],
    ["autoCloseMinutes", "Close tabs after", "Choose how long unused tabs stay open.", "seg", [[30, "30m"], [60, "1h"], [180, "3h"], [360, "6h"], [720, "12h"], [1440, "24h"]]],
    ["autoCloseCustom", "Custom inactivity duration (minutes)", "Enter any custom minute threshold (e.g. 45 or 90)", "autoCloseCustom"],
    ["closeInactiveBtn", "Close unused tabs", "Review unused tabs before closing them.", "closeInactiveBtn"],
    ["freeRamBtn", "Free memory", "Pause unused tabs without closing them.", "btn", "Free memory", () => window.argon.freeRamNow()]
  ],
  "Profiles": [
    ["newProfileBtn", "Create profile", "Keep separate bookmarks and settings for work or personal use.", "btn", "New Profile", () => openProfileDialog(null)],
    ["askProfileStartup", "Choose profile on startup", "Ask which profile to open when Argon starts.", "askProfileToggle"]
  ],
  "Tabs & Spaces": [
    ["glanceTrigger", "Preview links", "Choose how to preview links without leaving your page.", "seg", [["shift", "Shift+Click"], ["alt", "Alt+Click"], ["off", "Off"]]],
    ["newSpaceBtn", "Create workspace tag", "Group related tabs under a name and colour.", "btn", "New Tag", () => openSpaceDialog(null)],
    ["addPinFolderBtn", "Create pinned folder", "Group pinned links or follow a feed.", "btn", "New Folder", () => openFolderDialog("pinFolder")],
    ["addTabGroupBtn", "Tab groups", "Create a named, collapsible tab group in the current tag", "btn", "New Group", () => openFolderDialog("tabGroup")],
    ["tipSpaces", "Manage tags", "Drag tags to reorder them or right-click for more options.", "info"]
  ],
  "Browsing & Page Tools": [
    ["searchEngine", "Default search engine", "Used by New Tab and Ctrl+K / Ctrl+L Command Bar", "seg", [["duckduckgo", "DuckDuckGo"], ["google", "Google"], ["brave", "Brave"], ["bing", "Bing"], ["kagi", "Kagi"]]],
    ["customProviders", "Search shortcuts", "Add or change shortcuts for searching specific sites.", "btn", "Manage", () => openDrawer("searchConfig")],
    ["searchSuggestions", "Live search suggestions", "Show autocomplete suggestions while typing", "toggle"],
    ["customCssTool", "Custom CSS per website", "Write, live-preview, and persist custom CSS scoped to domains", "btn", "Open Editor", () => openCustomCssModal()],
    ["darkenLightPages", "Darken bright pages", "Use darker colours on sites without a dark theme.", "toggle"],
    ["translateLang", "Translate target language", "Target language for page translation", "seg", [["en", "English"], ["hi", "Hindi"], ["es", "Spanish"], ["fr", "French"], ["de", "German"]]],
    ["toolPdf", "PDF viewer", "Open a PDF to read it or change the font.", "btn", "Open PDF", () => window.argon.openPdfTools()],
    ["toolReader", "Reading mode", "Read the main article without distractions.", "btn", "Open Reader", () => window.argon.toggleReader()],
    ["toolHide", "Hide anything on page", "Click any page element to hide permanently (Ctrl+Shift+H)", "btn", "Pick Element", () => window.argon.startHideElement()],
    ["toolUndoHide", "Undo hidden element", "Restore the last hidden element on your active page", "btn", "Undo Hide", () => window.argon.undoHideElement()],
    ["toolCapture", "Capture page screenshot", "Save a PNG snapshot to Pictures/Argon Captures (Ctrl+Shift+C)", "btn", "Capture", () => window.argon.capturePage()],
    ["toolDevTools", "Inspect page", "Open developer tools for the current page.", "btn", "Inspect", () => window.argon.openDevTools()]
  ],
  "Privacy & Security": [
    ["shareUsageStats", "Share anonymous usage", "Sends install count, app version, OS and language. Never pages or history.", "toggle"],
    ["thirdPartyCookieMode", "Third-party cookies", "Allow a cookie on sign-in pages only. Trackers stay blocked.", "seg", [["signin", "Sign-in"], ["block-all", "Block all"], ["allow-all", "Allow all"]]]
  ],
  "Sync & Devices": [
    ["allowUnencryptedSync", "Unencrypted folder sync", "Write a readable copy to the sync folder. Encrypted sync is safer.", "toggle"]
  ],
  "Developer Tools": [],
  "Extensions": [
    ["openCws", "Find extensions", "Browse the Chrome Web Store and review permissions before installing.", "btn", "Open Store", () => window.argon.openChromeWebStore()],
    ["cwsInstallInput", "Install from the store", "Paste an extension link or ID to review its permissions.", "cwsInstaller"],
    ["installCrx", "Install extension file", "Choose a .crx or .zip file from your computer.", "btn", "Install .crx", () => startCrxInstallWithPrompt()],
    ["loadExt", "Load extension folder", "Choose a folder containing an unpacked extension.", "btn", "Load Unpacked", () => window.argon.loadExtension()],
    ["autoUpdateExtensions", "Auto-update extensions", "Check built-in extensions at startup and daily.", "toggle"],
    ["checkExtUpdates", "Check extension updates", "Compare installed Chrome Web Store versions against upstream releases", "btn", "Check Updates", () => window.argon.checkExtensionUpdates()]
  ],
  "Shortcuts": [],
  "About": [
    ["developerTools", "Developer Tools", "Show page inspection and controls for connecting local tools.", "toggle"],
    ["ghRepo", "Source code", "View the project on GitHub.", "btn", "Open GitHub", () => window.argon.createTab("https://github.com/Jaimintrv21/ARGON_browser", { active: true })],
    ["ghRel", "Releases & Updates", "Check for the latest Argon installer on GitHub", "btn", "View Releases", () => window.argon.createTab("https://github.com/Jaimintrv21/ARGON_browser/releases", { active: true })],
    ["ghIssue", "Report a problem", "Report a bug or suggest a feature on GitHub.", "btn", "Open Issues", () => window.argon.createTab("https://github.com/Jaimintrv21/ARGON_browser/issues", { active: true })],
    ["reOnboard", "Run setup again", "Review the choices you made when starting Argon.", "btn", "Run Onboarding", () => openOnboarding()],
    ["", `Argon Browser v${APP_VERSION}`, "Built with Electron and shared under the MIT licence.", "info"]
  ]
};

/* ==========================================================================
   PHASE 3 UI HELPERS: Auth Gate, Dialogs & Unified Settings Sub-Views
   ========================================================================== */
function openP3Dialog(title, buildFn) {
  $("p3DialogTitle").textContent = title;
  const body = $("p3DialogBody");
  body.replaceChildren();
  buildFn(body);
  openModal("p3DialogBack");
}

function handleAuthGateResult(res, retryFn) {
  if (res && res.authRequired) {
    authRetryFn = typeof retryFn === "function" ? retryFn : null;
    $("authModalReason").textContent = `Verify your identity to perform protected action (${res.opKey || "security"}).`;
    $("authModalError").hidden = true;
    $("authPassInput").value = "";
    openModal("authModalBack", () => {
      if (ST?.authStatus?.hasPassphrase) $("authPassInput").focus();
    });
    return true;
  }
  return false;
}

function makeToggleRow(title, desc, checked, onChange) {
  const r = mk("div", "srow");
  const t = mk("div"); t.append(mk("div", "stitle", title), mk("div", "sdesc", desc));
  const l = mk("label", "switch"), i = mk("input"); i.type = "checkbox"; i.checked = Boolean(checked);
  i.onchange = () => onChange(i.checked);
  l.append(i, mk("span", "slider"));
  r.append(t, l);
  return r;
}

function makeBtnRow(title, desc, btnLabel, onClick, primary = true) {
  const r = mk("div", "srow");
  const t = mk("div"); t.append(mk("div", "stitle", title), mk("div", "sdesc", desc));
  const b = mk("button", "chip-btn" + (primary ? " active" : ""), btnLabel);
  b.onclick = onClick;
  r.append(t, b);
  return r;
}

function buildMaterialPreviewCards(activeGlass, onPick) {
  const grid = dsEl("div", "ds-preview-grid");
  for (const [val, title, sub] of [
    ["liquid", "Liquid Glass", "Refraction, specular rim, adaptive tint & diffuse shadow"],
    ["translucent", "Clean Translucent", "100% transparency, 10px blur and readability protection"],
    ["solid", "Solid Color", "Zero blur — pastel presets, picker & HEX"]
  ]) {
    const card = dsEl("button", "ds-preview-card" + (activeGlass === val ? " is-selected" : ""));
    card.type = "button";
    card.setAttribute("aria-pressed", String(activeGlass === val));
    const stage = dsEl("div", "ds-preview-stage");
    const sb = dsEl("div", `ds-preview-sb mat-${val}`);
    sb.append(dsEl("div", "ds-preview-bar on"), dsEl("div", "ds-preview-bar"), dsEl("div", "ds-preview-bar sm"));
    const pg = dsEl("div", "ds-preview-page");
    pg.append(dsEl("div", "ds-preview-bar"), dsEl("div", "ds-preview-bar sm"));
    stage.append(sb, pg);
    card.append(stage, dsEl("div", "ds-preview-title", title), dsEl("div", "ds-preview-sub", sub));
    card.onclick = () => onPick(val);
    grid.append(card);
  }
  return grid;
}

function buildPresetSwatches(activeHex, onPick) {
  const wrap = dsEl("div", "ds-swatch-grid");
  const cur = (dsParseHex(activeHex)?.hex6 || "").toUpperCase();
  for (const item of [...DS_PASTEL_PRESETS, ...DS_NEUTRAL_PRESETS]) {
    const sw = dsEl("button", "ds-swatch" + (cur === item.hex.toUpperCase() ? " is-selected" : ""));
    sw.type = "button";
    sw.style.setProperty("--swatch-color", item.hex);
    sw.title = `${item.name} (${item.hex})`;
    sw.setAttribute("aria-label", `${item.name} ${item.hex}`);
    sw.onclick = () => onPick(item.hex);
    wrap.append(sw);
  }
  return wrap;
}

function renderSolidColorControls(container, onUpdated) {
  const S = ST.settings;
  const resolved = resolveThemeClient(S.theme);
  const same = Boolean(S.solidColorSameInBoth);
  const activeHex = getEffectiveSolidColor(S, resolved);

  const g = dsEl("div", "sgroup");
  g.append(makeToggleRow("Same solid color in Light & Dark", "Off by default so each theme stores its own color", same, (v) => {
    window.argon.saveSetting("solidColorSameInBoth", v);
    if (onUpdated) onUpdated();
  }));
  const swRow = dsEl("div", "srow srow-stack");
  swRow.append(dsEl("div", "stitle", same ? "Solid Color Presets" : `Solid Color (${resolved === "light" ? "Light" : "Dark"} Theme)`));
  const applySolid = (hex, commit = true) => {
    const patch = same
      ? { glass: "solid", solidColorLight: hex, solidColorDark: hex, solidColor: hex }
      : (resolved === "light" ? { glass: "solid", solidColorLight: hex } : { glass: "solid", solidColorDark: hex });
    Object.assign(ST.settings, patch);
    applyMaterialVarsLive(ST.settings, resolved);
    if (commit) window.argon.saveSettingsBatch(patch);
  };
  swRow.append(buildPresetSwatches(activeHex, (hx) => { applySolid(hx, true); if (onUpdated) onUpdated(); }));
  swRow.append(dsColorPicker({
    value: activeHex,
    onChange: (hx, commit) => applySolid(hx, commit)
  }));
  g.append(swRow);
  container.append(g);
}

function renderLiquidGlassControls(container) {
  const g = dsEl("div", "sgroup");
  const infoRow = dsEl("div", "srow");
  infoRow.append(dsEl("div", "sdesc", "Liquid Glass uses your wallpaper with a light tint for smoother scrolling."));
  g.append(infoRow);
  container.append(g);
}

function renderAppearanceControls(sec) {
  const S = ST.settings;
  const resolved = resolveThemeClient(S.theme);

  sec.append(dsEl("p", "shead-desc", "Configure theme, accent, sidebar layout, materials, and New Tab wallpaper. Every change applies live and persists."));

  // 1. Theme, Accent & Sidebar Layout
  sec.append(dsSectionHeader("Theme & Layout"));
  const tg = dsEl("div", "sgroup");

  const themeRow = dsEl("div", "srow");
  const tl = dsEl("div"); tl.append(dsEl("div", "stitle", "Theme"), dsEl("div", "sdesc", "Follow system, or force Light or Dark with zero startup flash"));
  themeRow.append(tl, dsSegmented([["light", "Light"], ["dark", "Dark"], ["system", "System"]], S.theme || "system", (v) => window.argon.saveSetting("theme", v), "Theme mode"));
  tg.append(themeRow);

  const accRow = dsEl("div", "srow srow-stack");
  const al = dsEl("div"); al.append(dsEl("div", "stitle", "Accent Color"), dsEl("div", "sdesc", "Default neutral system blue-gray, alternate neutral tones, or a custom color"));
  accRow.append(al, dsSegmented([
    ["blue-gray", "Blue-Gray"],
    ["graphite", "Graphite"],
    ["slate", "Slate"],
    ["silver", "Silver"],
    ["warm", "Warm"],
    ["custom", "Custom"]
  ], S.accentShade || "blue-gray", (v) => window.argon.saveSetting("accentShade", v), "Accent preset"));
  if (S.accentShade === "custom") {
    accRow.append(dsColorPicker({
      value: S.customAccent || "#475E75",
      onChange: (hx, commit) => {
        ST.settings.customAccent = hx;
        applyCustomAccentLive(ST.settings, resolved);
        if (commit) window.argon.saveSetting("customAccent", hx);
      }
    }));
  }
  tg.append(accRow);

  const layRow = dsEl("div", "srow");
  const ll = dsEl("div"); ll.append(dsEl("div", "stitle", "Sidebar Layout"), dsEl("div", "sdesc", "Compact Rail (64px) and Full Vertical Sidebar share state; Top Tabs optional"));
  layRow.append(ll, dsSegmented([["icons", "Compact Rail"], ["sidebar", "Full Sidebar"], ["top", "Top Tabs"]], S.layout || "sidebar", (v) => window.argon.saveSetting("layout", v), "Sidebar layout"));
  tg.append(layRow);
  sec.append(tg);

  // 2. Sidebar Style (3 live mini preview cards + contextual material controls only!)
  sec.append(dsSectionHeader("Sidebar Style", "Choose a material to preview live and show only that material's controls."));
  const activeGlass = ["liquid", "translucent", "solid"].includes(S.glass) ? S.glass : "liquid";
  sec.append(buildMaterialPreviewCards(activeGlass, (mat) => window.argon.saveSetting("glass", mat)));

  if (activeGlass === "liquid") renderLiquidGlassControls(sec);
  else if (activeGlass === "solid") renderSolidColorControls(sec, () => renderSettingsPage());

  const rstRow = dsEl("div", "p3-actions");
  rstRow.style.marginTop = "var(--space-2)";
  rstRow.append(dsButton("Reset Sidebar Style to Default", "secondary", () => {
    window.argon.saveSettingsBatch({
      glass: "liquid",
      ambientBackdrop: "pc-wallpaper",
      lgBlur: 0,
      lgBlurPx: 0,
      lgLensStrength: 100,
      translucentTransparency: 100,
      translucentFrost: 25,
      translucentFrostPx: 10,
      translucentReadability: true,
      solidColorSameInBoth: false,
      solidColorLight: "#E7EAEE",
      solidColorDark: "#14171B",
      solidColor: ""
    });
    showToast("Sidebar style reset to default");
  }));
  sec.append(rstRow);

  // 3. New Tab Background (Section 5.2)
  sec.append(dsSectionHeader("New Tab Background", "Set any color, curated pastel, neutral tone, or wallpaper image with automatic WCAG AA contrast."));
  const ntPreview = dsEl("div", "ds-nt-preview");
  const ntPrevBox = dsEl("div", "ds-nt-preview-box", "Search or enter address…");
  const ntPrevMeta = dsEl("span", "ds-nt-preview-meta", "");
  ntPreview.append(ntPrevBox, ntPrevMeta);

  const paintNtPreview = () => {
    if (ST.settings.newTabWall === "image" && ST.settings.newTabWallImage) {
      ntPreview.style.backgroundImage = `url("${ST.settings.newTabWallImage}")`;
      ntPreview.style.backgroundColor = "";
      ntPrevBox.style.background = "var(--surface-overlay)";
      ntPrevBox.style.color = "var(--text-primary)";
      ntPrevMeta.textContent = "Wallpaper image active";
      ntPrevMeta.style.color = "var(--text-primary)";
      return;
    }
    const bgHex = getEffectiveNtBgColor(ST.settings, resolved);
    const ink = dsPickReadableInk(bgHex);
    ntPreview.style.backgroundImage = "";
    ntPreview.style.backgroundColor = bgHex;
    ntPrevBox.style.background = ink.inputBg;
    ntPrevBox.style.color = ink.ink;
    ntPrevBox.style.borderColor = ink.border;
    ntPrevMeta.textContent = `${bgHex} · Contrast ${ink.ratio.toFixed(1)}:1 (${ink.ratio >= 4.5 ? "AA Pass" : "Low"})`;
    ntPrevMeta.style.color = ink.muted;
  };
  paintNtPreview();
  sec.append(ntPreview);

  const ntg = dsEl("div", "sgroup");
  ntg.style.marginTop = "var(--space-3)";
  ntg.append(makeToggleRow("Same background in both themes", "Off by default so Light and Dark store separate New Tab colors", Boolean(S.ntBgSameInBoth), (v) => window.argon.saveSetting("ntBgSameInBoth", v)));
  ntg.append(makeToggleRow("Pastel Mode", "Softens any chosen color (lowers saturation and raises/lowers lightness safely)", Boolean(S.ntPastelMode), (v) => {
    ST.settings.ntPastelMode = v;
    applyNewTabBackgroundLive(ST.settings, resolved);
    paintNtPreview();
    window.argon.saveSetting("ntPastelMode", v);
  }));

  const currentNtRaw = S.ntBgSameInBoth
    ? (S.ntBgColorLight || (resolved === "light" ? "#FFFFFF" : "#0C0E11"))
    : (resolved === "light" ? (S.ntBgColorLight || "#FFFFFF") : (S.ntBgColorDark || "#0C0E11"));

  const applyNtColor = (hex, commit = true) => {
    const patch = S.ntBgSameInBoth
      ? { newTabWall: "solid", ntBgColorLight: hex, ntBgColorDark: hex, newTabWallColor: hex }
      : (resolved === "light" ? { newTabWall: "solid", ntBgColorLight: hex } : { newTabWall: "solid", ntBgColorDark: hex });
    Object.assign(ST.settings, patch);
    applyNewTabBackgroundLive(ST.settings, resolved);
    paintNtPreview();
    if (commit) window.argon.saveSettingsBatch(patch);
  };

  const ntColorRow = dsEl("div", "srow srow-stack");
  ntColorRow.append(dsEl("div", "stitle", S.ntBgSameInBoth ? "Pastel & Neutral Presets" : `Color (${resolved === "light" ? "Light" : "Dark"} Theme)`));
  ntColorRow.append(buildPresetSwatches(currentNtRaw, (hx) => { applyNtColor(hx, true); renderSettingsPage(); }));
  ntColorRow.append(dsColorPicker({
    value: currentNtRaw,
    onChange: (hx, commit) => applyNtColor(hx, commit)
  }));
  ntg.append(ntColorRow);

  ntg.append(makeBtnRow("Wallpaper Image / GIF", "Use a PNG, JPG, WebP, or animated GIF behind the New Tab search box", "Choose Image / GIF", () => pickAndAnalyzeWallImage(), false));
  ntg.append(makeToggleRow("Auto-match theme from wallpaper image", "Automatically picks Light/Dark theme when loading a custom wallpaper image", Boolean(S.autoThemeFromWall), (v) => window.argon.saveSetting("autoThemeFromWall", v)));
  ntg.append(makeBtnRow("Reset New Tab Background", "Restore clean default Light/Dark New Tab background", "Reset to Default", () => {
    window.argon.saveSettingsBatch({
      newTabWall: "minimal",
      newTabWallImage: "",
      searchBarColor: "",
      ntBgSameInBoth: false,
      ntBgColorLight: "#FFFFFF",
      ntBgColorDark: "#0C0E11",
      ntPastelMode: false
    });
    showToast("New Tab background reset to default");
  }, false));
  sec.append(ntg);
}

function openDockQuickMenu(e) {
  e.preventDefault(); e.stopPropagation();
  const rect = e.currentTarget.getBoundingClientRect();
  showCtxMenu(rect.left, Math.max(12, rect.top - 290), [
    { label: "Bookmarks (Ctrl+D)", run: () => openDrawer("bookmarks") },
    { label: "History (Ctrl+H)", run: () => openDrawer("history") },
    { label: "Downloads (Ctrl+J)", run: () => openDrawer("downloads") },
    { label: "Command Bar (Ctrl+K)", run: openPalette },
    { label: "PDF tools and Word export", run: () => window.argon.openPdfTools() },
    { label: "Reading Mode (Alt+R)", run: () => window.argon.toggleReader() },
    { label: "Custom CSS for this Site…", run: () => openCustomCssModal() },
    { label: "Install Active Site as App", run: () => window.argon.installSiteAsApp(ST?.activeTabId) },
    ...(ST?.installedApps || []).map(a => ({ label: `App: ${a.name}`, run: () => window.argon.launchWebApp(a.id) })),
    { label: "Free memory", run: () => window.argon.freeRamNow() },
    { label: "Extensions", run: () => { activeSettingsSection = "Extensions"; window.argon.createTab("argon://settings", { active: true }); } },
    { label: "Settings (Ctrl+,)", run: () => window.argon.createTab("argon://settings", { active: true }) }
  ]);
}

function openCustomizeDockModal() {
  openModal("customizeDockBack", () => {
    const body = $("customizeDockBody");
    const S = ST.settings;
    body.replaceChildren();

    body.append(dsSectionHeader("Sidebar Layout"));
    body.append(dsSegmented([["icons", "Compact Rail"], ["sidebar", "Full Sidebar"], ["top", "Top Tabs"]], S.layout || "sidebar", async (v) => {
      await window.argon.saveSetting("layout", v);
      openCustomizeDockModal();
    }, "Sidebar layout"));

    body.append(dsSectionHeader("Sidebar Style"));
    const activeGlass = ["liquid", "translucent", "solid"].includes(S.glass) ? S.glass : "liquid";
    body.append(buildMaterialPreviewCards(activeGlass, async (val) => {
      await window.argon.saveSetting("glass", val);
      openCustomizeDockModal();
    }));

    if (activeGlass === "liquid") renderLiquidGlassControls(body);
    else if (activeGlass === "solid") renderSolidColorControls(body, () => openCustomizeDockModal());

    body.append(dsSectionHeader("Extensions Dock Items"));
    const dGrid = dsEl("div", "p3-perm-grid");
    const current = new Set(Array.isArray(S.dockItems) ? S.dockItems : DEFAULT_DOCK_ITEMS);
    REQUIRED_DOCK.forEach(id => current.add(id));
    for (const item of DOCK_CATALOG) {
      const lbl = dsEl("label", "p3-perm-item");
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = current.has(item.id);
      if (REQUIRED_DOCK.includes(item.id)) {
        cb.disabled = true;
        lbl.title = "Always pinned";
        lbl.append(icon("lock"));
      }
      cb.onchange = () => {
        if (cb.checked) current.add(item.id); else current.delete(item.id);
        window.argon.saveSetting("dockItems", [...current]);
      };
      lbl.append(cb, dsEl("span", "", item.label));
      dGrid.append(lbl);
    }
    body.append(dGrid);

    const instList = getOrderedInstalledExtensions();
    if (instList.length) {
      body.append(dsSectionHeader("Installed Extensions (Pin & Reorder)"));
      const listBox = dsEl("div", "");
      listBox.style.cssText = "display:flex;flex-direction:column;gap:var(--space-1);";
      const ids = instList.map(x => x.id);
      instList.forEach((ext, idx) => {
        const row = dsEl("div", "ext-order-row");
        const left = dsEl("div", "ext-row-left");
        left.append(dsSwitch(ext.pinnedToDock !== false, async (v) => {
          await window.argon.toggleExtensionPinned(ext.id, v);
          openCustomizeDockModal();
        }, `Pin ${ext.name}`), dsEl("span", "stitle", ext.name));
        const move = dsEl("div", "p3-actions");
        const up = dsButton("↑", "ghost", async () => {
          if (idx <= 0) return;
          const copy = [...ids];
          [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
          await window.argon.reorderDockExtensions(copy);
          openCustomizeDockModal();
        }, { ariaLabel: `Move ${ext.name} up`, disabled: idx === 0 });
        const dn = dsButton("↓", "ghost", async () => {
          if (idx >= ids.length - 1) return;
          const copy = [...ids];
          [copy[idx], copy[idx + 1]] = [copy[idx + 1], copy[idx]];
          await window.argon.reorderDockExtensions(copy);
          openCustomizeDockModal();
        }, { ariaLabel: `Move ${ext.name} down`, disabled: idx === ids.length - 1 });
        move.append(up, dn);
        row.append(left, move);
        listBox.append(row);
      });
      body.append(listBox);
    }

    const footer = dsEl("div", "p3-actions");
    footer.append(
      dsButton("Reset to Default", "secondary", () => {
        window.argon.saveSettingsBatch({
          glass: "liquid",
          ambientBackdrop: "pc-wallpaper",
          lgBlur: 0,
          lgBlurPx: 0,
          lgLensStrength: 100,
          translucentTransparency: 100,
          translucentFrost: 25,
          translucentFrostPx: 10,
          translucentReadability: true,
          solidColorSameInBoth: false,
          solidColorLight: "#E7EAEE",
          solidColorDark: "#14171B",
          dockItems: [...DEFAULT_DOCK_ITEMS]
        });
        openCustomizeDockModal();
      }),
      dsButton("Open Appearance", "primary", () => {
        closeModals();
        activeSettingsSection = "Appearance";
        window.argon.createTab("argon://settings", { active: true });
      })
    );
    body.append(footer);
  });
}

function openSetPassphraseDialog() {
  openP3Dialog("Configure Fallback Passphrase", (body) => {
    body.append(mk("p", "p3-note", "Stored locally as an scrypt hash with random salt. Used when OS biometrics are unavailable or declined."));
    const inp = mk("input", "field"); inp.type = "password"; inp.placeholder = "New passphrase (min 6 characters)";
    const inp2 = mk("input", "field"); inp2.type = "password"; inp2.placeholder = "Confirm passphrase";
    const err = mk("div", "p3-note"); err.style.color = "#f87171"; err.hidden = true;
    const save = mk("button", "chip-btn active", "Save Passphrase");
    save.onclick = async () => {
      if (inp.value.length < 6) { err.textContent = "Passphrase must be at least 6 characters."; err.hidden = false; return; }
      if (inp.value !== inp2.value) { err.textContent = "Passphrases do not match."; err.hidden = false; return; }
      const res = await window.argon.setAuthPassphrase(inp.value);
      if (handleAuthGateResult(res, () => openSetPassphraseDialog())) return;
      if (res?.ok) closeModals();
      else { err.textContent = res?.error || "Failed to save passphrase"; err.hidden = false; }
    };
    body.append(inp, inp2, err, save);
  });
}

function showOneTimeSecretDialog(title, warningText, secretValue) {
  openP3Dialog(title, (body) => {
    body.append(mk("p", "p3-note", warningText));
    body.append(mk("div", "p3-codebox", secretValue));
    const acts = mk("div", "p3-actions");
    const copy = mk("button", "chip-btn active", "Copy to Clipboard");
    copy.onclick = () => { navigator.clipboard?.writeText(secretValue); showToast("Copied to clipboard"); };
    const done = mk("button", "chip-btn", "Done");
    done.onclick = closeModals;
    acts.append(copy, done);
    body.append(acts);
  });
}

function openCreateMcpClientDialog() {
  openP3Dialog("Create AI Agent (MCP) Client", (body) => {
    body.append(mk("p", "p3-note", "Read-only permissions are enabled by default. Enabling write permissions requires local authentication when enabled."));
    const nameInp = mk("input", "field"); nameInp.placeholder = "Client name (e.g. Claude Code, Cursor, Local Script)";
    const daysInp = mk("input", "field"); daysInp.type = "number"; daysInp.min = "1"; daysInp.placeholder = "Token expires after (days, blank = never)";
    const perms = {
      read_current_tab: true, read_selected_tabs: false, inspect_accessibility: true,
      capture_screenshot: false, developer_diagnostics: false, navigate: false,
      interact: false, fill_forms: false, manage_tabs: false, downloads: false
    };
    const grid = mk("div", "p3-perm-grid");
    for (const k of (ST.mcpStatus?.permissionKeys || Object.keys(perms))) {
      const lbl = mk("label", "p3-perm-item");
      const cb = mk("input"); cb.type = "checkbox"; cb.checked = Boolean(perms[k]);
      cb.onchange = () => { perms[k] = cb.checked; };
      lbl.append(cb, mk("span", "", k.replace(/_/g, " ")));
      grid.append(lbl);
    }
    const createBtn = mk("button", "chip-btn active", "Generate Client Token");
    createBtn.onclick = async () => {
      const res = await window.argon.createMcpClient(nameInp.value.trim() || "AI Coding Agent", perms, { expiresInDays: Number(daysInp.value) || 0 });
      if (handleAuthGateResult(res, () => createBtn.click())) return;
      if (res?.ok) {
        showOneTimeSecretDialog(
          "MCP Bearer Token (Shown Once)",
          `Client "${res.name}" created. Store this token safely — Argon stores only its SHA-256 hash. Endpoint: ${ST.mcpStatus?.endpoint || "http://127.0.0.1:47831/mcp"}`,
          res.plainToken
        );
      } else {
        showToast(res?.error || "Failed to create MCP client");
      }
    };
    body.append(nameInp, daysInp, mk("div", "p3-subhead", "Permissions"), grid, createBtn);
  });
}

function openEditMcpPermsDialog(client) {
  openP3Dialog(`Permissions: ${client.name}`, (body) => {
    const perms = { ...(client.permissions || {}) };
    const grid = mk("div", "p3-perm-grid");
    for (const k of (ST.mcpStatus?.permissionKeys || Object.keys(perms))) {
      const lbl = mk("label", "p3-perm-item");
      const cb = mk("input"); cb.type = "checkbox"; cb.checked = Boolean(perms[k]);
      cb.onchange = () => { perms[k] = cb.checked; };
      lbl.append(cb, mk("span", "", k.replace(/_/g, " ")));
      grid.append(lbl);
    }
    const saveBtn = mk("button", "chip-btn active", "Update Permissions");
    saveBtn.onclick = async () => {
      const res = await window.argon.updateMcpClientPerms(client.id, perms);
      if (handleAuthGateResult(res, () => saveBtn.click())) return;
      if (res?.ok) { showToast("Updated MCP client permissions"); closeModals(); }
      else showToast(res?.error || "Update failed");
    };
    body.append(grid, saveBtn);
  });
}

function openPairJsonDialog(title, noteText, placeholder, onSubmit) {
  openP3Dialog(title, (body) => {
    body.append(mk("p", "p3-note", noteText));
    const ta = mk("textarea", "p3-textarea"); ta.placeholder = placeholder;
    const err = mk("div", "p3-note"); err.style.color = "#f87171"; err.hidden = true;
    const btnOk = mk("button", "chip-btn active", "Pair Device");
    btnOk.onclick = async () => {
      const res = await onSubmit(ta.value.trim());
      if (res?.ok) closeModals();
      else { err.textContent = res?.error || "Pairing failed"; err.hidden = false; }
    };
    body.append(ta, err, btnOk);
  });
}

function openSendTabHandoffDialog(tab) {
  const targetTab = tab || ST?.tabs?.find(t => t.id === ST.activeTabId);
  if (!targetTab || targetTab.isPrivate || !/^https?:/i.test(targetTab.url || "")) {
    showToast("Open a non-private HTTP/HTTPS web tab first");
    return;
  }
  openP3Dialog("Send Tab to Device", (body) => {
    body.append(mk("p", "p3-note", `URL: ${targetTab.url}\nOnly the URL and title are transferred — never cookies, auth tokens, or private tabs.`));
    const hs = ST.handoffStatus || {};
    const argonPeers = (hs.pairedDevices || []).filter(d => d.status !== "revoked");
    const kdePeers = hs.kdeDevices || [];

    if (!argonPeers.length && !kdePeers.length) {
      body.append(mk("p", "p3-note", "No paired devices available yet. Pair an Argon device or enable KDE Connect in Settings → Sync & Devices → Handoff."));
      const goBtn = mk("button", "chip-btn active", "Open Sync & Devices Settings");
      goBtn.onclick = () => {
        activeSettingsSection = "Sync & Devices";
        closeModals();
        window.argon.createTab("argon://settings", { active: true });
      };
      body.append(goBtn);
      return;
    }

    for (const p of argonPeers) {
      body.append(makeBtnRow(`${p.name} (Argon Protocol)`, p.address || "Paired device", "Send", async () => {
        const res = await window.argon.sendTabHandoff(targetTab.id, p.deviceId, "argon");
        if (res?.ok) closeModals();
        else showToast(res?.error || "Handoff send failed");
      }));
    }
    for (const kd of kdePeers) {
      body.append(makeBtnRow(`${kd.name} (KDE Connect)`, "Local KDE Connect device", "Send", async () => {
        const res = await window.argon.sendTabHandoff(targetTab.id, kd.deviceId, "kdeconnect");
        if (res?.ok) closeModals();
        else showToast(res?.error || "KDE Connect send failed");
      }));
    }
  });
}

function renderPrivacySecuritySection(sec) {
  const S = ST.settings;
  sec.append(mk("h3", "shead", "Privacy & Security"));

  // 1. Tracking Protection
  sec.append(mk("div", "p3-subhead", "Tracking Protection"));
  const g = mk("div", "sgroup");
  const presetRow = mk("div", "srow");
  const left = mk("div");
  left.append(mk("div", "stitle", "Protection Preset"), mk("div", "sdesc", "Extends Argon's built-in blocker & uBlock Origin Lite without running a duplicate engine."));
  const seg = mk("div", "seg");
  for (const [v, lbl] of [["standard", "Standard"], ["strict", "Strict"], ["custom", "Custom"]]) {
    const b = mk("button", (S.trackingPreset || "standard") === v ? "active" : "", lbl);
    b.onclick = () => window.argon.setTrackingPreset(v);
    seg.append(b);
  }
  presetRow.append(left, seg);
  g.append(presetRow);
  g.append(makeToggleRow("Built-in Multi-Layer Ad & Tracker Blocker", "Blocks 200+ ad/tracker networks, subdomain trackers & YouTube ad endpoints", S.adBlock, v => window.argon.saveSettingsBatch({ trackingPreset: "custom", adBlock: v })));
  g.append(makeToggleRow("Cosmetic Ad Hiding & YouTube Skip", "Removes sponsored containers & auto-skips video ads", S.cosmeticAdBlock, v => window.argon.saveSetting("cosmeticAdBlock", v)));
  g.append(makeToggleRow("Block 3rd-Party Cookies", "Strips Cookie / Set-Cookie headers on cross-site subresource requests", S.blockThirdPartyCookies !== false, v => window.argon.saveSettingsBatch({ trackingPreset: "custom", blockThirdPartyCookies: v })));
  g.append(makeToggleRow("Fingerprinting Hardening (Conservative)", "Blocks known fingerprinting hosts & strips high-entropy Sec-CH-UA headers (reduces surface; not full browser randomization)", S.fingerprintingProtection, v => window.argon.saveSettingsBatch({ trackingPreset: "custom", fingerprintingProtection: v })));
  g.append(makeToggleRow("Strip Tracking Parameters", "Removes utm_*, fbclid, gclid, mc_cid, igshid from links", S.privacyStrip, v => window.argon.saveSettingsBatch({ trackingPreset: "custom", privacyStrip: v })));
  g.append(makeToggleRow("Try HTTPS First", "Automatically upgrades http:// addresses to https://", S.httpsFirst, v => window.argon.saveSettingsBatch({ trackingPreset: "custom", httpsFirst: v })));
  g.append(makeToggleRow("Block Notification Prompts", "Automatically denies website notification popups", S.blockNotifications, v => window.argon.saveSetting("blockNotifications", v)));

  const cdRow = mk("div", "srow");
  const cdt = mk("div"); cdt.append(mk("div", "stitle", "Custom Blocked Domains"), mk("div", "sdesc", "Add individual domains to block across all tabs"));
  const cdWrap = mk("div", "p3-actions");
  const cdInp = mk("input", "field"); cdInp.placeholder = "e.g. ads.example.com"; cdInp.style.width = "190px";
  const cdBtn = mk("button", "chip-btn active", "Block");
  cdBtn.onclick = () => { if (cdInp.value.trim()) { window.argon.addCustomBlockDomain(cdInp.value.trim()); cdInp.value = ""; } };
  cdWrap.append(cdInp, cdBtn); cdRow.append(cdt, cdWrap); g.append(cdRow);
  for (const dom of (ST.customBlockedDomains || [])) {
    g.append(makeBtnRow(dom, "Custom blocked domain", "Unblock", () => window.argon.removeCustomBlockDomain(dom), false));
  }
  g.append(makeBtnRow("Install Official uBlock Origin Lite (MV3)", "One-click install from Chrome Web Store", "Install uBO Lite", () => window.argon.installUBlock("lite")));
  g.append(makeBtnRow("Clear Browsing Data", "Wipes cookies, HTTP cache, site storage & history for this profile", "Clear All Data", () => window.argon.clearBrowsingData(), false));
  sec.append(g);

  sec.append(mk("div", "p3-subhead", `Custom Domain Filter List (${ST.customFilterCount || 0} active rules)`));
  const fg = mk("div", "sgroup");
  fg.style.padding = "12px 16px";
  const ta = mk("textarea", "p3-textarea");
  ta.placeholder = "! Paste hosts file entries, ||domain.com^ rules, or plain domains (one per line)";
  ta.value = ST.customFilterListRaw || "";
  const saveListBtn = mk("button", "chip-btn active", "Save & Apply Filter List");
  saveListBtn.style.marginTop = "8px";
  saveListBtn.onclick = () => window.argon.saveCustomFilterList(ta.value);
  fg.append(ta, saveListBtn);
  sec.append(fg);

  const overrides = Object.entries(ST.sitePrivacy || {});
  if (overrides.length) {
    sec.append(mk("div", "p3-subhead", "Site-Specific Overrides"));
    const og = mk("div", "sgroup");
    for (const [h, ov] of overrides) {
      const desc = Object.entries(ov).map(([k, v]) => `${k}: ${v ? "on" : "off"}`).join(" · ");
      og.append(makeBtnRow(h, desc || "Custom override", "Reset", () => window.argon.setSitePrivacy(h, null), false));
    }
    sec.append(og);
  }

  // 2. Password Managers
  sec.append(mk("div", "p3-subhead", "Password Managers"));
  sec.append(mk("p", "p3-note", "Argon connects directly to Bitwarden and KeePassXC via official extensions & native host manifests — zero passwords are copied into an Argon-owned vault."));
  const pmg = mk("div", "sgroup");
  for (const p of (ST.passwordManagers || [])) {
    const statusCls = /ready|connected/.test(p.status) ? "ok" : (p.status === "disabled" ? "warn" : "");
    const row = mk("div", "srow");
    const leftP = mk("div");
    const titleLine = mk("div", "stitle");
    titleLine.append(document.createTextNode(`${p.name} `), mk("span", `p3-badge ${statusCls}`, p.status.replace(/-/g, " ")));
    let extra = p.setupNotes;
    if (p.nativeHost) {
      extra += p.nativeHost.valid ? ` · Manifest found: ${p.nativeHost.manifestPath}` : ` · Native host: ${p.nativeHost.status.replace(/-/g, " ")}`;
    }
    leftP.append(titleLine, mk("div", "sdesc", extra));
    const acts = mk("div", "p3-actions");
    if (!p.installedExtension) {
      const inst = mk("button", "chip-btn active", "Install Extension");
      inst.onclick = async () => { inst.textContent = "Installing…"; await window.argon.installPasswordManager(p.id); };
      acts.append(inst);
    } else {
      acts.append(dsEl("span", "ds-badge is-ok", "Installed"));
      const tog = mk("button", "chip-btn", p.disabled ? "Enable" : "Disable");
      tog.onclick = async () => {
        const r = await window.argon.togglePasswordManager(p.id, p.disabled);
        if (handleAuthGateResult(r, () => tog.click())) return;
      };
      const detBtn = mk("button", "chip-btn", "Details");
      detBtn.onclick = () => {
        const rec = Object.values(ST?.extensionMeta || {}).find(e => e.storeId === p.storeId || (p.installedExtension && e.id === p.installedExtension.id));
        if (rec) openExtDetailsModal(rec);
        else { activeSettingsSection = "Extensions"; renderSettingsPage(); }
      };
      acts.append(tog, detBtn);
    }
    if (p.id === "keepassxc") {
      const guideBtn = mk("button", "chip-btn", "Manifest Guide");
      guideBtn.onclick = async () => {
        const guide = await window.argon.getKeePassManifestGuide();
        openP3Dialog("KeePassXC Native Messaging Guide", (body) => {
          body.append(mk("p", "p3-note", guide.note), mk("div", "p3-codebox", guide.manifestJson));
          const copy = mk("button", "chip-btn active", "Copy Manifest JSON");
          copy.onclick = () => { navigator.clipboard?.writeText(guide.manifestJson); showToast("Copied manifest JSON"); };
          body.append(copy);
        });
      };
      acts.append(guideBtn);
    }
    row.append(leftP, acts);
    pmg.append(row);
    if (p.id === "keepassxc" && p.nativeHost && !p.nativeHost.valid) {
      const guideCard = dsEl("div", "kpxc-guide-card");
      guideCard.append(
        dsEl("div", "stitle", "One-step KeePassXC Desktop Setup"),
        dsEl("div", "", "KeePassXC-Browser requires KeePassXC Desktop with Browser Integration enabled: Open KeePassXC → Settings → Browser Integration → Enable integration for Chrome/Chromium, then restart KeePassXC and Argon.")
      );
      const ga = dsEl("div", "p3-actions");
      ga.append(dsButton("Copy Native Messaging Manifest", "secondary", async () => {
        const guide = await window.argon.getKeePassManifestGuide();
        navigator.clipboard?.writeText(guide.manifestJson);
        showToast("Copied KeePassXC native messaging manifest JSON");
      }));
      guideCard.append(ga);
      pmg.append(guideCard);
    }
  }
  sec.append(pmg);

  // 3. Biometric & Local OS Authentication
  sec.append(mk("div", "p3-subhead", "Authentication"));
  if (!cachedAuthOsInfo && !authOsCheckInFlight) {
    authOsCheckInFlight = true;
    window.argon.getAuthStatus().then(st => {
      cachedAuthOsInfo = st?.osAvailability || null;
      authOsCheckInFlight = false;
      if (activeSettingsSection === "Privacy & Security") renderSettingsPage();
    }).catch(() => { authOsCheckInFlight = false; });
  }
  const au = ST.authStatus || { settings: S.auth || {}, unlocked: true, hasPassphrase: false };
  const cfg = au.settings || {};
  const statusBar = mk("div", "p3-status-bar");
  const sl = mk("div");
  sl.append(mk("div", "stitle", `OS Auth: ${cachedAuthOsInfo ? cachedAuthOsInfo.label : "Checking availability…"}`), mk("div", "sdesc", cachedAuthOsInfo ? cachedAuthOsInfo.detail : "Biometric verification is performed exclusively by your OS — Argon never stores biometric templates."));
  const sr = mk("span", `p3-badge ${au.unlocked ? "ok" : "warn"}`, au.unlocked ? "Unlocked" : "Locked");
  statusBar.append(sl, sr);
  sec.append(statusBar);

  const ag = mk("div", "sgroup");
  ag.append(makeToggleRow("Enable Local Authentication Protection", "Protects selected sensitive Argon operations using OS authentication or fallback passphrase", cfg.enabled, async (v) => {
    const r = await window.argon.saveAuthSettings({ enabled: v });
    if (handleAuthGateResult(r, () => window.argon.saveAuthSettings({ enabled: v }))) renderSettingsPage();
  }));
  const tRow = mk("div", "srow");
  const tl = mk("div"); tl.append(mk("div", "stitle", "Unlock Session Timeout"), mk("div", "sdesc", "Re-prompt after this idle window"));
  const tSeg = mk("div", "seg");
  for (const [m, lbl] of [[1, "1m"], [5, "5m"], [15, "15m"], [30, "30m"]]) {
    const b = mk("button", Number(cfg.timeoutMinutes || 5) === m ? "active" : "", lbl);
    b.onclick = async () => {
      const r = await window.argon.saveAuthSettings({ timeoutMinutes: m });
      if (handleAuthGateResult(r, () => window.argon.saveAuthSettings({ timeoutMinutes: m }))) return;
    };
    tSeg.append(b);
  }
  tRow.append(tl, tSeg); ag.append(tRow);
  ag.append(makeBtnRow("Fallback Passphrase", au.hasPassphrase ? "Configured (scrypt hash + salt). Click to change." : "Not configured — recommended if OS biometrics are unavailable.", au.hasPassphrase ? "Change Passphrase" : "Set Passphrase", () => openSetPassphraseDialog()));
  if (cfg.enabled) {
    ag.append(makeBtnRow("Lock Session Now", "Immediately clear the main-process unlock timer", "Lock Now", () => window.argon.lockArgonAuth(), false));
  }
  sec.append(ag);

  sec.append(mk("div", "p3-subhead", "Protected Operations"));
  const opsG = mk("div", "sgroup");
  const ops = cfg.protectedOperations || {};
  for (const [opKey, label, desc] of [
    ["sensitiveSettings", "Security & Auth Settings", "Modifying lock settings or fallback passphrase"],
    ["syncKeyExport", "E2EE Sync Key Export / Rotation", "Exporting pairing bundles or rotating the Master Sync Key"],
    ["deviceRevocation", "Device Revocation", "Revoking paired Sync or Cross-Device Handoff devices"],
    ["mcpWritePermissions", "MCP Write Permissions", "Granting navigate, click, form-fill, tab, or download scopes to AI agents"],
    ["passwordManagerConfig", "Password Manager Toggle", "Enabling or disabling Bitwarden / KeePassXC integrations"]
  ]) {
    if (opKey === "mcpWritePermissions" && !ST.settings.developerTools) continue;
    opsG.append(makeToggleRow(label, desc, ops[opKey], async (v) => {
      const nextOps = { ...ops, [opKey]: v };
      const r = await window.argon.saveAuthSettings({ protectedOperations: nextOps });
      if (handleAuthGateResult(r, () => window.argon.saveAuthSettings({ protectedOperations: nextOps }))) renderSettingsPage();
    }));
  }
  sec.append(opsG);

  // 4. Passkeys
  sec.append(mk("div", "p3-subhead", "Passkeys (WebAuthn)"));
  const pk = ST.passkeyStatus || { config: S.passkeys || {}, capabilities: {}, externalProviders: {}, recentEvents: [] };
  const pcfg = pk.config || {};
  sec.append(mk("p", "p3-note", pk.capabilities?.notes || "Reuses Chromium's native WebAuthn engine without altering RP origin validation."));
  const pkg = mk("div", "sgroup");
  pkg.append(makeToggleRow("Enable Passkeys (WebAuthn)", "Allow websites to use platform authenticators and FIDO2 keys", pcfg.enabled !== false, v => window.argon.savePasskeyConfig({ enabled: v })));
  pkg.append(makeToggleRow("Allow External FIDO2 / USB Security Keys", "Permits HID/USB FIDO2 permission checks on HTTPS / localhost origins", pcfg.allowSecurityKeys !== false, v => window.argon.savePasskeyConfig({ allowSecurityKeys: v })));
  pkg.append(makeToggleRow("Platform Authenticator Hint", `${pk.capabilities?.platformAuthenticator || "OS WebAuthn"}`, pcfg.allowPlatformAuthenticator !== false, v => window.argon.savePasskeyConfig({ allowPlatformAuthenticator: v })));
  pkg.append(makeBtnRow("KeePassXC Passkey Provider", pk.externalProviders?.keepassxcExtensionInstalled ? "KeePassXC-Browser extension detected" : "Install KeePassXC-Browser for local vault passkeys", pk.externalProviders?.keepassxcExtensionInstalled ? "Installed" : "Install", () => window.argon.installPasswordManager("keepassxc"), !pk.externalProviders?.keepassxcExtensionInstalled));
  pkg.append(makeBtnRow("Bitwarden Passkey Provider", pk.externalProviders?.bitwardenExtensionInstalled ? "Bitwarden extension detected" : "Install Bitwarden for synced passkeys", pk.externalProviders?.bitwardenExtensionInstalled ? "Installed" : "Install", () => window.argon.installPasswordManager("bitwarden"), !pk.externalProviders?.bitwardenExtensionInstalled));
  sec.append(pkg);
  if (pk.recentEvents?.length) {
    sec.append(mk("div", "p3-subhead", "Recent FIDO2 Device Checks (Non-Sensitive)"));
    const lg = mk("div", "p3-log-list");
    for (const ev of pk.recentEvents) {
      const r = mk("div", "p3-log-row");
      r.append(mk("span", "p3-log-domain", `${ev.rpId} (${ev.deviceType})`), mk("span", `p3-badge ${ev.allowed ? "ok" : "err"}`, ev.allowed ? "allowed" : "blocked"));
      lg.append(r);
    }
    sec.append(lg);
  }
}

function renderSyncDevicesSection(sec) {
  const S = ST.settings;
  const sy = ST.syncStatus || {};
  const hs = ST.handoffStatus || {};
  sec.append(mk("h3", "shead", "Sync & Devices"));

  // 1. Encrypted Sync
  sec.append(mk("div", "p3-subhead", "End-to-End Encrypted Sync"));
  const sb = mk("div", "p3-status-bar");
  const sl = mk("div");
  const ts = sy.lastSyncAt ? ` · Last synced ${new Date(sy.lastSyncAt).toLocaleString()}` : "";
  sl.append(mk("div", "stitle", `E2EE Sync: ${sy.enabled ? sy.status.replace(/-/g, " ") : "Not initialized"}${ts}`), mk("div", "sdesc", sy.transportNote || "AES-256-GCM + Ed25519 application-level encryption before disk write."));
  sb.append(sl, mk("span", `p3-badge ${sy.status === "synced" ? "ok" : (sy.status === "conflict" || sy.status === "revoked" ? "warn" : "")}`, sy.enabled ? sy.status : "off"));
  sec.append(sb);

  const g = mk("div", "sgroup");
  if (!sy.enabled) {
    g.append(makeBtnRow("Initialize End-to-End Encrypted Sync", "Generates device Ed25519 keys, AES-256-GCM Master Sync Key (safeStorage-protected), and a one-time recovery code.", "Enable E2EE Sync", async () => {
      const res = await window.argon.initE2EESync("Argon Desktop");
      if (res?.ok && res.recoveryCode) {
        showOneTimeSecretDialog("Save Your Sync Recovery Code", "Write this recovery code down offline. It wraps your Master Sync Key; Argon never uploads it anywhere.", res.recoveryCode);
      } else if (!res?.ok) {
        showToast(res?.error || "Could not initialize E2EE Sync");
      }
    }));
  } else {
    g.append(makeBtnRow("Transport Folder (Syncthing / Cloud / Local)", sy.transportPath || "No folder selected — choose a Syncthing-shared folder", "Choose Folder", () => window.argon.pickSyncFolder(), !sy.transportPath));
    g.append(makeBtnRow("Synchronize Now", "Pull, verify signatures, decrypt, detect conflicts & push encrypted packages", "Sync Now", async () => {
      const r = await window.argon.runE2EESync();
      showToast(r.ok ? `Synced (${r.pushed} pushed, ${r.pulled} pulled${r.conflicts ? `, ${r.conflicts} conflicts` : ""})` : (r.error || "Sync unavailable"));
    }));
    g.append(makeToggleRow("Pause Synchronization", "Stops automatic push/pull cycles without removing keys or devices", sy.paused, v => window.argon.setE2EESyncPaused(v)));
    g.append(makeBtnRow("Rotate Master Sync Key", `Current epoch: ${sy.keyEpoch || 1}. Invalidates future decryption for revoked devices.`, "Rotate Key", async () => {
      const r = await window.argon.rotateSyncKey();
      if (handleAuthGateResult(r, () => window.argon.rotateSyncKey())) return;
      if (r?.ok && r.recoveryCode) showOneTimeSecretDialog(`Key Rotated (Epoch ${r.keyEpoch})`, "Save your new recovery code offline. All revoked devices are excluded from future sync epochs.", r.recoveryCode);
    }, false));
  }
  sec.append(g);

  if (sy.enabled) {
    sec.append(mk("div", "p3-subhead", "Synchronized Data Categories (Allowlist)"));
    const cg = mk("div", "sgroup");
    const chosen = new Set(sy.categories || []);
    for (const cat of ["bookmarks", "pinFolders", "tabGroups", "spaces", "preferences", "searchConfig", "siteShortcuts"]) {
      cg.append(makeToggleRow(cat, "Encrypted with AES-256-GCM before leaving this device", chosen.has(cat), (on) => {
        if (on) chosen.add(cat); else chosen.delete(cat);
        window.argon.setE2EESyncCategories([...chosen]);
      }));
    }
    sec.append(cg);
    sec.append(mk("p", "p3-note", "Always excluded from sync: passwords, cookies, session tokens, private tabs, browsing history, downloads, device secrets, and biometric data."));
  }

  if (sy.conflicts?.length) {
    sec.append(mk("div", "p3-subhead", "Detected Sync Conflicts"));
    const cfg = mk("div", "sgroup");
    for (const cf of sy.conflicts) {
      const r = mk("div", "srow");
      const l = mk("div"); l.append(mk("div", "stitle", `Conflict in ${cf.category}`), mk("div", "sdesc", `Remote device ${cf.remoteDeviceId} modified this concurrently.`));
      const acts = mk("div", "p3-actions");
      for (const [choice, lbl] of [["local", "Keep Local"], ["remote", "Use Remote"], ["merge", "Safe Merge"]]) {
        const b = mk("button", choice === "merge" ? "chip-btn active" : "chip-btn", lbl);
        b.onclick = () => window.argon.resolveSyncConflict(cf.id, choice);
        acts.append(b);
      }
      r.append(l, acts); cfg.append(r);
    }
    sec.append(cfg);
  }

  // 2. Connected Devices
  sec.append(mk("div", "p3-subhead", "Connected Devices"));
  const dg = mk("div", "sgroup");
  if (sy.enabled) {
    dg.append(makeBtnRow("Export This Device's Pairing Bundle", "Share this public-key bundle with another Argon device to authorize it", "Export Bundle", async () => {
      const r = await window.argon.exportSyncPairingBundle();
      if (handleAuthGateResult(r, () => window.argon.exportSyncPairingBundle())) return;
      if (r?.ok) showOneTimeSecretDialog("Sync Device Pairing Bundle", "Paste this bundle into Settings → Sync & Devices → Connected Devices on your other Argon device.", r.bundle);
    }));
    dg.append(makeBtnRow("Authorize Another Sync Device", "Paste a peer device's public pairing bundle JSON", "Pair Device", () => {
      openPairJsonDialog("Authorize E2EE Sync Device", "Paste the JSON bundle exported from the peer device:", '{"proto":"argon-sync-device-v1",...}', (txt) => window.argon.pairSyncDevice(txt));
    }, false));
  } else {
    dg.append(makeBtnRow("E2EE Sync Not Initialized", "Enable Encrypted Sync above to authorize and manage devices", "Enable", () => window.argon.initE2EESync("Argon Desktop").then(res => { if (res?.ok && res.recoveryCode) showOneTimeSecretDialog("Save Your Sync Recovery Code", "Write this recovery code down offline.", res.recoveryCode); else if (!res?.ok) showToast(res?.error || "Could not initialize E2EE Sync"); })));
  }
  if (sy.devices?.length) {
    for (const d of sy.devices) {
      const r = mk("div", "srow");
      const l = mk("div");
      const ttl = mk("div", "stitle");
      ttl.append(document.createTextNode(`${d.name}${d.isThisDevice ? " (This Device)" : ""} `), mk("span", `p3-badge ${d.status === "authorized" ? "ok" : "err"}`, d.status));
      l.append(ttl, mk("div", "sdesc", d.deviceId));
      r.append(l);
      if (!d.isThisDevice && d.status !== "revoked") {
        const rev = mk("button", "chip-btn", "Revoke");
        rev.onclick = async () => {
          const res = await window.argon.revokeSyncDevice(d.deviceId);
          if (handleAuthGateResult(res, () => rev.click())) return;
        };
        r.append(rev);
      }
      dg.append(r);
    }
  }
  sec.append(dg);

  // 3. Cross-Device Handoff
  sec.append(mk("div", "p3-subhead", "Cross-Device Handoff"));
  const hgMain = mk("div", "sgroup");
  hgMain.append(makeToggleRow("Enable Cross-Device Handoff Listener", `Listens on port ${hs.port || 47832} for encrypted X25519 + Ed25519 Argon handoff transfers (incoming URLs require confirmation)`, S.handoffEnabled, v => window.argon.toggleHandoff(v, S.handoffAllowLan)));
  hgMain.append(makeToggleRow("Allow LAN Discovery & Receiving", "Off by default (loopback-only). Enable to discover and receive tabs on your local Wi-Fi/LAN.", S.handoffAllowLan, v => window.argon.toggleHandoff(Boolean(S.handoffEnabled), v)));
  hgMain.append(makeBtnRow("Generate Pairing Bundle", `This device LAN IP: ${hs.lanIp || "127.0.0.1"}`, "Show Bundle", async () => {
    const r = await window.argon.getHandoffPairingBundle();
    if (r?.ok) showOneTimeSecretDialog(`Handoff Pairing Code: ${r.pairingCode}`, "Expires in 5 minutes. Paste this bundle on your other Argon device.", r.bundle);
  }));
  hgMain.append(makeBtnRow("Pair Remote Argon Device", "Paste a peer device's handoff pairing bundle JSON", "Pair Device", () => {
    openPairJsonDialog("Pair Handoff Device", "Paste the JSON bundle from the peer device:", '{"proto":"argon-handoff-v1",...}', (txt) => window.argon.pairHandoffDevice(txt));
  }, false));
  hgMain.append(makeBtnRow("Refresh KDE Connect Devices", hs.kdeAvailable ? `${hs.kdeDevices?.length || 0} reachable KDE Connect device(s)` : "kdeconnect-cli not detected on PATH (optional integration)", "Refresh", () => window.argon.refreshKdeConnect(), false));
  for (const p of (hs.pairedDevices || [])) {
    const r = mk("div", "srow");
    const l = mk("div"); l.append(mk("div", "stitle", `${p.name} (${p.status})`), mk("div", "sdesc", `${p.address} · ${p.platform || "unknown"}`));
    const rev = mk("button", "chip-btn", "Revoke");
    rev.disabled = p.status === "revoked";
    rev.onclick = async () => {
      const res = await window.argon.revokeHandoffDevice(p.deviceId);
      if (handleAuthGateResult(res, () => rev.click())) return;
    };
    r.append(l, rev); hgMain.append(r);
  }
  sec.append(hgMain);

  if (hs.history?.length) {
    sec.append(mk("div", "p3-subhead", "Handoff History"));
    const hg = mk("div", "p3-log-list");
    for (const h of hs.history) {
      const r = mk("div", "p3-log-row");
      r.append(mk("span", "p3-log-domain", `${h.direction === "in" ? "←" : "→"} ${h.deviceName || "Unknown"} · ${h.title || h.url || h.reason || ""}`), mk("span", `p3-badge ${h.status === "sent" || h.status === "received" ? "ok" : "warn"}`, h.status));
      hg.append(r);
    }
    sec.append(hg);
  }

  // 4. Import & Export
  sec.append(mk("div", "p3-subhead", "Import & Export"));
  const ig = mk("div", "sgroup");
  for (const [id, lbl, desc] of [
    ["chrome", "Import from Chrome (All Profiles)", "Reads Default & Profile 1..N bookmarks (read-only)"],
    ["edge", "Import from Edge (All Profiles)", "Reads Microsoft Edge bookmarks (read-only)"],
    ["brave", "Import from Brave (All Profiles)", "Reads Brave bookmarks (read-only)"],
    ["arc", "Import from Arc", "Reads Arc for Windows bookmarks (read-only)"],
    ["vivaldi", "Import from Vivaldi", "Reads Vivaldi bookmarks (read-only)"],
    ["opera", "Import from Opera", "Reads Opera bookmarks (read-only)"]
  ]) {
    ig.append(makeBtnRow(lbl, desc, "Import", () => window.argon.importBrowser(id), false));
  }
  ig.append(makeBtnRow("Import HTML Bookmarks", "Firefox, Zen, Safari, or standard bookmarks.html export", "Import HTML", () => window.argon.importHtmlBookmarks()));
  ig.append(makeBtnRow("Export Argon Bookmarks", "Save bookmarks to a portable bookmarks.html file", "Export HTML", () => window.argon.exportHtmlBookmarks(), false));
  sec.append(ig);
}

function renderDeveloperToolsSection(sec) {
  const S = ST.settings;
  const ms = ST.mcpStatus || {};
  sec.append(mk("h3", "shead", "Developer Tools"));

  // 1. AI Agent Integration (MCP Server)
  sec.append(mk("div", "p3-subhead", "AI Agent Integration (MCP Server)"));
  const sb = mk("div", "p3-status-bar");
  const sl = mk("div");
  sl.append(mk("div", "stitle", `Argon MCP Server: ${ms.running ? "Listening (loopback only)" : "Stopped"}`), mk("div", "sdesc", `Endpoint: ${ms.endpoint || "http://127.0.0.1:47831/mcp"} · Protocol ${ms.protocolVersion || "2025-03-26"} · Requires Bearer token`));
  sb.append(sl, mk("span", `p3-badge ${ms.running ? "ok" : ""}`, ms.running ? "running" : "off"));
  sec.append(sb);

  const g = mk("div", "sgroup");
  g.append(makeToggleRow("Enable Controlled MCP Server", "Binds strictly to 127.0.0.1 (rejects remote hosts, CORS origins, private tabs, and password fields)", ms.running, v => window.argon.toggleMcpServer(v, ms.port)));
  g.append(makeBtnRow("Create MCP Client Token", "Issues a per-client Bearer token (SHA-256 hash stored; read-only by default)", "New Client", () => openCreateMcpClientDialog()));
  sec.append(g);

  if (ms.auditLog?.length) {
    sec.append(mk("div", "p3-subhead", "Recent Redacted Audit Events"));
    const al = mk("div", "p3-log-list");
    for (const a of ms.auditLog.slice(0, 20)) {
      const r = mk("div", "p3-log-row");
      r.append(mk("span", "p3-log-domain", `${a.clientName} · ${a.tool}${a.tabHost ? ` (${a.tabHost})` : ""} — ${a.reason}`), mk("span", `p3-badge ${a.allowed ? "ok" : "err"}`, a.allowed ? "allow" : "deny"));
      al.append(r);
    }
    sec.append(al);
  }

  // 2. MCP Permissions
  sec.append(mk("div", "p3-subhead", "MCP Permissions"));
  const clients = ms.clients || [];
  const cg = mk("div", "sgroup");
  if (!clients.length) {
    cg.append(makeBtnRow("No MCP Clients Registered", "Create a client token above to connect Claude Code, Cursor, or local scripts", "New Client", () => openCreateMcpClientDialog()));
  } else {
    for (const c of clients) {
      const granted = Object.entries(c.permissions || {}).filter(([, v]) => v).map(([k]) => k).join(", ") || "none";
      const r = mk("div", "srow");
      const l = mk("div");
      const ttl = mk("div", "stitle");
      ttl.append(document.createTextNode(`${c.name} (${c.tokenPreview}) `), mk("span", `p3-badge ${c.revoked ? "err" : "ok"}`, c.revoked ? "revoked" : "active"));
      l.append(ttl, mk("div", "sdesc", `Scopes: ${granted}`));
      const acts = mk("div", "p3-actions");
      if (!c.revoked) {
        const ed = mk("button", "chip-btn", "Permissions");
        ed.onclick = () => openEditMcpPermsDialog(c);
        const rv = mk("button", "chip-btn", "Revoke");
        rv.onclick = () => window.argon.revokeMcpClient(c.id);
        acts.append(ed, rv);
      }
      r.append(l, acts); cg.append(r);
    }
  }
  sec.append(cg);

  // 3. Advanced
  sec.append(mk("div", "p3-subhead", "Advanced"));
  const ag = mk("div", "sgroup");
  ag.append(makeToggleRow("Legacy Remote Debugging (CDP Port 9222)", "Unrestricted Chromium DevTools Protocol (restarts required). Prefer the permission-scoped Argon MCP Server above.", S.codingAgents, v => window.argon.saveSetting("codingAgents", v)));
  ag.append(makeBtnRow("Open Web Inspector (DevTools)", "Inspect active webpage DOM, network, and console (F12)", "Inspect", () => window.argon.openDevTools(), false));
  sec.append(ag);
}

function renderSettingsPage() {
  if (!Object.prototype.hasOwnProperty.call(SETTINGS_SECTIONS, activeSettingsSection)) {
    activeSettingsSection = "Appearance";
  }
  const S = ST.settings;
  const q = ($("sfilter").value || "").trim().toLowerCase();
  const secNames = Object.keys(SETTINGS_SECTIONS).filter(name => name !== "Developer Tools" || S.developerTools === true);
  if (!secNames.includes(activeSettingsSection)) activeSettingsSection = "Appearance";
  $("snavBtns").replaceChildren(...secNames.map(name => {
    const b = mk("button", (!q && name === activeSettingsSection) ? "active" : "", name);
    b.onclick = () => { activeSettingsSection = name; $("sfilter").value = ""; renderSettingsPage(); };
    return b;
  }));
  if ($("snavCompactSelect")) {
    $("snavCompactSelect").replaceChildren(...secNames.map(name => {
      const opt = mk("option", "", name);
      opt.value = name;
      opt.selected = name === activeSettingsSection;
      return opt;
    }));
    $("snavCompactSelect").onchange = () => {
      activeSettingsSection = $("snavCompactSelect").value;
      $("sfilter").value = "";
      renderSettingsPage();
    };
  }

  const frag = document.createDocumentFragment();
  for (const [secName, rows] of Object.entries(SETTINGS_SECTIONS)) {
    if (secName === "Privacy & Security") {
      if (q && !"privacy security tracking tracker ublock cookies fingerprinting password bitwarden keepassxc auth biometric windows hello touch id passphrase lock passkey webauthn ad block filter".includes(q)) continue;
      if (!q && activeSettingsSection !== "Privacy & Security") continue;
      const sec = mk("section", "ssec");
      renderPrivacySecuritySection(sec);
      frag.append(sec);
      continue;
    }
    if (secName === "Sync & Devices") {
      if (q && !"sync e2ee encrypted syncthing recovery key rotate device pair revoke conflict handoff kde connect lan import export bookmarks".includes(q)) continue;
      if (!q && activeSettingsSection !== "Sync & Devices") continue;
      const sec = mk("section", "ssec");
      renderSyncDevicesSection(sec);
      frag.append(sec);
      continue;
    }
    if (secName === "Developer Tools") {
      if (S.developerTools !== true) continue;
      if (q && !"developer tools mcp ai agent coding playwright cursor claude token permissions audit cdp devtools".includes(q)) continue;
      if (!q && activeSettingsSection !== "Developer Tools") continue;
      const sec = mk("section", "ssec");
      renderDeveloperToolsSection(sec);
      frag.append(sec);
      continue;
    }
    if (secName === "Shortcuts") {
      if (!q && activeSettingsSection !== "Shortcuts") continue;
      const sec = mk("section", "ssec");
      sec.append(mk("h3", "shead", "Keyboard Shortcuts & Gestures"));
      const grid = mk("div", "sc-grid");
      let anyMatch = false;
      for (const cat of SHORTCUT_CATEGORIES) {
        const list = cat.items.filter(([lbl]) => S.developerTools || lbl !== "Web Inspector").filter(([lbl, ks]) => !q || (lbl + " " + ks.join(" ") + " " + cat.name).toLowerCase().includes(q));
        if (!list.length) continue;
        anyMatch = true;
        const card = mk("div", "sc-card");
        card.append(mk("div", "sc-cat", cat.name));
        for (const [lbl, ks] of list) {
          const item = mk("div", "sc-item");
          const kbox = mk("div", "sc-keys");
          ks.forEach(k => kbox.append(mk("span", "keycap", k)));
          item.append(mk("span", "", lbl), kbox);
          card.append(item);
        }
        grid.append(card);
      }
      if (anyMatch) { sec.append(grid); frag.append(sec); }

      // Issue 6: Custom Command Aliases Management in Shortcuts
      const aliasSec = mk("section", "ssec");
      aliasSec.append(mk("h3", "shead", "Custom Command Bar Aliases (Ctrl+K / >)"));
      const ag = mk("div", "sgroup");
      const addRow = mk("div", "srow");
      const aLeft = mk("div");
      aLeft.append(mk("div", "stitle", "Add Command Alias"), mk("div", "sdesc", "Type >alias in Ctrl+K or the New Tab bar to trigger any browser command"));
      const aRight = mk("div", ""); aRight.style.cssText = "display:flex;gap:6px;flex-wrap:wrap;min-width:290px;";
      const aliasInp = mk("input", "field"); aliasInp.placeholder = "alias (e.g. vt)"; aliasInp.style.width = "100px";
      const cmdSel = mk("select", "field"); cmdSel.style.flex = "1";
      cmdSel.replaceChildren(...getAllCommands().map(c => {
        const o = mk("option", "", `${c.category}: ${c.title}`); o.value = c.id; return o;
      }));
      const addAliasBtn = mk("button", "chip-btn active", "Add");
      addAliasBtn.onclick = () => {
        const key = aliasInp.value.trim().toLowerCase().replace(/^>+/, "").replace(/[^a-z0-9_-]/g, "");
        if (!key) return showToast("Enter an alphanumeric alias");
        const nextAliases = { ...(S.commandAliases || {}), [key]: cmdSel.value };
        window.argon.saveSetting("commandAliases", nextAliases);
        aliasInp.value = "";
        showToast(`Added alias >${key}`);
      };
      aRight.append(aliasInp, cmdSel, addAliasBtn);
      addRow.append(aLeft, aRight);
      ag.append(addRow);

      for (const [al, cid] of Object.entries(S.commandAliases || {})) {
        const target = getAllCommands().find(c => c.id === cid);
        if (!target && ["devtools", "dev.mcp"].includes(cid)) continue;
        const r = mk("div", "srow");
        const t = mk("div"); t.append(mk("div", "stitle", `>${al}`), mk("div", "sdesc", target ? `${target.category} · ${target.title}` : cid));
        const rem = mk("button", "chip-btn", "Remove");
        rem.onclick = () => {
          const nextAliases = { ...(S.commandAliases || {}) };
          delete nextAliases[al];
          window.argon.saveSetting("commandAliases", nextAliases);
        };
        r.append(t, rem);
        ag.append(r);
      }
      aliasSec.append(ag);
      frag.append(aliasSec);
      continue;
    }

    const matching = rows.filter(([key]) => S.developerTools || !["toolDevTools", "loadExt"].includes(key)).filter(([key, title, desc]) => !q || ((OLD_SETTING_NAMES[key] || "") + " " + title + " " + desc + " " + secName).toLowerCase().includes(q));
    const showAppearance = secName === "Appearance" && (!q || "appearance customization theme light dark system accent sidebar glass translucent transparency frost solid color wallpaper background".includes(q));
    if (!matching.length && !showAppearance) continue;
    if (!q && secName !== activeSettingsSection) continue;

    const sec = mk("section", "ssec");
    sec.append(mk("h3", "shead", secName));
    if (showAppearance) renderAppearanceControls(sec);
    const g = mk("div", "sgroup");
    for (const [key, title, desc, type, opts, fn] of matching) {
      const r = mk("div", "srow");
      const t = mk("div");
      let finalDesc = desc;
      if (key === "syncPick" && S.syncFolder) {
        const ts = S.lastSyncAt ? ` · Last synced ${new Date(S.lastSyncAt).toLocaleTimeString()}` : "";
        finalDesc = `Live Folder: ${S.syncFolder}${ts}`;
      }
      t.append(mk("div", "stitle", title), mk("div", "sdesc", finalDesc));
      r.append(t);

      if (type === "toggle") {
        const l = mk("label", "switch"), i = mk("input"); i.type = "checkbox"; i.checked = !!S[key];
        i.setAttribute("aria-label", title);
        i.onchange = async () => {
          if (key === "developerTools" && i.checked && !window.confirm("Show advanced tools? Only connect apps you trust. They may read or control your tabs.")) {
            i.checked = false;
            return;
          }
          try { await window.argon.saveSetting(key, i.checked); }
          catch { i.checked = !i.checked; showToast("Could not save this change."); }
        };
        l.append(i, mk("span", "slider")); r.append(l);
      } else if (type === "askProfileToggle") {
        const l = mk("label", "switch"), i = mk("input"); i.type = "checkbox"; i.checked = !!ST.askProfileOnStartup;
        i.onchange = () => window.argon.setAskProfileOnStartup(i.checked);
        l.append(i, mk("span", "slider")); r.append(l);
      } else if (type === "seg") {
        const seg = mk("div", "seg");
        for (const [v, label] of opts) {
          const o = mk("button", String(S[key]) === String(v) ? "active" : "", label);
          o.onclick = () => {
            if (key === "autoCloseMinutes" && Number(v) > 0) {
              window.argon.saveSettingsBatch({ autoCloseEnabled: true, autoCloseMinutes: v });
            } else {
              window.argon.saveSetting(key, v);
            }
          };
          seg.append(o);
        }
        r.append(seg);
      } else if (type === "presets") {
        const wrap = mk("div", ""); wrap.style.cssText = "display:flex;gap:6px;flex-wrap:wrap;";
        [["arc", "Set Up Like Arc"], ["minimal", "Minimal"], ["top", "Top Tabs"]].forEach(([v, l]) => {
          const b = mk("button", "chip-btn", l); b.onclick = () => { window.argon.applyPreset(v); showToast(`Applied ${l}`); };
          wrap.append(b);
        });
        r.append(wrap);
            } else if (type === "colorWheel") {
        const wrap = mk("div", ""); wrap.style.cssText = "display:flex;align-items:center;gap:8px;";
        const wheel = mk("input", "color-wheel"); wheel.type = "color";
        wheel.value = S.searchBarColor || (S.theme === "light" ? "#E5E7EB" : "#1C1C20");
        wheel.oninput = () => window.argon.saveSetting("searchBarColor", wheel.value);
        const reset = mk("button", "chip-btn", "Auto"); reset.onclick = () => window.argon.saveSetting("searchBarColor", "");
        wrap.append(wheel, reset); r.append(wrap);
      } else if (type === "customBlockInput") {
        const wrap = mk("div", ""); wrap.style.cssText = "display:flex;gap:6px;min-width:260px;";
        const inp = mk("input", "field"); inp.placeholder = "e.g. ads.example.com";
        const b = mk("button", "chip-btn active", "Block");
        b.onclick = () => { if (inp.value.trim()) { window.argon.addCustomBlockDomain(inp.value.trim()); inp.value = ""; } };
        wrap.append(inp, b); r.append(wrap);
      } else if (type === "keepAwakeInput") {
        const wrap = mk("div", ""); wrap.style.cssText = "display:flex;gap:6px;min-width:260px;";
        const inp = mk("input", "field"); inp.placeholder = "e.g. music.youtube.com";
        const b = mk("button", "chip-btn active", "Keep Awake");
        b.onclick = () => { if (inp.value.trim()) { window.argon.toggleKeepAwake(inp.value.trim()); inp.value = ""; } };
        wrap.append(inp, b); r.append(wrap);
      } else if (type === "autoCloseCustom") {
        const wrap = mk("div", ""); wrap.style.cssText = "display:flex;gap:6px;align-items:center;";
        const inp = mk("input", "field"); inp.type = "number"; inp.min = "1"; inp.max = "10080"; inp.style.width = "96px";
        inp.value = String(Number(S.autoCloseMinutes) || "");
        inp.placeholder = "Minutes";
        const b = mk("button", "chip-btn", "Apply");
        b.onclick = () => {
          const val = Math.max(1, Math.min(10080, parseInt(inp.value, 10) || 0));
          if (val > 0) window.argon.saveSettingsBatch({ autoCloseEnabled: true, autoCloseMinutes: val });
        };
        wrap.append(inp, b); r.append(wrap);
      } else if (type === "closeInactiveBtn") {
        const cnt = Number(ST.eligibleInactiveCount) || 0;
        const b = mk("button", "chip-btn" + (cnt > 0 ? " active" : ""), `Close Inactive Tabs (${cnt})`);
        b.onclick = () => window.argon.closeInactiveNow();
        r.append(b);
      } else if (type === "btn") {
        const b = mk("button", "chip-btn active", opts); b.onclick = fn; r.append(b);
      } else if (type === "ramStat") {
        r.append(mk("span", "kbd", currentRamMB ? `${currentRamMB} MB` : "Measuring..."));
      } else if (type === "cwsInstaller") {
        const wrap = mk("div", ""); wrap.style.cssText = "display:flex;gap:6px;min-width:280px;";
        const inp = mk("input", "field"); inp.placeholder = "Paste Chrome Web Store URL or ID...";
        const b = mk("button", "chip-btn active", "Install");
        b.onclick = async () => { if (!inp.value.trim()) return; b.textContent = "Checking..."; await startStoreInstallWithPrompt(inp.value.trim()); inp.value = ""; b.textContent = "Install"; };
        wrap.append(inp, b); r.append(wrap);
      }
      g.append(r);
    }

    // Issue 3: List active Never Sleep tabs & Keep Awake domains in Memory
    if (secName === "Memory") {
      for (const tab of ST.tabs.filter(t => !t.url.startsWith("argon://"))) {
        const active = tab.id === ST.activeTabId || tab.id === ST.splitTabId;
        const status = tab.sleeping ? "Paused" : active ? "Active" : isTabProtectedClient(tab) || tab.audible || tab.formEdited || tab.mediaActive ? "In use" : "Background";
        if (status === "Background") g.append(makeBtnRow(tab.title || tab.url, status, "Pause", () => window.argon.sleepTabNow(tab.id)));
        else g.append(mk("div", "sdesc", (tab.title || tab.url) + " · " + status));
      }
      for (const t of ST.tabs.filter(x => x.neverSleep)) {
        const r = mk("div", "srow");
        const left = mk("div"); left.append(mk("div", "stitle", t.title || t.url), mk("div", "sdesc", "Protected tab (Never Sleep)"));
        const b = mk("button", "chip-btn", "Allow Sleep"); b.onclick = () => window.argon.toggleTabNeverSleep(t.id);
        r.append(left, b); g.append(r);
      }
      for (const dom of (ST.keepAwakeDomains || [])) {
        const r = mk("div", "srow");
        const left = mk("div"); left.append(mk("div", "stitle", dom), mk("div", "sdesc", "Always Keep Awake website exception"));
        const b = mk("button", "chip-btn", "Remove"); b.onclick = () => window.argon.toggleKeepAwake(dom);
        r.append(left, b); g.append(r);
      }
    }

    // Issue 5: List all Browser Profiles in Profiles section
    if (secName === "Profiles") {
      for (const p of (ST.profiles || [])) {
        const isCur = p.id === ST.profileId;
        const r = mk("div", "srow");
        const left = mk("div", "ext-row-left");
        const av = mk("span", "profile-mini-avatar"); av.style.width = "32px"; av.style.height = "32px"; av.append(renderProfileAvatarNode(p, 20));
        const meta = mk("div", "ext-row-meta");
        meta.append(
          mk("div", "stitle", `${p.name}${isCur ? " (Active Profile)" : ""}`),
          mk("div", "sdesc", `Isolated storage · ${isCur ? "Currently open · Edit to set Photo / GIF" : "Click Switch or Edit"}`)
        );
        left.append(av, meta);
        const right = mk("div", ""); right.style.cssText = "display:flex;gap:6px;flex-wrap:wrap;";
        const editB = mk("button", "chip-btn", "Edit"); editB.onclick = () => openProfileDialog(p);
        right.append(editB);
        if (!isCur) {
          const swB = mk("button", "chip-btn active", "Switch"); swB.onclick = () => window.argon.switchProfile(p.id, false);
          right.append(swB);
        }
        if ((ST.profiles || []).length > 1) {
          const delB = mk("button", "chip-btn", "Delete");
          delB.onclick = async () => {
            if (confirm(`Delete profile "${p.name}" and all its local cookies, history, bookmarks, and extensions?`)) {
              await window.argon.deleteProfile(p.id);
            }
          };
          right.append(delB);
        }
        r.append(left, right);
        g.append(r);
      }
    }

    if (secName === "Privacy & Ad Blocker" && ST.customBlockedDomains.length) {
      for (const dom of ST.customBlockedDomains) {
        const r = mk("div", "srow");
        const t = mk("div"); t.append(mk("div", "stitle", dom), mk("div", "sdesc", "Custom blocked domain"));
        const b = mk("button", "chip-btn", "Unblock"); b.onclick = () => window.argon.removeCustomBlockDomain(dom);
        r.append(t, b); g.append(r);
      }
    }

    if (secName === "About") {
      const bc = mk("div", "about-brand-card");
      const top = mk("div", "about-brand-top");
      const lk = mk("div", "about-brand-lockup");
      lk.innerHTML = '<svg class="argon-logo-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 986 611" width="52" role="img" aria-label="Argon Browser logo"><path class="ag-main" d="M 663 414 L 672 434 L 746 570 L 750 572 L 882 572 L 830 500 L 743 366 Z M 548 54 L 520 36 L 500 31 L 482 31 L 450 42 L 429 60 L 171 484 L 220 481 L 281 469 L 390 272 L 402 259 L 419 250 L 566 251 L 580 259 L 593 273 L 626 337 L 699 298 L 561 71 Z" fill-rule="evenodd"/><path class="ag-orbit" d="M 546 278 L 541 280 L 537 284 L 534 291 L 534 297 L 536 302 L 542 308 L 544 308 L 547 310 L 553 310 L 560 307 L 565 301 L 566 298 L 566 289 L 564 285 L 559 280 L 555 278 Z M 482 280 L 478 284 L 475 291 L 475 297 L 477 302 L 482 307 L 488 310 L 498 309 L 504 304 L 507 299 L 507 289 L 504 283 L 496 278 L 487 278 Z M 428 278 L 425 279 L 419 284 L 416 293 L 417 300 L 424 308 L 429 310 L 435 310 L 442 307 L 446 303 L 448 299 L 449 292 L 447 286 L 443 281 L 437 278 Z M 801 298 L 781 277 L 680 337 L 561 395 L 418 452 L 327 481 L 204 506 L 154 506 L 120 496 L 104 481 L 98 462 L 100 443 L 115 410 L 139 378 L 170 347 L 252 285 L 160 341 L 85 410 L 53 453 L 39 480 L 31 509 L 32 533 L 41 552 L 56 566 L 79 576 L 111 581 L 199 574 L 302 549 L 441 499 L 584 432 L 697 368 Z M 833 204 L 817 209 L 811 213 L 802 222 L 795 236 L 795 240 L 794 241 L 794 255 L 796 262 L 801 272 L 809 281 L 823 289 L 826 289 L 831 291 L 846 291 L 856 288 L 862 285 L 869 280 L 876 272 L 879 267 L 883 255 L 883 240 L 881 233 L 877 225 L 871 217 L 866 213 L 853 206 L 844 205 L 843 204 Z M 956 124 L 956 106 L 953 96 L 947 85 L 936 74 L 923 66 L 901 58 L 865 52 L 811 53 L 751 63 L 695 79 L 663 91 L 623 109 L 689 90 L 756 79 L 814 79 L 836 83 L 852 88 L 873 100 L 885 113 L 891 125 L 893 141 L 890 159 L 879 184 L 872 194 L 888 208 L 893 216 L 913 197 L 934 172 L 949 147 Z" fill-rule="evenodd"/></svg>';
      const meta = mk("div");
      meta.append(mk("div", "about-brand-title", "ARGON"), mk("div", "about-brand-sub", `Version ${APP_VERSION} · Electron 35 · MIT License`));
      lk.append(meta);
      top.append(lk);
      bc.append(top);
      sec.append(bc);
    }

    if (secName === "Extensions") {
      const allExts = getOrderedInstalledExtensions();
      if (allExts.length) {
        sec.append(g);
        sec.append(dsEl("div", "p3-subhead", `Installed Extensions (${allExts.length})`));
        const eg = dsEl("div", "sgroup");
        for (const ext of allExts) {
          const r = dsEl("div", "srow");
          const left = dsEl("div", "ext-row-left");
          const ic = dsEl("div", "ext-list-icon");
          if (ext.iconDataUrl) { const im = new Image(); im.src = ext.iconDataUrl; ic.append(im); }
          else ic.textContent = (ext.name || "?")[0].toUpperCase();
          const meta = dsEl("div", "ext-row-meta");
          const ttl = dsEl("div", "stitle");
          ttl.append(document.createTextNode(`${ext.name} (v${ext.version}) `), dsEl("span", `ds-badge ${ext.enabled !== false ? "is-ok" : "is-warn"}`, ext.enabled !== false ? `MV${ext.manifestVersion || 2}` : "Disabled"));
          if (ext.updateAvailable) ttl.append(document.createTextNode(" "), dsEl("span", "ds-badge is-warn", `v${ext.latestVersion} available`));
          meta.append(ttl, dsEl("div", "sdesc", ext.description || ext.path));
          left.append(ic, meta);

          const acts = dsEl("div", "p3-actions");
          if (ext.updateAvailable && ext.storeId) acts.append(dsButton("Update", "primary", () => startStoreInstallWithPrompt(ext.storeId)));
          acts.append(dsButton(ext.pinnedToDock !== false ? "Unpin" : "Pin", "secondary", () => window.argon.toggleExtensionPinned(ext.id, ext.pinnedToDock === false)));
          acts.append(dsButton("Details", "secondary", () => openExtDetailsModal(ext)));
          acts.append(dsSwitch(ext.enabled !== false, (v) => window.argon.toggleExtensionEnabled(ext.id, v), `Toggle ${ext.name}`));
          acts.append(dsButton("Remove", "danger", () => window.argon.removeExtension(ext.id)));
          r.append(left, acts);
          eg.append(r);
        }
        sec.append(eg);
      } else {
        sec.append(g);
      }

      const apps = ST.installedApps || [];
      sec.append(dsEl("div", "p3-subhead", `Installed Web Apps (${apps.length})`));
      const ag = dsEl("div", "sgroup");
      if (!apps.length) {
        const emptyR = dsEl("div", "srow");
        emptyR.append(dsEl("div", "sdesc", "Right-click any tab or open Dock → Install Active Site as App to launch a website in its own standalone window."));
        ag.append(emptyR);
      } else {
        for (const appItem of apps) {
          const r = dsEl("div", "srow");
          const l = dsEl("div");
          l.append(dsEl("div", "stitle", appItem.name), dsEl("div", "sdesc", appItem.url));
          const acts = dsEl("div", "p3-actions");
          acts.append(dsButton("Launch", "primary", () => window.argon.launchWebApp(appItem.id)));
          acts.append(dsButton("Remove", "danger", () => window.argon.removeWebApp(appItem.id)));
          r.append(l, acts);
          ag.append(r);
        }
      }
      sec.append(ag);

      if (Array.isArray(ST.unsupportedChromeApis) && ST.unsupportedChromeApis.length) {
        sec.append(dsEl("div", "p3-subhead", "Engine Compatibility Notes (Electron 35)"));
        const lg = dsEl("div", "ext-perm-list");
        for (const apiNote of ST.unsupportedChromeApis) lg.append(dsEl("div", "", "• " + apiNote));
        sec.append(lg);
      }
      frag.append(sec);
      continue;
    }

    sec.append(g);
    frag.append(sec);
  }
  const prevScroll = $("smain").scrollTop;
  $("smain").replaceChildren(frag);
  $("smain").scrollTop = prevScroll;
}
$("sfilter").oninput = () => renderSettingsPage();

/* Profile selection precedes setup so preferences belong to the selected profile. */
let obBusy = false;
// Issue #45: onboarding is a full-window opaque stage, not a 560px modal. The real UI is
// built and restyled underneath it as the user chooses, and the last step fades the stage
// out to reveal the finished browser.
const OB_STEPS = ["Appearance", "Layout", "Extensions and privacy", "Connect Google", "Import", "Reveal"];
const OB_LAST = OB_STEPS.length - 1;

function obStage() { return $("onboardBack"); }
function obIsOpen() { return obStage().classList.contains("open"); }

function openOnboarding() {
  if (!ST || obIsOpen()) return;
  obStage().classList.remove("fading");
  obStep = ST.profiles?.length && !ST.setupProfileChosen ? -1 : 0;
  openModal("onboardBack", renderOnboarding);
  obFocusFirst();
}

// Esc must not abandon setup half-done, and Tab must not escape the stage.
function obKeyDown(e) {
  if (!obIsOpen()) return;
  if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); return; }
  if (e.key !== "Tab") return;
  const items = obFocusable();
  if (!items.length) return;
  const first = items[0], last = items[items.length - 1];
  const active = typeof document !== "undefined" ? document.activeElement : null;
  if (e.shiftKey && (active === first || !items.includes(active))) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
}

function obFocusable() {
  const card = typeof document !== "undefined" && document.querySelector("#onboardBack .onboard-card");
  if (!card || !card.querySelectorAll) return [];
  return [...card.querySelectorAll('button, select, input, [href], [tabindex]:not([tabindex="-1"])')]
    .filter(el => !el.hidden && !el.disabled);
}

function obFocusFirst() {
  const items = obFocusable();
  if (items.length) items[0].focus();
}

async function saveOnboardingSetting(key, value) {
  if (obBusy) return;
  obBusy = true;
  try {
    await window.argon.saveSetting(key, value);
    ST.settings[key] = value;
    if (key === "onboarded") obReveal();
    else if (obIsOpen()) renderOnboarding();
  } catch (err) {
    showToast("Could not save setup preference. Please try again.");
  } finally {
    obBusy = false;
  }
}

// The reveal: fade the black stage out over about 600 ms so the finished browser appears.
// prefers-reduced-motion gets an instant cut instead, and anywhere without a DOM (the tests)
// closes straight away.
function obReveal() {
  const stage = obStage();
  if (typeof document === "undefined" || typeof window.matchMedia !== "function") { closeModals(); return; }
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches || ST?.settings?.reduceMotion;
  if (reduced) { closeModals(); return; }
  stage.classList.add("fading");
  const done = () => { stage.classList.remove("fading"); closeModals(); };
  if (typeof stage.addEventListener === "function") {
    stage.addEventListener("transitionend", done, { once: true });
  }
  // A missed transitionend must not leave the user stuck behind a black screen.
  setTimeout(() => { if (stage.classList.contains("fading")) done(); }, 900);
}

function obPreinstallRows() {
  const want = [["ublock", "uBlock Origin"], ["bitwarden", "Bitwarden"], ["keepassxc", "KeePassXC"]];
  const statuses = Array.isArray(ST.preinstallStatuses) ? ST.preinstallStatuses : [];
  return want.map(([id, label]) => {
    const found = statuses.find(s => s && typeof s.id === "string" && s.id.includes(id));
    const state = !found ? "Installing" : found.state === "ready" ? "Ready" : "Not installed";
    return [label, state, found && found.state === "failed" ? (found.message || "Install did not finish") : ""];
  });
}

function renderOnboarding() {
  const S = ST.settings;
  const box = $("obContent");
  $("obPrev").hidden = obStep <= 0;
  $("obSkip").hidden = obStep < 0;
  if (obStep === -1) {
    $("obDots").textContent = "Profile";
    $("obNext").textContent = "Continue";
    box.innerHTML = '<h2>Choose your profile</h2><p>Each profile keeps its own tabs, extensions and sign-ins.</p><select id="setupChoice" aria-label="Profile"></select><input id="setupName" maxlength="28" placeholder="Profile name" aria-label="Profile name" hidden>';
    const select = $("setupChoice");
    for (const p of ST.profiles) select.add(new Option(p.name,p.id,false,p.id===ST.profileId));
    select.add(new Option("Create profile",""));
    select.onchange = () => { $("setupName").hidden = !!select.value; };
    return;
  }
  $("obDots").textContent = `${obStep + 1} / ${OB_STEPS.length}`;
  $("obNext").textContent = obStep === OB_LAST ? "Start Browsing" : "Continue";

  if (obStep === 0) {
    box.innerHTML = `<div class="ob-brand"><svg class="argon-logo-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 986 611" width="46" role="img" aria-label="Argon Browser logo"><path class="ag-main" d="M 663 414 L 672 434 L 746 570 L 750 572 L 882 572 L 830 500 L 743 366 Z M 548 54 L 520 36 L 500 31 L 482 31 L 450 42 L 429 60 L 171 484 L 220 481 L 281 469 L 390 272 L 402 259 L 419 250 L 566 251 L 580 259 L 593 273 L 626 337 L 699 298 L 561 71 Z" fill-rule="evenodd"/><path class="ag-orbit" d="M 546 278 L 541 280 L 537 284 L 534 291 L 534 297 L 536 302 L 542 308 L 544 308 L 547 310 L 553 310 L 560 307 L 565 301 L 566 298 L 566 289 L 564 285 L 559 280 L 555 278 Z M 482 280 L 478 284 L 475 291 L 475 297 L 477 302 L 482 307 L 488 310 L 498 309 L 504 304 L 507 299 L 507 289 L 504 283 L 496 278 L 487 278 Z M 428 278 L 425 279 L 419 284 L 416 293 L 417 300 L 424 308 L 429 310 L 435 310 L 442 307 L 446 303 L 448 299 L 449 292 L 447 286 L 443 281 L 437 278 Z M 801 298 L 781 277 L 680 337 L 561 395 L 418 452 L 327 481 L 204 506 L 154 506 L 120 496 L 104 481 L 98 462 L 100 443 L 115 410 L 139 378 L 170 347 L 252 285 L 160 341 L 85 410 L 53 453 L 39 480 L 31 509 L 32 533 L 41 552 L 56 566 L 79 576 L 111 581 L 199 574 L 302 549 L 441 499 L 584 432 L 697 368 Z M 833 204 L 817 209 L 811 213 L 802 222 L 795 236 L 795 240 L 794 241 L 794 255 L 796 262 L 801 272 L 809 281 L 823 289 L 826 289 L 831 291 L 846 291 L 856 288 L 862 285 L 869 280 L 876 272 L 879 267 L 883 255 L 883 240 L 881 233 L 877 225 L 871 217 L 866 213 L 853 206 L 844 205 L 843 204 Z M 956 124 L 956 106 L 953 96 L 947 85 L 936 74 L 923 66 L 901 58 L 865 52 L 811 53 L 751 63 L 695 79 L 663 91 L 623 109 L 689 90 L 756 79 L 814 79 L 836 83 L 852 88 L 873 100 L 885 113 L 891 125 L 893 141 L 890 159 L 879 184 L 872 194 L 888 208 L 893 216 L 913 197 L 934 172 L 949 147 Z" fill-rule="evenodd"/></svg><div><div class="ob-brand-name">ARGON</div><div class="ob-brand-tag">Browse with clarity.</div></div></div><h2>Welcome to Argon</h2><p>Pick a surface and a theme. The browser behind this screen changes as you choose.</p><div class="ob-grid" id="obGlass"></div><div class="ob-grid cols3" id="obTheme"></div>`;
    [["liquid", "Liquid Glass"], ["translucent", "Clean Translucent"], ["solid", "Solid Color"]].forEach(([v, l]) => {
      const b = mk("button", "ob-opt" + (S.glass === v ? " active" : ""), l);
      b.onclick = async () => {
        const patch = { glass: v, ambientBackdrop: "pc-wallpaper", lgBlur: 0, lgBlurPx: 0, lgLensStrength: 100, translucentTransparency: 100, translucentFrost: 25, translucentFrostPx: 10, translucentReadability: true };
        await window.argon.saveSettingsBatch(patch);
        Object.assign(ST.settings, patch);
        if (obIsOpen()) renderOnboarding();
      };
      $("obGlass").append(b);
    });
    [["dark", "Dark"], ["light", "Light"], ["system", "System"]].forEach(([v, l]) => {
      const b = mk("button", "ob-opt" + (S.theme === v ? " active" : ""), l);
      b.onclick = () => saveOnboardingSetting("theme", v);
      $("obTheme").append(b);
    });
  } else if (obStep === 1) {
    box.innerHTML = `<h2>Pick your layout</h2><p>A full sidebar, a narrow rail, or classic tabs on top. The preview shows where tabs sit.</p><div class="ob-grid cols3" id="obPre"></div>`;
    [["sidebar", "Full Sidebar", "expanded"], ["icons", "Compact Rail", "compact"], ["top", "Top Tabs", "top"]].forEach(([v, l, mode]) => {
      const b = mk("button", "ob-opt" + (S.layout === v ? " active" : ""), "");
      // A live mini-preview, so the choice is visible before it is made.
      const prev = mk("span", "ob-prev ob-prev-" + mode, "");
      prev.append(mk("span", "ob-prev-bar", ""), mk("span", "ob-prev-page", ""));
      b.append(prev, mk("span", "ob-opt-label", l));
      b.onclick = () => saveOnboardingSetting("layout", v);
      $("obPre").append(b);
    });
  } else if (obStep === 2) {
    box.innerHTML = `<h2>Extensions and privacy</h2><p>Tracking protection and the animation killer are on already. These install in the background.</p><div class="ob-keys" id="obExt"></div><div class="ob-grid cols3" id="obEng"></div>`;
    for (const [label, state, why] of obPreinstallRows()) {
      const r = mk("div", "ob-krow");
      r.append(mk("span", "", label), mk("span", "ob-state ob-state-" + state.toLowerCase().replace(/\s+/g, "-"), state));
      if (why) r.append(mk("span", "ob-why", why));
      $("obExt").append(r);
    }
    [["duckduckgo", "DuckDuckGo"], ["google", "Google"], ["brave", "Brave"]].forEach(([v, l]) => {
      const b = mk("button", "ob-opt" + (S.searchEngine === v ? " active" : ""), l);
      b.onclick = () => saveOnboardingSetting("searchEngine", v);
      $("obEng").append(b);
    });
  } else if (obStep === 3) {
    // Issue #44 built the sign-in pieces but no flow yet, so this step says so rather than
    // offering a button that does nothing.
    box.innerHTML = `<h2>Connect Google</h2><p>Sign in on Google's own pages to keep Gmail, Drive and Calendar signed in. Optional, and you can do it later in Settings.</p><div class="ob-note" id="obGoogle">Not available in this build yet. Skip for now; nothing is lost.</div>`;
  } else if (obStep === 4) {
    box.innerHTML = `<h2>Bring things over</h2><p>Import bookmarks from a browser you already use. Read-only: nothing there is changed.</p><div class="ob-grid cols3" id="obImp"></div>`;
    [["chrome", "Chrome"], ["edge", "Edge"], ["brave", "Brave"], ["arc", "Arc"], ["vivaldi", "Vivaldi"], ["opera", "Opera"]].forEach(([v, l]) => {
      const b = mk("button", "ob-opt", l); b.onclick = () => window.argon.importBrowser(v); $("obImp").append(b);
    });
  } else {
    box.innerHTML = `<h2>You're set</h2><p>A few shortcuts worth knowing. Press Start Browsing and this screen fades away.</p><div class="ob-keys" id="obKeys"></div>`;
    [["New Tab", "Ctrl+N / T"], ["Address / Command", "Ctrl+K / L"], ["Open PDF Viewer", "Ctrl + O"], ["Fullscreen", "F11"], ["Peek (Glance)", "Shift + Click"], ["Split View", "Alt + S"], ["Fold Sidebar", "Ctrl + B"], ["Reading Mode", "Alt + R"]].forEach(([lbl, k]) => {
      const r = mk("div", "ob-krow"); r.append(mk("span", "", lbl), mk("span", "kbd", k)); $("obKeys").append(r);
    });
  }
}
$("obNext").onclick = async () => { if (obBusy) return;
  if (obStep < 0 && $("setupChoice").value !== ST.profileId) {
    const id = $("setupChoice").value, name = $("setupName").value.trim();
    if (!id && !name) return $("setupName").focus();
    obBusy = true;
    try {
      if (!await window.argon.setupProfile(id,name)) throw Error();
    } catch { showToast("Could not open this profile. Please try again."); }
    finally { obBusy = false; }
    return;
  }
  if (obStep < OB_LAST) { obStep++; renderOnboarding(); obFocusFirst(); } else { await saveOnboardingSetting("onboarded", true); } };
$("obPrev").onclick = () => { if (!obBusy && obStep > 0) { obStep--; renderOnboarding(); obFocusFirst(); } };
$("obSkip").onclick = () => saveOnboardingSetting("onboarded", true);
// Capture phase: the global keydown listener closes every modal on Escape, and setup must not
// be one of them. Stopping it here keeps it from reaching that listener at all.
if (typeof document !== "undefined") document.addEventListener("keydown", obKeyDown, true);

/* Drawer Panel */
function renderDownloads() {
  const body = $("panelBody");
  body.replaceChildren(...(ST.downloads.length ? ST.downloads.map(d => {
    const row=mk("div","prow"); const info=mk("div","");
    const pct=d.total>0?Math.round(100*d.received/d.total)+"%":"";
    const eta=d.speed>0&&d.total>d.received?Math.ceil((d.total-d.received)/d.speed)+"s remaining":"";
    info.append(mk("strong","",d.filename),mk("div","",d.state+" "+pct+" "+Math.round(d.received/1024)+" KB / "+Math.round(d.total/1024)+" KB "+Math.round((d.speed||0)/1024)+" KB/s "+eta));
    row.append(info);
    const actions=d.state==="completed"?["open","reveal"]:d.state==="paused"?["resume","cancel"]:d.state==="progressing"?["pause","cancel"]:["retry","resume","cancel"];
    for(const action of actions){const b=mk("button","chip-btn",action);b.onclick=()=>window.argon.downloadAction(d.id,action);row.append(b);}
    return row;
  }) : [mk("p","","No downloads yet")]));
}
function openDrawer(kind) {
  openModal("panelBack", () => {
    const body = $("panelBody"), act = $("panelAction"); act.hidden = true;
    if (kind === "bookmarks") {
      $("panelTitle").textContent = "Bookmarks"; act.hidden = false; act.textContent = "+ Bookmark Current";
      act.onclick = () => { window.argon.toggleBookmark(); openDrawer("bookmarks"); };
      body.replaceChildren(...(ST.bookmarks.length ? ST.bookmarks.map(b => {
        const r = mk("div", "prow"); r.append(mk("span", "", b.title || b.url), btn("close", "Remove", () => window.argon.removeBookmark(b.url)));
        r.onclick = () => { closeModals(); window.argon.createTab(b.url, { active: true }); }; return r;
      }) : [mk("div", "prow", "No bookmarks yet. Press Ctrl+D on any page.")]));
    } else if (kind === "history") {
      $("panelTitle").textContent = "History (Local Only)";
      const search = mk("input", "field"); search.placeholder = "Search titles or URLs";
      search.setAttribute("aria-label", "Search history");
      const controls = mk("div", "prow");
      const list = mk("div", "");
      for (const [label, since] of [["Last hour", Date.now()-3600000], ["Last day", Date.now()-86400000], ["All",0]]) {
        const b = mk("button","chip-btn","Clear "+label); b.onclick = async () => { if (confirm("Clear "+label+" of history?")) { await window.argon.clearHistory(since); ST = await window.argon.getState(); paint(); } }; controls.append(b);
      }
      function paint() {
        list.replaceChildren(); let date = "";
        for (const h of ST.history.filter(h => ((h.title||"")+" "+h.url).toLowerCase().includes(search.value.toLowerCase()))) {
          const day = new Date(h.visitedAt).toLocaleDateString();
          if (date !== day) { date = day; list.append(mk("h4","",day)); }
          const row = mk("div","prow"), open = mk("button","chip-btn",h.title||h.url);
          open.title=h.url; open.onclick=()=>{closeModals();window.argon.createTab(h.url,{active:true});};
          row.append(open,mk("span","",new Date(h.visitedAt).toLocaleTimeString()),btn("close","Remove history entry",async()=>{await window.argon.removeHistory(h.url); ST=await window.argon.getState();paint();})); list.append(row);
        }
        if (!list.children.length) list.append(mk("p","","No matching history"));
      }
      search.oninput=paint; body.replaceChildren(search,controls,list); paint();
    } else if (kind === "downloads") {
      $("panelTitle").textContent = "Downloads"; act.hidden=false; act.textContent="Clear finished";
      act.onclick=async()=>{await window.argon.clearDownloads();};
      renderDownloads();
    } else if (kind === "closed") {
      $("panelTitle").textContent="Recently closed"; act.hidden=false; act.textContent="Clear";
      act.onclick=async()=>{await window.argon.clearClosed();closeModals();};
      body.replaceChildren(...(ST.closedStack||[]).length ? (ST.closedStack||[]).map((t,i)=>{
        const b=mk("button","chip-btn",(t.reason==="auto-inactive"?"[Auto] ":"")+(t.title||t.url));
        b.title=t.url;
        b.onclick=()=>{closeModals();window.argon.reopenClosed(i);};
        return b;
      }) : [mk("p","","No recently closed tabs")]);
    } else if (kind === "zoom") {
      $("panelTitle").textContent="Website zoom";
      const row=mk("div","prow"); const active=ST.tabs.find(t=>t.id===ST.activeTabId); row.append(mk("span","","Current: "+Math.round((active?.zoom||ST.zoomFactors?.[(()=>{try{return new URL(active?.url).hostname}catch{return ""}})()]||1)*100)+"%")); for(const [label,delta] of [["−",-.1],["100%",0],["+",.1]]) {const b=mk("button","chip-btn",label);b.onclick=()=>window.argon.zoom(delta);row.append(b);}
      body.replaceChildren(row,...Object.entries(ST.zoomFactors||{}).map(([host,factor])=>{const r=mk("div","prow");r.append(mk("span","",host+" "+Math.round(factor*100)+"%"),btn("close","Reset",async()=>{await window.argon.resetSiteZoom(host);ST=await window.argon.getState();openDrawer("zoom");}));return r;}));
    } else if (kind === "searchConfig") {
      $("panelTitle").textContent="Search engines and shortcuts";
      const providers=structuredClone(ST.settings.customProviders||[]), shortcuts=structuredClone(ST.siteShortcuts||[]);
      const select=mk("select","field");
      const paint=()=>{
        select.replaceChildren(...[["duckduckgo","DuckDuckGo"],["google","Google"],["bing","Bing"],["brave","Brave"],["kagi","Kagi"],...providers.map(x=>["custom:"+x.kw,x.name])].map(([id,name])=>{const o=mk("option","",name);o.value=id;return o;}));select.value=ST.settings.searchEngine;
        body.replaceChildren(mk("label","","Default provider"),select);
        for (const [label,arr] of [["Custom providers",providers],["Site shortcuts",shortcuts]]) {
          body.append(mk("h3","",label));
          for (const item of arr) {
            const row=mk("div","prow"); for (const key of ["name","kw","url"]) {const field=mk("input","field");field.value=item[key];field.setAttribute("aria-label",key);field.oninput=()=>item[key]=field.value;row.append(field);}
            row.append(btn("close","Remove",()=>{arr.splice(arr.indexOf(item),1);paint();}));body.append(row);
          }
          const add=mk("button","chip-btn","Add "+label);add.onclick=()=>{arr.push({name:"",kw:"",url:"https://example.com/?q=%s"});paint();};body.append(add);
        }
        const save=mk("button","chip-btn","Save search configuration");save.onclick=async()=>{if(await window.argon.saveSearchConfig({providers,shortcuts})){await window.argon.saveSetting("searchEngine",select.value||"duckduckgo");closeModals();}else showToast("Enter unique keywords, names and HTTPS templates containing %s");};body.append(save);
      };paint();
    }
  });
}

function openFolderDialog(mode) {
  folderDialogMode = mode;
  $("folderDialogTitle").textContent = mode === "tabGroup" ? "New Tab Group" : "New Pin Folder / Live Folder";
  $("folderName").value = ""; $("folderFeed").value = ""; $("folderFeed").hidden = mode === "tabGroup";
  openModal("folderBack", () => $("folderName").focus());
}
$("folderOk").onclick = () => {
  const name = $("folderName").value.trim() || (folderDialogMode === "tabGroup" ? "Group" : "Folder");
  if (folderDialogMode === "tabGroup") window.argon.addTabGroup(name, QUICK_COLORS[ST.tabGroups.length % QUICK_COLORS.length], ST.activeTabId ? [ST.activeTabId] : []);
  else window.argon.addPinFolder(name, $("folderFeed").value.trim());
  closeModals();
};

function openSpaceDialog(existingSpace) {
  editingSpaceId = existingSpace ? existingSpace.id : null;
  $("spaceDialogTitle").textContent = existingSpace ? "Edit Space" : "New Space";
  $("spaceOk").textContent = existingSpace ? "Save Changes" : "Create Space";
  $("spaceName").value = existingSpace ? existingSpace.name : "";
  $("spaceEmoji").value = existingSpace ? (existingSpace.emoji || "") : "⚡";
  chosenColor = existingSpace ? (existingSpace.color || "#475E75") : "#475E75";
  $("spaceColorWheel").value = chosenColor;
  isolated = existingSpace ? !!existingSpace.isolated : false;
  $("spaceSeg").querySelectorAll("button").forEach(b => b.classList.toggle("active", (b.dataset.v === "1") === isolated));
  buildSpaceControls();
  if ($("spaceEmojiQuick") && !$("spaceEmojiQuick").querySelector(".ip-trigger")) {
    const ipBtn = dsButton("Browse Icons…", "secondary", () => openIconPicker((name) => { $("spaceEmoji").value = name; }), { className: "ip-trigger" });
    $("spaceEmojiQuick").append(ipBtn);
  }
  openModal("spaceBack", () => $("spaceName").focus());
}

function openFindBar() { $("findBar").hidden = false; $("findInput").focus(); $("findInput").select(); }
function closeFindBar() { $("findBar").hidden = true; $("findCount").textContent = ""; window.argon.stopFind(); }
$("findInput").oninput = () => { const q = $("findInput").value; if (q) window.argon.findInPage(q, { forward: true, findNext: false }); else { $("findCount").textContent = ""; window.argon.stopFind(); } };
$("findInput").onkeydown = e => { if (e.key === "Enter") window.argon.findInPage($("findInput").value, { forward: !e.shiftKey, findNext: true }); else if (e.key === "Escape") closeFindBar(); };
$("findNext").onclick = () => window.argon.findInPage($("findInput").value, { forward: true, findNext: true });
$("findPrev").onclick = () => window.argon.findInPage($("findInput").value, { forward: false, findNext: true });
$("findClose").onclick = closeFindBar;

function openModal(id, after) { closeModals(); $(id).classList.add("open"); window.argon.setOverlayOpen(true); if (after) after(); }
let addressTarget = null;
function editActiveAddress() {
  const tab = ST.tabs.find(t => t.id === ST.activeTabId);
  if (!tab) return;
  openModal("paletteBack", () => {
    clearTimeout(palTimer);
    addressTarget = tab.id;
    const field = $("pin");
    field.value = tab.url || "";
    items = [];
    $("plist").replaceChildren(mk("div", "sdesc", "Enter to open in this tab · Esc to cancel"));
    field.focus();
    field.select();
  });
}
function closeModals() {
  addressTarget = null;
  ["paletteBack", "spaceBack", "panelBack", "readerBack", "folderBack", "onboardBack", "shieldBack", "customCssBack", "profileBack", "profileStartupBack", "authModalBack", "p3DialogBack", "customizeDockBack", "extPermBack", "extDetailBack", "iconPickerBack"].forEach(id => {
    if ($(id)) $(id).classList.remove("open");
  });
  window.argon.setOverlayOpen(false);
}

/* Unified Command Bar (Ctrl+K / Ctrl+L — Issue 6) */
function openPalette() { openModal("paletteBack", () => { $("pin").value = ""; $("pin").focus(); renderPalette(""); }); }
let palTimer = 0;
async function renderPalette(q) {
  const ql = q.trim().toLowerCase(); items = [];
  const isCmdMode = ql.startsWith(">");
  if (ql && !isCmdMode) {
    const url = resolveUrl(q);
    items.push({ cat: "Navigate", l: `Go / Search: ${q.trim()}`, h: "Enter", run: () => window.argon.createTab(url, { active: true }) });
  }
  if (!isCmdMode) {
    for (const t of ST.tabs) {
      if (!ql || (t.title || "").toLowerCase().includes(ql) || (t.url || "").toLowerCase().includes(ql)) {
        const spName = ST.spaces.find(s => s.id === t.spaceId)?.name || "";
        items.push({ cat: spName || "Tab", l: t.title || t.url, h: "Switch Tab", run: () => window.argon.activateTab(t.id) });
      }
    }
  }
  for (const { cmd, avail } of searchCommands(q)) {
    items.push({
      cat: cmd.category,
      l: cmd.title,
      h: avail ? (cmd.shortcut || cmd.desc) : "Requires Web Page",
      disabled: !avail,
      run: () => {
        if (!avail) { showToast(`"${cmd.title}" requires an active web page`); return; }
        cmd.run();
      }
    });
  }
  sel = 0; paintPalette();
  if (!isCmdMode && ql.length >= 2) {
    clearTimeout(palTimer);
    palTimer = setTimeout(async () => {
      const sugg = await window.argon.suggest(q);
      if (addressTarget !== null || $("pin").value.trim().toLowerCase() !== ql) return;
      sugg.forEach(s => items.push({
        cat: s.kind === "bookmark" ? "Bookmark" : (s.kind === "history" ? "History" : "Search"),
        l: s.label,
        h: s.sub || "Suggestion",
        run: () => s.kind === "cmd" ? runBarCommand(s.id) : window.argon.createTab(s.url || resolveUrl(s.query || s.label), { active: true })
      }));
      paintPalette();
    }, 150);
  }
}
function paintPalette() {
  $("plist").replaceChildren(...items.slice(0, 36).map((it, i) => {
    const r = mk("div", "prow" + (i === sel ? " sel" : "") + (it.disabled ? " disabled" : ""));
    const left = mk("div", "prow-left");
    if (it.cat) left.append(mk("span", "pcat", it.cat));
    left.append(mk("span", "ptitle", it.l));
    r.append(left, mk("span", "", it.h));
    r.onclick = () => { closeModals(); it.run(); }; return r;
  }));
}
$("pin").oninput = e => { if (addressTarget === null) renderPalette(e.target.value); };
$("pin").onkeydown = e => {
  if (e.isComposing || e.keyCode === 229) { e.stopPropagation(); return; }
  if (addressTarget !== null) {
    if (e.key === "Escape") closeModals();
    if (e.key === "Enter") {
      e.preventDefault();
      const tab = ST.tabs.find(t => t.id === addressTarget && t.id === ST.activeTabId);
      const value = e.target.value.trim();
      closeModals();
      if (tab && value && value !== tab.url) window.argon.navigateTab(tab.id, resolveUrl(value));
    }
    return;
  }
  if (e.key === "ArrowDown") { sel = Math.min(sel + 1, items.length - 1); paintPalette(); e.preventDefault(); }
  else if (e.key === "ArrowUp") { sel = Math.max(sel - 1, 0); paintPalette(); e.preventDefault(); }
  else if (e.key === "Enter" && items[sel]) { const it = items[sel]; closeModals(); it.run(); }
  else if (e.key === "Escape") closeModals();
};

function buildSpaceControls() {
  $("spaceColors").replaceChildren(...QUICK_COLORS.map(c => {
    const b = mk("button", "color-swatch" + (c.toLowerCase() === chosenColor.toLowerCase() ? " active" : ""));
    b.style.background = c; b.onclick = () => { chosenColor = c; $("spaceColorWheel").value = c; buildSpaceControls(); }; return b;
  }));
  $("spaceEmojiQuick").replaceChildren(...QUICK_EMOJIS.map(em => {
    const b = mk("button", "emoji-btn", em); b.type = "button"; b.onclick = () => { $("spaceEmoji").value = em; }; return b;
  }));
}
buildSpaceControls();
$("spaceColorWheel").oninput = e => { chosenColor = e.target.value; buildSpaceControls(); };
$("spaceSeg").onclick = e => {
  const b = e.target.closest("button"); if (!b) return;
  $("spaceSeg").querySelectorAll("button").forEach(x => x.classList.toggle("active", x === b));
  isolated = b.dataset.v === "1";
};
$("spaceOk").onclick = () => {
  const name = $("spaceName").value.trim() || "Space";
  const emoji = $("spaceEmoji").value.trim();
  if (editingSpaceId) window.argon.updateSpace(editingSpaceId, { name, color: chosenColor, emoji, isolated });
  else window.argon.addSpace(name, chosenColor, emoji, isolated);
  closeModals();
};

/* Markdown Formatter for Reading Mode */
function renderMarkdownInto(container, md) {
  const frag = document.createDocumentFragment();
  const lines = String(md || "").split(/\r?\n/);
  let inCode = false, codeBuf = [], listEl = null;
  const flushList = () => { if (listEl) { frag.append(listEl); listEl = null; } };
  for (const line of lines) {
    if (/^```/.test(line)) {
      flushList();
      if (!inCode) { inCode = true; codeBuf = []; }
      else { frag.append(mk("pre", "", codeBuf.join("\n"))); inCode = false; }
      continue;
    }
    if (inCode) { codeBuf.push(line); continue; }
    if (!line.trim()) { flushList(); continue; }
    const hm = line.match(/^(#{1,4})\s+(.*)$/);
    if (hm) { flushList(); frag.append(mk("h" + hm[1].length, "", hm[2])); continue; }
    if (/^>\s+/.test(line)) { flushList(); frag.append(mk("blockquote", "", line.replace(/^>\s+/, ""))); continue; }
    if (/^[-*+]\s+/.test(line)) {
      if (!listEl) listEl = mk("ul", "");
      listEl.append(mk("li", "", line.replace(/^[-*+]\s+/, "")));
      continue;
    }
    flushList();
    frag.append(mk("p", "", line));
  }
  flushList();
  container.replaceChildren(frag);
}


let iconPickerCallback = null;
function openIconPicker(onPick) {
  iconPickerCallback = onPick;
  if ($("iconPickerSearch")) $("iconPickerSearch").value = "";
  renderIconPickerGrid("");
  openModal("iconPickerBack", () => $("iconPickerSearch")?.focus());
}
function renderIconPickerGrid(query) {
  const grid = $("iconPickerGrid");
  if (!grid || typeof searchMaterialIcons !== "function") return;
  const list = searchMaterialIcons(query).slice(0, 120);
  grid.replaceChildren(...list.map(item => {
    const b = mk("button", "icon-picker-cell");
    b.type = "button";
    b.title = `${item.name} (${item.category})`;
    b.setAttribute("aria-label", item.name.replace(/_/g, " "));
    b.append(icon(item.name, { size: 20 }), mk("span", "ip-lbl", item.name.replace(/_/g, " ")));
    b.onclick = () => {
      const cb = iconPickerCallback;
      iconPickerCallback = null;
      closeModals();
      if (cb) cb(item.name);
    };
    return b;
  }));
}

/* Wire Buttons */
[["back", "back", () => window.argon.nav("back")],
 ["fwd", "forward", () => window.argon.nav("forward")],
 ["reload", "reload", () => window.argon.nav("reload")],
 ["foldBtn", "panelLeft", () => { delete document.body.dataset.hoverReveal; window.argon.saveSetting("layout", ST.settings.layout === "icons" ? "sidebar" : "icons"); }],
  ["tBack", "back", () => window.argon.nav("back")],
 ["tFwd", "forward", () => window.argon.nav("forward")],
 ["tReload", "reload", () => window.argon.nav("reload")],
 ["tSplit", "split", () => window.argon.toggleSplit()],
 ["tCmd", "search", openPalette],
 ["tCog", "settings", () => window.argon.createTab("argon://settings", { active: true })],
 ["ramIcon", "bolt", null], 
 ["pdfIcon", "pdf", null],
 ["toolsIcon", "tools", null],
 ["dockMenuIcon", "dock", null],
 ["splitIcon", "split", null],
 ["searchIcon", "search", null],
 ["cogIcon", "settings", null],
 ["extDockIcon", "extension", null],
 ["customizeDockIcon", "tune", null],
 ["tCustomize", "tune", openCustomizeDockModal],
 ["gBack", "back", () => window.argon.glanceNav("back")],
 ["gFwd", "forward", () => window.argon.glanceNav("forward")],
 ["gReload", "reload", () => window.argon.glanceNav("reload")],
 ["mediaPrev", "prev", () => cycleMediaTab(-1)],
 ["mediaNext", "next", () => cycleMediaTab(1)],
 ["pdfRotate", "rotate", () => { pdfRot = (pdfRot + 90) % 360; renderPdfViewer(); }],
 ["pdfDark", "dark", () => { pdfInverted = !pdfInverted; renderPdfViewer(); }],
 ["pdfPrintBtn", "print", () => window.print()]
].forEach(([id, ic, fn]) => { if (!$(id)) return; const isDock = /Icon$/.test(id); $(id).replaceChildren(icon(ic, { size: isDock ? 20 : 16 })); if (typeof fn === "function") $(id).onclick = fn; });

$("profileBtn").onclick = openProfileMenu;
$("topProfileBtn").onclick = openProfileMenu;
$("newWinBtn").onclick = () => window.argon.newWindow();
$("foldedSpacePill").onclick = () => {
  if (!ST) return;
  if (!ST.spaces.length) { openSpaceDialog(null); return; }
  if (ST.spaces.length === 1) { openSpaceDialog(ST.spaces[0]); return; }
  const idx = ST.spaces.findIndex(s => s.id === ST.currentSpace);
  window.argon.switchSpace(ST.spaces[(idx + 1) % ST.spaces.length].id);
};
$("foldedSpacePill").oncontextmenu = e => {
  const sp = ST?.spaces?.find(s => s.id === ST.currentSpace);
  if (sp) openSpaceContextMenu(e, sp);
};


$("dockMenuBtn").onclick = openDockQuickMenu;
$("ramBtn").onclick = () => window.argon.freeRamNow();
$("pdfBtn").onclick = () => window.argon.openPdfTools();
$("splitBtn").onclick = () => window.argon.toggleSplit();
$("extDockBtn").onclick = () => { activeSettingsSection = "Extensions"; window.argon.createTab("argon://settings", { active: true }); };
$("pill").onclick = openPalette;
$("cog").onclick = () => window.argon.createTab("argon://settings", { active: true });
$("customizeDockBtn").onclick = openCustomizeDockModal;
$("customizeDockClose").onclick = closeModals;
$("profileAvatar").onclick = openProfileMenu;
$("profileStatusBtn").onclick = openProfileStatusMenu;

$("shieldClose").onclick = closeModals;
$("sbBmAdd").onclick = () => window.argon.toggleBookmark();
$("cwsInstallBtn").onclick = () => { if (detectedCwsId) startStoreInstallWithPrompt(detectedCwsId); };
$("extPermClose").onclick = () => { if (pendingStagedExt) { window.argon.cancelStagedExtension(pendingStagedExt.stageId); pendingStagedExt = null; } closeModals(); };
$("extPermCancelBtn").onclick = () => { if (pendingStagedExt) { window.argon.cancelStagedExtension(pendingStagedExt.stageId); pendingStagedExt = null; } closeModals(); };
$("extPermConfirmBtn").onclick = async () => {
  if (!pendingStagedExt) return;
  const stg = pendingStagedExt; pendingStagedExt = null;
  closeModals();
  await window.argon.confirmStagedExtension(stg.stageId);
};
$("extDetailClose").onclick = closeModals;
$("gPromote").onclick = () => window.argon.promoteGlance();
$("gClose").onclick = () => window.argon.closeGlance();
$("glanceBack").onclick = e => { if (e.target === $("glanceBack")) window.argon.closeGlance(); };
$("newTabRow").onclick = () => window.argon.createTab("argon://newtab", { active: true });
$("tNew").onclick = () => window.argon.createTab("argon://newtab", { active: true });
// One set of window controls, in the shared title strip (Issue #39). The dot is drawn
// in CSS, so these carry no glyph.
for (const [id, action] of [["wMin", "min"], ["wMax", "max"], ["wClose", "close"]]) {
  if ($(id)) $(id).onclick = () => window.argon.winControl(action);
}
$("panelClose").onclick = closeModals;

// Phase 3 banner & modal button wiring
$("mcpBannerStopBtn").onclick = () => { if (currentMcpBannerClientId) window.argon.revokeMcpClient(currentMcpBannerClientId); };
$("handoffOpenBtn").onclick = () => { if (currentHandoffMsgId) window.argon.acceptIncomingHandoff(currentHandoffMsgId); };
$("handoffDismissBtn").onclick = () => { if (currentHandoffMsgId) window.argon.dismissIncomingHandoff(currentHandoffMsgId); };
$("p3DialogClose").onclick = closeModals;
$("authModalClose").onclick = () => { authRetryFn = null; closeModals(); };
$("authOsBtn").onclick = async () => {
  $("authModalError").hidden = true;
  const res = await window.argon.unlockWithOs("Confirm protected action in Argon Browser");
  if (res?.ok) {
    const fn = authRetryFn; authRetryFn = null;
    closeModals();
    if (fn) await fn();
  } else {
    $("authModalError").textContent = res?.error || "OS verification cancelled or failed.";
    $("authModalError").hidden = false;
  }
};
$("authPassBtn").onclick = async () => {
  $("authModalError").hidden = true;
  const res = await window.argon.unlockWithPassphrase($("authPassInput").value);
  if (res?.ok) {
    const fn = authRetryFn; authRetryFn = null;
    $("authPassInput").value = "";
    closeModals();
    if (fn) await fn();
  } else {
    $("authModalError").textContent = res?.error || "Incorrect passphrase.";
    $("authModalError").hidden = false;
  }
};
$("authPassInput").onkeydown = e => { if (e.key === "Enter") $("authPassBtn").click(); };

$("readerClose").onclick = closeModals;

["paletteBack", "spaceBack", "panelBack", "readerBack", "folderBack", "shieldBack", "customCssBack", "profileBack", "authModalBack", "p3DialogBack", "customizeDockBack", "extPermBack", "extDetailBack", "iconPickerBack"].forEach(id => {
  $(id).onclick = e => {
    if (e.target === $(id)) {
      if (id === "customCssBack" && ccCurrentHost) window.argon.clearPreviewCustomCss(ccCurrentHost);
      closeModals();
    }
  };
});
document.addEventListener("keydown", e => {
  if (e.key === "Escape") {
    if (ST?.glance?.open) window.argon.closeGlance();
    if ($("customCssBack").classList.contains("open") && ccCurrentHost) window.argon.clearPreviewCustomCss(ccCurrentHost);
    closeModals();
    closeFindBar();
    hideCtxMenu();
  }
});

setInterval(async () => {
  const cur = ST?.tabs?.find(t => t.id === ST.activeTabId);
  if (cur && cur.url === "argon://settings" && activeSettingsSection === "Memory" && !document.hidden && !$("smain").contains(document.activeElement)) {
    currentRamMB = await window.argon.getRamUsage();
    renderSettingsPage();
  }
}, 4000);

window.argon.onState(s => { ST = s; if (addressTarget !== null && s.activeTabId !== addressTarget) closeModals(); if ($("panelBack").classList.contains("open") && $("panelTitle").textContent === "Downloads") renderDownloads(); scheduleRender(); });
document.addEventListener("focusin",e=>window.argon.chromeEditing(!!e.target.closest("input,textarea,[contenteditable=true]")));
document.addEventListener("focusout",()=>window.argon.chromeEditing(false));
window.argon.onCommand((cmd, payload) => {
  if (cmd === "saveWord") convertPdf(true);
  else if (cmd === "editAddress") editActiveAddress();
  else if (cmd === "palette") openPalette();
  else if (cmd === "find") openFindBar();
  else if (cmd === "panel") openDrawer(payload);
  else if (cmd === "onboarding") openOnboarding();
  else if (cmd === "profileStartup") openProfileStartupModal();
  else if (cmd === "cwsInstall" && payload) startStoreInstallWithPrompt(payload);
});
window.argon.onProgress(({ id, pct }) => {
  const f = document.querySelector(`.tab-item[data-id="${id}"] .progress`);
  if (f) f.style.width = pct + "%";
});
window.argon.onToast(showToast);
window.argon.onFindResult(res => { if (res) $("findCount").textContent = `${res.activeMatchOrdinal || 0}/${res.matches || 0}`; });
window.argon.onReaderData(data => {
  $("readerTitle").textContent = data.title || "Reading Mode";
  const body = $("readerBody");
  if (data.isMarkdown) renderMarkdownInto(body, data.text || "");
  else body.replaceChildren(mk("h1", "", data.title || ""), ...(data.blocks || []).map(b => mk(b.tag, "", b.text)));
  $("readerBack").classList.add("open");
});
window.argon.onPdfData(data => {
  readingPages = null;
  pdfMode = "native";
  pdfInverted = false;
  $("pdfModeSeg").querySelectorAll("button").forEach(b => b.classList.toggle("active", b.dataset.m === pdfMode));
  $("pdfSanAiBody").replaceChildren();
  $("pdfSanAiBody").renderedPages = null;
  if (ST) ST.pdfTab = data;
  renderPdfViewer();
});

window.argon.getState().then(async s => {
  ST = s;
  currentRamMB = await window.argon.getRamUsage().catch(() => 0);
  render();
});


// Loop 4: Drag-and-Drop PDF support + "Open in Argon" downloaded PDF banner
if ($("pdfDropIcon")) $("pdfDropIcon").replaceChildren(icon("pdf", { size: 24 }));
if ($("pdfDlOpenBtn")) {
  $("pdfDlOpenBtn").onclick = () => {
    if (ST?.lastPdfDownload?.savePath) window.argon.openPdfPath(ST.lastPdfDownload.savePath);
  };
}
let pdfDragDepth = 0;
window.addEventListener("dragenter", (e) => {
  if (e.dataTransfer && [...(e.dataTransfer.types || [])].includes("Files")) {
    pdfDragDepth++;
    if ($("pdfDropOverlay")) $("pdfDropOverlay").hidden = false;
  }
});
window.addEventListener("dragover", (e) => {
  if (e.dataTransfer && [...(e.dataTransfer.types || [])].includes("Files")) {
    e.preventDefault();
  }
});
window.addEventListener("dragleave", () => {
  pdfDragDepth = Math.max(0, pdfDragDepth - 1);
  if (pdfDragDepth === 0 && $("pdfDropOverlay")) $("pdfDropOverlay").hidden = true;
});
window.addEventListener("drop", (e) => {
  e.preventDefault(); // SEC-02: block default navigate-to-file for ALL drops
  pdfDragDepth = 0;
  if ($("pdfDropOverlay")) $("pdfDropOverlay").hidden = true;
  const files = [...(e.dataTransfer?.files || [])];
  const pdf = files.find(f => /\.pdf$/i.test(f.name || "") || f.type === "application/pdf");
  if (!pdf) return;
  const fp = window.argon.getPathForFile(pdf);
  if (fp) window.argon.openPdfPath(fp);
  else showToast("Could not resolve dropped PDF file path");
});

// Loop 5: Searchable Material Symbols Icon Picker modal + repaint when self-hosted font finishes loading
if ($("iconPickerClose")) $("iconPickerClose").onclick = closeModals;
if ($("iconPickerSearch")) $("iconPickerSearch").oninput = (e) => renderIconPickerGrid(e.target.value);
window.addEventListener("argon:materialFontReady", () => {
  render();
  if ($("pdfDropIcon")) $("pdfDropIcon").replaceChildren(icon("pdf", { size: 24 }));
});

// Fix 4: Double-click top drag strip to maximize / restore window
if ($("windowDragStrip")) {
  $("windowDragStrip").ondblclick = (e) => { if (e.target === $("windowDragStrip")) window.argon.winControl("max"); };
}
