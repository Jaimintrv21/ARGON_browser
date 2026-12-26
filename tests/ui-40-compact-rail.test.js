"use strict";
// Issue #40: the compact rail must be usable on its own - navigation always reachable,
// nothing clipped, and the whole rail walkable from the keyboard.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const sb = require("../src/lib/sidebar-layout");

const root = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");
const css = read("src/chrome.css");
const html = read("src/chrome.html");
const chromeJs = read("src/chrome.js");

const railStart = css.indexOf('body[data-sidebar-mode="compact"] #sidebar {');
assert.notStrictEqual(railStart, -1, "the compact rail block must exist");
const rail = css.slice(railStart, css.indexOf("\n}\n", railStart));

// ── 44px targets, and they fit the rail the main process reserves ─────────
const num = (block, name) => {
  const m = block.match(new RegExp(name + ":\\s*(\\d+)px"));
  assert.ok(m, "missing " + name);
  return Number(m[1]);
};
const target = num(rail, "--rail-target");
const gap = num(rail, "--rail-gap");
assert.ok(target >= 44, "hit targets must be at least 44px, got " + target);
assert.ok(target <= sb.RAIL_W, `a ${target}px target cannot fit a ${sb.RAIL_W}px rail`);

// Ten stacked rows plus the title strip and padding must still fit a 600px window.
assert.ok(10 * target + 10 * gap + 16 + sb.TITLE_STRIP_H <= 600,
  "the rail cannot hold its controls in a 600px window");

// ── back / forward / reload stay reachable without expanding ──────────────
assert.ok(!/body\[data-sidebar-mode="compact"\] \.nav-mini \.nav-page-btn \{ display: none/.test(css),
  "compact must not hide back/forward/reload");
assert.match(rail, /& \.nav-page-btn:not\(\[hidden\]\) \{ display: inline-flex; \}/,
  "the nav cluster must be laid out in the rail");

// ── the tab list scrolls; the chrome around it does not ───────────────────
assert.ok(!/^\s*overflow-y: auto;$/m.test(rail.slice(0, rail.indexOf("&"))),
  "the rail itself must not scroll, or its flyout labels are clipped");
assert.match(rail, /& \.tabs:not\(\[hidden\]\)[^}]*overflow-y: auto/, "the tab list must scroll");
assert.match(rail, /& \.tabs-card:not\(\[hidden\]\)[^}]*flex: 1 1 auto/,
  "the tab card must be able to shrink instead of pushing the dock out of the window");
assert.match(rail, /& \.foot-dock:not\(\[hidden\]\)[^}]*overflow-y: auto/,
  "the extension dock must scroll instead of clipping");
assert.match(rail, /& \.foot-dock:not\(\[hidden\]\)[^}]*max-height/, "the dock must be capped");
assert.ok(/body\[data-sidebar-mode="compact"\] \.chrome \{[^}]*overflow: visible/.test(css),
  "the rail must not clip its flyout labels");

// ── labels appear on hover and on keyboard focus ──────────────────────────
for (const id of ["back", "fwd", "reload", "foldBtn"]) {
  const tag = html.slice(html.indexOf(`id="${id}"`) - 120, html.indexOf(`id="${id}"`) + 60);
  assert.ok(/ds-tooltip/.test(tag), `#${id} needs a flyout label`);
  assert.ok(/data-tooltip="/.test(tag), `#${id} needs data-tooltip text`);
}
const comp = read("src/design-system/components.css");
assert.ok(comp.includes(".ds-tooltip:focus-visible::after"), "labels must also show on keyboard focus");

// ── roving tabindex: arrow keys walk the rail ─────────────────────────────
const at = chromeJs.indexOf("function createRailRovingFocus(");
assert.notStrictEqual(at, -1, "chrome.js must define createRailRovingFocus");
const rest = chromeJs.slice(at);
const end = rest.search(/\r?\n\}\r?\n/); // the first brace back at column 0 closes it
assert.ok(end > 0, "could not find the end of createRailRovingFocus");
const src = rest.slice(0, end + 3);
const make = new Function(src + "; return createRailRovingFocus;")();

