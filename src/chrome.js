const $ = id => document.getElementById(id);
// Pure monochrome neutral shades for Space dots & Tab Groups
const COLORS = ["#ffffff", "#d4d4d8", "#a1a1aa", "#71717a", "#52525b", "#3f3f46"];

let ST = null;
let selectedMediaTabId = null;
let sel = 0;
let items = [];
let ntSuggestItems = [];
let ntSel = -1;
let ntSuggestTimer = 0;
let isolated = false;
let chosenColor = COLORS[0];
let rafQueued = false;
let activeSettingsSection = "Appearance";
let folderDialogMode = "pinFolder";
let obStep = 0;
let toastTimer = 0;
let currentRamMB = 0;
let detectedCwsId = null;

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
  if (eng === "custom" && ST?.settings?.customSearchUrl) {
    return ST.settings.customSearchUrl.replace("%s", encodeURIComponent(q));
  }
  return "https://duckduckgo.com/?q=" + encodeURIComponent(q);
}

function runBarCommand(cmdId) {
  if (cmdId === "split") window.argon.toggleSplit();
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

function scheduleRender() {
  if (rafQueued) return;
  rafQueued = true;
  requestAnimationFrame(() => { rafQueued = false; render(); });
}

function applySettings(s) {
  for (const [k, v] of Object.entries(s)) {
    if (typeof v !== "object" && k !== "newTabWallImage") {
      document.body.dataset[k] = String(v);
    }
  }
  document.documentElement.style.setProperty("--radius", (Number(s.cornerRadius) ?? 12) + "px");
  document.documentElement.style.setProperty("--card-pad", (Number(s.cardPadding) ?? 8) + "px");

  if (s.layout === "sidebar") {
    $("sidebar").style.width = Math.max(180, Math.min(420, Number(s.sidebarWidth) || 244)) + "px";
  } else if (s.layout === "icons") {
    $("sidebar").style.width = "64px";
  }

  // Monochrome New Tab Wall options
  const nt = $("newtabView");
  nt.style.backgroundImage = "";
  nt.style.backgroundColor = "";
  nt.style.backgroundSize = "";
  if (s.newTabWall === "gradient") {
    nt.style.backgroundImage = s.theme === "light"
      ? "linear-gradient(145deg, #ffffff 0%, #e4e4e7 100%)"
      : "linear-gradient(145deg, #1b1b1e 0%, #0f0f11 100%)";
  } else if (s.newTabWall === "dots") {
    const dotCol = s.theme === "light" ? "rgba(0,0,0,.11)" : "rgba(255,255,255,.10)";
    nt.style.backgroundImage = `radial-gradient(${dotCol} 1px, transparent 1px)`;
    nt.style.backgroundSize = "20px 20px";
  } else if (s.newTabWall === "solid" && s.newTabWallColor) {
    nt.style.backgroundColor = s.newTabWallColor;
  } else if (s.newTabWall === "image" && s.newTabWallImage) {
    nt.style.backgroundImage = `url("${s.newTabWallImage}")`;
    nt.style.backgroundSize = "cover";
  }
}

function visual(t) {
  const v = mk("span", "visual");
  if (t.isPrivate) { v.replaceChildren(icon("lock")); return v; }
  if (t.url === "argon://newtab") { v.replaceChildren(icon("globe")); return v; }
  if (t.url === "argon://settings") { v.replaceChildren(icon("settings")); return v; }
  if (ST.settings.tabDisplay === "letter") {
    v.classList.add("letter");
    v.textContent = (t.title || "?")[0].toUpperCase();
  } else if (t.favicon && /^(https?|data):/.test(t.favicon)) {
    const i = new Image();
    i.src = t.favicon;
    i.onerror = () => v.replaceChildren(icon("globe"));
    v.append(i);
  } else {
    v.replaceChildren(icon("globe"));
  }
  return v;
}

/* Context Menu */
function showCtxMenu(x, y, entries) {
  const m = $("ctxMenu");
  m.replaceChildren(...entries.map(en => {
    const b = mk("button", "ctx-item", en.label);
    b.onclick = () => { hideCtxMenu(); en.run(); };
    return b;
  }));
  m.hidden = false;
  m.style.left = Math.min(x, window.innerWidth - 210) + "px";
  m.style.top = Math.min(y, window.innerHeight - (entries.length * 32 + 16)) + "px";
}
function hideCtxMenu() { $("ctxMenu").hidden = true; }
window.addEventListener("click", hideCtxMenu);

function openTabContextMenu(e, t) {
  e.preventDefault();
  e.stopPropagation();
  const entries = [];
  if (!t.pinned) {
    entries.push({ label: "Pin to this Space (Profile)", run: () => window.argon.pinTab(t.id, true, "space", null) });
    entries.push({ label: "Pin in Every Space (Global)", run: () => window.argon.pinTab(t.id, true, "global", null) });
  } else {
    entries.push({ label: t.pinScope === "global" ? "Make Space-only Pin" : "Keep in Every Space", run: () => window.argon.pinTab(t.id, true, t.pinScope === "global" ? "space" : "global", t.pinFolderId) });
    entries.push({ label: "Unpin", run: () => window.argon.pinTab(t.id, false) });
  }
  for (const f of ST.pinFolders.filter(f => f.spaceId === ST.currentSpace && !f.feedUrl)) {
    entries.push({ label: `Move to Pin Folder: ${f.name}`, run: () => window.argon.pinTab(t.id, true, "space", f.id) });
  }
  for (const g of ST.tabGroups.filter(g => g.spaceId === ST.currentSpace)) {
    entries.push({ label: `Add to Group: ${g.name}`, run: () => window.argon.assignTabGroup(t.id, g.id) });
  }
  if (t.groupId) entries.push({ label: "Remove from Tab Group", run: () => window.argon.assignTabGroup(t.id, null) });
  entries.push({ label: "Split View with this tab", run: () => window.argon.toggleSplit(t.id) });
  if (t.url && /^https?:/i.test(t.url)) {
    entries.push({ label: "Peek in Glance", run: () => window.argon.openGlance(t.url) });
  }
  try {
    const host = new URL(t.url).hostname;
    if (host) {
      const awake = ST.keepAwakeDomains.includes(host);
      entries.push({ label: awake ? `Allow ${host} to sleep` : `Keep ${host} awake`, run: () => window.argon.toggleKeepAwake(host) });
    }
  } catch (err) {}
  entries.push({ label: "Close Tab", run: () => window.argon.closeTab(t.id) });
  showCtxMenu(e.clientX, e.clientY, entries);
}

function renderTabRow(t, idx) {
  const r = mk("div", "tab-item" + (t.id === ST.activeTabId ? " active" : "") + (t.sleeping ? " sleeping" : "") + (t.id === ST.splitTabId ? " split-peer" : "") + (t.isPrivate ? " private-tab" : ""));
  r.dataset.id = t.id;
  const pr = mk("div", "progress");
  pr.style.width = (t.progress || 0) + "%";
  r.append(pr, mk("span", "num", idx + 1), visual(t), mk("span", "title", t.title || "New Tab"));
  const a = mk("div", "actions");
  if (t.audible || t.muted) {
    a.append(btn(t.muted ? "muted" : "volume", "Mute or unmute", () => window.argon.muteTab(t.id)));
  }
  a.append(
    btn("split", "Split View", () => window.argon.toggleSplit(t.id), "mini hover-only"),
    btn("pin", "Pin to this Space", () => window.argon.pinTab(t.id, true, "space", null), "mini hover-only"),
    btn("close", "Close", () => window.argon.closeTab(t.id))
  );
  r.append(a);
  r.onclick = () => window.argon.activateTab(t.id);
  r.oncontextmenu = e => openTabContextMenu(e, t);
  r.onauxclick = e => { if (e.button === 1) window.argon.closeTab(t.id); };
  return r;
}

/* Media Tabs List for Player Swipe Control */
function getMediaTabs() {
  if (!ST) return [];
  return ST.tabs.filter(t => t.audible || t.hadMedia);
}

function cycleMediaTab(direction) {
  // direction: -1 = swipe left (upper/previous sound tab), +1 = swipe right (lower/next sound tab)
  const list = getMediaTabs();
  if (list.length <= 1) return;
  let idx = list.findIndex(t => t.id === selectedMediaTabId);
  if (idx === -1) idx = 0;
  const nextIdx = (idx + direction + list.length) % list.length;
  selectedMediaTabId = list[nextIdx].id;
  renderPlayer();
  // Subtle visual nudge feedback
  $("media").style.transform = `translateX(${direction < 0 ? -4 : 4}px)`;
  setTimeout(() => { $("media").style.transform = ""; }, 130);
}

function renderPlayer() {
  const list = getMediaTabs();
  if (!list.length) {
    $("media").hidden = true;
    selectedMediaTabId = null;
    return;
  }
  if (!list.some(t => t.id === selectedMediaTabId)) {
    const audibleNow = list.find(t => t.audible);
    selectedMediaTabId = audibleNow ? audibleNow.id : list[0].id;
  }
  const idx = list.findIndex(t => t.id === selectedMediaTabId);
  const cur = list[idx];
  $("media").hidden = false;
  $("mediaTitle").textContent = cur.title || "Player";
  $("mediaBtn").replaceChildren(icon(cur.audible ? "pause" : "play"));

  const multi = list.length > 1;
  $("mediaIdx").hidden = !multi;
  $("mediaIdx").textContent = `${idx + 1}/${list.length}`;
  $("mediaPrev").hidden = !multi;
  $("mediaNext").hidden = !multi;
}

function render() {
  if (!ST) return;
  applySettings(ST.settings);

  if (!ST.settings.onboarded && !$("onboardBack").classList.contains("open")) {
    openOnboarding();
  }

  // Bookmarks Bar
  const showBmBar = ST.settings.bookmarksMode === "bar";
  $("bmBar").hidden = !showBmBar;
  if (showBmBar) {
    $("bmBar").replaceChildren(...(ST.bookmarks.length
      ? ST.bookmarks.slice(0, 20).map(b => {
          const c = mk("button", "bm-chip", b.title || b.url);
          c.title = b.url;
          c.onclick = () => window.argon.createTab(b.url, { active: true });
          return c;
        })
      : [mk("span", "bm-chip", "Press Ctrl+D on any page to add a bookmark")]));
  }

  // Profile-wise & Global Pins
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
    const left = mk("span", "", (f.collapsed ? "\u25B8 " : "\u25BE ") + f.name);
    const right = mk("div", "actions");
    if (f.feedUrl) right.append(btn("rss", "Refresh Live Folder", () => window.argon.refreshLiveFolder(f.id)));
    right.append(btn("close", "Delete folder", () => window.argon.deletePinFolder(f.id)));
    head.append(left, right);
    head.onclick = () => window.argon.togglePinFolder(f.id);
    wrap.append(head);

    if (!f.collapsed) {
      const itemsBox = mk("div", "folder-items");
      if (f.feedUrl) {
        const feedList = f.feedItems || [];
        if (!feedList.length) itemsBox.append(mk("div", "folder-link", "No feed items yet"));
        feedList.forEach(fi => {
          const ln = mk("div", "folder-link", fi.title);
          ln.title = fi.url;
          ln.onclick = () => window.argon.createTab(fi.url, { active: true });
          itemsBox.append(ln);
        });
      } else {
        const folderPins = ST.tabs.filter(t => t.pinned && t.pinFolderId === f.id);
        if (!folderPins.length) itemsBox.append(mk("div", "folder-link", "Right-click a tab to move here"));
        folderPins.forEach(t => {
          const ln = mk("div", "folder-link", t.title || t.url);
          ln.onclick = () => window.argon.activateTab(t.id);
          ln.oncontextmenu = e => openTabContextMenu(e, t);
          itemsBox.append(ln);
        });
      }
      wrap.append(itemsBox);
    }
    return wrap;
  }));

  // Tabs & Tab Groups
  const spaceTabs = ST.tabs.filter(t => !t.pinned && t.spaceId === ST.currentSpace);
  const spGroups = ST.tabGroups.filter(g => g.spaceId === ST.currentSpace);
  const frag = document.createDocumentFragment();
  let visualIdx = 0;

  for (const g of spGroups) {
    const gTabs = spaceTabs.filter(t => t.groupId === g.id);
    const gh = mk("div", "group-head");
    const dot = mk("span", "space-dot");
    dot.style.background = g.color || "#a1a1aa";
    gh.append(dot, document.createTextNode(`${g.collapsed ? "\u25B8" : "\u25BE"} ${g.name} (${gTabs.length})`));
    gh.onclick = () => window.argon.toggleTabGroup(g.id);
    frag.append(gh);
    if (!g.collapsed) for (const t of gTabs) frag.append(renderTabRow(t, visualIdx++));
  }
  for (const t of spaceTabs.filter(x => !x.groupId || !spGroups.some(g => g.id === x.groupId))) {
    frag.append(renderTabRow(t, visualIdx++));
  }

  const tabsEl = $("tabs");
  const L = $("liquid");
  tabsEl.replaceChildren(L, frag);

  const act = tabsEl.querySelector(".tab-item.active");
  L.style.display = act ? "" : "none";
  if (act) {
    L.style.height = act.offsetHeight + "px";
    L.style.transform = `translateY(${act.offsetTop}px)`;
  }

  // Top Tabs Bar
  if (ST.settings.layout === "top") {
    $("topSpaces").replaceChildren(...ST.spaces.map(s => {
      const c = mk("button", "space-chip" + (s.id === ST.currentSpace ? " active" : ""));
      const dot = mk("span", "space-dot"); dot.style.background = s.color || COLORS[0];
      c.append(dot, document.createTextNode(s.name));
      c.onclick = () => window.argon.switchSpace(s.id);
      return c;
    }));
    $("topTabs").replaceChildren(...spaceTabs.map(t => {
      const tt = mk("div", "top-tab" + (t.id === ST.activeTabId ? " active" : ""));
      tt.append(visual(t), mk("span", "tt-title", t.title || "New Tab"), btn("close", "Close", () => window.argon.closeTab(t.id)));
      tt.onclick = () => window.argon.activateTab(t.id);
      tt.oncontextmenu = e => openTabContextMenu(e, t);
      return tt;
    }));
  }

  // Spaces chips
  const chips = ST.spaces.map(s => {
    const c = mk("button", "space-chip" + (s.id === ST.currentSpace ? " active" : ""));
    const dot = mk("span", "space-dot"); dot.style.background = s.color || COLORS[0];
    c.append(dot, document.createTextNode(s.name));
    c.title = s.isolated ? "Isolated cookies" : "Shared cookies";
    c.onclick = () => window.argon.switchSpace(s.id);
    return c;
  });
  const add = mk("button", "space-chip");
  add.replaceChildren(icon("add"));
  add.title = "New Space";
  add.onclick = () => openModal("spaceBack", () => { $("spaceName").value = ""; $("spaceName").focus(); });
  chips.push(add);
  $("spaces").replaceChildren(...chips);

  // Player footer
  renderPlayer();

  // Ad Blocker Shield badge + Chrome Web Store auto-detect banner
  const cur = ST.tabs.find(t => t.id === ST.activeTabId);
  const bc = cur?.blockedCount || 0;
  $("shieldCount").hidden = bc === 0;
  $("shieldCount").textContent = bc > 99 ? "99+" : String(bc);

  const cwsMatch = cur?.url && cur.url.match(/chromewebstore\.google\.com\/detail\/[^/]+\/([a-p]{32})/i);
  detectedCwsId = cwsMatch ? cwsMatch[1].toLowerCase() : null;
  $("cwsBanner").hidden = !detectedCwsId;

  // In-window Glance frame
  const gOpen = !!ST.glance?.open;
  $("glanceBack").hidden = !gOpen;
  if (gOpen) {
    $("glanceTitle").textContent = ST.glance.title || ST.glance.url || "Peek";
  }

  // Internal views
  const isNewTab = cur && cur.url === "argon://newtab";
  const isSettings = cur && cur.url === "argon://settings";
  $("newtabView").hidden = !isNewTab;
  $("settingsView").hidden = !isSettings;

  if (isNewTab) {
    $("ntPrivateBadge").hidden = !cur.isPrivate;
    if (document.activeElement !== $("ntInput") && !$("paletteBack").classList.contains("open") && !$("onboardBack").classList.contains("open")) {
      $("ntInput").value = "";
      $("ntSuggest").hidden = true;
      setTimeout(() => $("ntInput").focus(), 20);
    }
  }
  if (isSettings) renderSettingsPage();
}

