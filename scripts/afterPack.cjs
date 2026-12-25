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
    [FuseV1Options.GrantFileProtocolExtraPrivileges]: false,

    // ── protective measures ON ──────────────────────────────────────
    [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
    [FuseV1Options.OnlyLoadAppFromAsar]: true,
  });

  console.log("[afterPack] Fuses hardened successfully");
};
