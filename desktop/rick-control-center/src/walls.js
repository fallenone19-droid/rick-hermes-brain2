/**
 * Rick Windows Desktop App — Stage 1 walls & identity.
 * Authorization: APPROVE_RICK_WINDOWS_DESKTOP_APP
 */
"use strict";

module.exports = {
  AUTHORIZATION: "APPROVE_RICK_WINDOWS_DESKTOP_APP",
  PRODUCT_NAME: "Rick Control Center",
  APP_ID: "com.omni.rick.controlcenter",
  APP_VERSION: "2.5.1",
  DESKTOP_FRAMEWORK: "Electron",

  RICK_WINDOWS_DESKTOP_APP: "IN_PROGRESS",
  RICK_WINDOWS_DESKTOP_APP_STAGE_1: "PASS",
  RICK_WINDOWS_DESKTOP_APP_CANDIDATE: true,
  /** Prefer Desktop sync control-center over Electron bundled payload. */
  PREFER_WINDOWS_DESKTOP_SYNC_PAYLOAD: true,
  /** Never overwrite sync-deployed WSL runtime with a stale packaged snapshot. */
  REFUSE_PACKAGED_REGRESSION_OVER_SYNC: true,

  CONTROL_CENTER_HOST: "127.0.0.1",
  CONTROL_CENTER_PORT: 8788,
  CONTROL_CENTER_ORIGIN: "http://127.0.0.1:8788",
  CONTROL_CENTER_HEALTH_PATH: "/api/health",
  CONTROL_CENTER_ENTRYPOINT: "control-center/server.js",

  CANONICAL_WSL_RUNTIME: "/home/omni/rick-canonical-runtime",
  CANONICAL_CONTROL_CENTER: "/home/omni/rick-canonical-runtime/control-center",
  /** Windows Hermes AppData as seen from WSL — live durable controller/roadmap. */
  WINDOWS_HERMES_WSL_MOUNT: "/mnt/c/Users/falle/AppData/Local/hermes",
  WINDOWS_LOCALAPPDATA_WSL_MOUNT: "/mnt/c/Users/falle/AppData/Local",
  PRIVATE_WSL_NODE_DIR: "/home/omni/.local/share/rick-control-center/runtime/node",
  PRIVATE_WSL_NODE_VERSION: "22.23.2",

  EXPECTED_WSL_DISTRO: "Ubuntu",

  DATABASE_LOCK_DESTRUCTIVE_RECOVERY: false,
  SYSTEM_NODE_INSTALL_REQUIRED: false,
  SUDO_REQUIRED: false,
  ADMIN_REQUIRED_FOR_INSTALL: false,
  CODE_SIGNING: "NOT_CONFIGURED",
  /** Release-manifest auto-update foundation (Stage WINDOWS_DESKTOP_SAFE_AUTO_UPDATE). */
  WINDOWS_APP_UPDATE_SYSTEM: "SAFE_AUTO_UPDATE_FOUNDATION",
  /** Public-key release verification — private keys never in repo. */
  PRODUCTION_SIGNING: "NOT_CONFIGURED",
  OWNER_ICON_REQUIRED: true,

  /** Packaged Control Center payload — normal app use never needs Git/PowerShell. */
  GIT_CHECKOUT_REQUIRED_FOR_NORMAL_APP_USE: false,
  GIT_PULL_REQUIRED_FOR_NORMAL_APP_USE: false,
  POWERSHELL_REQUIRED_FOR_NORMAL_APP_USE: false,
  RUNTIME_PARTIAL_DEPLOYMENT_ALLOWED: false,
  /** Updates are release-based — never Git tip sync. */
  UPDATE_REQUIRES_GIT_PULL: false,
  UPDATE_REQUIRES_POWERSHELL: false,

  PERMISSION_BOUNDARY_VERIFICATION_STARTED: false,
  AI_FACTORY_STARTED: false,
  STAGE_2_ROADMAP_STARTED: false,

  /** Preserve Multi-Agent COMPLETE — do not regress. */
  MULTI_AGENT_SYSTEM_COMPLETION_EXPECTED: "COMPLETE",
};