/* Player Swipe Left (Upper Sound Tab) / Swipe Right (Lower Sound Tab) */
(() => {
  let acc = 0, resetT = 0, cooldown = 0;
  $("media").addEventListener("wheel", e => {
    const dx = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : (e.shiftKey ? e.deltaY : 0);
    if (Math.abs(dx) < 8) return;
    e.stopPropagation(); // Don't trigger sidebar Space switch!
    if (Date.now() < cooldown) return;
    acc += dx;
    clearTimeout(resetT);
    resetT = setTimeout(() => { acc = 0; }, 220);
    if (Math.abs(acc) > 55) {
      const dir = acc < 0 ? -1 : 1; // left -> upper/previous (-1), right -> lower/next (+1)
      acc = 0;
      cooldown = Date.now() + 260;
      cycleMediaTab(dir);
    }
  }, { passive: true });

  // Also support pointer drag left/right on the Player card
  let dragX = null;
  $("media").addEventListener("pointerdown", e => {
    if (e.target.closest("button")) return;
    dragX = e.clientX;
  });
  $("media").addEventListener("pointerup", e => {
    if (dragX === null) return;
    const diff = e.clientX - dragX;
    dragX = null;
    if (Math.abs(diff) > 28) {
      cycleMediaTab(diff < 0 ? -1 : 1);
    }
  });
})();

