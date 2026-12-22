/**
 * WSL canonical Control Center payload sync (canonical sync repair).
 * ESM helper used by Control Center tests + re-exported from rick-canonical-repo-runtime.
 *
 * Root cause (pre-repair): sync-hermes only mirrored RICK_RUNTIME_SYNC_MANIFEST.json
 * into the WSL canonical runtime, so SYNC_RESULT=PASS while the live WSL Control
 * Center payload could remain on a prior commit.
 *
 * Preserve runtime-only: data/, node_modules/, logs/, .env*, *.db*
 * GIT_PULL_ALLOWED_IN_WINDOWS_RUNTIME = NO
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

export const DEFAULT_WSL_CANONICAL_RUNTIME = "/home/omni/rick-canonical-runtime";
export const DEFAULT_WSL_CANONICAL_CONTROL_CENTER =
  "/home/omni/rick-canonical-runtime/control-center";
export const CONTROL_CENTER_DEPLOYED_MANIFEST =
  "CONTROL_CENTER_DEPLOYED_MANIFEST.json";
export const RUNTIME_SYNC_MANIFEST = "RICK_RUNTIME_SYNC_MANIFEST.json";

export const CC_TOP_LEVEL_FILES = [
  "server.js",
  "package.json",
  "README.md",
  "SECURITY.md",
  ".gitignore",
];

export const CC_SYNC_DIRS = ["lib", "migrations", "public"];

export const CC_PRESERVE_NAMES = [
  "data",
  "node_modules",
  "logs",
  ".env",
  ".env.local",
  ".env.production",
];

export const CC_REQUIRED_AFTER_SYNC = [
  "server.js",
  "package.json",
  "lib",
  "public",
];

export const CC_SAMPLE_HASH_RELS = [
  "lib/rick-chat.js",
  "lib/local-diagnostics/chat.js",
  "lib/llm-provenance-guard.js",
  "server.js",
];

function sha256File(filePath) {
  const h = crypto.createHash("sha256");
  h.update(fs.readFileSync(filePath));
  return h.digest("hex");
}

function listFilesRelative(root, rel = "", out = []) {
  const abs = path.join(root, rel);
  if (!fs.existsSync(abs)) return out;
  const st = fs.statSync(abs);
  if (st.isDirectory()) {
    for (const name of fs.readdirSync(abs).sort()) {
      if (CC_PRESERVE_NAMES.includes(name)) continue;
      if (
        name === "tests" ||
        name === "test" ||
        name === "coverage" ||
        name === "dist"
      ) {
        continue;
      }
      if (name === "node_modules" || name === ".git") continue;
      listFilesRelative(root, rel ? `${rel}/${name}` : name, out);
    }
  } else {
    out.push(rel.replace(/\\/g, "/"));
  }
  return out;
}

export function computeControlCenterPayloadHash(ccRoot) {
  const files = listFilesRelative(ccRoot).filter(
    (f) => f !== CONTROL_CENTER_DEPLOYED_MANIFEST,
  );
  const h = crypto.createHash("sha256");
  for (const f of files) {
    h.update(f);
    h.update("\0");
    h.update(fs.readFileSync(path.join(ccRoot, f)));
    h.update("\0");
  }
  return h.digest("hex");
}

export function readJsonFile(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

function copyFile(src, dst) {
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
}

function copyDirReplace(src, dst) {
  fs.rmSync(dst, { recursive: true, force: true });
  fs.cpSync(src, dst, { recursive: true });
}

function preserveRuntimeState(liveRoot, stageRoot) {
  const preserved = [];
  if (!fs.existsSync(liveRoot)) return preserved;

  for (const name of CC_PRESERVE_NAMES) {
    const from = path.join(liveRoot, name);
    if (!fs.existsSync(from)) continue;
    const to = path.join(stageRoot, name);
    const st = fs.statSync(from);
    if (st.isDirectory()) {
      fs.cpSync(from, to, { recursive: true });
    } else {
      copyFile(from, to);
    }
    preserved.push(name);
  }

  for (const name of fs.readdirSync(liveRoot)) {
    const lower = name.toLowerCase();
    if (
      lower.endsWith(".db") ||
      lower.endsWith(".db-wal") ||
      lower.endsWith(".db-shm") ||
      lower.endsWith(".sqlite") ||
      lower.endsWith(".sqlite3")
    ) {
      copyFile(path.join(liveRoot, name), path.join(stageRoot, name));
      if (!preserved.includes(name)) preserved.push(name);
    }
  }
  return preserved;
}

/**
 * Deploy verified staging Control Center payload into a WSL canonical live root.
 * Payload first → deployed manifest second → caller verifies third.
 */
