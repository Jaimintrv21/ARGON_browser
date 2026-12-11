const $ = id => document.getElementById(id);
const QUICK_COLORS = ["#ffffff", "#a1a1aa", "#3b82f6", "#22c55e", "#f97316", "#ef4444", "#ec4899"];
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
let chosenColor = "#3b82f6";
let editingSpaceId = null;
let editingProfileId = null;
let profileChosenColor = "#3b82f6";
let rafQueued = false;
let activeSettingsSection = "Appearance";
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

function hexLuminance(hex) {
  const m = String(hex || "").replace("#", "");
  if (m.length !== 6) return 0.1;
  return (0.2126 * parseInt(m.slice(0, 2), 16) + 0.7152 * parseInt(m.slice(2, 4), 16) + 0.0722 * parseInt(m.slice(4, 6), 16)) / 255;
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
  if (cmdId === "pdf") window.argon.openPdfDialog();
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
  else if (cmdId === "devtools") window.argon.openDevTools();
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
  { id: "layout.toggleFold", title: "Fold / Unfold Sidebar", desc: "Toggle compact 56px icon rail vs expanded sidebar", category: "Layout", shortcut: "Ctrl+B", keywords: "fold collapse expand sidebar rail", run: () => { delete document.body.dataset.hoverExpanded; window.argon.saveSetting("layout", ST?.settings?.layout === "icons" ? "sidebar" : "icons"); } },
  { id: "split", title: "Toggle Split View", desc: "View two tabs side-by-side in one workspace", category: "Layout", shortcut: "Alt+S", keywords: "split view side by side", run: () => window.argon.toggleSplit() },
  { id: "layout.fullscreen", title: "Toggle Edge-to-Edge Fullscreen", desc: "Hide all browser chrome and expand page fullscreen", category: "Layout", shortcut: "F11", keywords: "fullscreen cinema", run: () => window.argon.winControl("fullscreen") },
  { id: "space.new", title: "Create New Space", desc: "Create a custom Space with optional cookie isolation", category: "Spaces & Profiles", shortcut: "", keywords: "new space workspace", run: () => openSpaceDialog(null) },
  { id: "profile.new", title: "Create New Browser Profile", desc: "Create an isolated profile with separate storage and settings", category: "Spaces & Profiles", shortcut: "", keywords: "new browser profile account", run: () => openProfileDialog(null) },
  { id: "nav.bookmarks", title: "Open Bookmarks", desc: "Browse and search saved bookmarks", category: "Navigation", shortcut: "Ctrl+D", keywords: "bookmarks favorites", run: () => openDrawer("bookmarks") },
  { id: "nav.history", title: "Open Browsing History", desc: "Search and manage local browsing history", category: "Navigation", shortcut: "Ctrl+H", keywords: "history visited", run: () => openDrawer("history") },
  { id: "nav.downloads", title: "Open Downloads", desc: "View and manage active and completed downloads", category: "Navigation", shortcut: "Ctrl+J", keywords: "downloads files", run: () => openDrawer("downloads") },
  { id: "settings", title: "Open Settings", desc: "Configure Appearance, Layout, RAM, Profiles & Shortcuts", category: "Navigation", shortcut: "Ctrl+,", keywords: "settings preferences options", run: () => window.argon.createTab("argon://settings", { active: true }) },
  { id: "pdf", title: "Open PDF Viewer (SAN AI Font)", desc: "Open a PDF with native view and SAN AI typography reflow", category: "Page Tools", shortcut: "Ctrl+O", keywords: "pdf viewer san ai font", run: () => window.argon.openPdfDialog() },
  { id: "page.customCss", title: "Custom CSS for Current Website", desc: "Edit and live-preview custom CSS scoped to this domain", category: "Page Tools", shortcut: "", keywords: "custom css style theme website", isAvailable: hasActiveWebTab, run: () => openCustomCssModal() },
  { id: "reader", title: "Reading Mode & Site Markdown", desc: "Extract clean article text or Markdown from active page", category: "Page Tools", shortcut: "Alt+R", keywords: "reading mode reader markdown", isAvailable: hasActiveWebTab, run: () => window.argon.toggleReader() },
  { id: "pip", title: "Picture-in-Picture", desc: "Pop out playing video into a floating always-on-top window", category: "Page Tools", shortcut: "Ctrl+Shift+P", keywords: "pip picture in picture floating video", isAvailable: hasActiveWebTab, run: () => window.argon.togglePiP() },
  { id: "translate", title: "Translate Current Page", desc: "Translate active webpage into your preferred language", category: "Page Tools", shortcut: "", keywords: "translate language", isAvailable: hasActiveWebTab, run: () => window.argon.translatePage(false) },
  { id: "capture", title: "Capture Page Screenshot", desc: "Save PNG capture to Pictures/Argon Captures", category: "Page Tools", shortcut: "Ctrl+Shift+C", keywords: "screenshot capture image png", isAvailable: hasActiveWebTab, run: () => window.argon.capturePage() },
  { id: "darken", title: "Darken Light Page", desc: "Toggle smart dark inversion on light-only websites", category: "Page Tools", shortcut: "", keywords: "darken dark mode invert", isAvailable: hasActiveWebTab, run: () => window.argon.toggleDarkenPage() },
  { id: "hide", title: "Hide Anything on Page", desc: "Click any page element to hide it permanently on this site", category: "Page Tools", shortcut: "Ctrl+Shift+H", keywords: "hide element zap blocker", isAvailable: hasActiveWebTab, run: () => window.argon.startHideElement() },
  { id: "freeram", title: "Free RAM Now", desc: "Sleep eligible background tabs and clear HTTP cache", category: "Page Tools", shortcut: "", keywords: "free ram memory sleep cleanup", run: () => window.argon.freeRamNow() },
  { id: "store", title: "Open Chrome Web Store", desc: "Browse and install Chrome extensions in Argon", category: "Page Tools", shortcut: "", keywords: "chrome web store extensions", run: () => window.argon.openChromeWebStore() },
  { id: "devtools", title: "Web Inspector (DevTools)", desc: "Open Chromium Developer Tools for active page", category: "Page Tools", shortcut: "F12", keywords: "devtools inspector console", isAvailable: hasActiveWebTab, run: () => window.argon.openDevTools() }
];