$("mediaPrev").onclick = e => { e.stopPropagation(); cycleMediaTab(-1); };
$("mediaNext").onclick = e => { e.stopPropagation(); cycleMediaTab(1); };
$("mediaBtn").onclick = e => { e.stopPropagation(); if (selectedMediaTabId) window.argon.toggleMedia(selectedMediaTabId); };
$("mediaInfo").onclick = () => { if (selectedMediaTabId) window.argon.activateTab(selectedMediaTabId); };

/* Sidebar Side-Swipe to Switch Spaces */
(() => {
  let acc = 0, resetT = 0, cooldown = 0;
  $("sidebar").addEventListener("wheel", e => {
    if (e.target.closest("#media")) return;
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.4 && Math.abs(e.deltaX) > 12) {
      if (Date.now() < cooldown) return;
      acc += e.deltaX;
      clearTimeout(resetT);
      resetT = setTimeout(() => { acc = 0; }, 220);
      if (Math.abs(acc) > 90 && ST && ST.spaces.length > 1) {
        const dir = acc > 0 ? 1 : -1;
        acc = 0;
        cooldown = Date.now() + 360;
        const idx = ST.spaces.findIndex(s => s.id === ST.currentSpace);
        const next = ST.spaces[(idx + dir + ST.spaces.length) % ST.spaces.length];
        if (next) window.argon.switchSpace(next.id);
      }
    }
  }, { passive: true });
})();

/* Hover Auto-Reveal when Folded */
(() => {
  $("sidebar").addEventListener("mouseenter", () => {
    if (ST?.settings?.sidebarAutoHide && ST.settings.layout === "icons") {
      $("sidebar").style.width = (ST.settings.sidebarWidth || 244) + "px";
      document.body.dataset.layout = "sidebar";
    }
  });
  $("sidebar").addEventListener("mouseleave", () => {
    if (ST?.settings?.sidebarAutoHide && ST.settings.layout === "icons") {
      $("sidebar").style.width = "64px";
      document.body.dataset.layout = "icons";
    }
  });
})();

/* Ad & Tracker Shield Modal */
function openShieldModal() {
  openModal("shieldBack", () => {
    const cur = ST.tabs.find(t => t.id === ST.activeTabId);
    let host = "";
    try { if (cur?.url && /^https?:/.test(cur.url)) host = new URL(cur.url).hostname; } catch (e) {}
    $("shTabCount").textContent = String(cur?.blockedCount || 0);
    $("shTotalCount").textContent = String(ST.totalBlocked || 0);

    const rows = [
      { title: "Ad & Tracker Blocker", desc: "Block ads, trackers, telemetry, and popunders before load", checked: !!ST.settings.adBlock, on: v => window.argon.saveSetting("adBlock", v) },
      { title: "Cosmetic Ad Hiding", desc: "Hide empty ad slots, sponsored boxes, and YouTube ad banners", checked: !!ST.settings.cosmeticAdBlock, on: v => window.argon.saveSetting("cosmeticAdBlock", v) },
      { title: "Strip Tracking Parameters", desc: "Remove utm_*, fbclid, gclid, mc_cid from links", checked: !!ST.settings.privacyStrip, on: v => window.argon.saveSetting("privacyStrip", v) }
    ];
    const box = $("shieldControls");
    box.replaceChildren(...rows.map(rw => {
      const r = mk("div", "srow");
      const t = mk("div"); t.append(mk("div", "stitle", rw.title), mk("div", "sdesc", rw.desc));
      const l = mk("label", "switch"), i = mk("input"); i.type = "checkbox"; i.checked = rw.checked;
      i.onchange = () => rw.on(i.checked);
      l.append(i, mk("span", "slider"));
      r.append(t, l);
      return r;
    }));
    if (host) {
      const paused = ST.adBlockPausedSites.includes(host);
      const r = mk("div", "srow");
      const t = mk("div"); t.append(mk("div", "stitle", host), mk("div", "sdesc", paused ? "Protection paused on this site" : "Protected"));
      const b = mk("button", "chip-btn" + (paused ? " active" : ""), paused ? "Resume" : "Pause Site");
      b.onclick = () => { window.argon.toggleSiteAdBlock(host); closeModals(); };
      r.append(t, b);
      box.append(r);
    }
  });
}