export function deployWslCanonicalControlCenterFromStaging(opts) {
  // Since 2026-12-22 the live runtime is a real git checkout of main (Rick lands like Morty). Copying files over it would
  // silently desynchronise it from git. Deploy with `git pull --ff-only origin main` + cc-graceful-restart.sh instead.
  {
    const liveRoot = path.dirname(path.resolve(opts.destinationControlCenter));
    if (fs.existsSync(path.join(liveRoot, ".git")) && process.env.RICK_ALLOW_COPY_SYNC_OVER_CHECKOUT !== "1") {
      throw new Error(`RUNTIME_IS_GIT_CHECKOUT: ${liveRoot} is a git checkout; copy-sync is retired. Use: git -C ${liveRoot} pull --ff-only origin main && bash ${liveRoot}/control-center/lib/cc-graceful-restart.sh`);
    }
  }
  const src = path.resolve(opts.sourceControlCenter);
  const live = path.resolve(opts.destinationControlCenter);
  const commit = String(opts.sourceCommit || "")
    .trim()
    .toLowerCase();

  if (!/^[0-9a-f]{40}$/.test(commit)) {
    return {
      ok: false,
      code: "INVALID_SOURCE_COMMIT",
      detail: `require ^[0-9a-f]{40}$, got=${opts.sourceCommit}`,
      destination: live,
    };
  }

  const srcServer = path.join(src, "server.js");
  if (!fs.existsSync(srcServer)) {
    return {
      ok: false,
      code: "CONTROL_CENTER_SOURCE_MISSING",
      detail: srcServer,
      destination: live,
    };
  }

  const runtimeRoot = path.dirname(live);
  fs.mkdirSync(runtimeRoot, { recursive: true });

  const stageId = `cc-sync-stage-${commit.slice(0, 12)}-${Date.now()}`;
  const stageRoot = path.join(runtimeRoot, stageId);
  const backupRoot = path.join(runtimeRoot, `${stageId}.prev`);

  try {
    fs.rmSync(stageRoot, { recursive: true, force: true });
    fs.mkdirSync(stageRoot, { recursive: true });

    for (const name of CC_TOP_LEVEL_FILES) {
      const from = path.join(src, name);
      if (fs.existsSync(from)) {
        copyFile(from, path.join(stageRoot, name));
      }
    }
    for (const dirName of CC_SYNC_DIRS) {
      const from = path.join(src, dirName);
      if (fs.existsSync(from)) {
        copyDirReplace(from, path.join(stageRoot, dirName));
      }
    }

    for (const banned of ["tests", "test", "coverage", "dist", "node_modules"]) {
      fs.rmSync(path.join(stageRoot, banned), { recursive: true, force: true });
    }

    const preserved = preserveRuntimeState(live, stageRoot);
    fs.mkdirSync(path.join(stageRoot, "data"), { recursive: true });

    if (!fs.existsSync(path.join(stageRoot, "server.js"))) {
      throw new Error("STAGING_MISSING_SERVER");
    }

    if (opts.simulateCopyFailure) {
      throw new Error("SIMULATED_WSL_CC_COPY_FAILURE");
    }

    const payloadHash = computeControlCenterPayloadHash(stageRoot);
    const deployed = {
      schemaVersion: 1,
      CONTROL_CENTER_SOURCE_COMMIT: commit,
      CONTROL_CENTER_PAYLOAD_HASH: payloadHash,
      deployedAt: new Date().toISOString(),
      preserved,
      deploySource: "canonical_sync_staging",
      GIT_CHECKOUT_REQUIRED_FOR_NORMAL_APP_USE: false,
      GIT_PULL_ALLOWED_IN_WINDOWS_RUNTIME: false,
    };
    const deployedPath = path.join(stageRoot, CONTROL_CENTER_DEPLOYED_MANIFEST);
    fs.writeFileSync(deployedPath, JSON.stringify(deployed, null, 2) + "\n", "utf8");

    fs.rmSync(backupRoot, { recursive: true, force: true });
    if (fs.existsSync(live)) {
      fs.renameSync(live, backupRoot);
    }
    try {
      fs.renameSync(stageRoot, live);
    } catch (err) {
      if (fs.existsSync(backupRoot) && !fs.existsSync(live)) {
        fs.renameSync(backupRoot, live);
      }
      throw err;
    }
    fs.rmSync(backupRoot, { recursive: true, force: true });

    if (typeof opts.restartListener === "function") {
      opts.restartListener({ live });
    }

    return {
      ok: true,
      action: "UPDATED",
      destination: live,
      sourceCommit: commit,
      preserved,
      deployedManifestPath: path.join(live, CONTROL_CENTER_DEPLOYED_MANIFEST),
      payloadHash,
    };
  } catch (err) {
    try {
      if (fs.existsSync(stageRoot)) {
        fs.rmSync(stageRoot, { recursive: true, force: true });
      }
    } catch {
      /* ignore */
    }
    return {
      ok: false,
      code: "WSL_CANONICAL_CC_COPY_FAILED",
      detail: String(err && err.message ? err.message : err),
      destination: live,
    };
  }
}