const mkItems = n => Array.from({ length: n }, (_, i) => ({ id: i, tabIndex: null, focused: 0, focus() { this.focused++; } }));
let items = mkItems(4);
const nav = make(() => items);

nav.sync();
assert.deepStrictEqual(items.map(i => i.tabIndex), [0, -1, -1, -1], "only one control is in the tab order");

const key = k => { let prevented = 0; nav.onKeyDown({ key: k, preventDefault: () => prevented++ }); return prevented; };
assert.strictEqual(key("ArrowDown"), 1, "ArrowDown must be handled");
assert.strictEqual(nav.focusedIndex(), 1);
assert.deepStrictEqual(items.map(i => i.tabIndex), [-1, 0, -1, -1], "the tab stop follows the arrow keys");
assert.strictEqual(items[1].focused, 1, "the new control takes focus");

key("ArrowUp");
assert.strictEqual(nav.focusedIndex(), 0);
key("ArrowUp");
assert.strictEqual(nav.focusedIndex(), 3, "the arrows wrap around");
key("Home");
assert.strictEqual(nav.focusedIndex(), 0);
key("End");
assert.strictEqual(nav.focusedIndex(), 3);
assert.strictEqual(key("ArrowRight"), 1, "a horizontal arrow walks the rail too");
assert.strictEqual(key("a"), 0, "other keys are left alone");

// Clicking or tabbing to a control makes it the tab stop.
nav.setFocused(items[2]);
assert.strictEqual(nav.focusedIndex(), 2);
assert.deepStrictEqual(items.map(i => i.tabIndex), [-1, -1, 0, -1]);
nav.setFocused({ id: "not in the rail" });
assert.strictEqual(nav.focusedIndex(), 2, "an unknown element must not move the tab stop");

// The rail shrinking must not leave the tab stop past the end.
items = mkItems(2);
nav.sync();
assert.strictEqual(nav.focusedIndex(), 1);
assert.deepStrictEqual(items.map(i => i.tabIndex), [-1, 0]);

// Leaving compact must put every control back in the tab order.
const released = mkItems(3);
items = released;
nav.sync();
assert.deepStrictEqual(released.map(i => i.tabIndex), [-1, 0, -1], "the tab stop carries over");
items = [];
nav.sync();
assert.deepStrictEqual(released.map(i => i.tabIndex), [0, 0, 0], "expanding must not leave controls untabbable");

// A control that drops out of the rail is released too.
items = mkItems(2);
nav.sync();
const [stays, goes] = items;
items = [stays];
nav.sync();
assert.strictEqual(goes.tabIndex, 0, "a control that leaves the rail goes back into the tab order");

// With no rail the keys must do nothing.
items = [];
assert.strictEqual(key("ArrowDown"), 0, "no rail, no roving focus");
assert.doesNotThrow(() => nav.sync());

// ── it is wired to the sidebar, for compact only ──────────────────────────
const wiring = chromeJs.slice(chromeJs.indexOf("const railFocus = createRailRovingFocus("));
assert.ok(/createRailRovingFocus\(\s*\(\)\s*=>/.test(wiring.slice(0, 80)), "built with a live item list");
assert.ok(/sidebarMode\s*[!=]==\s*"compact"/.test(wiring.slice(0, 400)), "roving focus applies to the compact rail");
assert.ok(/railFocus\.onKeyDown/.test(wiring.slice(0, 700)), "keydown must reach it");
assert.ok(/focusin[^;]*railFocus\.setFocused/.test(wiring.slice(0, 700)), "focusin must update the tab stop");
assert.ok(/railFocus\.sync\(\)/.test(chromeJs), "each render must refresh the tab stop");

console.log("UI-40 compact rail checks passed");