/* History Picker on Right-click Back */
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

/* New Tab Live Suggestions */
function paintNtSuggest() {
  const box = $("ntSuggest");
  if (!ntSuggestItems.length) { box.hidden = true; return; }
  box.hidden = false;
  box.replaceChildren(...ntSuggestItems.map((it, i) => {
    const r = mk("div", "nt-srow" + (i === ntSel ? " sel" : ""));
    r.append(mk("span", "", it.label), mk("span", "sub", it.sub || ""));
    r.onmousedown = e => { e.preventDefault(); executeNtSuggestion(it); };
    return r;
  }));
}
function executeNtSuggestion(it) {
  $("ntSuggest").hidden = true;
  if (it.kind === "cmd") { runBarCommand(it.id); return; }
  const url = it.url || resolveUrl(it.query || it.label);
  if (url && ST.activeTabId) window.argon.navigateTab(ST.activeTabId, url);
}
$("ntInput").oninput = () => {
  const q = $("ntInput").value.trim();
  ntSel = -1;
  clearTimeout(ntSuggestTimer);
  if (!q) { ntSuggestItems = []; $("ntSuggest").hidden = true; return; }
  ntSuggestTimer = setTimeout(async () => {
    ntSuggestItems = await window.argon.suggest(q);
    paintNtSuggest();
  }, 130);
};
$("ntInput").onkeydown = e => {
  if (e.key === "ArrowDown" && ntSuggestItems.length) { e.preventDefault(); ntSel = (ntSel + 1) % ntSuggestItems.length; paintNtSuggest(); }
  else if (e.key === "ArrowUp" && ntSuggestItems.length) { e.preventDefault(); ntSel = ntSel <= 0 ? ntSuggestItems.length - 1 : ntSel - 1; paintNtSuggest(); }
  else if (e.key === "Escape") $("ntSuggest").hidden = true;
  else if (e.key === "Enter") {
    if (ntSel >= 0 && ntSuggestItems[ntSel]) executeNtSuggestion(ntSuggestItems[ntSel]);
    else {
      const q = $("ntInput").value.trim();
      if (q.startsWith(">") && ntSuggestItems[0]) { executeNtSuggestion(ntSuggestItems[0]); return; }
      const url = resolveUrl(q);
      if (url && ST.activeTabId) window.argon.navigateTab(ST.activeTabId, url);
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
    const clamped = Math.max(180, Math.min(420, isRight ? (window.innerWidth - e.clientX) : e.clientX));
    $("sidebar").style.width = clamped + "px";
    window.argon.setSidebarWidth(clamped);
  });
  window.addEventListener("mouseup", () => {
    if (!dragging) return;
    dragging = false; document.body.style.cursor = "";
    window.argon.saveSetting("sidebarWidth", parseInt($("sidebar").style.width, 10) || 244);
  });
})();

