const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..");
const src = fs.readFileSync(path.join(ROOT, "src/design-system/components.js"), "utf8");
const ctx = vm.createContext({
  document: { createElement: () => ({ style: {}, classList: { add() {}, remove() {} }, setAttribute() {}, append() {} }) },
  requestAnimationFrame: (fn) => fn(),
  Math, Number, String, Boolean, Array, Object, RegExp, parseInt, isNaN
});
vm.runInContext(src, ctx);

// HEX validation: 3, 6, 8 digit valid; garbage rejected
assert.equal(vm.runInContext('dsParseHex("#fff").hex6', ctx), "#FFFFFF");
assert.equal(vm.runInContext('dsParseHex("#475e75").hex6', ctx), "#475E75");
assert.equal(vm.runInContext('dsParseHex("#475E7580").alpha > 0.49 && dsParseHex("#475E7580").alpha < 0.51', ctx), true);
assert.equal(vm.runInContext('dsParseHex("not-a-color")', ctx), null);
assert.equal(vm.runInContext('dsParseHex("#12345")', ctx), null);

// Pastel softening preserves lightness bounds for light & dark themes
const softLight = vm.runInContext('dsSoftenToPastel("#FF0000", "light")', ctx);
const softDark = vm.runInContext('dsSoftenToPastel("#FF0000", "dark")', ctx);
assert.ok(vm.runInContext(`dsRelLum("${softLight}") > 0.65`, ctx), "Light pastel must be bright");
assert.ok(vm.runInContext(`dsRelLum("${softDark}") < 0.15`, ctx), "Dark pastel must be soft & dark");

// Readable ink auto-switch passes WCAG AA (>= 4.5:1)
for (const bg of ["#FFFFFF", "#E7EAEE", "#F3DCE3", "#0C0E11", "#14171B", "#475E75"]) {
  const info = vm.runInContext(`dsPickReadableInk("${bg}")`, ctx);
  assert.ok(info.ratio >= 4.5, `Ink contrast on ${bg} must be >= 4.5:1, got ${info.ratio}`);
}

// Curated pastel count >= 12 and none in purple hue band (255..315 deg)
assert.ok(vm.runInContext('DS_PASTEL_PRESETS.length >= 12', ctx), "Need at least 12 pastel presets");
const anyPurple = vm.runInContext(`DS_PASTEL_PRESETS.some(p => {
  const c = dsParseHex(p.hex);
  const hsl = dsRgbToHsl(c.r, c.g, c.b);
  return hsl.h >= 255 && hsl.h <= 315 && hsl.s > 0.12;
})`, ctx);
assert.equal(anyPurple, false, "Pastel presets must not lean purple");

console.log("Design System v2 utility & contrast tests passed (3/6/8-digit HEX, pastel softening, WCAG AA ink, non-purple pastels)");
