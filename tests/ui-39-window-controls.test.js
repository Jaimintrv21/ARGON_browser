"use strict";
// Issue #39: one window-control component, top right, in every layout.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const sb = require("../src/lib/sidebar-layout");
const placePage = require("./helpers/place-page");

const root = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");
const html = read("src/chrome.html");
const css = read("src/chrome.css");
const chromeJs = read("src/chrome.js");
const tokens = read("src/design-system/tokens.css");
const count = (hay, needle) => hay.split(needle).length - 1;

// ── exactly one set of controls, and the ids stay ─────────────────────────
for (const id of ["wMin", "wMax", "wClose"]) {
  assert.strictEqual(count(html, `id="${id}"`), 1, `chrome.html must hold one ${id}`);
}
for (const id of ["twMin", "twMax", "twClose"]) {
  assert.strictEqual(count(html, id), 0, `the duplicate ${id} must be gone from chrome.html`);
  assert.strictEqual(count(chromeJs, id), 0, `the duplicate ${id} must be gone from chrome.js`);
}
assert.strictEqual(count(html, "window-drag-strip"), 1);

// ── they live in the shared strip, not in the sidebar or the top bar ──────
const stripStart = html.indexOf('class="window-drag-strip"');
const strip = html.slice(stripStart, html.indexOf("<header", stripStart));
assert.ok(strip.includes("traffic-lights"), "the strip must hold the traffic-lights component");
for (const id of ["wMin", "wMax", "wClose"]) {
  assert.ok(strip.includes(`id="${id}"`), `${id} must sit inside the strip`);
}
const sidebar = html.slice(html.indexOf('<aside class="chrome"'));
assert.ok(!/class="win-btn/.test(sidebar), "the sidebar copy of the window controls must be gone");
assert.ok(!/win-btns/.test(html), "the old .win-btns wrapper must be gone from chrome.html");

// ── the component's measurements ──────────────────────────────────────────
const rule = name => {
  const at = css.indexOf("\n" + name + " {");
  assert.notStrictEqual(at, -1, "missing CSS rule " + name);
  return css.slice(at, css.indexOf("\n}", at));
};
const lights = rule(".traffic-lights");
assert.match(lights, /gap: var\(--space-2\)/, "8px between the dots");
assert.match(lights, /right: var\(--space-3\)/, "12px inset from the window edge");
assert.match(lights, /-webkit-app-region: no-drag/, "the buttons must be clickable inside a drag region");
const light = rule(".traffic-light");
assert.match(light, /width: 28px/, "28px hit area");
assert.match(light, /height: 28px/, "28px hit area");
const dot = rule(".traffic-light::before");
assert.match(dot, /width: 1[23]px/, "12-13px circle");
assert.match(dot, /border-radius: var\(--radius-pill\)/, "the dot must be round");

// ── colours come from tokens, never from a literal in chrome.css ──────────
const COLORS = { "--traffic-close": "#FF5F57", "--traffic-min": "#FEBC2E", "--traffic-max": "#28C840" };
for (const [name, hex] of Object.entries(COLORS)) {
  assert.ok(new RegExp(`${name}:\\s*${hex}\\b`, "i").test(tokens), `tokens.css must define ${name}: ${hex}`);
  assert.ok(css.includes(`var(${name})`), `chrome.css must use var(${name})`);
  assert.ok(!css.includes(hex), `chrome.css must not hard-code ${hex}`);
}

// ── the strip shows in every layout but fullscreen, and is reserved ───────
assert.ok(!/body\[data-layout="top"\] \.window-drag-strip \{ display: none/.test(css),
  "the strip must not be hidden in the top layout");
assert.ok(/body\[data-fullscreen="true"\] \.window-drag-strip \{ display: none/.test(css),
  "the strip must still be hidden in fullscreen");
assert.match(rule(".window-drag-strip"), /height: (2[89]|3[012])px/, "a 28-32px title strip");
assert.match(rule(".window-drag-strip"), /position: relative/, "the strip anchors the traffic lights");

assert.ok(sb.TITLE_STRIP_H >= 28 && sb.TITLE_STRIP_H <= 32, "TITLE_STRIP_H must be 28-32");
assert.strictEqual(sb.topInset("expanded"), sb.TITLE_STRIP_H);
assert.strictEqual(sb.topInset("compact"), sb.TITLE_STRIP_H);
assert.strictEqual(sb.topInset("top"), sb.TITLE_STRIP_H + sb.TOP_BAR_H);
assert.strictEqual(sb.topInset("hidden"), 0, "fullscreen reserves nothing");

// The page view must start below the strip, so the controls are never covered by it.
const base = { layout: "sidebar", tabDisplay: "both", sidebarWidth: 268, roundedCard: true,
  cardPadding: 8, cornerRadius: 14, bookmarksMode: "off", sidebarSide: "left", onboarded: true };
for (const winW of [900, 1340, 1920]) {
  for (const extra of [{}, { layout: "icons" }, { layout: "top" }, { tabDisplay: "letter" }]) {
    const settings = { ...base, ...extra };
    const box = placePage({ winW, settings });
    const mode = sb.sidebarMode(settings);
    assert.strictEqual(box.y, sb.topInset(mode) + 8, `page view under the strip: ${JSON.stringify(extra)} at ${winW}`);
    assert.strictEqual(box.y + box.height, 900 - 8, "the page must still reach the bottom padding");
  }
  // Fullscreen keeps the window edge to edge.
  assert.deepStrictEqual(placePage({ winW, settings: base, fullscreen: true }),
    { x: 0, y: 0, width: winW, height: 900 });
}

// ── the real binding wires each button to its own action ──────────────────
const bindAt = chromeJs.indexOf("for (const [id, action] of [[\"wMin\"");
assert.notStrictEqual(bindAt, -1, "the window controls must be bound in one place");
const bindSrc = chromeJs.slice(bindAt, chromeJs.indexOf("\n}", bindAt) + 2);
const buttons = new Map([["wMin", {}], ["wMax", {}], ["wClose", {}]]);
const called = [];
new Function("$", "window", bindSrc)(id => buttons.get(id), { argon: { winControl: a => called.push(a) } });
for (const [id, expected] of [["wMin", "min"], ["wMax", "max"], ["wClose", "close"]]) {
  const el = buttons.get(id);
  assert.strictEqual(typeof el.onclick, "function", id + " got no handler");
  called.length = 0;
  el.onclick();
  assert.deepStrictEqual(called, [expected], id + " must call winControl with its own action");
}
// A double-click on a control must not also maximize through the strip beneath it.
const dbl = chromeJs.slice(chromeJs.indexOf("windowDragStrip\").ondblclick"));
assert.match(dbl.slice(0, 140), /e\.target === \$\("windowDragStrip"\)/, "the strip must ignore dblclicks on its children");

console.log("UI-39 window control checks passed");