/* Full Settings Page */
const SETTINGS_SECTIONS = {
  "Appearance": [
    ["theme", "Theme", "Follow Windows theme, or force Dark or Light", "seg", [["dark", "Dark"], ["light", "Light"], ["system", "System"]]],
    ["glass", "Surface material", "Monochrome Liquid Glass (Mica), Frosted (Acrylic), or Solid", "seg", [["liquid", "Liquid Glass"], ["frosted", "Frosted"], ["solid", "Solid"]]],
    ["accentShade", "Monochrome shade", "Neutral white, graphite, silver, or warm charcoal", "seg", [["pure", "Pure"], ["graphite", "Graphite"], ["silver", "Silver"], ["warm", "Warm"]]],
    ["cornerRadius", "Corner radius", "Adjust page card and frame roundness", "seg", [[0, "0px"], [8, "8px"], [12, "12px"], [18, "18px"]]],
    ["cardPadding", "Page card padding", "Space around the floating page frame", "seg", [[0, "Edge"], [6, "Tight"], [8, "Default"], [14, "Wide"]]],
    ["fontFamily", "Interface font", "Typography used across Argon chrome", "seg", [["system", "System"], ["sans", "Sans"], ["serif", "Serif"], ["mono", "Mono"]]],
    ["uiDensity", "UI density", "Compact, Default, or Comfortable spacing", "seg", [["compact", "Compact"], ["default", "Default"], ["comfortable", "Comfy"]]],
    ["newTabWall", "New tab wall", "Customize your blank New Tab surface", "seg", [["minimal", "Minimal"], ["gradient", "Gradient"], ["dots", "Dot Grid"], ["solid", "Color"], ["image", "Image"]]],
    ["wallPick", "Custom wall image", "Choose a local picture for your New Tab wall", "btn", "Choose Image", () => window.argon.pickWallImage()],
    ["pressGive", "Tactile spring press", "Subtle press feedback on tabs and pinned tiles", "toggle"],
    ["reduceMotion", "Reduce animations", "Turn off liquid tab glide and transitions", "toggle"]
  ],
  "Layout & Chrome": [
    ["layout", "Tab layout", "Vertical sidebar, folded icon rail (Ctrl+B), or Top tabs (Ctrl+Shift+S)", "seg", [["sidebar", "Sidebar"], ["icons", "Folded"], ["top", "Top Tabs"]]],
    ["sidebarSide", "Sidebar position", "Dock the vertical sidebar on the left or right", "seg", [["left", "Left"], ["right", "Right"]]],
    ["sidebarAutoHide", "Hover auto-reveal when folded", "Expand folded icon rail automatically on hover", "toggle"],
    ["roundedCard", "Rounded page card", "Float web content inside a rounded card", "toggle"],
    ["tabDisplay", "Tabs and pins display", "Show site icon + title, icons only, or single-letter monograms", "seg", [["both", "Icon + title"], ["favicon", "Icons"], ["letter", "Letters"]]],
    ["bookmarksMode", "Bookmarks display", "Show bookmarks in a top bar, sidebar drawer, or hidden", "seg", [["off", "Hidden"], ["bar", "Top Bar"], ["sidebar", "Sidebar"]]],
    ["readProgress", "Reading progress fill", "Active tab subtly fills as you scroll down a page", "toggle"],
    ["tabNumbers", "Show tab numbers", "Numeric badges (1–9) for Ctrl+1..9 switching", "toggle"],
    ["mediaBar", "Player", "Show swipeable Player footer for controlling multiple audio tabs", "toggle"],
    ["presetArc", "Set Up Like Arc", "Apply Liquid Glass + left sidebar + rounded card preset", "btn", "Apply Preset", () => { window.argon.applyPreset("arc"); showToast("Applied Arc preset"); }]
  ],
  "Performance & RAM": [
    ["ramLive", "Current browser RAM usage", "Total working set across Argon and open Chromium tabs", "ramStat"],
    ["lowRamMode", "Aggressive Low-RAM Mode", "Caps renderer processes, throttles background pages, and sleeps idle tabs faster", "toggle"],
    ["sleepMinutes", "Sleep idle tabs", "Unload unused background tabs to free memory", "seg", [[2, "2 min"], [5, "5 min"], [15, "15 min"], [30, "30 min"], [0, "Never"]]],
    ["dimSleep", "Dim sleeping tabs", "Visually soften unloaded tabs in the tab list", "toggle"],
    ["autoArchiveHours", "Auto-close idle tabs", "Automatically close untouched background tabs", "seg", [[0, "Never"], [12, "12h"], [24, "24h"], [168, "7d"]]],
    ["freeRamBtn", "Free RAM now", "Immediately sleep all inactive background tabs and clear HTTP cache", "btn", "Free RAM Now", () => window.argon.freeRamNow()]
  ],
  "Tabs & Spaces": [
    ["glanceTrigger", "Peek at a link (Glance)", "Open a link in a floating in-window panel over the page", "seg", [["shift", "Shift+Click"], ["alt", "Alt+Click"], ["off", "Off"]]],
    ["addPinFolderBtn", "Pin folders & Live folders", "Group pins into collapsible folders or subscribe to an RSS/Atom feed", "btn", "New Folder", () => openFolderDialog("pinFolder")],
    ["addTabGroupBtn", "Tab groups", "Create a named, collapsible tab group in the current Space", "btn", "New Group", () => openFolderDialog("tabGroup")]
  ],
  "Browsing & Page Tools": [
    ["searchEngine", "Default search engine", "Used by the New Tab bar and Ctrl+K Command Bar", "seg", [["duckduckgo", "DuckDuckGo"], ["google", "Google"], ["brave", "Brave"], ["bing", "Bing"], ["kagi", "Kagi"]]],
    ["searchSuggestions", "Live search suggestions", "Show autocomplete suggestions while typing", "toggle"],
    ["darkenLightPages", "Darken pages that stay light", "Force dark appearance on light-only sites", "toggle"],
    ["translateLang", "Translate target language", "Language used when translating pages", "seg", [["en", "English"], ["hi", "Hindi"], ["es", "Spanish"], ["fr", "French"], ["de", "German"]]],
    ["toolReader", "Reading Mode & Site Markdown", "Strip clutter or render raw Markdown (Ctrl+Shift+R)", "btn", "Open Reader", () => window.argon.toggleReader()],
    ["toolCapture", "Capture page screenshot", "Save a PNG snapshot to Pictures/Argon Captures (Ctrl+Shift+C)", "btn", "Capture", () => window.argon.capturePage()],
    ["toolHide", "Hide anything on page", "Click any element to hide permanently per site (Ctrl+Shift+H)", "btn", "Pick Element", () => window.argon.startHideElement()],
    ["toolUndoHide", "Undo hidden element", "Restore the last hidden element on the active site", "btn", "Undo Hide", () => window.argon.undoHideElement()],
    ["toolDevTools", "Web Inspector (DevTools)", "Inspect DOM, network, and console (F12)", "btn", "Inspect", () => window.argon.openDevTools()]
  ],
  "Privacy & Ad Blocker": [
    ["adBlock", "Built-in Ad & Tracker Blocker", "Blocks 120+ ad/tracker networks and URL patterns before requests load", "toggle"],
    ["cosmeticAdBlock", "Cosmetic ad element hiding", "Removes leftover ad boxes, sponsored cards, and YouTube ad banners", "toggle"],
    ["privacyStrip", "Strip click tracking parameters", "Remove utm_*, fbclid, gclid, mc_cid, igshid from links", "toggle"],
    ["httpsFirst", "Try HTTPS first", "Automatically upgrade http:// addresses to https://", "toggle"],
    ["blockNotifications", "Block notification prompts", "Automatically deny website notification popups", "toggle"],
    ["codingAgents", "Let coding agents use Argon", "Enables Chromium Remote Debugging (port 9222) on next restart", "toggle"]
  ],
  "Extensions": [
    ["openCws", "Browse Chrome Web Store", "Open the official Chrome Web Store in Argon — an 'Add to Argon' button appears automatically on any extension page", "btn", "Open Chrome Web Store", () => window.argon.openChromeWebStore()],
    ["cwsInstallInput", "Install by Chrome Web Store URL or ID", "Paste any Chrome Web Store link (or 32-char ID) to download and install directly", "cwsInstaller"],
    ["loadExt", "Load unpacked extension", "Load a local Chrome extension folder from your PC", "btn", "Load Unpacked", () => window.argon.loadExtension()]
  ],
  "Import & Sync": [
    ["impChrome", "Import from Chrome", "Bring over bookmarks from Google Chrome (read-only)", "btn", "Import", () => window.argon.importBrowser("chrome")],
    ["impEdge", "Import from Edge", "Bring over bookmarks from Microsoft Edge (read-only)", "btn", "Import", () => window.argon.importBrowser("edge")],
    ["impBrave", "Import from Brave", "Bring over bookmarks from Brave Browser (read-only)", "btn", "Import", () => window.argon.importBrowser("brave")],
    ["impArc", "Import from Arc", "Bring over bookmarks from Arc for Windows (read-only)", "btn", "Import", () => window.argon.importBrowser("arc")],
    ["syncPick", "Folder Sync (Dropbox / OneDrive / Local)", "Sync Spaces, pins, folders, bookmarks, and settings through any folder", "btn", "Choose Folder", () => window.argon.pickSyncFolder()],
    ["syncNow", "Sync now", "Merge and save argon-sync.json with your chosen folder", "btn", "Sync Now", () => window.argon.syncNow()]
  ],
  "Shortcuts": [
    ["", "Command bar", "Search tabs, URLs, site shortcuts, and > commands", "kbd", "Ctrl + K"],
    ["", "New tab / Private tab", "Open minimal New Tab or isolated Private Tab", "kbd", "Ctrl+T / Ctrl+Shift+N"],
    ["", "Reopen closed tab", "Restore recently closed tab", "kbd", "Ctrl+Shift+T / Ctrl+Z"],
    ["", "Tabs on side or top", "Toggle vertical sidebar and horizontal top tabs", "kbd", "Ctrl + Shift + S"],
    ["", "Fold sidebar", "Collapse sidebar into icon rail", "kbd", "Ctrl + B"],
    ["", "Split View", "View two tabs side-by-side", "kbd", "Alt+S / Ctrl+Alt+N"],
    ["", "Peek at a link (Glance)", "Open link in floating panel over page", "kbd", "Shift + Click"],
    ["", "Player sound tabs", "Swipe left (upper sound tab) / right (lower sound tab) on Player", "kbd", "Swipe on Player"],
    ["", "Reading Mode / Hide Anything", "Clean reader or permanent element hider", "kbd", "Ctrl+Shift+R / H"],
    ["", "Picture-in-Picture / Capture", "Float playing video or save page screenshot", "kbd", "Ctrl+Shift+P / C"],
    ["", "Find on page / Bookmark", "Search page text or bookmark active page", "kbd", "Ctrl+F / Ctrl+D"],
    ["", "Switch Spaces / Tabs", "Jump to Space 1–9 or Tab 1–9", "kbd", "Alt+1..9 / Ctrl+1..9"]
  ],
  "About": [
    ["reOnboard", "First-run onboarding", "Run the Argon welcome and shortcuts wizard again", "btn", "Run Onboarding", () => openOnboarding()],
    ["", "Argon Browser v0.4.0", "Standalone monochrome Chromium browser. Completely isolated from your other browsers — zero registry edits, zero telemetry.", "info"]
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
      if (key === "syncPick" && S.syncFolder) finalDesc = `Connected: ${S.syncFolder}`;
      t.append(mk("div", "stitle", title), mk("div", "sdesc", finalDesc));
      r.append(t);

      if (type === "toggle") {
        const l = mk("label", "switch"), i = mk("input"); i.type = "checkbox"; i.checked = !!S[key];
        i.onchange = () => window.argon.saveSetting(key, i.checked);
        l.append(i, mk("span", "slider")); r.append(l);
      } else if (type === "seg") {
        const seg = mk("div", "seg");
        for (const [v, label] of opts) {
          const o = mk("button", String(S[key]) === String(v) ? "active" : "", label);
          o.onclick = () => window.argon.saveSetting(key, v);
          seg.append(o);
        }
        r.append(seg);
      } else if (type === "btn") {
        const b = mk("button", "chip-btn active", opts); b.onclick = fn; r.append(b);
      } else if (type === "kbd") {
        r.append(mk("span", "kbd", opts));
      } else if (type === "ramStat") {
        const pill = mk("span", "kbd", currentRamMB ? `${currentRamMB} MB` : "Measuring...");
        r.append(pill);
      } else if (type === "cwsInstaller") {
        const wrap = mk("div", "");
        wrap.style.cssText = "display:flex;gap:6px;min-width:290px;";
        const inp = mk("input", "field");
        inp.placeholder = "Paste Chrome Web Store URL or ID...";
        const b = mk("button", "chip-btn active", "Install");
        b.onclick = async () => {
          if (!inp.value.trim()) return;
          b.textContent = "Installing...";
          await window.argon.installStoreExtension(inp.value.trim());
          inp.value = "";
          b.textContent = "Install";
        };
        wrap.append(inp, b);
        r.append(wrap);
      }
      g.append(r);
    }

    if (secName === "Extensions" && ST.loadedExtensions.length) {
      for (const ext of ST.loadedExtensions) {
        const r = mk("div", "srow");
        const t = mk("div");
        t.append(mk("div", "stitle", `${ext.name} (v${ext.version})`), mk("div", "sdesc", ext.path));
        const b = mk("button", "chip-btn", "Remove");
        b.onclick = () => window.argon.removeExtension(ext.id);
        r.append(t, b);
        g.append(r);
      }
    }

    sec.append(g);
    frag.append(sec);
  }
  $("smain").replaceChildren(frag);
}
$("sfilter").oninput = () => renderSettingsPage();

