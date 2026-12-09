const { ipcRenderer } = require("electron");

let glanceTrigger = "shift";
let hideMode = false;
let hoverBox = null;

const COSMETIC_AD_CSS = `
  ins.adsbygoogle, .adsbygoogle, [id^="google_ads_iframe"], [id^="div-gpt-ad"],
  [data-ad-slot], [data-ad-client], .ad-banner, .ad-container, .ad-wrapper,
  .sponsored-content, .taboola-widget, #taboola-below-article-thumbnails,
  .OUTBRAIN, [data-widget-id*="outbrain"], iframe[src*="doubleclick.net"],
  iframe[src*="googlesyndication.com"], iframe[src*="adnxs.com"],
  ytd-promoted-sparkles-web-renderer, ytd-display-ad-renderer,
  ytd-in-feed-ad-layout-renderer, ytd-banner-promo-renderer, #player-ads {
    display: none !important;
  }
`;

ipcRenderer.invoke("argon:getPageConfig", location.hostname).then(cfg => {
  if (!cfg) return;
  if (cfg.glanceTrigger) glanceTrigger = cfg.glanceTrigger;
  if (cfg.hiddenSelectors && cfg.hiddenSelectors.length) applyHidden(cfg.hiddenSelectors);
  if (cfg.darken) applyDarken(true);
  if (cfg.cosmeticAdBlock) applyCosmeticAds(true);
}).catch(() => {});

ipcRenderer.on("argon:glanceTrigger", (_, t) => { glanceTrigger = t; });
ipcRenderer.on("argon:applyHidden", (_, sels) => applyHidden(sels));
ipcRenderer.on("argon:applyDarken", (_, on) => applyDarken(on));
ipcRenderer.on("argon:applyCosmeticAds", (_, on) => applyCosmeticAds(on));
ipcRenderer.on("argon:startHideMode", () => startHidePicker());

function applyCosmeticAds(on) {
  let st = document.getElementById("__argon_adblock_css");
  if (!on) { if (st) st.remove(); return; }
  if (!st) {
    st = document.createElement("style");
    st.id = "__argon_adblock_css";
    (document.head || document.documentElement).appendChild(st);
  }
  st.textContent = COSMETIC_AD_CSS;
}

function applyHidden(selectors) {
  let st = document.getElementById("__argon_hide_css");
  if (!st) {
    st = document.createElement("style");
    st.id = "__argon_hide_css";
    (document.head || document.documentElement).appendChild(st);
  }
  st.textContent = selectors.length ? selectors.map(s => `${s} { display: none !important; }`).join("\n") : "";
}

function applyDarken(on) {
  let st = document.getElementById("__argon_darken_css");
  if (!on) { if (st) st.remove(); return; }
  if (!st) {
    st = document.createElement("style");
    st.id = "__argon_darken_css";
    (document.head || document.documentElement).appendChild(st);
  }
  st.textContent = `
    html { filter: invert(0.92) hue-rotate(180deg) !important; background: #111 !important; }
    img, video, picture, canvas, svg, iframe { filter: invert(1) hue-rotate(180deg) !important; }
  `;
}

function cssSelectorFor(el) {
  if (!el || el === document.body || el === document.documentElement) return null;
  if (el.id) return "#" + CSS.escape(el.id);
  const parts = [];
  let cur = el;
  while (cur && cur.nodeType === 1 && cur !== document.body && parts.length < 4) {
    let seg = cur.tagName.toLowerCase();
    if (cur.classList && cur.classList.length) {
      seg += "." + [...cur.classList].slice(0, 2).map(c => CSS.escape(c)).join(".");
    }
    parts.unshift(seg);
    cur = cur.parentElement;
  }
  return parts.join(" > ");
}

function startHidePicker() {
  hideMode = true;
  if (!hoverBox) {
    hoverBox = document.createElement("div");
    hoverBox.style.cssText = "position:fixed;pointer-events:none;z-index:2147483647;border:2px solid #ffffff;background:rgba(255,255,255,.16);border-radius:4px;transition:all 60ms;";
    document.documentElement.appendChild(hoverBox);
  }
  const onMove = e => {
    if (!hideMode) return;
    const t = document.elementFromPoint(e.clientX, e.clientY);
    if (!t || t === hoverBox) return;
    const r = t.getBoundingClientRect();
    hoverBox.style.left = r.left + "px";
    hoverBox.style.top = r.top + "px";
    hoverBox.style.width = r.width + "px";
    hoverBox.style.height = r.height + "px";
  };
  const cleanup = () => {
    hideMode = false;
    if (hoverBox) { hoverBox.remove(); hoverBox = null; }
    window.removeEventListener("mousemove", onMove, true);
    window.removeEventListener("click", onClick, true);
    window.removeEventListener("keydown", onKey, true);
  };
  const onClick = e => {
    if (!hideMode) return;
    e.preventDefault(); e.stopPropagation();
    const sel = cssSelectorFor(e.target);
    cleanup();
    if (sel) ipcRenderer.send("argon:hideSelector", { host: location.hostname, selector: sel });
  };
  const onKey = e => { if (e.key === "Escape") cleanup(); };
  window.addEventListener("mousemove", onMove, true);
  window.addEventListener("click", onClick, true);
  window.addEventListener("keydown", onKey, true);
}

// Glance (Peek): intercept Shift+Click or Alt+Click on any link (works inside Shadow DOM too)
function findAnchor(e) {
  const path = e.composedPath ? e.composedPath() : [e.target];
  for (const node of path) {
    if (node && node.tagName === "A" && node.href) return node;
    if (node && node.closest) {
      const a = node.closest("a[href]");
      if (a) return a;
    }
  }
  return null;
}

window.addEventListener("click", (e) => {
  if (hideMode || glanceTrigger === "off" || e.button !== 0) return;
  const match = glanceTrigger === "shift" ? (e.shiftKey && !e.altKey) : (e.altKey && !e.shiftKey);
  if (!match) return;
  const a = findAnchor(e);
  if (!a || !/^https?:/i.test(a.href)) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  ipcRenderer.send("argon:glance", a.href);
}, true);

// Reading progress
let tick = 0;
window.addEventListener("scroll", () => {
  if (tick) return;
  tick = setTimeout(() => {
    tick = 0;
    const el = document.scrollingElement;
    if (!el) return;
    const max = el.scrollHeight - el.clientHeight;
    const pct = max > 0 ? Math.min(100, Math.max(0, Math.round((100 * el.scrollTop) / max))) : 0;
    ipcRenderer.send("argon:progress", pct);
  }, 150);
}, { passive: true });

// Two-finger swipe back at left edge
let swipeAccum = 0, swipeReset = 0;
window.addEventListener("wheel", (e) => {
  if (Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.6 && Math.abs(e.deltaX) > 25) {
    const el = document.scrollingElement;
    if (el && el.scrollLeft === 0 && e.deltaX < 0) {
      swipeAccum += e.deltaX;
      clearTimeout(swipeReset);
      swipeReset = setTimeout(() => { swipeAccum = 0; }, 220);
      if (swipeAccum < -140) {
        swipeAccum = 0;
        ipcRenderer.send("argon:swipeBack");
      }
    }
  }
}, { passive: true });
