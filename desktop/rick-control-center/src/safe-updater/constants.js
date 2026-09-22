/**
 * Safe desktop auto-update — status + identity constants.
 * Stage: WINDOWS_DESKTOP_SAFE_AUTO_UPDATE
 */
"use strict";

const UPDATE_STATUS = Object.freeze({
  UP_TO_DATE: "UP TO DATE",
  UPDATE_AVAILABLE: "UPDATE AVAILABLE",
  DOWNLOADING: "DOWNLOADING",
  VERIFYING: "VERIFYING",
  READY_TO_INSTALL: "READY TO INSTALL",
  UPDATE_FAILED: "UPDATE FAILED",
  ROLLBACK_AVAILABLE: "ROLLBACK AVAILABLE",
  /** Fail-closed when production signing is not configured. */
  SIGNING_NOT_CONFIGURED: "SIGNING NOT CONFIGURED",
  CHECKING: "CHECKING",
});

const CHANNELS = Object.freeze(["stable", "beta"]);

const SIGNATURE_ALG = "ed25519";

const PRODUCTION_SIGNING = "NOT_CONFIGURED";

module.exports = {
  UPDATE_STATUS,
  CHANNELS,
  SIGNATURE_ALG,
  PRODUCTION_SIGNING,
};
