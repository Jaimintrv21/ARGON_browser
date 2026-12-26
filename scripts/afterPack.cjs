/**
 * afterPack hook for electron-builder – hardens Electron fuses.
 *
 * SEC-11 (#27): Flip fuses so the shipped binary cannot be abused via
 * ELECTRON_RUN_AS_NODE, --inspect, NODE_OPTIONS, and the asar is
 * integrity-checked before loading.
 *
 * Run automatically by electron-builder after packaging.
 * @see https://www.electronjs.org/docs/latest/tutorial/fuses
 */

const { flipFuses, FuseVersion, FuseV1Options } = require("@electron/fuses");
const path = require("path");

module.exports = async function afterPack(context) {
  const ext =
    context.electronPlatformName === "win32"
      ? ".exe"
      : context.electronPlatformName === "darwin"
        ? ".app"
        : "";

  const executableName =
    context.electronPlatformName === "darwin"
      ? `${context.packager.appInfo.productFilename}.app`
      : context.packager.appInfo.productFilename + ext;

  const appPath = path.join(context.appOutDir, executableName);

  console.log(`[afterPack] Flipping fuses on: ${appPath}`);

  await flipFuses(appPath, {
    version: FuseVersion.V1,

    // ── dangerous capabilities OFF ──────────────────────────────────
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,

    // ── GrantFileProtocolExtraPrivileges: MUST stay true for now ───
    //
    // This was false, and it made every packaged build unusable: the window opened as a blank
    // grey rectangle and nothing rendered. Argon's entire UI is chrome.html loaded from inside
    // app.asar over file://, and with this fuse off that navigation fails with
    // net::ERR_FILE_NOT_FOUND, so the renderer sits on chrome-error://chromewebdata/ forever.
    //
    // Bisected on a real packaged build (Electron 45, Windows 11): with every other hardening
    // fuse on - including EnableEmbeddedAsarIntegrityValidation and OnlyLoadAppFromAsar - the
    // app loads correctly, and flipping only this one back to false breaks it again.
    //
    // The proper fix is to stop serving the UI over file:// at all: register a custom scheme
    // (argon://) for the chrome pages, then this fuse can go back to false. That is a real
    // change - preload-chrome.js, the sender policies and the SEC-02 navigation guards all key
    // off the file: protocol today - so it is not bundled into this hotfix.
    // Until then, the app not starting is the bigger problem.
    [FuseV1Options.GrantFileProtocolExtraPrivileges]: true,

    // ── protective measures ON ──────────────────────────────────────
    [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
    [FuseV1Options.OnlyLoadAppFromAsar]: true,
  });

  console.log("[afterPack] Fuses hardened successfully");
};
