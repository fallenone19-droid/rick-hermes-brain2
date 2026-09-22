/**
 * Diagnostics snapshot (redacted).
 */
"use strict";

const walls = require("./walls");
const { privateNodeBinary, NODE_VERSION } = require("./node-runtime");
const { redactDiagnosticsObject } = require("./secrets-redact");

function buildDiagnostics(partial = {}) {
  const raw = {
    product: walls.PRODUCT_NAME,
    appId: walls.APP_ID,
    desktopAppVersion: walls.APP_VERSION,
    desktopFramework: walls.DESKTOP_FRAMEWORK,
    controlCenterOrigin: walls.CONTROL_CENTER_ORIGIN,
    controlCenterEntrypoint: walls.CONTROL_CENTER_ENTRYPOINT,
    controlCenterVersion: partial.controlCenterVersion || null,
    packagedControlCenterCommit: partial.packagedControlCenterCommit || null,
    deployedControlCenterCommit: partial.deployedControlCenterCommit || null,
    controlCenterPayloadHash: partial.controlCenterPayloadHash || null,
    runtimeUpdateStatus: partial.runtimeUpdateStatus || null,
    runtimeUpdateAction: partial.runtimeUpdateAction || null,
    wslAvailable: partial.wslAvailable ?? null,
    ubuntuAvailable: partial.ubuntuAvailable ?? null,
    ubuntuDistro: partial.ubuntuDistro || walls.EXPECTED_WSL_DISTRO,
    canonicalRuntime: walls.CANONICAL_WSL_RUNTIME,
    canonicalControlCenter: walls.CANONICAL_CONTROL_CENTER,
    privateNodeBinary: privateNodeBinary(),
    privateNodeVersionTarget: NODE_VERSION,
    privateNodeVersionInstalled: partial.privateNodeVersionInstalled || null,
    backendState: partial.backendState || null,
    portState: partial.portState || null,
    healthState: partial.healthState || null,
    launchedByApp: partial.launchedByApp ?? null,
    gitCheckoutRequiredForNormalAppUse:
      walls.GIT_CHECKOUT_REQUIRED_FOR_NORMAL_APP_USE,
    stageFlags: {
      RICK_WINDOWS_DESKTOP_APP: walls.RICK_WINDOWS_DESKTOP_APP,
      RICK_WINDOWS_DESKTOP_APP_STAGE_1: walls.RICK_WINDOWS_DESKTOP_APP_STAGE_1,
      PERMISSION_BOUNDARY_VERIFICATION_STARTED:
        walls.PERMISSION_BOUNDARY_VERIFICATION_STARTED,
      AI_FACTORY_STARTED: walls.AI_FACTORY_STARTED,
      CODE_SIGNING: walls.CODE_SIGNING,
      WINDOWS_APP_UPDATE_SYSTEM: walls.WINDOWS_APP_UPDATE_SYSTEM,
    },
  };
  return redactDiagnosticsObject(raw);
}

module.exports = { buildDiagnostics };