function getAllCommands() {
  const list = [...COMMAND_REGISTRY];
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

function applySettings(s) {
  for (const [k, v] of Object.entries(s)) {
    if (typeof v !== "object" && k !== "newTabWallImage") document.body.dataset[k] = String(v);
  }
  document.body.dataset.fullscreen = String(!!ST?.isFullscreen);
  document.documentElement.style.setProperty("--radius", (Number(s.cornerRadius) ?? 12) + "px");
  document.documentElement.style.setProperty("--card-pad", (Number(s.cardPadding) ?? 8) + "px");

  if (s.searchBarColor && /^#[0-9a-f]{6}$/i.test(s.searchBarColor)) {
    const lum = hexLuminance(s.searchBarColor);
    document.documentElement.style.setProperty("--searchbar-bg", s.searchBarColor);
    document.documentElement.style.setProperty("--searchbar-fg", lum > 0.5 ? "#111113" : "#f4f4f5");
    document.documentElement.style.setProperty("--searchbar-muted", lum > 0.5 ? "#52525b" : "#a1a1aa");
  } else {
    document.documentElement.style.removeProperty("--searchbar-bg");
    document.documentElement.style.removeProperty("--searchbar-fg");
    document.documentElement.style.removeProperty("--searchbar-muted");
  }

  if (s.layout === "sidebar") {
    const raw = Math.max(180, Math.min(420, Number(s.sidebarWidth) || 244));
    const maxAllowed = Math.max(180, Math.min(420, window.innerWidth - 480));
    $("sidebar").style.width = Math.min(raw, maxAllowed) + "px";
  } else if (s.layout === "icons" && document.body.dataset.hoverExpanded !== "true") {
    $("sidebar").style.width = "56px";
  }

  const nt = $("newtabView");
  nt.style.backgroundImage = ""; nt.style.backgroundColor = ""; nt.style.backgroundSize = "";
  if (s.newTabWall === "gradient") {
    nt.style.backgroundImage = s.theme === "light" ? "linear-gradient(145deg, #ffffff 0%, #e4e4e7 100%)" : "linear-gradient(145deg, #1b1b1e 0%, #0f0f11 100%)";
  } else if (s.newTabWall === "dots") {
    nt.style.backgroundImage = `radial-gradient(${s.theme === "light" ? "rgba(0,0,0,.11)" : "rgba(255,255,255,.10)"} 1px, transparent 1px)`;
    nt.style.backgroundSize = "20px 20px";
  } else if (s.newTabWall === "solid" && s.newTabWallColor) {
    nt.style.backgroundColor = s.newTabWallColor;
  } else if (s.newTabWall === "image" && s.newTabWallImage) {
    nt.style.backgroundImage = `url("${s.newTabWallImage}")`;
    nt.style.backgroundSize = "cover";
  }
}

window.addEventListener("resize", () => {
  if (ST?.settings?.layout === "sidebar") applySettings(ST.settings);
});

function visual(t) {
  const v = mk("span", "visual");
  if (t.isPrivate) { v.replaceChildren(icon("lock")); return v; }
  if (t.url === "argon://newtab") { v.replaceChildren(icon("globe")); return v; }
  if (t.url === "argon://settings") { v.replaceChildren(icon("settings")); return v; }
  if (t.url === "argon://pdf") { v.replaceChildren(icon("pdf")); return v; }
  if (ST.settings.tabDisplay === "letter") {
    v.classList.add("letter"); v.textContent = (t.title || "?")[0].toUpperCase();
  } else if (t.favicon && /^(https?|data):/.test(t.favicon)) {
    const i = new Image(); i.src = t.favicon; i.onerror = () => v.replaceChildren(icon("globe")); v.append(i);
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
  entries.push({ label: "Sleep Tab Now (Free RAM)", run: () => window.argon.sleepTabNow(t.id) });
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
  if (ST.spaces.length > 1) {
    entries.push({ label: `Delete Space "${s.name}"`, run: () => window.argon.deleteSpace(s.id) });
  }
  showCtxMenu(e.clientX, e.clientY, entries);
}

function renderTabRow(t, idx) {
  const keptAwake = isTabProtectedClient(t);
  const r = mk("div", "tab-item" + (t.id === ST.activeTabId ? " active" : "") + (t.sleeping ? " sleeping" : "") + (t.id === ST.splitTabId ? " split-peer" : "") + (t.isPrivate ? " private-tab" : "") + (keptAwake ? " never-sleep" : ""));
  r.dataset.id = t.id;
  r.title = (t.title || t.url || "New Tab") + (keptAwake ? " · Keep Awake active" : "");
  r.draggable = true;
  r.ondragstart = () => { draggedTabId = t.id; };
  r.ondragover = e => { e.preventDefault(); r.classList.add("drag-over"); };
  r.ondragleave = () => r.classList.remove("drag-over");
  r.ondrop = e => { e.preventDefault(); r.classList.remove("drag-over"); if (draggedTabId && draggedTabId !== t.id) window.argon.reorderTabs(draggedTabId, t.id); draggedTabId = null; };

  const pr = mk("div", "progress");
  pr.style.width = (t.progress || 0) + "%";
  r.append(pr, mk("span", "num", idx + 1), visual(t), mk("span", "title", t.title || "New Tab"));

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
  const dot = mk("span", "space-dot"); dot.style.background = s.color || "#ffffff";
  c.append(dot);
  if (s.emoji) c.append(mk("span", "space-em", s.emoji));
  c.append(document.createTextNode(s.name));
  c.title = `${s.name} (${s.isolated ? "Isolated cookies" : "Shared cookies"}) · Right-click to edit`;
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
    const pages = data.pages || [];
    $("pdfSanAiBody").replaceChildren(...pages.map(p => mk("p", "", p)));
  }
}

function renderProfileButtons() {
  const prof = ST?.activeProfile || { id: "default", name: "Personal", icon: "👤", color: "#ffffff" };
  for (const btnId of ["profileBtn", "topProfileBtn"]) {
    const el = $(btnId);
    if (!el) continue;
    const dot = mk("span", "space-dot");
    dot.style.background = prof.color || "#ffffff";
    el.replaceChildren(dot, mk("span", "", prof.icon || "👤"), mk("span", "profile-name", prof.name || "Personal"));
    el.title = `Profile: ${prof.name} · Click to switch or manage profiles`;
  }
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
  entries.push({ label: "+ New Browser Profile...", run: () => openProfileDialog(null) });
  entries.push({
    label: "Manage Profiles in Settings",
    run: () => {
      activeSettingsSection = "Profiles";
      window.argon.createTab("argon://settings", { active: true });
    }
  });
  showCtxMenu(rect.left, rect.bottom + 6, entries);
}

function render() {
  if (!ST) return;
  applySettings(ST.settings);
  renderProfileButtons();

  if (!ST.settings.onboarded && !$("onboardBack").classList.contains("open") && !$("profileStartupBack").classList.contains("open")) {
    openOnboarding();
  }

  // Folded rail active Space pill (Issue 1)
  const activeSpace = ST.spaces.find(s => s.id === ST.currentSpace) || ST.spaces[0];
  if (activeSpace && $("foldedSpacePill")) {
    $("foldedSpacePill").textContent = activeSpace.emoji || activeSpace.name[0].toUpperCase();
    $("foldedSpacePill").style.borderColor = activeSpace.color || "var(--chrome-border)";
    $("foldedSpacePill").title = `Space: ${activeSpace.name} · Click to cycle Space · Right-click to edit`;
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
  const spaceTabs = ST.tabs.filter(t => !t.pinned && t.spaceId === ST.currentSpace);
  const spGroups = ST.tabGroups.filter(g => g.spaceId === ST.currentSpace);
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

  const tabsEl = $("tabs"), L = $("liquid");
  tabsEl.replaceChildren(L, frag);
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

  const chips = ST.spaces.map(renderSpaceChip);
  const add = mk("button", "space-chip"); add.replaceChildren(icon("add")); add.title = "New Space";
  add.onclick = () => openSpaceDialog(null);
  chips.push(add);
  $("spaces").replaceChildren(...chips);

  renderPlayer();

  const cur = ST.tabs.find(t => t.id === ST.activeTabId);
  const bc = cur?.blockedCount || 0;
  $("shieldCount").hidden = bc === 0;
  $("shieldCount").textContent = bc > 99 ? "99+" : String(bc);

  const cwsMatch = cur?.url && cur.url.match(/chromewebstore\.google\.com\/detail\/[^/]+\/([a-p]{32})/i);
  detectedCwsId = cwsMatch ? cwsMatch[1].toLowerCase() : null;
  $("cwsBanner").hidden = !detectedCwsId;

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
    const anyModalOpen = ["paletteBack", "onboardBack", "customCssBack", "profileBack", "profileStartupBack"].some(id => $(id)?.classList.contains("open"));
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

function openProfileDialog(existingProfile) {
  editingProfileId = existingProfile ? existingProfile.id : null;
  $("profileDialogTitle").textContent = existingProfile ? "Edit Browser Profile" : "New Browser Profile";
  $("profileOk").textContent = existingProfile ? "Save Profile" : "Create Profile";
  $("profileName").value = existingProfile ? existingProfile.name : "";
  $("profileEmoji").value = existingProfile ? (existingProfile.icon || "👤") : "👤";
  profileChosenColor = existingProfile ? (existingProfile.color || "#3b82f6") : "#3b82f6";
  $("profileColorWheel").value = profileChosenColor;
  buildProfileControls();
  openModal("profileBack", () => $("profileName").focus());
}

$("profileOk").onclick = async () => {
  const name = $("profileName").value.trim() || "Profile";
  const iconStr = $("profileEmoji").value.trim() || "👤";
  if (editingProfileId) {
    await window.argon.updateProfile(editingProfileId, { name, icon: iconStr, color: profileChosenColor });
    showToast(`Updated profile "${name}"`);
  } else {
    await window.argon.createProfile(name, iconStr, profileChosenColor);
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
      const dot = mk("span", "space-dot"); dot.style.background = p.color || "#ffffff";
      left.append(dot, mk("span", "", `${p.icon || "👤"} ${p.name}`));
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

/* Smooth Debounced Hover Auto-Reveal when Folded (zero jitter/lag!) */
(() => {
  let enterT = 0, leaveT = 0;
  $("sidebar").addEventListener("mouseenter", () => {
    clearTimeout(leaveT);
    if (!ST?.settings?.sidebarAutoHide || ST.settings.layout !== "icons") return;
    if (document.body.dataset.hoverExpanded === "true") return;
    enterT = setTimeout(() => {
      document.body.dataset.hoverExpanded = "true";
      $("sidebar").style.width = (ST.settings.sidebarWidth || 244) + "px";
      window.argon.setHoverExpand(true);
    }, 120);
  });
  $("sidebar").addEventListener("mouseleave", () => {
    clearTimeout(enterT);
    if (!ST?.settings?.sidebarAutoHide || ST.settings.layout !== "icons") return;
    leaveT = setTimeout(() => {
      delete document.body.dataset.hoverExpanded;
      $("sidebar").style.width = "56px";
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
    { label: "Web Inspector (F12)", run: () => window.argon.openDevTools() }
  ]);
};

/* Ad & Tracker Shield Modal */
function openShieldModal() {
  openModal("shieldBack", () => {
    const cur = ST.tabs.find(t => t.id === ST.activeTabId);
    let host = "";
    try { if (cur?.url && /^https?:/.test(cur.url)) host = new URL(cur.url).hostname; } catch (e) {}
    $("shTabCount").textContent = String(cur?.blockedCount || 0);
    $("shTotalCount").textContent = String(ST.totalBlocked || 0);

    const rows = [
      { title: "Multi-Layer Ad & Tracker Blocker", desc: "Blocks 200+ ad/tracker networks, subdomain trackers & video ads", checked: !!ST.settings.adBlock, on: v => window.argon.saveSetting("adBlock", v) },
      { title: "Cosmetic Ad Hiding & YouTube Skip", desc: "Hides sponsored blocks, ad slots & skips YouTube video ads", checked: !!ST.settings.cosmeticAdBlock, on: v => window.argon.saveSetting("cosmeticAdBlock", v) },
      { title: "Strip Tracking Parameters", desc: "Removes utm_*, fbclid, gclid, mc_cid from URLs", checked: !!ST.settings.privacyStrip, on: v => window.argon.saveSetting("privacyStrip", v) }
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
      const paused = ST.adBlockPausedSites.includes(host);
      const r = mk("div", "srow");
      const t = mk("div"); t.append(mk("div", "stitle", host), mk("div", "sdesc", paused ? "Paused on this site" : "Protected"));
      const b = mk("button", "chip-btn" + (paused ? " active" : ""), paused ? "Resume" : "Pause Site");
      b.onclick = () => { window.argon.toggleSiteAdBlock(host); closeModals(); };
      r.append(t, b); box.append(r);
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

/* Resizable Sidebar */
(() => {
  let dragging = false;
  $("resizer").onmousedown = () => { if (ST?.settings?.layout === "sidebar") { dragging = true; document.body.style.cursor = "col-resize"; } };
  window.addEventListener("mousemove", e => {
    if (!dragging) return;
    const isRight = ST?.settings?.sidebarSide === "right";
    const maxAllowed = Math.max(180, Math.min(420, window.innerWidth - 480));
    const clamped = Math.max(180, Math.min(maxAllowed, isRight ? (window.innerWidth - e.clientX) : e.clientX));
    $("sidebar").style.width = clamped + "px"; window.argon.setSidebarWidth(clamped);
  });
  window.addEventListener("mouseup", () => {
    if (!dragging) return;
    dragging = false; document.body.style.cursor = "";
    window.argon.saveSetting("sidebarWidth", parseInt($("sidebar").style.width, 10) || 244);
  });
})();

/* PDF Viewer Controls */
$("pdfOpenBtn").onclick = () => window.argon.openPdfDialog();
$("pdfModeSeg").onclick = e => {
  const b = e.target.closest("button"); if (!b) return;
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
$("pdfExportBtn").onclick = () => {
  if (!ST?.pdfTab) return showToast("Open a PDF first");
  const html = (ST.pdfTab.pages || []).map(p => `<p>${p.replace(/</g, "&lt;")}</p>`).join("");
  window.argon.exportSanAiPdf(html, ST.pdfTab.title);
};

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
    name: "Layout & Developer",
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
const SETTINGS_SECTIONS = {
  "Appearance": [
    ["theme", "Theme", "Follow Windows theme, or force Dark or Light", "seg", [["dark", "Dark"], ["light", "Light"], ["system", "System"]]],
    ["glass", "Surface material", "Apple-style Liquid Glass, clean Translucent, Frosted (Mica), or Solid", "seg", [["liquid", "Liquid Glass"], ["translucent", "Translucent"], ["frosted", "Frosted"], ["solid", "Solid"]]],
    ["accentShade", "Monochrome shade", "Neutral white, graphite, silver, or warm charcoal", "seg", [["pure", "Pure"], ["graphite", "Graphite"], ["silver", "Silver"], ["warm", "Warm"]]],
    ["newTabWall", "New tab wall", "Customize your blank New Tab background", "seg", [["minimal", "Minimal"], ["gradient", "Gradient"], ["dots", "Dot Grid"], ["solid", "Color"], ["image", "Image"]]],
    ["wallPick", "Custom wall image or GIF", "Pick a PNG, JPG, WebP, or animated GIF wallpaper", "btn", "Choose Image / GIF", () => pickAndAnalyzeWallImage()],
    ["autoThemeFromWall", "Auto-pick theme from wall image", "Matches Dark/Light theme and readable search bar color from your wallpaper", "toggle"],
    ["searchBarColor", "New Tab search bar color", "Pick any color with the color wheel for the New Tab search bar", "colorWheel"],
    ["cornerRadius", "Corner radius", "Adjust page card and frame roundness", "seg", [[0, "0px"], [8, "8px"], [12, "12px"], [18, "18px"]]],
    ["cardPadding", "Page card padding", "Space around the floating page frame", "seg", [[0, "Edge"], [6, "Tight"], [8, "Default"], [14, "Wide"]]],
    ["fontFamily", "Interface font", "Typography used across Argon chrome", "seg", [["system", "System"], ["sans", "Sans"], ["serif", "Serif"], ["mono", "Mono"]]],
    ["uiDensity", "UI density", "Compact, Default, or Comfortable spacing", "seg", [["compact", "Compact"], ["default", "Default"], ["comfortable", "Comfy"]]],
    ["customScrollbar", "Custom minimal scrollbar", "Sleek 6px monochrome scrollbars in Argon and on every webpage", "toggle"],
    ["pressGive", "Tactile spring press", "Crisp spring press feedback on tabs, pins, and buttons", "toggle"],
    ["reduceMotion", "Reduce animations", "Disables all UI transitions and liquid tab glide", "toggle"]
  ],
  "Layout": [
    ["layout", "Tab positioning & layout", "Vertical sidebar, Compact 56px rail (Ctrl+B), or Horizontal Top tabs (Ctrl+Shift+S)", "seg", [["sidebar", "Vertical Sidebar"], ["icons", "Compact Rail"], ["top", "Top Tabs"]]],
    ["presetGroup", "Quick layout presets", "Apply Onboarding layout presets in one click", "presets"],
    ["sidebarSide", "Sidebar position", "Dock the vertical sidebar on the left or right", "seg", [["left", "Left"], ["right", "Right"]]],
    ["sidebarAutoHide", "Hover auto-reveal when folded", "Smoothly expands folded rail on hover (debounced, zero jitter)", "toggle"],
    ["roundedCard", "Rounded page card", "Float web content inside a rounded card", "toggle"],
    ["tabDisplay", "Tabs and pins display", "Show site icon + title, icons only, or single-letter monograms", "seg", [["both", "Icon + title"], ["favicon", "Icons"], ["letter", "Letters"]]],
    ["bookmarksMode", "Bookmarks display", "Show bookmarks in Top Bar, directly in the Sidebar, or Hidden", "seg", [["off", "Hidden"], ["bar", "Top Bar"], ["sidebar", "Sidebar"]]],
    ["readProgress", "Reading progress fill", "Active tab subtly fills as you scroll down a page", "toggle"],
    ["tabNumbers", "Show tab numbers", "Numeric badges (1–9) for Ctrl+1..9 switching", "toggle"],
    ["mediaBar", "Player", "Show minimal swipeable Player card for audio/video tabs", "toggle"]
  ],
  "Performance & RAM": [
    ["ramLive", "Current browser RAM usage", "Total working set across Argon and open Chromium tabs", "ramStat"],
    ["lowRamMode", "Aggressive Low-RAM Mode", "Max 4 renderer processes, 192 MB V8 heap cap, and faster tab sleeping", "toggle"],
    ["killPageAnimations", "Kill webpage animations", "Disables CSS animations & transitions on webpages to save RAM/CPU", "toggle"],
    ["lazyLoadMedia", "Lazy-load webpage images & iframes", "Defers offscreen images and embeds on every page until scrolled", "toggle"],
    ["sleepMinutes", "Sleep idle tabs", "Unload unused background tabs to free memory", "seg", [[2, "2 min"], [5, "5 min"], [15, "15 min"], [30, "30 min"], [0, "Never"]]],
    ["dimSleep", "Dim sleeping tabs", "Visually soften unloaded tabs in the tab list", "toggle"],
    ["keepAwakeInput", "Never Sleep / Keep Awake websites", "Protected websites and tabs stay active in memory (increases RAM usage)", "keepAwakeInput"],
    ["autoCloseEnabled", "Automatic tab closing", "Automatically close eligible inactive tabs (protects Pinned, Never Sleep, Audio, PiP & Downloads)", "toggle"],
    ["autoCloseMinutes", "Inactivity duration before closing", "Close eligible untouched tabs after this duration", "seg", [[30, "30m"], [60, "1h"], [180, "3h"], [360, "6h"], [720, "12h"], [1440, "24h"]]],
    ["autoCloseCustom", "Custom inactivity duration (minutes)", "Enter any custom minute threshold (e.g. 45 or 90)", "autoCloseCustom"],
    ["closeInactiveBtn", "Manual inactive tab cleanup", "Close eligible inactive tabs immediately (recoverable via Ctrl+Shift+T)", "closeInactiveBtn"],
    ["freeRamBtn", "Free RAM now", "Immediately sleep all eligible background tabs and clear HTTP cache", "btn", "Free RAM Now", () => window.argon.freeRamNow()]
  ],
  "Profiles": [
    ["newProfileBtn", "Create a new Browser Profile", "Separate cookies, history, bookmarks, extensions, Custom CSS, and windows", "btn", "New Profile", () => openProfileDialog(null)],
    ["askProfileStartup", "Ask which profile to use at startup", "Show the profile picker window when launching Argon with 2+ profiles", "askProfileToggle"]
  ],
  "Tabs & Spaces": [
    ["glanceTrigger", "Peek at a link (Glance)", "Open a link in a floating in-window panel over the page", "seg", [["shift", "Shift+Click"], ["alt", "Alt+Click"], ["off", "Off"]]],
    ["newSpaceBtn", "Create a new Space", "Add a custom Space with any color, emoji, and optional cookie isolation", "btn", "New Space", () => openSpaceDialog(null)],
    ["addPinFolderBtn", "Pin folders & Live folders", "Group pins into collapsible folders or subscribe to an RSS/Atom feed", "btn", "New Folder", () => openFolderDialog("pinFolder")],
    ["addTabGroupBtn", "Tab groups", "Create a named, collapsible tab group in the current Space", "btn", "New Group", () => openFolderDialog("tabGroup")],
    ["tipSpaces", "Power tab & space controls", "Right-click any Space chip to rename, recolor, or toggle isolation. Drag tabs to reorder, or right-click any tab to Keep Awake, Customize CSS, Duplicate, Sleep, or Close Others.", "info"]
  ],
  "Browsing & Page Tools": [
    ["searchEngine", "Default search engine", "Used by the New Tab bar and Ctrl+K / Ctrl+L Command Bar", "seg", [["duckduckgo", "DuckDuckGo"], ["google", "Google"], ["brave", "Brave"], ["bing", "Bing"], ["kagi", "Kagi"]]],
    ["customProviders", "Manage search providers and shortcuts", "Add, edit or remove search URL templates and choose a default", "btn", "Manage", () => openDrawer("searchConfig")],
    ["searchSuggestions", "Live search suggestions", "Show autocomplete suggestions while typing", "toggle"],
    ["customCssTool", "Custom CSS per website", "Write, live-preview, and persist custom CSS rules scoped to individual domains", "btn", "Open Editor", () => openCustomCssModal()],
    ["darkenLightPages", "Darken pages that stay light", "Force dark appearance on light-only sites", "toggle"],
    ["translateLang", "Translate target language", "Language used when translating pages", "seg", [["en", "English"], ["hi", "Hindi"], ["es", "Spanish"], ["fr", "French"], ["de", "German"]]],
    ["toolPdf", "Built-in PDF Viewer & SAN AI Font", "Open any PDF, view/zoom/rotate/invert, or convert to SAN AI Font PDF (Ctrl+O)", "btn", "Open PDF", () => window.argon.openPdfDialog()],
    ["toolReader", "Reading Mode & Site Markdown", "Strip clutter or render formatted Markdown from your active web page (Alt+R)", "btn", "Open Reader", () => window.argon.toggleReader()],
    ["toolHide", "Hide anything on page", "Jump to your web page and click any element to hide permanently (Ctrl+Shift+H)", "btn", "Pick Element", () => window.argon.startHideElement()],
    ["toolUndoHide", "Undo hidden element", "Restore the last hidden element on your active web page", "btn", "Undo Hide", () => window.argon.undoHideElement()],
    ["toolCapture", "Capture page screenshot", "Save a PNG snapshot to Pictures/Argon Captures (Ctrl+Shift+C)", "btn", "Capture", () => window.argon.capturePage()],
    ["toolDevTools", "Web Inspector (DevTools)", "Inspect DOM, network, and console (F12)", "btn", "Inspect", () => window.argon.openDevTools()]
  ],
  "Privacy & Ad Blocker": [
    ["adBlock", "Built-in Multi-Layer Ad & Tracker Blocker", "Blocks 200+ ad/tracker networks, subdomain trackers, and YouTube ad endpoints", "toggle"],
    ["cosmeticAdBlock", "Cosmetic ad hiding & YouTube ad skip", "Removes ad containers, sponsored slots, and auto-skips YouTube video ads", "toggle"],
    ["customBlock", "Custom blocked domains", "Add any domain (e.g. ads.example.com) to block permanently", "customBlockInput"],
    ["installUboLite", "Install official uBlock Origin Lite (MV3)", "One-click download & install of uBlock Origin Lite from Chrome Web Store", "btn", "Install uBO Lite", () => window.argon.installUBlock("lite")],
    ["privacyStrip", "Strip click tracking parameters", "Remove utm_*, fbclid, gclid, mc_cid, igshid from links", "toggle"],
    ["httpsFirst", "Try HTTPS first", "Automatically upgrade http:// addresses to https://", "toggle"],
    ["blockNotifications", "Block notification prompts", "Automatically deny website notification popups", "toggle"],
    ["clearData", "Clear browsing data", "Wipe cookies, HTTP cache, site storage, and local history in this profile", "btn", "Clear All Data", () => window.argon.clearBrowsingData()],
    ["codingAgents", "Let coding agents use Argon", "Enables Chromium Remote Debugging (port 9222) on next restart", "toggle"]
  ],
  "Extensions": [
    ["openCws", "Browse Chrome Web Store", "Open Chrome Web Store in Argon — an 'Add' button appears on any extension page", "btn", "Open Store", () => window.argon.openChromeWebStore()],
    ["cwsInstallInput", "Install by Chrome Web Store URL or ID", "Paste any Chrome Web Store link (or 32-char ID) to install directly", "cwsInstaller"],
    ["loadExt", "Load unpacked extension", "Load a local Chrome extension folder from your PC", "btn", "Load Unpacked", () => window.argon.loadExtension()]
  ],
  "Import & Sync": [
    ["impChrome", "Import from Chrome (All Profiles)", "Reads Default & Profile 1..N bookmarks from Google Chrome (read-only)", "btn", "Import", () => window.argon.importBrowser("chrome")],
    ["impEdge", "Import from Edge (All Profiles)", "Reads bookmarks from Microsoft Edge (read-only)", "btn", "Import", () => window.argon.importBrowser("edge")],
    ["impBrave", "Import from Brave (All Profiles)", "Reads bookmarks from Brave Browser (read-only)", "btn", "Import", () => window.argon.importBrowser("brave")],
    ["impArc", "Import from Arc", "Reads bookmarks from Arc for Windows (read-only)", "btn", "Import", () => window.argon.importBrowser("arc")],
    ["impVivaldi", "Import from Vivaldi", "Reads bookmarks from Vivaldi (read-only)", "btn", "Import", () => window.argon.importBrowser("vivaldi")],
    ["impOpera", "Import from Opera", "Reads bookmarks from Opera (read-only)", "btn", "Import", () => window.argon.importBrowser("opera")],
    ["impHtml", "Import HTML Bookmarks (Firefox / Zen / Any)", "Import a standard bookmarks.html export from any browser", "btn", "Import HTML", () => window.argon.importHtmlBookmarks()],
    ["expHtml", "Export Argon Bookmarks to HTML", "Save all your Argon bookmarks to a portable bookmarks.html file", "btn", "Export HTML", () => window.argon.exportHtmlBookmarks()],
    ["syncPick", "Live Folder Sync (Dropbox / OneDrive / iCloud)", "Watches profile sync JSON in real time to merge Spaces, Bookmarks & Folders", "btn", "Choose Folder", () => window.argon.pickSyncFolder()],
    ["syncNow", "Sync now", "Immediately merge and write profile sync file", "btn", "Sync Now", () => window.argon.syncNow()]
  ],
  "Shortcuts": [],
  "About": [
    ["ghRepo", "GitHub Repository", "https://github.com/Jaimintrv21/ARGON_browser — Source code, releases & roadmap", "btn", "Open GitHub", () => window.argon.createTab("https://github.com/Jaimintrv21/ARGON_browser", { active: true })],
    ["ghRel", "Releases & Updates", "Check for the latest Argon Windows .exe installer on GitHub", "btn", "View Releases", () => window.argon.createTab("https://github.com/Jaimintrv21/ARGON_browser/releases", { active: true })],
    ["ghIssue", "Report a Bug or Request a Feature", "Open an issue on GitHub", "btn", "Open Issues", () => window.argon.createTab("https://github.com/Jaimintrv21/ARGON_browser/issues", { active: true })],
    ["reOnboard", "First-run onboarding", "Run the Argon welcome and setup wizard again", "btn", "Run Onboarding", () => openOnboarding()],
    ["", "Argon Browser v0.6.4", "Standalone monochrome Chromium browser with Phase 2 Productivity & Customization (Vertical/Top Tabs, Custom CSS, Never Sleep, Auto-Close Rules, Independent Profiles, Unified Command Bar). MIT License.", "info"]
  ]
};

function renderSettingsPage() {
  const S = ST.settings;
  const q = ($("sfilter").value || "").trim().toLowerCase();
  $("snavBtns").replaceChildren(...Object.keys(SETTINGS_SECTIONS).map(name => {
    const b = mk("button", (!q && name === activeSettingsSection) ? "active" : "", name);
    b.onclick = () => { activeSettingsSection = name; $("sfilter").value = ""; renderSettingsPage(); };
    return b;
  }));

  const frag = document.createDocumentFragment();
  for (const [secName, rows] of Object.entries(SETTINGS_SECTIONS)) {
    if (secName === "Shortcuts") {
      if (!q && activeSettingsSection !== "Shortcuts") continue;
      const sec = mk("section", "ssec");
      sec.append(mk("h3", "shead", "Keyboard Shortcuts & Gestures"));
      const grid = mk("div", "sc-grid");
      let anyMatch = false;
      for (const cat of SHORTCUT_CATEGORIES) {
        const list = cat.items.filter(([lbl, ks]) => !q || (lbl + " " + ks.join(" ") + " " + cat.name).toLowerCase().includes(q));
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
      cmdSel.replaceChildren(...COMMAND_REGISTRY.map(c => {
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
        const target = COMMAND_REGISTRY.find(c => c.id === cid);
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

    const matching = rows.filter(([, title, desc]) => !q || (title + " " + desc + " " + secName).toLowerCase().includes(q));
    if (!matching.length) continue;
    if (!q && secName !== activeSettingsSection) continue;

    const sec = mk("section", "ssec");
    sec.append(mk("h3", "shead", secName));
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
        i.onchange = () => window.argon.saveSetting(key, i.checked);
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
        wheel.value = S.searchBarColor || (S.theme === "light" ? "#e4e4e7" : "#242428");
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
        b.onclick = async () => { if (!inp.value.trim()) return; b.textContent = "Installing..."; await window.argon.installStoreExtension(inp.value.trim()); inp.value = ""; b.textContent = "Install"; };
        wrap.append(inp, b); r.append(wrap);
      }
      g.append(r);
    }

    // Issue 3: List active Never Sleep tabs & Keep Awake domains in Performance & RAM
    if (secName === "Performance & RAM") {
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
        const left = mk("div");
        left.append(
          mk("div", "stitle", `${p.icon || "👤"} ${p.name}${isCur ? " (Active Profile)" : ""}`),
          mk("div", "sdesc", `Isolated storage · ${isCur ? "Currently open in this window" : "Click Switch or Open Window"}`)
        );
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

    if (secName === "Extensions" && ST.loadedExtensions.length) {
      for (const ext of ST.loadedExtensions) {
        const r = mk("div", "srow");
        const t = mk("div"); t.append(mk("div", "stitle", `${ext.name} (v${ext.version})`), mk("div", "sdesc", ext.path));
        const b = mk("button", "chip-btn", "Remove"); b.onclick = () => window.argon.removeExtension(ext.id);
        r.append(t, b); g.append(r);
      }
    }

    sec.append(g);
    frag.append(sec);
  }
  const prevScroll = $("smain").scrollTop;
  $("smain").replaceChildren(frag);
  $("smain").scrollTop = prevScroll;
}
$("sfilter").oninput = () => renderSettingsPage();

/* 5-Step Onboarding Wizard */
let obBusy = false;
function openOnboarding() {
  if (!ST || $("onboardBack").classList.contains("open")) return;
  obStep = 0;
  openModal("onboardBack", renderOnboarding);
}
async function saveOnboardingSetting(key, value) {
  if (obBusy) return;
  obBusy = true;
  try {
    await window.argon.saveSetting(key, value);
    ST.settings[key] = value;
    if (key === "onboarded") closeModals();
    else if ($("onboardBack").classList.contains("open")) renderOnboarding();
  } catch (err) {
    showToast("Could not save setup preference. Please try again.");
  } finally {
    obBusy = false;
  }
}

function renderOnboarding() {
  const S = ST.settings;
  const box = $("obContent");
  $("obPrev").hidden = obStep === 0;
  $("obDots").textContent = `${obStep + 1} / 5`;
  $("obNext").textContent = obStep === 4 ? "Start Browsing" : "Continue";

  if (obStep === 0) {
    box.innerHTML = `<h2>Welcome to Argon</h2><p>Apple-style Liquid Glass, multi-layer ad blocking, built-in PDF Viewer, and ultra-low RAM. Pick your surface and theme.</p><div class="ob-grid" id="obGlass"></div><div class="ob-grid cols3" id="obTheme"></div>`;
    [["liquid", "Liquid Glass"], ["translucent", "Translucent"], ["frosted", "Frosted"], ["solid", "Solid"]].forEach(([v, l]) => {
      const b = mk("button", "ob-opt" + (S.glass === v ? " active" : ""), l);
      b.onclick = () => saveOnboardingSetting("glass", v);
      $("obGlass").append(b);
    });
    [["dark", "Dark"], ["light", "Light"], ["system", "System"]].forEach(([v, l]) => {
      const b = mk("button", "ob-opt" + (S.theme === v ? " active" : ""), l);
      b.onclick = () => saveOnboardingSetting("theme", v);
      $("obTheme").append(b);
    });
  } else if (obStep === 1) {
    box.innerHTML = `<h2>Pick your layout</h2><p>Use a vertical sidebar, minimal frame, or classic tabs on top.</p><div class="ob-grid cols3" id="obPre"></div>`;
    [["arc", "Set Up Like Arc"], ["minimal", "Minimal Sidebar"], ["top", "Top Tabs"]].forEach(([v, l]) => {
      const b = mk("button", "ob-opt", l); b.onclick = async () => { await window.argon.applyPreset(v); showToast(`Applied ${l}`); };
      $("obPre").append(b);
    });
  } else if (obStep === 2) {
    box.innerHTML = `<h2>Search &amp; Ad Blocker</h2><p>Choose your default search engine. Multi-layer Ad Blocking, webpage animation killer, and lazy-loading are enabled by default.</p><div class="ob-grid cols3" id="obEng"></div>`;
    [["duckduckgo", "DuckDuckGo"], ["google", "Google"], ["brave", "Brave"]].forEach(([v, l]) => {
      const b = mk("button", "ob-opt" + (S.searchEngine === v ? " active" : ""), l);
      b.onclick = () => saveOnboardingSetting("searchEngine", v);
      $("obEng").append(b);
    });
  } else if (obStep === 3) {
    box.innerHTML = `<h2>Essential Shortcuts</h2><p>Everyday Chrome shortcuts work out of the box alongside Argon gestures.</p><div class="ob-keys" id="obKeys"></div>`;
    [["New Tab", "Ctrl+N / T"], ["Address / Command", "Ctrl+K / L"], ["Open PDF Viewer", "Ctrl + O"], ["Fullscreen", "F11"], ["Peek (Glance)", "Shift + Click"], ["Split View", "Alt + S"], ["Fold Sidebar", "Ctrl + B"], ["Reading Mode", "Alt + R"]].forEach(([lbl, k]) => {
      const r = mk("div", "ob-krow"); r.append(mk("span", "", lbl), mk("span", "kbd", k)); $("obKeys").append(r);
    });
  } else {
    box.innerHTML = `<h2>Bring things over</h2><p>Import bookmarks from your existing browsers (read-only, never modifies other browsers).</p><div class="ob-grid cols3" id="obImp"></div>`;
    [["chrome", "Chrome"], ["edge", "Edge"], ["brave", "Brave"], ["arc", "Arc"], ["vivaldi", "Vivaldi"], ["opera", "Opera"]].forEach(([v, l]) => {
      const b = mk("button", "ob-opt", l); b.onclick = () => window.argon.importBrowser(v); $("obImp").append(b);
    });
  }
}
$("obNext").onclick = async () => { if (obBusy) return; if (obStep < 4) { obStep++; renderOnboarding(); } else { await saveOnboardingSetting("onboarded", true); } };
$("obPrev").onclick = () => { if (!obBusy && obStep > 0) { obStep--; renderOnboarding(); } };
$("obSkip").onclick = () => saveOnboardingSetting("onboarded", true);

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
  chosenColor = existingSpace ? (existingSpace.color || "#3b82f6") : "#3b82f6";
  $("spaceColorWheel").value = chosenColor;
  isolated = existingSpace ? !!existingSpace.isolated : false;
  $("spaceSeg").querySelectorAll("button").forEach(b => b.classList.toggle("active", (b.dataset.v === "1") === isolated));
  buildSpaceControls();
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
function closeModals() {
  ["paletteBack", "spaceBack", "panelBack", "readerBack", "folderBack", "onboardBack", "shieldBack", "customCssBack", "profileBack", "profileStartupBack"].forEach(id => {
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
      if ($("pin").value.trim().toLowerCase() !== ql) return;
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
$("pin").oninput = e => renderPalette(e.target.value);
$("pin").onkeydown = e => {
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

/* Wire Buttons */
[["back", "back", () => window.argon.nav("back")],
 ["fwd", "forward", () => window.argon.nav("forward")],
 ["reload", "reload", () => window.argon.nav("reload")],
 ["foldBtn", "sidebar", () => { delete document.body.dataset.hoverExpanded; window.argon.saveSetting("layout", ST.settings.layout === "icons" ? "sidebar" : "icons"); }],
 ["unfoldBtn", "unfold", () => { delete document.body.dataset.hoverExpanded; window.argon.saveSetting("layout", "sidebar"); }],
 ["tBack", "back", () => window.argon.nav("back")],
 ["tFwd", "forward", () => window.argon.nav("forward")],
 ["tReload", "reload", () => window.argon.nav("reload")],
 ["tSplit", "split", () => window.argon.toggleSplit()],
 ["tCmd", "search", openPalette],
 ["tCog", "settings", () => window.argon.createTab("argon://settings", { active: true })],
 ["ramBtn", "bolt", () => window.argon.freeRamNow()],
 ["pdfBtn", "pdf", () => window.argon.openPdfDialog()],
 ["toolsBtn", "tools", () => {}],
 ["splitBtn", "split", () => window.argon.toggleSplit()],
 ["pill", "search", openPalette],
 ["cog", "settings", () => window.argon.createTab("argon://settings", { active: true })],
 ["gBack", "back", () => window.argon.glanceNav("back")],
 ["gFwd", "forward", () => window.argon.glanceNav("forward")],
 ["gReload", "reload", () => window.argon.glanceNav("reload")],
 ["mediaPrev", "prev", () => cycleMediaTab(-1)],
 ["mediaNext", "next", () => cycleMediaTab(1)],
 ["pdfRotate", "rotate", () => { pdfRot = (pdfRot + 90) % 360; renderPdfViewer(); }],
 ["pdfDark", "dark", () => { pdfInverted = !pdfInverted; renderPdfViewer(); }],
 ["pdfPrintBtn", "print", () => window.print()]
].forEach(([id, ic, fn]) => { $(id).replaceChildren(icon(ic)); if (id !== "toolsBtn") $(id).onclick = fn; });

$("profileBtn").onclick = openProfileMenu;
$("topProfileBtn").onclick = openProfileMenu;
$("newWinBtn").onclick = () => window.argon.newWindow();
$("foldedSpacePill").onclick = () => {
  if (!ST || ST.spaces.length <= 1) return;
  const idx = ST.spaces.findIndex(s => s.id === ST.currentSpace);
  window.argon.switchSpace(ST.spaces[(idx + 1) % ST.spaces.length].id);
};
$("foldedSpacePill").oncontextmenu = e => {
  const sp = ST?.spaces?.find(s => s.id === ST.currentSpace);
  if (sp) openSpaceContextMenu(e, sp);
};

$("shieldIcon").replaceChildren(icon("shield"));
$("shieldBtn").onclick = openShieldModal;
$("shieldClose").onclick = closeModals;
$("sbBmAdd").onclick = () => window.argon.toggleBookmark();
$("cwsInstallBtn").onclick = () => { if (detectedCwsId) window.argon.installStoreExtension(detectedCwsId); };
$("gPromote").onclick = () => window.argon.promoteGlance();
$("gClose").onclick = () => window.argon.closeGlance();
$("glanceBack").onclick = e => { if (e.target === $("glanceBack")) window.argon.closeGlance(); };
$("newTabRow").onclick = () => window.argon.createTab("argon://newtab", { active: true });
$("tNew").onclick = () => window.argon.createTab("argon://newtab", { active: true });
["wMin", "twMin"].forEach(id => { $(id).onclick = () => window.argon.winControl("min"); });
["wMax", "twMax"].forEach(id => { $(id).onclick = () => window.argon.winControl("max"); });
["wClose", "twClose"].forEach(id => { $(id).onclick = () => window.argon.winControl("close"); });
$("panelClose").onclick = closeModals;
$("readerClose").onclick = closeModals;

["paletteBack", "spaceBack", "panelBack", "readerBack", "folderBack", "shieldBack", "customCssBack", "profileBack"].forEach(id => {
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
  if (cur && cur.url === "argon://settings" && activeSettingsSection === "Performance & RAM") {
    currentRamMB = await window.argon.getRamUsage();
    renderSettingsPage();
  }
}, 4000);

window.argon.onState(s => { ST = s; if ($("panelBack").classList.contains("open") && $("panelTitle").textContent === "Downloads") renderDownloads(); scheduleRender(); });
document.addEventListener("focusin",e=>window.argon.chromeEditing(!!e.target.closest("input,textarea,[contenteditable=true]")));
document.addEventListener("focusout",()=>window.argon.chromeEditing(false));
window.argon.onCommand((cmd, payload) => {
  if (cmd === "palette") openPalette();
  else if (cmd === "find") openFindBar();
  else if (cmd === "panel") openDrawer(payload);
  else if (cmd === "onboarding") openOnboarding();
  else if (cmd === "profileStartup") openProfileStartupModal();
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
window.argon.onPdfData(data => { if (ST) ST.pdfTab = data; renderPdfViewer(); });

window.argon.getState().then(async s => {
  ST = s;
  currentRamMB = await window.argon.getRamUsage().catch(() => 0);
  render();
});