export function samplePayloadHashes(ccRoot, rels = CC_SAMPLE_HASH_RELS) {
  const out = {};
  for (const rel of rels) {
    const p = path.join(ccRoot, rel);
    if (fs.existsSync(p) && fs.statSync(p).isFile()) {
      out[rel.replace(/\\/g, "/")] = sha256File(p);
    }
  }
  return out;
}

export function hashesMatchWherePresent(source, dest) {
  const mismatches = [];
  for (const [rel, srcHash] of Object.entries(source)) {
    if (!(rel in dest)) {
      mismatches.push(`${rel}: DEST_MISSING`);
      continue;
    }
    if (dest[rel] !== srcHash) {
      mismatches.push(`${rel}: HASH_MISMATCH`);
    }
  }
  return { ok: mismatches.length === 0, mismatches };
}

function readManifestCommit(root, field) {
  if (!root) return null;
  const file =
    field === "canonicalCommit"
      ? path.join(root, RUNTIME_SYNC_MANIFEST)
      : path.join(root, CONTROL_CENTER_DEPLOYED_MANIFEST);
  const j = readJsonFile(file);
  if (!j) return null;
  const v = j[field];
  return typeof v === "string" ? v.trim().toLowerCase() : null;
}

export function verifyFinalCanonicalSync(opts) {
  const expected = String(opts.expectedCommit || "")
    .trim()
    .toLowerCase();
  const failures = [];
  const wslCc = path.join(opts.wslCanonicalRuntimeRoot, "control-center");

  const windowsManifestCommit = readManifestCommit(
    opts.windowsRuntimeRoot,
    "canonicalCommit",
  );
  const hermesManifestCommit = readManifestCommit(
    opts.hermesHomeRoot,
    "canonicalCommit",
  );
  const wslRuntimeManifestCommit = readManifestCommit(
    opts.wslCanonicalRuntimeRoot,
    "canonicalCommit",
  );
  const wslDeployedCcCommit = readManifestCommit(
    wslCc,
    "CONTROL_CENTER_SOURCE_COMMIT",
  );

  if (windowsManifestCommit !== expected) {
    failures.push(
      `WINDOWS_MANIFEST_COMMIT_MISMATCH got=${windowsManifestCommit} expected=${expected}`,
    );
  }
  if (hermesManifestCommit !== expected) {
    failures.push(
      `HERMES_MANIFEST_COMMIT_MISMATCH got=${hermesManifestCommit} expected=${expected}`,
    );
  }
  if (wslRuntimeManifestCommit !== expected) {
    failures.push(
      `WSL_RUNTIME_MANIFEST_COMMIT_MISMATCH got=${wslRuntimeManifestCommit} expected=${expected}`,
    );
  }
  if (wslDeployedCcCommit !== expected) {
    failures.push(
      `WSL_DEPLOYED_CC_COMMIT_MISMATCH got=${wslDeployedCcCommit} expected=${expected}`,
    );
  }

  let requiredFilesOk = true;
  for (const rel of CC_REQUIRED_AFTER_SYNC) {
    const p = path.join(wslCc, rel);
    if (!fs.existsSync(p)) {
      requiredFilesOk = false;
      failures.push(`WSL_CC_REQUIRED_MISSING ${rel}`);
    }
  }

  const srcHashes = samplePayloadHashes(opts.sourceControlCenter);
  const dstHashes = samplePayloadHashes(wslCc);
  const hashCheck = hashesMatchWherePresent(srcHashes, dstHashes);
  const sampleHashesOk = hashCheck.ok;
  if (!sampleHashesOk) {
    for (const m of hashCheck.mismatches) {
      failures.push(`WSL_CC_SAMPLE_HASH ${m}`);
    }
  }

  let preservationOk = true;
  for (const rel of opts.expectPreservedPaths || []) {
    const p = path.join(wslCc, rel);
    if (!fs.existsSync(p)) {
      preservationOk = false;
      failures.push(`WSL_CC_PRESERVE_MISSING ${rel}`);
    }
  }

  return {
    ok: failures.length === 0,
    failures,
    expectedCommit: expected,
    windowsManifestCommit,
    hermesManifestCommit,
    wslRuntimeManifestCommit,
    wslDeployedCcCommit,
    requiredFilesOk,
    sampleHashesOk,
    preservationOk,
  };
}

