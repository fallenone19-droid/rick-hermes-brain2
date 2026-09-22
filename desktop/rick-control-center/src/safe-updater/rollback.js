/**
 * Rollback / recovery for failed verified installs.
 * Keeps last-known-good installer pointer; never executes unverified artifacts.
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const STATE_NAME = "safe-update-state.json";

function statePath(updateRoot) {
  return path.join(updateRoot, STATE_NAME);
}

function readUpdateState(updateRoot) {
  const p = statePath(updateRoot);
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    return null;
  }
}

function writeUpdateState(updateRoot, state) {
  fs.mkdirSync(updateRoot, { recursive: true });
  const p = statePath(updateRoot);
  const prev = readUpdateState(updateRoot) || {};
  const merged = { ...prev, ...state };
  // Preserve rollback unless explicitly cleared/replaced
  if (state.rollback === undefined && prev.rollback) {
    merged.rollback = prev.rollback;
  }
  const tmp = `${p}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(merged, null, 2)}\n`, "utf8");
  fs.renameSync(tmp, p);
  return p;
}

/**
 * Mark a verified artifact as last-known-good candidate before install attempt.
 */
function markRollbackCandidate(opts = {}) {
  const updateRoot = opts.updateRoot;
  const state = readUpdateState(updateRoot) || {};
  state.rollback = {
    available: true,
    version: opts.version || null,
    artifactPath: opts.artifactPath || null,
    sha256: opts.sha256 || null,
    markedAt: new Date().toISOString(),
  };
  state.lastStatus = "ROLLBACK_CANDIDATE_MARKED";
  writeUpdateState(updateRoot, state);
  return { ok: true, rollback: state.rollback };
}

/**
 * After successful post-update health, clear failure flags and record installed version.
 */
function markInstallSuccess(opts = {}) {
  const updateRoot = opts.updateRoot;
  const state = readUpdateState(updateRoot) || {};
  state.installed = {
    version: opts.version,
    releaseId: opts.releaseId || null,
    at: new Date().toISOString(),
  };
  state.lastFailure = null;
  state.lastStatus = "INSTALL_SUCCESS";
  // Previous installer remains available as rollback until next success cycle replaces it.
  writeUpdateState(updateRoot, state);
  return { ok: true, state };
}

/**
 * Record failure and expose ROLLBACK AVAILABLE when a prior good artifact exists.
 */
function markInstallFailure(opts = {}) {
  const updateRoot = opts.updateRoot;
  const state = readUpdateState(updateRoot) || {};
  state.lastFailure = {
    code: opts.code || "INSTALL_FAILED",
    message: opts.message || "Update installation failed",
    at: new Date().toISOString(),
  };
  state.lastStatus = "UPDATE_FAILED";
  const rollbackAvailable = Boolean(
    state.rollback?.available &&
      state.rollback?.artifactPath &&
      fs.existsSync(state.rollback.artifactPath),
  );
  writeUpdateState(updateRoot, state);
  return {
    ok: false,
    code: state.lastFailure.code,
    message: state.lastFailure.message,
    rollbackAvailable,
    rollback: rollbackAvailable ? state.rollback : null,
  };
}

/**
 * Restore pointer to last-known-good artifact without executing unverified files.
 * Actual re-install is performed by installFn only when verification stamp is present.
 */
function prepareRollback(opts = {}) {
  const updateRoot = opts.updateRoot;
  const state = readUpdateState(updateRoot);
  if (!state?.rollback?.available || !state.rollback.artifactPath) {
    return {
      ok: false,
      code: "ROLLBACK_UNAVAILABLE",
      message: "No rollback artifact recorded",
    };
  }
  if (!fs.existsSync(state.rollback.artifactPath)) {
    return {
      ok: false,
      code: "ROLLBACK_ARTIFACT_MISSING",
      message: "Rollback artifact file missing",
    };
  }
  if (!state.rollback.sha256) {
    return {
      ok: false,
      code: "ROLLBACK_UNVERIFIED",
      message: "Rollback artifact lacks recorded SHA256 (fail closed)",
    };
  }
  return {
    ok: true,
    code: "ROLLBACK_READY",
    artifactPath: state.rollback.artifactPath,
    version: state.rollback.version,
    sha256: state.rollback.sha256,
  };
}

module.exports = {
  STATE_NAME,
  readUpdateState,
  writeUpdateState,
  markRollbackCandidate,
  markInstallSuccess,
  markInstallFailure,
  prepareRollback,
};