/* 5-Step Onboarding Wizard (Includes Shortcuts!) */
function openOnboarding() {
  obStep = 0;
  openModal("onboardBack", renderOnboarding);
}
function renderOnboarding() {
  const S = ST.settings;
  const box = $("obContent");
  $("obPrev").hidden = obStep === 0;
  $("obDots").textContent = `${obStep + 1} / 5`;
  $("obNext").textContent = obStep === 4 ? "Start Browsing" : "Continue";

  if (obStep === 0) {
    box.innerHTML = `<h2>Welcome to Argon</h2><p>Pure monochrome design with true Liquid Glass, built-in ad blocking, and low RAM usage. Pick your surface and theme.</p><div class="ob-grid" id="obGlass"></div><div class="ob-grid" id="obTheme"></div>`;
    [["liquid", "Liquid Glass"], ["frosted", "Frosted"], ["solid", "Solid"]].forEach(([v, l]) => {
      const b = mk("button", "ob-opt" + (S.glass === v ? " active" : ""), l);
      b.onclick = async () => { await window.argon.saveSetting("glass", v); renderOnboarding(); };
      $("obGlass").append(b);
    });
    [["dark", "Dark"], ["light", "Light"], ["system", "System"]].forEach(([v, l]) => {
      const b = mk("button", "ob-opt" + (S.theme === v ? " active" : ""), l);
      b.onclick = async () => { await window.argon.saveSetting("theme", v); renderOnboarding(); };
      $("obTheme").append(b);
    });
  } else if (obStep === 1) {
    box.innerHTML = `<h2>Pick your layout</h2><p>Use a vertical sidebar, minimal dark frame, or classic tabs on top.</p><div class="ob-grid" id="obPre"></div>`;
    [["arc", "Set Up Like Arc"], ["minimal", "Minimal Sidebar"], ["top", "Top Tabs"]].forEach(([v, l]) => {
      const b = mk("button", "ob-opt", l);
      b.onclick = async () => { await window.argon.applyPreset(v); showToast(`Applied ${l}`); };
      $("obPre").append(b);
    });
  } else if (obStep === 2) {
    box.innerHTML = `<h2>Search &amp; Ad Blocker</h2><p>Choose your default search engine. Built-in Ad &amp; Tracker Blocking and Low-RAM tab sleeping are enabled by default.</p><div class="ob-grid" id="obEng"></div>`;
    [["duckduckgo", "DuckDuckGo"], ["google", "Google"], ["brave", "Brave"]].forEach(([v, l]) => {
      const b = mk("button", "ob-opt" + (S.searchEngine === v ? " active" : ""), l);
      b.onclick = async () => { await window.argon.saveSetting("searchEngine", v); renderOnboarding(); };
      $("obEng").append(b);
    });
  } else if (obStep === 3) {
    box.innerHTML = `<h2>Essential Shortcuts &amp; Gestures</h2><p>Navigate Argon at keyboard speed—everything is one keystroke or swipe away.</p><div class="ob-keys" id="obKeys"></div>`;
    const list = [
      ["Command Bar", "Ctrl + K"],
      ["New Tab", "Ctrl + T"],
      ["Peek (Glance)", "Shift + Click"],
      ["Split View", "Alt + S"],
      ["Fold Sidebar", "Ctrl + B"],
      ["Top / Side Tabs", "Ctrl + Shift + S"],
      ["Reading Mode", "Ctrl + Shift + R"],
      ["Switch Spaces", "Swipe Sidebar"],
      ["Switch Sound Tab", "Swipe Player"],
      ["Settings", "Ctrl + ,"]
    ];
    list.forEach(([lbl, k]) => {
      const r = mk("div", "ob-krow");
      r.append(mk("span", "", lbl), mk("span", "kbd", k));
      $("obKeys").append(r);
    });
  } else {
    box.innerHTML = `<h2>Bring things over</h2><p>Import your bookmarks in one click (read-only, never modifies your other browsers).</p><div class="ob-grid" id="obImp"></div>`;
    [["chrome", "Chrome"], ["edge", "Edge"], ["brave", "Brave"], ["arc", "Arc"], ["vivaldi", "Vivaldi"]].forEach(([v, l]) => {
      const b = mk("button", "ob-opt", l);
      b.onclick = () => window.argon.importBrowser(v);
      $("obImp").append(b);
    });
  }
}
$("obNext").onclick = async () => {
  if (obStep < 4) { obStep++; renderOnboarding(); }
  else { await window.argon.saveSetting("onboarded", true); closeModals(); }
};
$("obPrev").onclick = () => { if (obStep > 0) { obStep--; renderOnboarding(); } };
$("obSkip").onclick = async () => { await window.argon.saveSetting("onboarded", true); closeModals(); };

