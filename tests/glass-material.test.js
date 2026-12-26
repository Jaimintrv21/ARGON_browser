/**
 * Argon Browser — Loop 1D Objective Glass Compositing & Backdrop Influence Test
 * Renders a synthetic backdrop matching [data-ambient="test-rgb"]:
 *   Top = Green (34, 197, 94)
 *   Middle = Blue (59, 130, 246)
 *   Bottom = Red (240, 68, 68)
 * Verifies mathematically against tokens.css alpha values:
 *   1. Liquid Glass (dark 0.07 & light 0.12 alpha): top/mid/bottom hues match G/B/R and clearly differ.
 *   2. Translucent at 100% transparency (alpha 0): 100% backdrop color shows through.
 *   3. Old flat opaque gray (0.95 fill alpha): FAILS the distinct-hue/saturation check.
 *   4. Solid Color: top/mid/bottom output is identical (ZERO backdrop influence).
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const tokens = fs.readFileSync(path.join(ROOT, "src/design-system/tokens.css"), "utf8");
const chromeCss = fs.readFileSync(path.join(ROOT, "src/chrome.css"), "utf8");

function parseRgba(varName) {
  const m = tokens.match(new RegExp(`${varName}:\\s*rgba\\((\\d+),\\s*(\\d+),\\s*(\\d+),\\s*([0-9.]+)\\)`));
  assert.ok(m, `Missing rgba token: ${varName}`);
  return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: Number(m[4]) };
}

function composite(fg, bg) {
  const a = fg.a;
  return {
    r: Math.round(fg.r * a + bg.r * (1 - a)),
    g: Math.round(fg.g * a + bg.g * (1 - a)),
    b: Math.round(fg.b * a + bg.b * (1 - a))
  };
}

function rgbToHsl(c) {
  const r = c.r / 255, g = c.g / 255, b = c.b / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  const l = (max + min) / 2;
  if (d === 0) return { h: 0, s: 0, l };
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (max === g) h = ((b - r) / d + 2) * 60;
  else h = ((r - g) / d + 4) * 60;
  return { h, s, l };
}

function checkDistinctHues(fg) {
  const top = composite(fg, { r: 34, g: 197, b: 94 });    // green
  const mid = composite(fg, { r: 59, g: 130, b: 246 });   // blue
  const bot = composite(fg, { r: 240, g: 68, b: 68 });    // red
  const hTop = rgbToHsl(top), hMid = rgbToHsl(mid), hBot = rgbToHsl(bot);
  const satOk = hTop.s > 0.30 && hMid.s > 0.30 && hBot.s > 0.30;
  const diffTM = Math.abs(hTop.h - hMid.h);
  const diffMB = Math.abs(hMid.h - hBot.h);
  const diffTB = Math.min(Math.abs(hTop.h - hBot.h), 360 - Math.abs(hTop.h - hBot.h));
  return { ok: satOk && diffTM > 40 && diffMB > 40 && diffTB > 40, hTop, hMid, hBot, top, mid, bot };
}

// 1. Real Liquid Glass tokens (dark & light)
const lgDark = parseRgba("--lg-dark-bg");
const lgLight = parseRgba("--lg-light-bg");
assert.ok(lgDark.a >= 0.05 && lgDark.a <= 0.25, `Dark Liquid Glass alpha ${lgDark.a} out of 0.05..0.25 range`);
assert.ok(lgLight.a >= 0.05 && lgLight.a <= 0.16, `Light Liquid Glass alpha ${lgLight.a} out of 0.05..0.16 range`);
assert.equal(checkDistinctHues(lgDark).ok, true, "Dark Liquid Glass must transmit distinct G/B/R backdrop hues");
assert.equal(checkDistinctHues(lgLight).ok, true, "Light Liquid Glass must transmit distinct G/B/R backdrop hues");

// 2. Translucent at 100% transparency (alpha 0)
assert.equal(checkDistinctHues({ r: 16, g: 19, b: 24, a: 0 }).ok, true, "100% Transparent sidebar must transmit backdrop hues");

// 3. Regression guard: old flat matte gray (alpha 0.92) MUST fail
assert.equal(checkDistinctHues({ r: 44, g: 44, b: 48, a: 0.92 }).ok, false, "Old flat gray panel should fail distinct-hue test");

// 4. Solid Color (alpha 1.0) shows ZERO backdrop influence
const solid = { r: 243, g: 220, b: 227, a: 1.0 };
assert.deepEqual(composite(solid, { r: 34, g: 197, b: 94 }), composite(solid, { r: 240, g: 68, b: 68 }));
assert.ok(chromeCss.includes('body[data-glass="solid"] .ambient-backdrop { display: none !important; }'));
assert.ok(tokens.includes("--lg-blur: 0px;"), "Liquid Glass default blur must be 0px (0%)");
assert.ok(tokens.includes("--translucent-frost: 25;") && tokens.includes("--translucent-blur: 10px;"), "Translucent default frost must be 25% (10px gentle blur)");

console.log("Loop 1D Glass pixel compositing test passed (Liquid Glass dark/light, 100% Translucent, Solid zero-bleed, flat-gray fails)!");
