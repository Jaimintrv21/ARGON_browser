/* ==========================================================================
   ARGON BROWSER DESIGN SYSTEM — SHARED COMPONENT HELPERS & COLOR UTILITIES
   Loaded before chrome.js. Zero hardcoded colors outside palette definitions.
   ========================================================================== */

const DS_PASTEL_PRESETS = [
  { name: "Soft Pink", hex: "#F3DCE3" },
  { name: "Blush", hex: "#F2DFDC" },
  { name: "Peach", hex: "#F5E2D3" },
  { name: "Apricot", hex: "#F4E5CE" },
  { name: "Butter Yellow", hex: "#F4F0D4" },
  { name: "Mint", hex: "#DCF0E4" },
  { name: "Sage", hex: "#DCE7DF" },
  { name: "Seafoam", hex: "#D5ECE9" },
  { name: "Sky", hex: "#D6E8F4" },
  { name: "Powder Blue", hex: "#DCE5F0" },
  { name: "Ice Blue", hex: "#E1ECF2" },
  { name: "Sand", hex: "#EAE4D8" },
  { name: "Mist Gray", hex: "#E7EAEE" },
  { name: "Cool Stone", hex: "#DFE3E6" }
];

const DS_NEUTRAL_PRESETS = [
  { name: "White", hex: "#FFFFFF" },
  { name: "Off-White", hex: "#F3F4F6" },
  { name: "Light Gray", hex: "#E5E8EC" },
  { name: "Graphite", hex: "#1C2026" },
  { name: "Near-Black", hex: "#0C0E11" }
];

const DS_ACCENT_PRESETS = [
  { id: "blue-gray", name: "Blue-Gray (Default)" },
  { id: "graphite", name: "Graphite" },
  { id: "slate", name: "Slate" },
  { id: "silver", name: "Silver" },
  { id: "warm", name: "Warm Neutral" }
];

function dsEl(tag, cls, text) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
}

/* --- Strict 3 / 6 / 8 digit HEX parsing, normalization & validation --- */
function dsParseHex(input) {
  const raw = String(input || "").trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{3}$|^[0-9a-fA-F]{6}$|^[0-9a-fA-F]{8}$/.test(raw)) return null;
  let hex6 = raw;
  let alpha = 1;
  if (raw.length === 3) {
    hex6 = raw.split("").map(ch => ch + ch).join("");
  } else if (raw.length === 8) {
    hex6 = raw.slice(0, 6);
    alpha = parseInt(raw.slice(6, 8), 16) / 255;
  }
  const r = parseInt(hex6.slice(0, 2), 16);
  const g = parseInt(hex6.slice(2, 4), 16);
  const b = parseInt(hex6.slice(4, 6), 16);
  return { hex: "#" + raw.toUpperCase(), hex6: "#" + hex6.toUpperCase(), r, g, b, alpha };
}

function dsRgbToHex(r, g, b) {
  return "#" + [r, g, b].map(x => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, "0")).join("").toUpperCase();
}

function dsRgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      case b: h = (r - g) / d + 4; break;
    }
    h *= 60;
  }
  return { h, s, l };
}

function dsHslToRgb(h, s, l) {
  h = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r1 = 0, g1 = 0, b1 = 0;
  if (h < 60) { r1 = c; g1 = x; }
  else if (h < 120) { r1 = x; g1 = c; }
  else if (h < 180) { g1 = c; b1 = x; }
  else if (h < 240) { g1 = x; b1 = c; }
  else if (h < 300) { r1 = x; b1 = c; }
  else { r1 = c; b1 = x; }
  return { r: Math.round((r1 + m) * 255), g: Math.round((g1 + m) * 255), b: Math.round((b1 + m) * 255) };
}

function dsRgbToHsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  const s = max === 0 ? 0 : d / max;
  const v = max;
  if (max !== min) {
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      case b: h = (r - g) / d + 4; break;
    }
    h *= 60;
  }
  return { h, s, v };
}

function dsHsvToRgb(h, s, v) {
  h = ((h % 360) + 360) % 360;
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r1 = 0, g1 = 0, b1 = 0;
  if (h < 60) { r1 = c; g1 = x; }
  else if (h < 120) { r1 = x; g1 = c; }
  else if (h < 180) { g1 = c; b1 = x; }
  else if (h < 240) { g1 = x; b1 = c; }
  else if (h < 300) { r1 = x; b1 = c; }
  else { r1 = c; b1 = x; }
  return { r: Math.round((r1 + m) * 255), g: Math.round((g1 + m) * 255), b: Math.round((b1 + m) * 255) };
}

/* Softens any chosen color into a calm pastel suitable for Light or Dark mode */
function dsSoftenToPastel(hexInput, theme = "light") {
  const parsed = dsParseHex(hexInput);
  if (!parsed) return hexInput;
  const { h, s, l } = dsRgbToHsl(parsed.r, parsed.g, parsed.b);
  const targetS = Math.min(s, 0.42);
  const targetL = theme === "dark" ? Math.max(0.16, Math.min(0.28, l * 0.45)) : Math.max(0.84, Math.min(0.93, l < 0.72 ? 0.89 : l));
  const rgb = dsHslToRgb(h, targetS, targetL);
  return dsRgbToHex(rgb.r, rgb.g, rgb.b);
}

