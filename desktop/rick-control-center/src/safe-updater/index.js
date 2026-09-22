/**
 * Safe auto-update orchestrator — release-based, fail-closed, no Git/PowerShell.
 * Stage: WINDOWS_DESKTOP_SAFE_AUTO_UPDATE
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const walls = require("../walls");
const { UPDATE_STATUS, PRODUCTION_SIGNING } = require("./constants");
const { evaluateReleaseAgainstInstalled, verifyStagedArtifact } = require("./verify");
const { downloadToStaging } = require("./download");
const {
  assertUpdateDoesNotTouchPersistentData,
  listPreservedEntries,
} = require("./preserve");
const {
  readUpdateState,
  writeUpdateState,
  markRollbackCandidate,
  markInstallSuccess,
  markInstallFailure,
  prepareRollback,
} = require("./rollback");

function defaultUpdateRoot(opts = {}) {
  if (opts.updateRoot) return opts.updateRoot;
  const base =
    opts.userDataPath ||
    process.env.RICK_DESKTOP_USER_DATA ||
    path.join(require("node:os").tmpdir(), "rick-control-center-update");
  return path.join(base, "safe-updates");
}

/**
 * Load release manifest JSON from local path or via fetchManifestImpl.
 */
async function loadManifest(opts = {}) {
  if (opts.manifest != null) return { ok: true, raw: opts.manifest };
  if (opts.manifestPath) {
    if (!fs.existsSync(opts.manifestPath)) {
      return { ok: false, code: "MANIFEST_FILE_MISSING", message: "Manifest file missing" };
    }
    return { ok: true, raw: fs.readFileSync(opts.manifestPath, "utf8") };
  }
  if (typeof opts.fetchManifestImpl === "function") {
    try {
      const raw = await opts.fetchManifestImpl(opts.manifestUrl);
      return { ok: true, raw };
    } catch (e) {
      return {
        ok: false,
        code: "MANIFEST_FETCH_FAILED",
        message: e instanceof Error ? e.message : String(e),
      };
    }
  }
  if (opts.manifestUrl) {
    return {
      ok: false,
      code: "MANIFEST_FETCH_NOT_WIRED",
      message:
        "Live manifest URL fetch is not enabled in this stage foundation without an injected fetchManifestImpl",
    };
  }
  return { ok: false, code: "MANIFEST_SOURCE", message: "No manifest source provided" };
}

/**
 * Check for a newer approved release. Does not download.
 */
async function checkForApprovedUpdate(opts = {}) {
  const statusTrail = [];
  const setStatus = (s, extra = {}) => {
    statusTrail.push({ status: s, at: new Date().toISOString(), ...extra });
    if (typeof opts.onStatus === "function") opts.onStatus(s, extra);
  };

  setStatus(UPDATE_STATUS.CHECKING);

  // Fail closed if production signing not configured and not in test inject mode
  const productionSigning =
    opts.productionSigning ||
    walls.PRODUCTION_SIGNING ||
    PRODUCTION_SIGNING;
  if (
    productionSigning === "NOT_CONFIGURED" &&
    !opts.publicKeyPem &&
    !opts.publicKeys &&
    opts.allowTestKeys !== true
  ) {
    setStatus(UPDATE_STATUS.SIGNING_NOT_CONFIGURED);
    return {
      ok: true,
      newer: false,
      status: UPDATE_STATUS.SIGNING_NOT_CONFIGURED,
      code: "PRODUCTION_SIGNING_NOT_CONFIGURED",
      productionSigning,
      message:
        "PRODUCTION_SIGNING=NOT_CONFIGURED — updates disabled (fail closed). App continues on current version.",
      statusTrail,
    };
  }

  const loaded = await loadManifest(opts);
  if (!loaded.ok) {
    setStatus(UPDATE_STATUS.UPDATE_FAILED, { code: loaded.code });
    return { ...loaded, status: UPDATE_STATUS.UPDATE_FAILED, statusTrail };
  }

  const evaluation = evaluateReleaseAgainstInstalled({
    manifestRaw: loaded.raw,
    appId: opts.appId || walls.APP_ID,
    productName: opts.productName || walls.PRODUCT_NAME,
    currentVersion: opts.currentVersion || walls.APP_VERSION,
    channel: opts.channel || "stable",
    publicKeyPem: opts.publicKeyPem,
    publicKeys: opts.publicKeys,
    keysRoot: opts.keysRoot,
    resourcesPath: opts.resourcesPath,
    allowTestKeys: opts.allowTestKeys === true,
  });

  if (!evaluation.ok) {
    setStatus(UPDATE_STATUS.UPDATE_FAILED, { code: evaluation.code });
    return { ...evaluation, status: UPDATE_STATUS.UPDATE_FAILED, statusTrail };
  }

  if (!evaluation.newer) {
    setStatus(UPDATE_STATUS.UP_TO_DATE);
    return {
      ok: true,
      newer: false,
      status: UPDATE_STATUS.UP_TO_DATE,
      code: "UP_TO_DATE",
      manifest: evaluation.manifest,
      statusTrail,
    };
  }

  setStatus(UPDATE_STATUS.UPDATE_AVAILABLE, { version: evaluation.manifest.version });
  return {
    ok: true,
    newer: true,
    status: UPDATE_STATUS.UPDATE_AVAILABLE,
    code: "UPDATE_AVAILABLE",
    manifest: evaluation.manifest,
    statusTrail,
  };
}