/* Drawer Panel */
function openDrawer(kind) {
  openModal("panelBack", () => {
    const body = $("panelBody");
    const act = $("panelAction");
    act.hidden = true;
    if (kind === "bookmarks") {
      $("panelTitle").textContent = "Bookmarks";
      act.hidden = false; act.textContent = "+ Bookmark Current";
      act.onclick = () => { window.argon.toggleBookmark(); openDrawer("bookmarks"); };
      body.replaceChildren(...(ST.bookmarks.length ? ST.bookmarks.map(b => {
        const r = mk("div", "prow");
        r.append(mk("span", "", b.title || b.url), btn("close", "Remove", () => window.argon.removeBookmark(b.url)));
        r.onclick = () => { closeModals(); window.argon.createTab(b.url, { active: true }); };
        return r;
      }) : [mk("div", "prow", "No bookmarks yet. Press Ctrl+D on any page.")]));
    } else if (kind === "history") {
      $("panelTitle").textContent = "History (Local Only)";
      act.hidden = false; act.textContent = "Clear History";
      act.onclick = () => { window.argon.clearHistory(); closeModals(); };
      body.replaceChildren(...(ST.history.length ? ST.history.map(h => {
        const r = mk("div", "prow");
        r.append(mk("span", "", h.title || h.url), mk("span", "", h.url));
        r.onclick = () => { closeModals(); window.argon.createTab(h.url, { active: true }); };
        return r;
      }) : [mk("div", "prow", "No browsing history yet.")]));
    } else if (kind === "downloads") {
      $("panelTitle").textContent = "Downloads";
      body.replaceChildren(...(ST.downloads.length ? ST.downloads.map(d => {
        const r = mk("div", "prow");
        const pct = d.total > 0 ? Math.round((100 * d.received) / d.total) + "%" : d.state;
        r.append(mk("span", "", d.filename), mk("span", "", d.state === "completed" ? "Open" : pct));
        r.onclick = () => { if (d.savePath) window.argon.openDownload(d.savePath); };
        r.oncontextmenu = e => { e.preventDefault(); if (d.savePath) window.argon.showDownload(d.savePath); };
        return r;
      }) : [mk("div", "prow", "No downloads yet.")]));
    }
  });
}

/* Folder / Group Dialog */
function openFolderDialog(mode) {
  folderDialogMode = mode;
  $("folderDialogTitle").textContent = mode === "tabGroup" ? "New Tab Group" : "New Pin Folder / Live Folder";
  $("folderName").value = "";
  $("folderFeed").value = "";
  $("folderFeed").hidden = mode === "tabGroup";
  openModal("folderBack", () => $("folderName").focus());
}
$("folderOk").onclick = () => {
  const name = $("folderName").value.trim() || (folderDialogMode === "tabGroup" ? "Group" : "Folder");
  if (folderDialogMode === "tabGroup") window.argon.addTabGroup(name, COLORS[ST.tabGroups.length % COLORS.length], ST.activeTabId ? [ST.activeTabId] : []);
  else window.argon.addPinFolder(name, $("folderFeed").value.trim());
  closeModals();
};

/* Find Bar */
function openFindBar() { $("findBar").hidden = false; $("findInput").focus(); $("findInput").select(); }
function closeFindBar() { $("findBar").hidden = true; $("findCount").textContent = ""; window.argon.stopFind(); }
$("findInput").oninput = () => {
  const q = $("findInput").value;
  if (q) window.argon.findInPage(q, { forward: true, findNext: false });
  else { $("findCount").textContent = ""; window.argon.stopFind(); }
};
$("findInput").onkeydown = e => {
  if (e.key === "Enter") window.argon.findInPage($("findInput").value, { forward: !e.shiftKey, findNext: true });
  else if (e.key === "Escape") closeFindBar();
};
$("findNext").onclick = () => window.argon.findInPage($("findInput").value, { forward: true, findNext: true });
$("findPrev").onclick = () => window.argon.findInPage($("findInput").value, { forward: false, findNext: true });
$("findClose").onclick = closeFindBar;

/* Modals */
function openModal(id, after) {
  closeModals();
  $(id).classList.add("open");
  window.argon.setOverlayOpen(true);
  if (after) after();
}
function closeModals() {
  ["paletteBack", "spaceBack", "panelBack", "readerBack", "folderBack", "onboardBack", "shieldBack"].forEach(id => $(id).classList.remove("open"));
  window.argon.setOverlayOpen(false);
}

