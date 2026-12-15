const { ipcRenderer } = require("electron");

let glanceTrigger = "shift";
let hideMode = false;
let hoverBox = null;
let hideBanner = null;

const AD_COSMETIC_CSS = `
  ins.adsbygoogle, .adsbygoogle, [id^="google_ads_iframe"], [id^="div-gpt-ad"],
  [data-ad-slot], [data-ad-client], [data-ad-unit], [data-ad-region],
  .ad-banner, .ad-container, .ad-wrapper, .ad-box, .ad-slot, .ads-container,
  .ad-leaderboard, .ad-sidebar, .ad-placeholder, .ad-overlay, .interstitial-ad, .popup-ad,
  .sponsored-content, .sponsored-post, .sponsored-link, [data-sponsored="true"],
  .taboola-widget, #taboola-below-article-thumbnails, [id^="taboola-"],
  .OUTBRAIN, [data-widget-id*="outbrain"], [class*="outbrain"],
  iframe[src*="doubleclick.net"], iframe[src*="googlesyndication.com"], iframe[src*="adnxs.com"],
  iframe[src*="amazon-adsystem.com"], iframe[src*="taboola.com"], iframe[src*="outbrain.com"],
  iframe[src*="criteo.com"], iframe[src*="pubmatic.com"], iframe[src*="rubiconproject.com"],
  ytd-promoted-sparkles-web-renderer, ytd-display-ad-renderer, ytd-in-feed-ad-layout-renderer,
  ytd-banner-promo-renderer, ytd-ad-slot-renderer, ytd-action-companion-ad-renderer,
  ytd-merch-shelf-renderer, ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-ads"],
  #player-ads, #masthead-ad, .ytp-ad-overlay-container, .ytp-ad-message-container,
  .ytp-ad-player-overlay, .ytp-ad-module, .ytp-ad-progress-list, .ytp-ad-text,
  shreddit-ad-post, [data-testid="ad-slot"], [data-testid="placementTracking"],
  [aria-label="Advertisement"], [aria-label="Sponsored"], #tads, #tadsb, .commercial-unit-desktop-top,
  .native-ad, .dfp-ad, .gpt-ad, .carbon-wrap, #carbonads, [class*="ad-unit"], [id*="ad_unit"] {
    display: none !important;
    visibility: hidden !important;
    height: 0 !important;
    min-height: 0 !important;
    pointer-events: none !important;
  }
`;

const KILL_ANIMATIONS_CSS = `
  *, *::before, *::after {
    animation-duration: 0.001ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.001ms !important;
    scroll-behavior: auto !important;
  }
`;

function setStyle(id, css) {
  let st = document.getElementById(id);
  if (!css) { if (st) st.remove(); return; }
  if (!st) {
    st = document.createElement("style");
    st.id = id;
    (document.head || document.documentElement).appendChild(st);
  }
  st.textContent = css;
}

function applyCosmeticAds(on) {
  setStyle("__argon_adblock_css", on ? AD_COSMETIC_CSS : "");
  if (on && /(^|\.)youtube\.com$/i.test(location.hostname)) startYouTubeAdKiller();
}

function applyKillAnimations(on) {
  setStyle("__argon_kill_anim_css", on ? KILL_ANIMATIONS_CSS : "");
}

function applyHidden(selectors) {
  const css = selectors && selectors.length ? selectors.map(s => `${s} { display: none !important; }`).join("\n") : "";
  setStyle("__argon_hide_css", css);
}

function applyDarken(on) {
  setStyle("__argon_darken_css", on ? `
    html { filter: invert(0.92) hue-rotate(180deg) !important; background: #111 !important; }
    img, video, picture, canvas, svg, iframe { filter: invert(1) hue-rotate(180deg) !important; }
  ` : "");
}