/**
 * Download + verify only. Never executes the artifact.
 */
async function downloadAndVerifyUpdate(opts = {}) {
  const check = opts.checkResult || (await checkForApprovedUpdate(opts));
  if (!check.ok || !check.newer) {
    return {
      ...check,
      executed: false,
      verified: false,
    };
  }
  const manifest = check.manifest;
  const updateRoot = defaultUpdateRoot(opts);
  const stagingDir = path.join(updateRoot, "staging", manifest.releaseId);
  fs.mkdirSync(stagingDir, { recursive: true });

  if (typeof opts.onStatus === "function") {
    opts.onStatus(UPDATE_STATUS.DOWNLOADING, { releaseId: manifest.releaseId });
  }

  const dl = await downloadToStaging({
    stagingDir,
    fileName: manifest.artifact.fileName,
    url: manifest.artifact.url,
    fetchImpl: opts.fetchImpl,
    signalAbortAfterBytes: opts.signalAbortAfterBytes,
    allowHttp: opts.allowHttp === true,
  });

  if (!dl.ok) {
    if (typeof opts.onStatus === "function") {
      opts.onStatus(UPDATE_STATUS.UPDATE_FAILED, { code: dl.code });
    }
    // Ensure partial never treated as executable
    return {
      ok: false,
      code: dl.code,
      message: dl.message,
      status: UPDATE_STATUS.UPDATE_FAILED,
      executed: false,
      verified: false,
      partialPath: dl.partialPath,
      stagingDir,
    };
  }

  if (typeof opts.onStatus === "function") {
    opts.onStatus(UPDATE_STATUS.VERIFYING);
  }

  const verified = verifyStagedArtifact({
    manifest,
    filePath: dl.filePath,
  });

  if (!verified.ok) {
    // Fail closed: remove unverified artifact
    try {
      fs.rmSync(dl.filePath, { force: true });
    } catch {
      /* ignore */
    }
    if (typeof opts.onStatus === "function") {
      opts.onStatus(UPDATE_STATUS.UPDATE_FAILED, { code: verified.code });
    }
    writeUpdateState(updateRoot, {
      lastStatus: "VERIFY_FAILED",
      lastFailure: {
        code: verified.code,
        message: verified.message,
        at: new Date().toISOString(),
      },
    });
    return {
      ok: false,
      ...verified,
      status: UPDATE_STATUS.UPDATE_FAILED,
      executed: false,
      verified: false,
      stagingDir,
    };
  }

  // Stamp verification sidecar — required before install
  const stampPath = `${dl.filePath}.verified.json`;
  fs.writeFileSync(
    stampPath,
    `${JSON.stringify(
      {
        releaseId: manifest.releaseId,
        version: manifest.version,
        sha256: verified.sha256,
        verifiedAt: verified.verifiedAt,
        appId: manifest.appId,
        channel: manifest.channel,
      },
      null,
      2,
    )}\n`,
    "utf8",
  );

  if (typeof opts.onStatus === "function") {
    opts.onStatus(UPDATE_STATUS.READY_TO_INSTALL, { version: manifest.version });
  }

  writeUpdateState(updateRoot, {
    lastStatus: "READY_TO_INSTALL",
    pending: {
      releaseId: manifest.releaseId,
      version: manifest.version,
      artifactPath: dl.filePath,
      stampPath,
      sha256: verified.sha256,
    },
  });

  return {
    ok: true,
    code: "READY_TO_INSTALL",
    status: UPDATE_STATUS.READY_TO_INSTALL,
    manifest,
    filePath: dl.filePath,
    stampPath,
    sha256: verified.sha256,
    executed: false,
    verified: true,
    stagingDir,
    updateRoot,
  };
}