export function analyzeSyncHermesWslCcCopy(scriptSrc) {
  const findings = [];
  const hasFn =
    /function\s+Sync-WslCanonicalControlCenterFromStaging\b/.test(scriptSrc) ||
    /Sync-WslCanonicalControlCenterFromStaging\b/.test(scriptSrc);
  const hasDest =
    /rick-canonical-runtime\/control-center/.test(scriptSrc) ||
    /\$WslCanonicalControlCenter\b/.test(scriptSrc);
  const hasDeployed = scriptSrc.includes(CONTROL_CENTER_DEPLOYED_MANIFEST);
  const hasGate =
    /Verify-FinalCanonicalSync\b/.test(scriptSrc) ||
    /FINAL_SYNC_VERIFICATION/.test(scriptSrc) ||
    /WSL_CANONICAL_CC_VERIFY_FAILED/.test(scriptSrc);
  const failClosed =
    /WSL_CANONICAL_CC_COPY_FAILED/.test(scriptSrc) &&
    /Write-RickBlocked/.test(scriptSrc);
  // Actual git-pull invocations only (not instructional "do not git pull" prose).
  const hasGitPullInvocation =
    /(?:^|[\r\n;&|])\s*(?:&\s*)?git(?:\.exe)?(?:\s+-C\s+\S+)?\s+pull\b/im.test(
      scriptSrc,
    );
  const noGitPull =
    /GIT_PULL_ALLOWED_IN_WINDOWS_RUNTIME\s*=\s*NO/.test(scriptSrc) &&
    /gitPullAllowedInWindowsRuntime\s*=\s*\$false/.test(scriptSrc) &&
    !hasGitPullInvocation;

  if (!hasFn) findings.push("MISSING_WSL_CC_SYNC_FUNCTION");
  if (!hasDest) findings.push("MISSING_WSL_CC_DESTINATION");
  if (!hasDeployed) findings.push("MISSING_DEPLOYED_MANIFEST_WRITE");
  if (!hasGate) findings.push("MISSING_FINAL_VERIFICATION_GATE");
  if (!failClosed) findings.push("MISSING_FAIL_CLOSED_ON_COPY");
  if (!noGitPull) findings.push("GIT_PULL_GUARD_WEAK");

  return {
    implemented: hasFn && hasDest,
    hasDeployedManifestWrite: hasDeployed,
    hasFinalVerificationGate: hasGate,
    refusesPassOnWslCcFailure: failClosed,
    noWindowsRuntimeGitPull: noGitPull,
    findings,
  };
}
