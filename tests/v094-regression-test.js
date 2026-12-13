const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const main = fs.readFileSync(path.join(ROOT, "src/main.js"), "utf8");
const chromeJs = fs.readFileSync(path.join(ROOT, "src/chrome.js"), "utf8");
const chromeCss = fs.readFileSync(path.join(ROOT, "src/chrome.css"), "utf8");
const tokens = fs.readFileSync(path.join(ROOT, "src/design-system/tokens.css"), "utf8");
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));

console.log("\n=== Argon Browser v0.9.4 Regression Tests ===\n");

// 1. Customization & glass defaults
assert.ok(!chromeJs.includes('"Glass Backdrop Source"'), "Glass Backdrop Source option must be removed");
assert.ok(!chromeJs.includes('"Edge Refraction (Experimental)"'), "Edge Refraction control must be removed");
assert.ok(main.includes("lgBlurPx: 0") && main.includes("lgLensStrength: 100"), "Liquid Glass defaults must be 0px blur and 100% refraction");
assert.ok(main.includes("translucentTransparency: 100") && main.includes("translucentFrost: 25") && main.includes("translucentFrostPx: 10"), "Clean Translucent defaults must be 100% transparency and 10px frost (25)");
assert.ok(main.includes("v094GlassDefaultsMigrated"), "One-time v0.9.4 settings migration must exist");
assert.ok(tokens.includes("--lg-blur: 0px;") && tokens.includes("--translucent-frost: 25;") && tokens.includes("--translucent-blur: 10px;"), "Tokens must match v0.9.4 defaults");

// 2. Side panel 24px rounded outer corners
assert.ok(chromeCss.includes("border-radius: 24px;"), "Sidebar outer corners must start at 24px");

// 3. Fixed 3x3 dock grid (max 9 buttons, More at 9th when overflowing, 1 col when collapsed)
assert.ok(chromeCss.includes("grid-template-columns: repeat(3, 1fr);") && chromeJs.includes("const MAX_DOCK_BUTTONS = 9;"), "Dock must be a 3x3 grid with max 9 buttons");

// 4. Active tab URL under title + double-click edit (Enter navigates, Esc/blur cancels)
assert.ok(chromeJs.includes("tab-url-sub") && chromeJs.includes("tab-url-edit") && chromeJs.includes("commitEdit") && chromeJs.includes("cancelEdit"), "Active tab URL row and double-click editor must exist");

// 5. Favicon fallback, 256x256 icon & Split View from internal tab
assert.ok(chromeJs.includes('icon("globe", { size: 16 })') && fs.existsSync(path.join(ROOT, "assets/icon.ico")), "Favicon fallback and icon.ico must exist");
assert.equal(pkg.build.win.icon, "assets/icon.ico");
assert.ok(main.includes("existingWeb") && main.includes("state.activeTabId = existingWeb.id"), "toggleSplit must handle internal active tabs cleanly");

console.log("All v0.9.4 regression checks passed!\n");