function readVerificationStamp(artifactPath) {
  const stampPath = `${artifactPath}.verified.json`;
  if (!fs.existsSync(stampPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(stampPath, "utf8"));
  } catch {
    return null;
  }
}

/**
 * Install only after verification stamp exists and re-check SHA256.
 * Does not touch persistent data paths. installFn is injectable (tests / NSIS later).
 */
async function installVerifiedUpdate(opts = {}) {
  const artifactPath = opts.artifactPath;
  const manifest = opts.manifest;
  const updateRoot = opts.updateRoot || defaultUpdateRoot(opts);

  if (!artifactPath || !manifest) {
    return {
      ok: false,
      code: "INSTALL_ARGS",
      message: "artifactPath and manifest required",
      executed: false,
    };
  }

  const stamp = readVerificationStamp(artifactPath);
  if (!stamp) {
    return {
      ok: false,
      code: "NOT_VERIFIED",
      message: "Refusing to execute artifact without verification stamp (fail closed)",
      executed: false,
    };
  }

  const recheck = verifyStagedArtifact({ manifest, filePath: artifactPath });
  if (!recheck.ok) {
    return { ...recheck, executed: false };
  }
  if (stamp.sha256.toLowerCase() !== recheck.sha256.toLowerCase()) {
    return {
      ok: false,
      code: "STAMP_SHA_MISMATCH",
      message: "Verification stamp SHA256 does not match artifact",
      executed: false,
    };
  }

  // Updater install must not delete persistent data — assert empty destructive plan
  const touchCheck = assertUpdateDoesNotTouchPersistentData(
    opts.plannedDestructivePaths || [],
  );
  if (!touchCheck.ok) {
    return { ...touchCheck, executed: false };
  }

  // Preserve snapshot for tests / diagnostics
  const liveRoot = opts.persistentDataRoot;
  const beforePreserve = liveRoot ? listPreservedEntries(liveRoot) : [];

  // Only refresh rollback pointer when caller supplies a known-good prior artifact.
  if (opts.previousArtifactPath) {
    markRollbackCandidate({
      updateRoot,
      version: opts.previousVersion || walls.APP_VERSION,
      artifactPath: opts.previousArtifactPath,
      sha256: opts.previousSha256 || null,
    });
  }

  const installFn =
    opts.installFn ||
    (async () => ({
      ok: false,
      code: "INSTALLER_NOT_CONFIGURED",
      message:
        "NSIS install execution is not enabled in this foundation pass (no live release publish)",
    }));

  let result;
  try {
    result = await installFn({
      artifactPath,
      manifest,
      stamp,
    });
  } catch (e) {
    result = {
      ok: false,
      code: "INSTALL_THREW",
      message: e instanceof Error ? e.message : String(e),
    };
  }

  if (!result || result.ok !== true) {
    const fail = markInstallFailure({
      updateRoot,
      code: result?.code || "INSTALL_FAILED",
      message: result?.message || "Install failed",
    });
    if (typeof opts.onStatus === "function") {
      opts.onStatus(
        fail.rollbackAvailable
          ? UPDATE_STATUS.ROLLBACK_AVAILABLE
          : UPDATE_STATUS.UPDATE_FAILED,
        { code: fail.code },
      );
    }
    return {
      ok: false,
      code: fail.code,
      message: fail.message,
      status: fail.rollbackAvailable
        ? UPDATE_STATUS.ROLLBACK_AVAILABLE
        : UPDATE_STATUS.UPDATE_FAILED,
      rollbackAvailable: fail.rollbackAvailable,
      executed: Boolean(result?.executed),
      preservedBefore: beforePreserve,
      preservedAfter: liveRoot ? listPreservedEntries(liveRoot) : beforePreserve,
    };
  }

  // Optional post-update health hook
  if (typeof opts.postUpdateHealthFn === "function") {
    const health = await opts.postUpdateHealthFn();
    if (!health || health.ok !== true) {
      const fail = markInstallFailure({
        updateRoot,
        code: health?.code || "POST_UPDATE_HEALTH_FAIL",
        message: health?.message || "Post-update health failed",
      });
      if (typeof opts.onStatus === "function") {
        opts.onStatus(
          fail.rollbackAvailable
            ? UPDATE_STATUS.ROLLBACK_AVAILABLE
            : UPDATE_STATUS.UPDATE_FAILED,
        );
      }
      return {
        ok: false,
        code: fail.code,
        message: fail.message,
        status: fail.rollbackAvailable
          ? UPDATE_STATUS.ROLLBACK_AVAILABLE
          : UPDATE_STATUS.UPDATE_FAILED,
        rollbackAvailable: fail.rollbackAvailable,
        executed: true,
        preservedBefore: beforePreserve,
        preservedAfter: liveRoot ? listPreservedEntries(liveRoot) : beforePreserve,
      };
    }
  }

  markInstallSuccess({
    updateRoot,
    version: manifest.version,
    releaseId: manifest.releaseId,
  });
  // Promote current verified installer as next rollback base
  markRollbackCandidate({
    updateRoot,
    version: manifest.version,
    artifactPath,
    sha256: recheck.sha256,
  });

  const afterPreserve = liveRoot ? listPreservedEntries(liveRoot) : beforePreserve;
  return {
    ok: true,
    code: "INSTALL_SUCCESS",
    status: UPDATE_STATUS.UP_TO_DATE,
    executed: true,
    verified: true,
    version: manifest.version,
    preservedBefore: beforePreserve,
    preservedAfter: afterPreserve,
    persistentDataPreserved:
      JSON.stringify(beforePreserve) === JSON.stringify(afterPreserve),
  };
}

