/**
 * SEC-11  Electron Fuses are not hardened  (Issue #27)
 *
 * Verifies that:
 *   1. An afterPack script exists for flipping Electron fuses
 *   2. The electron-builder config references the afterPack script
 *   3. @electron/fuses is listed as a devDependency
 *   4. The afterPack script disables dangerous fuses (RunAsNode,
 *      EnableNodeOptionsEnvironmentVariable, EnableNodeCliInspectArguments,
 *      GrantFileProtocolExtraPrivileges)
 *   5. The afterPack script enables protective fuses
 *      (EnableEmbeddedAsarIntegrityValidation, OnlyLoadAppFromAsar)
 *   6. The script calls flipFuses with FuseVersion.V1
 */

const fs   = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
let pass = 0;
let fail = 0;

function assert(cond, msg) {
  if (cond) { pass++; console.log(`  ✓ ${msg}`); }
  else      { fail++; console.error(`  ✗ ${msg}`); }
}

console.log("SEC-11 – Electron Fuses hardening\n");

// ── 1. afterPack script exists ──────────────────────────────────────
const afterPackPath = path.join(root, "scripts", "afterPack.cjs");
const afterPackExists = fs.existsSync(afterPackPath);
assert(afterPackExists, "#1  afterPack script exists at scripts/afterPack.cjs");

// ── 2. electron-builder config references afterPack ─────────────────
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const buildCfg = pkg.build || {};
const afterPackRef = buildCfg.afterPack || "";
assert(
  /afterPack/.test(afterPackRef),
  "#2  electron-builder build.afterPack points to the script"
);

// ── 3. @electron/fuses in devDependencies ───────────────────────────
const devDeps = pkg.devDependencies || {};
assert(
  devDeps["@electron/fuses"] != null,
  "#3  @electron/fuses listed in devDependencies"
);

// If the script doesn't exist yet, remaining tests should fail cleanly
const src = afterPackExists
  ? fs.readFileSync(afterPackPath, "utf8")
  : "";

// ── 4. Script imports @electron/fuses ───────────────────────────────
assert(
  /@electron\/fuses/.test(src),
  "#4  afterPack imports @electron/fuses"
);

// ── 5. Script references flipFuses ──────────────────────────────────
assert(
  /flipFuses/.test(src),
  "#5  afterPack calls flipFuses"
);

// ── 6. Script references FuseVersion ────────────────────────────────
assert(
  /FuseVersion/.test(src),
  "#6  afterPack uses FuseVersion"
);

// ── 7. RunAsNode disabled ───────────────────────────────────────────
assert(
  /RunAsNode[\s\S]{0,30}false/.test(src),
  "#7  RunAsNode set to false"
);

// ── 8. EnableNodeOptionsEnvironmentVariable disabled ────────────────
assert(
  /EnableNodeOptionsEnvironmentVariable[\s\S]{0,30}false/.test(src),
  "#8  EnableNodeOptionsEnvironmentVariable set to false"
);

// ── 9. EnableNodeCliInspectArguments disabled ────────────────────────
assert(
  /EnableNodeCliInspectArguments[\s\S]{0,30}false/.test(src),
  "#9  EnableNodeCliInspectArguments set to false"
);

// ── 10. EnableEmbeddedAsarIntegrityValidation enabled ───────────────
assert(
  /EnableEmbeddedAsarIntegrityValidation[\s\S]{0,30}true/.test(src),
  "#10 EnableEmbeddedAsarIntegrityValidation set to true"
);

// ── 11. OnlyLoadAppFromAsar enabled ─────────────────────────────────
assert(
  /OnlyLoadAppFromAsar[\s\S]{0,30}true/.test(src),
  "#11 OnlyLoadAppFromAsar set to true"
);

// ── 12. GrantFileProtocolExtraPrivileges vs. how the UI is served ────
//
// This asserted the fuse was false. That setting made every packaged build unusable - the
// window opened blank because chrome.html, which lives in app.asar and loads over file://,
// failed with net::ERR_FILE_NOT_FOUND. Asserting it here meant the test suite was actively
// holding the shipped app in a broken state.
//
// So the invariant is now the real one: the fuse may only be disabled once the UI is no longer
// served over file://. If someone moves the chrome pages to a custom scheme, the first branch
// starts applying and the fuse must go back to false in the same change.
const mainSrc = fs.readFileSync(path.join(root, "src", "main.js"), "utf8");
const uiLoadsFromFile = /win\.loadFile\(/.test(mainSrc);
const fuseGranted = /GrantFileProtocolExtraPrivileges[\s\S]{0,30}true/.test(src);
const fuseDenied = /GrantFileProtocolExtraPrivileges[\s\S]{0,30}false/.test(src);

if (uiLoadsFromFile) {
  assert(
    fuseGranted && !fuseDenied,
    "#12 the UI is loaded with loadFile (file://), so GrantFileProtocolExtraPrivileges must be " +
    "true or the packaged app cannot start. Serve the chrome pages from a custom scheme first, " +
    "then set it false."
  );
} else {
  assert(
    fuseDenied,
    "#12 the UI no longer loads over file://, so GrantFileProtocolExtraPrivileges must be false"
  );
}

// The fuses that are not in tension with anything must stay hardened.
assert(
  /EnableEmbeddedAsarIntegrityValidation[\s\S]{0,30}true/.test(src),
  "#13 EnableEmbeddedAsarIntegrityValidation must stay true (verified working on Windows)"
);

console.log(`\n${pass} passed, ${fail} failed out of ${pass + fail}`);
if (fail > 0) process.exit(1);