/* Command Bar */
function openPalette() {
  openModal("paletteBack", () => { $("pin").value = ""; $("pin").focus(); renderPalette(""); });
}
let palTimer = 0;
async function renderPalette(q) {
  const ql = q.trim().toLowerCase();
  items = [];
  if (ql && !ql.startsWith(">")) {
    const url = resolveUrl(q);
    items.push({ l: `Go / Search: ${q.trim()}`, h: "Enter", run: () => window.argon.createTab(url, { active: true }) });
  }
  for (const t of ST.tabs) {
    if (!ql || (t.title || "").toLowerCase().includes(ql) || (t.url || "").toLowerCase().includes(ql)) {
      const spName = ST.spaces.find(s => s.id === t.spaceId)?.name || "";
      items.push({ l: t.title || t.url, h: spName ? `${spName} \u00b7 Tab` : "Tab", run: () => window.argon.activateTab(t.id) });
    }
  }
  const cmds = [
    { l: "New Tab", h: "Ctrl+T", run: () => window.argon.createTab("argon://newtab", { active: true }) },
    { l: "New Private Tab", h: "Ctrl+Shift+N", run: () => window.argon.createTab("argon://newtab", { active: true, isPrivate: true }) },
    { l: "Toggle Split View", h: "Alt+S", run: () => window.argon.toggleSplit() },
    { l: "Reading Mode", h: "Ctrl+Shift+R", run: () => window.argon.toggleReader() },
    { l: "Free RAM Now", h: "Sleep Tabs", run: () => window.argon.freeRamNow() },
    { l: "Open Chrome Web Store", h: "Extensions", run: () => window.argon.openChromeWebStore() },
    { l: "Capture Page Screenshot", h: "Ctrl+Shift+C", run: () => window.argon.capturePage() },
    { l: "Hide Anything on Page", h: "Ctrl+Shift+H", run: () => window.argon.startHideElement() },
    { l: "Darken Light Page", h: "Dark Mode", run: () => window.argon.toggleDarkenPage() },
    { l: "Translate Page", h: "Translate", run: () => window.argon.translatePage(false) },
    { l: "Picture-in-Picture", h: "Ctrl+Shift+P", run: () => window.argon.togglePiP() },
    { l: "Reopen Closed Tab", h: "Ctrl+Shift+T", run: () => window.argon.reopenClosed() },
    { l: "Open Settings", h: "Ctrl+,", run: () => window.argon.createTab("argon://settings", { active: true }) }
  ];
  for (const c of cmds) { if (!ql || c.l.toLowerCase().includes(ql.replace(/^>/, ""))) items.push(c); }
  sel = 0;
  paintPalette();

  if (ql.length >= 2) {
    clearTimeout(palTimer);
    palTimer = setTimeout(async () => {
      const sugg = await window.argon.suggest(q);
      if ($("pin").value.trim().toLowerCase() !== ql) return;
      sugg.forEach(s => {
        items.push({
          l: s.label,
          h: s.sub || "Suggestion",
          run: () => s.kind === "cmd" ? runBarCommand(s.id) : window.argon.createTab(s.url || resolveUrl(s.query || s.label), { active: true })
        });
      });
      paintPalette();
    }, 150);
  }
}
function paintPalette() {
  $("plist").replaceChildren(...items.slice(0, 36).map((it, i) => {
    const r = mk("div", "prow" + (i === sel ? " sel" : ""));
    r.append(mk("span", "", it.l), mk("span", "", it.h));
    r.onclick = () => { closeModals(); it.run(); };
    return r;
  }));
}
$("pin").oninput = e => renderPalette(e.target.value);
$("pin").onkeydown = e => {
  if (e.key === "ArrowDown") { sel = Math.min(sel + 1, items.length - 1); paintPalette(); e.preventDefault(); }
  else if (e.key === "ArrowUp") { sel = Math.max(sel - 1, 0); paintPalette(); e.preventDefault(); }
  else if (e.key === "Enter" && items[sel]) { const it = items[sel]; closeModals(); it.run(); }
  else if (e.key === "Escape") closeModals();
};

/* Space Dialog */
function buildColors() {
  $("spaceColors").replaceChildren(...COLORS.map(c => {
    const b = mk("button", "color-swatch" + (c === chosenColor ? " active" : ""));
    b.style.background = c;
    b.onclick = () => { chosenColor = c; buildColors(); };
    return b;
  }));
}
buildColors();
$("spaceSeg").onclick = e => {
  const b = e.target.closest("button");
  if (!b) return;
  $("spaceSeg").querySelectorAll("button").forEach(x => x.classList.toggle("active", x === b));
  isolated = b.dataset.v === "1";
};
$("spaceOk").onclick = () => {
  window.argon.addSpace($("spaceName").value.trim() || "Space", chosenColor, isolated);
  closeModals();
};

/* Wire Buttons */
[["back", "back", () => window.argon.nav("back")],
 ["fwd", "forward", () => window.argon.nav("forward")],
 ["reload", "reload", () => window.argon.nav("reload")],
 ["foldBtn", "sidebar", () => window.argon.saveSetting("layout", ST.settings.layout === "icons" ? "sidebar" : "icons")],
 ["tBack", "back", () => window.argon.nav("back")],
 ["tFwd", "forward", () => window.argon.nav("forward")],
 ["tReload", "reload", () => window.argon.nav("reload")],
 ["tSplit", "split", () => window.argon.toggleSplit()],
 ["tCmd", "search", openPalette],
 ["tCog", "settings", () => window.argon.createTab("argon://settings", { active: true })],
 ["ramBtn", "bolt", () => window.argon.freeRamNow()],
 ["bmBtn", "bookmark", () => openDrawer("bookmarks")],
 ["histBtn", "history", () => openDrawer("history")],
 ["dlBtn", "download", () => openDrawer("downloads")],
 ["readerBtn", "reader", () => window.argon.toggleReader()],
 ["splitBtn", "split", () => window.argon.toggleSplit()],
 ["pill", "search", openPalette],
 ["cog", "settings", () => window.argon.createTab("argon://settings", { active: true })],
 ["gBack", "back", () => window.argon.glanceNav("back")],
 ["gFwd", "forward", () => window.argon.glanceNav("forward")],
 ["gReload", "reload", () => window.argon.glanceNav("reload")],
 ["mediaPrev", "prev", () => cycleMediaTab(-1)],
 ["mediaNext", "next", () => cycleMediaTab(1)]
].forEach(([id, ic, fn]) => { $(id).replaceChildren(icon(ic)); $(id).onclick = fn; });

$("shieldIcon").replaceChildren(icon("shield"));
$("shieldBtn").onclick = openShieldModal;
$("shieldClose").onclick = closeModals;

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

["paletteBack", "spaceBack", "panelBack", "readerBack", "folderBack", "shieldBack"].forEach(id => {
  $(id).onclick = e => { if (e.target === $(id)) closeModals(); };
});
document.addEventListener("keydown", e => {
  if (e.key === "Escape") {
    if (ST?.glance?.open) window.argon.closeGlance();
    closeModals(); closeFindBar(); hideCtxMenu();
  }
});

// Periodically refresh live RAM stat when Settings is open
setInterval(async () => {
  const cur = ST?.tabs?.find(t => t.id === ST.activeTabId);
  if (cur && cur.url === "argon://settings" && activeSettingsSection === "Performance & RAM") {
    currentRamMB = await window.argon.getRamUsage();
    renderSettingsPage();
  }
}, 4000);

/* IPC Listeners */
window.argon.onState(s => { ST = s; scheduleRender(); });
window.argon.onCommand((cmd, payload) => {
  if (cmd === "palette") openPalette();
  else if (cmd === "find") openFindBar();
  else if (cmd === "panel") openDrawer(payload);
});
window.argon.onProgress(({ id, pct }) => {
  const f = document.querySelector(`.tab-item[data-id="${id}"] .progress`);
  if (f) f.style.width = pct + "%";
});
window.argon.onToast(showToast);
window.argon.onFindResult(res => {
  if (res) $("findCount").textContent = `${res.activeMatchOrdinal || 0}/${res.matches || 0}`;
});
window.argon.onReaderData(data => {
  $("readerTitle").textContent = data.title || "Reading Mode";
  const body = $("readerBody");
  if (data.isMarkdown) body.replaceChildren(mk("pre", "", data.text || ""));
  else body.replaceChildren(mk("h1", "", data.title || ""), ...(data.blocks || []).map(b => mk(b.tag, "", b.text)));
  $("readerBack").classList.add("open");
});

window.argon.getState().then(async s => {
  ST = s;
  currentRamMB = await window.argon.getRamUsage().catch(() => 0);
  render();
});