/**
 * End-to-end check → download → verify → (optional) install.
 * Default does not install unless opts.autoInstall === true.
 */
async function runSafeUpdateCycle(opts = {}) {
  const check = await checkForApprovedUpdate(opts);
  if (!check.ok) return check;
  if (!check.newer) return check;

  const staged = await downloadAndVerifyUpdate({ ...opts, checkResult: check });
  if (!staged.ok) return staged;
  if (opts.autoInstall !== true) {
    return staged;
  }
  return installVerifiedUpdate({
    ...opts,
    artifactPath: staged.filePath,
    manifest: staged.manifest,
    updateRoot: staged.updateRoot,
  });
}

module.exports = {
  UPDATE_STATUS,
  PRODUCTION_SIGNING,
  defaultUpdateRoot,
  checkForApprovedUpdate,
  downloadAndVerifyUpdate,
  installVerifiedUpdate,
  runSafeUpdateCycle,
  readVerificationStamp,
  prepareRollback,
  readUpdateState,
  // re-exports for tests
  evaluateReleaseAgainstInstalled: require("./verify").evaluateReleaseAgainstInstalled,
  verifyStagedArtifact: require("./verify").verifyStagedArtifact,
  parseReleaseManifest: require("./manifest").parseReleaseManifest,
  canonicalManifestPayload: require("./manifest").canonicalManifestPayload,
  assertUpdateDoesNotTouchPersistentData,
  downloadToStaging,
};