function dsRelLum(hexInput) {
  const p = dsParseHex(hexInput);
  if (!p) return 0.1;
  const ch = [p.r, p.g, p.b].map(v => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

function dsContrast(hexA, hexB) {
  const l1 = dsRelLum(hexA), l2 = dsRelLum(hexB);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function dsPickReadableInk(bgHex) {
  const darkInk = "#14171A";
  const lightInk = "#F1F3F5";
  const cDark = dsContrast(darkInk, bgHex);
  const cLight = dsContrast(lightInk, bgHex);
  const ink = cDark >= cLight ? darkInk : lightInk;
  const isLightBg = cDark >= cLight;
  return {
    ink,
    muted: isLightBg ? "#4A545E" : "#B0BAC5",
    border: isLightBg ? "rgba(12, 14, 17, 0.16)" : "rgba(255, 255, 255, 0.18)",
    inputBg: isLightBg ? "rgba(255, 255, 255, 0.72)" : "rgba(255, 255, 255, 0.10)",
    ratio: Math.max(cDark, cLight),
    isLightBg
  };
}

/* --- Shared UI Component Factories --- */
function dsButton(label, variant = "secondary", onClick = null, opts = {}) {
  const cls = "ds-btn" + (variant ? ` ds-btn-${variant}` : "") + (opts.className ? ` ${opts.className}` : "");
  const b = dsEl("button", cls, label);
  b.type = opts.type || "button";
  if (opts.ariaLabel) b.setAttribute("aria-label", opts.ariaLabel);
  if (opts.title) b.title = opts.title;
  if (opts.disabled) b.disabled = true;
  if (opts.selected) b.classList.add("is-selected");
  if (onClick) b.onclick = onClick;
  return b;
}

function dsSwitch(checked, onChange, ariaLabel = "Toggle", disabled = false) {
  const lbl = dsEl("label", "ds-switch");
  const inp = document.createElement("input");
  inp.type = "checkbox";
  inp.checked = Boolean(checked);
  inp.disabled = Boolean(disabled);
  inp.setAttribute("aria-label", ariaLabel);
  inp.onchange = () => onChange(inp.checked);
  lbl.append(inp, dsEl("span", "ds-switch-track"));
  return lbl;
}

function dsSlider(min, max, value, unit, onInput, onCommit = null, ariaLabel = "Slider") {
  const wrap = dsEl("div", "ds-slider-wrap");
  const inp = document.createElement("input");
  inp.type = "range";
  inp.className = "ds-slider";
  inp.min = String(min);
  inp.max = String(max);
  inp.value = String(value);
  inp.setAttribute("aria-label", ariaLabel);
  const valEl = dsEl("span", "ds-slider-val", `${value}${unit}`);
  let raf = 0;
  inp.oninput = () => {
    const num = Number(inp.value);
    valEl.textContent = `${num}${unit}`;
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      if (onInput) onInput(num);
    });
  };
  inp.onchange = () => {
    const num = Number(inp.value);
    valEl.textContent = `${num}${unit}`;
    if (onCommit) onCommit(num);
  };
  wrap.append(inp, valEl);
  return { wrap, input: inp, valEl };
}

function dsSegmented(options, activeValue, onPick, ariaLabel = "Options") {
  const wrap = dsEl("div", "ds-seg");
  wrap.setAttribute("role", "tablist");
  wrap.setAttribute("aria-label", ariaLabel);
  for (const [val, label] of options) {
    const sel = String(activeValue) === String(val);
    const b = dsEl("button", "ds-seg-btn" + (sel ? " is-selected" : ""), label);
    b.type = "button";
    b.setAttribute("role", "tab");
    b.setAttribute("aria-selected", String(sel));
    b.onclick = () => onPick(val);
    wrap.append(b);
  }
  return wrap;
}

function dsSectionHeader(title, desc = "") {
  const head = dsEl("div", "ds-section-head");
  head.append(dsEl("div", "ds-section-title", title));
  if (desc) head.append(dsEl("div", "ds-section-desc", desc));
  return head;
}

function dsCard(...children) {
  const c = dsEl("div", "ds-card");
  c.append(...children);
  return c;
}

function dsDivider() {
  return dsEl("hr", "ds-divider");
}

function dsColorPicker(opts) {
  const initialParsed = dsParseHex(opts.value || "#E7EAEE") || dsParseHex("#E7EAEE");
  const initHsv = dsRgbToHsv(initialParsed.r, initialParsed.g, initialParsed.b);
  let curH = initHsv.h, curS = initHsv.s, curV = initHsv.v;

  const wrap = dsEl("div", "ds-picker");
  const sbBox = dsEl("div", "ds-picker-sb");
  const canvas = document.createElement("canvas");
  canvas.width = 240;
  canvas.height = 128;
  const thumb = dsEl("div", "ds-picker-thumb");
  sbBox.append(canvas, thumb);

  const hueInp = document.createElement("input");
  hueInp.type = "range";
  hueInp.className = "ds-picker-hue";
  hueInp.min = "0";
  hueInp.max = "360";
  hueInp.value = String(Math.round(curH));
  hueInp.setAttribute("aria-label", "Hue");

  const row = dsEl("div", "ds-picker-row");
  const chip = dsEl("div", "ds-picker-chip");
  chip.style.background = initialParsed.hex6;

  const hexInp = document.createElement("input");
  hexInp.type = "text";
  hexInp.className = "ds-input ds-input-mono";
  hexInp.style.width = "118px";
  hexInp.placeholder = "#RRGGBB";
  hexInp.value = String(opts.value || initialParsed.hex6).toUpperCase();
  hexInp.setAttribute("aria-label", "HEX color");

  const nativeInp = document.createElement("input");
  nativeInp.type = "color";
  nativeInp.className = "ds-picker-native";
  nativeInp.value = initialParsed.hex6;
  nativeInp.title = "System color wheel";
  nativeInp.setAttribute("aria-label", "Color wheel");

  const errEl = dsEl("span", "ds-section-desc", "");
  errEl.style.color = "var(--danger)";
  errEl.hidden = true;

  row.append(chip, hexInp, nativeInp, errEl);

  function drawSb() {
    const ctx = canvas.getContext && canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = `hsl(${Math.round(curH)}, 100%, 50%)`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const whiteGrad = ctx.createLinearGradient(0, 0, canvas.width, 0);
    whiteGrad.addColorStop(0, "rgba(255,255,255,1)");
    whiteGrad.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = whiteGrad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const blackGrad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    blackGrad.addColorStop(0, "rgba(0,0,0,0)");
    blackGrad.addColorStop(1, "rgba(0,0,0,1)");
    ctx.fillStyle = blackGrad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    thumb.style.left = `${Math.round(curS * 100)}%`;
    thumb.style.top = `${Math.round((1 - curV) * 100)}%`;
  }

  let emitRaf = 0;
  function emitHex(hexVal, commit = false) {
    errEl.hidden = true;
    hexInp.classList.remove("is-invalid");
    chip.style.background = hexVal;
    const p = dsParseHex(hexVal);
    if (p) nativeInp.value = p.hex6;
    if (commit) {
      if (opts.onChange) opts.onChange(hexVal, true);
      return;
    }
    if (emitRaf) return;
    emitRaf = requestAnimationFrame(() => {
      emitRaf = 0;
      if (opts.onChange) opts.onChange(hexVal, false);
    });
  }

  function updateFromSbEvent(ev, commit = false) {
    const rect = sbBox.getBoundingClientRect();
    curS = Math.max(0, Math.min(1, (ev.clientX - rect.left) / Math.max(1, rect.width)));
    curV = Math.max(0, Math.min(1, 1 - (ev.clientY - rect.top) / Math.max(1, rect.height)));
    const rgb = dsHsvToRgb(curH, curS, curV);
    const hx = dsRgbToHex(rgb.r, rgb.g, rgb.b);
    hexInp.value = hx;
    drawSb();
    emitHex(hx, commit);
  }

  let dragging = false;
  sbBox.onpointerdown = (ev) => { dragging = true; sbBox.setPointerCapture?.(ev.pointerId); updateFromSbEvent(ev, false); };
  sbBox.onpointermove = (ev) => { if (dragging) updateFromSbEvent(ev, false); };
  sbBox.onpointerup = (ev) => { if (dragging) { dragging = false; updateFromSbEvent(ev, true); } };

  hueInp.oninput = () => {
    curH = Number(hueInp.value);
    const rgb = dsHsvToRgb(curH, curS, curV);
    const hx = dsRgbToHex(rgb.r, rgb.g, rgb.b);
    hexInp.value = hx;
    drawSb();
    emitHex(hx, false);
  };
  hueInp.onchange = () => {
    const rgb = dsHsvToRgb(curH, curS, curV);
    emitHex(dsRgbToHex(rgb.r, rgb.g, rgb.b), true);
  };

  nativeInp.oninput = () => {
    const p = dsParseHex(nativeInp.value);
    if (!p) return;
    const hsv = dsRgbToHsv(p.r, p.g, p.b);
    curH = hsv.h; curS = hsv.s; curV = hsv.v;
    hueInp.value = String(Math.round(curH));
    hexInp.value = p.hex6;
    drawSb();
    emitHex(p.hex6, false);
  };
  nativeInp.onchange = () => {
    const p = dsParseHex(nativeInp.value);
    if (p) emitHex(p.hex6, true);
  };

  hexInp.oninput = () => {
    const val = hexInp.value.trim();
    const p = dsParseHex(val);
    if (!p) {
      hexInp.classList.add("is-invalid");
      errEl.textContent = "Use 3, 6, or 8-digit HEX";
      errEl.hidden = false;
      return;
    }
    const hsv = dsRgbToHsv(p.r, p.g, p.b);
    curH = hsv.h; curS = hsv.s; curV = hsv.v;
    hueInp.value = String(Math.round(curH));
    drawSb();
    emitHex(p.hex, true);
  };

  drawSb();
  wrap.append(sbBox, hueInp, row);
  return wrap;
}