// Aggressive YouTube video ad skipper/muter
let ytStarted = false;
function startYouTubeAdKiller() {
  if (ytStarted) return;
  ytStarted = true;
  setInterval(() => {
    const player = document.querySelector(".html5-video-player");
    if (!player) return;
    const isAd = player.classList.contains("ad-showing") || player.classList.contains("ad-interrupting");
    const skipBtn = document.querySelector(".ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-skip-ad-button__text");
    if (skipBtn) skipBtn.click();
    if (isAd) {
      const v = player.querySelector("video");
      if (v) {
        v.muted = true;
        v.playbackRate = 16;
        if (isFinite(v.duration) && v.duration > 0) v.currentTime = v.duration;
      }
    }
  }, 250);
}

function enableLazyMedia() {
  const markLazy = (root) => {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll("img:not([loading])").forEach(img => {
      img.setAttribute("loading", "lazy");
      img.setAttribute("decoding", "async");
    });
    root.querySelectorAll("iframe:not([loading])").forEach(fr => {
      fr.setAttribute("loading", "lazy");
    });
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => markLazy(document), { once: true });
  } else {
    markLazy(document);
  }
  const obs = new MutationObserver(muts => {
    for (const m of muts) {
      for (const n of m.addedNodes) {
        if (n.nodeType !== 1) continue;
        if (n.tagName === "IMG" && !n.hasAttribute("loading")) {
          n.setAttribute("loading", "lazy"); n.setAttribute("decoding", "async");
        } else if (n.tagName === "IFRAME" && !n.hasAttribute("loading")) {
          n.setAttribute("loading", "lazy");
        } else if (n.querySelectorAll) {
          markLazy(n);
        }
      }
    }
  });
  obs.observe(document.documentElement, { childList: true, subtree: true });
}


// Optional conservative referrer hardening (pair with main.js client-hint & tracker blocking)
function applyFingerprintingHardening() {
  try {
    const meta = document.createElement("meta");
    meta.name = "referrer";
    meta.content = "strict-origin-when-cross-origin";
    (document.head || document.documentElement).appendChild(meta);
  } catch (e) {}
}

ipcRenderer.invoke("argon:getPageConfig", location.hostname).then(cfg => {
  if (!cfg) return;
  if (cfg.glanceTrigger) glanceTrigger = cfg.glanceTrigger;
  if (cfg.hiddenSelectors && cfg.hiddenSelectors.length) applyHidden(cfg.hiddenSelectors);
  if (cfg.darken) applyDarken(true);
  if (cfg.cosmeticAdBlock) applyCosmeticAds(true);
  if (cfg.killPageAnimations) applyKillAnimations(true);
  if (cfg.lazyLoadMedia) enableLazyMedia();
  if (cfg.fingerprinting) applyFingerprintingHardening();
}).catch(() => {});

ipcRenderer.on("argon:glanceTrigger", (_, t) => { glanceTrigger = t; });
ipcRenderer.on("argon:applyHidden", (_, sels) => applyHidden(sels));
ipcRenderer.on("argon:applyDarken", (_, on) => applyDarken(on));
ipcRenderer.on("argon:applyCosmeticAds", (_, on) => applyCosmeticAds(on));
ipcRenderer.on("argon:applyKillAnimations", (_, on) => applyKillAnimations(on));
ipcRenderer.on("argon:startHideMode", () => startHidePicker());

// Track Picture-in-Picture state so active PiP tabs are never discarded or auto-closed
document.addEventListener("enterpictureinpicture", () => {
  ipcRenderer.send("argon:pipState", true);
}, true);
document.addEventListener("leavepictureinpicture", () => {
  ipcRenderer.send("argon:pipState", false);
}, true);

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
  if (hideMode) return;
  hideMode = true;
  hoverBox = document.createElement("div");
  hoverBox.style.cssText = "position:fixed;pointer-events:none;z-index:2147483646;border:2px solid #8CA5BD;background:rgba(140,165,189,.18);border-radius:4px;box-shadow:0 0 0 1px rgba(0,0,0,.6);";
  document.documentElement.appendChild(hoverBox);

  hideBanner = document.createElement("div");
  hideBanner.textContent = "Argon Hide Anything: Click any element to hide permanently · Press Esc to cancel";
  hideBanner.style.cssText = "position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:2147483647;background:#14171B;color:#F1F3F5;border:1px solid rgba(140,165,189,.42);padding:8px 16px;border-radius:999px;font:12.5px system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.5);pointer-events:none;";
  document.documentElement.appendChild(hideBanner);

  const onMove = e => {
    if (!hideMode) return;
    const t = document.elementFromPoint(e.clientX, e.clientY);
    if (!t || t === hoverBox || t === hideBanner) return;
    const r = t.getBoundingClientRect();
    hoverBox.style.left = r.left + "px";
    hoverBox.style.top = r.top + "px";
    hoverBox.style.width = r.width + "px";
    hoverBox.style.height = r.height + "px";
  };
  const cleanup = () => {
    hideMode = false;
    if (hoverBox) { hoverBox.remove(); hoverBox = null; }
    if (hideBanner) { hideBanner.remove(); hideBanner = null; }
    window.removeEventListener("mousemove", onMove, true);
    window.removeEventListener("click", onClick, true);
    window.removeEventListener("keydown", onKey, true);
  };
  const onClick = e => {
    if (!hideMode) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const sel = cssSelectorFor(e.target);
    cleanup();
    if (sel) ipcRenderer.send("argon:hideSelector", { host: location.hostname, selector: sel });
  };
  const onKey = e => { if (e.key === "Escape") cleanup(); };
  window.addEventListener("mousemove", onMove, true);
  window.addEventListener("click", onClick, true);
  window.addEventListener("keydown", onKey, true);
}

// Glance (Peek)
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
  }, 160);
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


// Chrome Web Store compatibility helper: detects extension pages & routes disabled "Add to Chrome" clicks
// through Argon's permission prompt + native CRX installer (does not alter non-CWS pages).
(function initChromeWebStoreHook() {
  try {
    if (location.hostname !== "chromewebstore.google.com") return;
    const getExtId = () => {
      const m = location.pathname.match(/\/detail\/[^/]+\/([a-p]{32})(?:\/|$)/i);
      return m ? m[1].toLowerCase() : null;
    };
    const enhanceStoreUi = () => {
      const extId = getExtId();
      if (!extId) return;
      document.querySelectorAll("button").forEach(btn => {
        if (btn.dataset.__argonCwsWired) return;
        const txt = (btn.textContent || "").trim();
        if (/^Add to (Chrome|Argon)$/i.test(txt)) {
          btn.dataset.__argonCwsWired = "1";
          btn.disabled = false;
          btn.removeAttribute("disabled");
          btn.setAttribute("aria-disabled", "false");
          btn.style.pointerEvents = "auto";
          btn.style.opacity = "1";
          btn.style.cursor = "pointer";
          btn.title = "Install into Argon Browser (permission prompt will appear)";
          btn.addEventListener("click", (ev) => {
            ev.preventDefault();
            ev.stopImmediatePropagation();
            const current = getExtId();
            if (current) ipcRenderer.send("argon:cwsRequestInstall", current);
          }, true);
        }
      });
    };
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", enhanceStoreUi, { once: true });
    } else {
      enhanceStoreUi();
    }
    let queued = false;
    const mo = new MutationObserver(() => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; enhanceStoreUi(); });
    });
    mo.observe(document, { childList: true, subtree: true });
  } catch (e) {}
})();

// Only send activity flags and coordinates. Never transmit form contents.
let edited = false;
document.addEventListener("input", e => {
  if (!edited && e.isTrusted) {
    edited = true;
    ipcRenderer.send("argon:formEdited");
  }
}, true);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) ipcRenderer.send("argon:scrollPosition", window.scrollX, window.scrollY);
});
ipcRenderer.on("argon:restoreScroll", (_, x, y) => {
  requestAnimationFrame(() => window.scrollTo(x, y));
});
