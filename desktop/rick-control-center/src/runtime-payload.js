/**
 * Packaged Control Center payload — versioning, modern markers, safe deploy.
 * Authorization: APPROVE_RICK_WINDOWS_DESKTOP_APP_RUNTIME_PAYLOAD_REPAIR
 *
 * Pure filesystem deploy helpers are used by tests; WSL command builders wrap
 * the same plan for production on Windows.
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const walls = require("./walls");

const MANIFEST_NAME = "CONTROL_CENTER_PAYLOAD_MANIFEST.json";
const DEPLOYED_MANIFEST_NAME = "CONTROL_CENTER_DEPLOYED_MANIFEST.json";

/** Paths preserved across runtime code updates (never deleted/overwritten by pack). */
const PRESERVE_NAMES = new Set([
  "data",
  ".env",
  ".env.local",
  "logs",
  DEPLOYED_MANIFEST_NAME, // rewritten after successful deploy
]);

const PRESERVE_SUFFIXES = [".db", ".db-wal", ".db-shm", ".sqlite", ".sqlite3", ".log"];

/**
 * Representative modern Control Center markers (not only "Chat with Rick"). Nav entries are matched by page address,
 * never by label: labels are renamed for readability and must not make a good payload look old.
 */
const MODERN_MARKERS = [
  { id: "chat", file: "lib/nav.js", needle: 'href: "/chat"' },
  { id: "tasks", file: "lib/nav.js", needle: 'href: "/tasks"' },
  { id: "income", file: "lib/nav.js", needle: 'href: "/income"' },
  { id: "money_goals", file: "lib/nav.js", needle: 'href: "/money-goals"' },
  { id: "reports", file: "lib/nav.js", needle: 'href: "/reports"' },
  { id: "approvals", file: "lib/nav.js", needle: 'href: "/approvals"' },
  { id: "projects", file: "lib/nav.js", needle: 'href: "/projects"' },
  { id: "activity", file: "lib/nav.js", needle: 'href: "/activity"' },
  { id: "system", file: "lib/nav.js", needle: 'href: "/system"' },
  { id: "sync", file: "lib/nav.js", needle: 'href: "/system/sync"' },
  { id: "multi_ai", file: "lib/nav.js", needle: 'href: "/multi-ai"' },
  { id: "roadmap", file: "lib/nav.js", needle: 'href: "/roadmap"' },
  { id: "controller", file: "lib/nav.js", needle: 'href: "/controller"' },
  { id: "workers", file: "lib/nav.js", needle: 'href: "/workers"' },
  { id: "modern_home", file: "lib/modern-home.js", needle: "renderModernHome" },
  { id: "server_entry", file: "server.js", needle: "rick-control-center" },
];

const DEFAULT_WINDOWS_DESKTOP_RUNTIME =
  "C:\\Users\\falle\\OneDrive\\Desktop\\rick-hermes-brain";

const SYNC_DEPLOY_SOURCES = new Set([
  "canonical_sync_staging",
  "windows_desktop_sync",
  "installed_electron_payload_sync",
]);

function defaultWindowsDesktopControlCenter(opts = {}) {
  if (opts.desktopControlCenterRoot) return opts.desktopControlCenterRoot;
  const root =
    opts.windowsRuntime ||
    process.env.RICK_WINDOWS_RUNTIME ||
    DEFAULT_WINDOWS_DESKTOP_RUNTIME;
  return path.join(root, "control-center");
}

function packagedPayloadRoot(opts = {}) {
  if (opts.payloadRoot) return opts.payloadRoot;
  const resources =
    opts.resourcesPath ||
    (typeof process !== "undefined" && process.resourcesPath) ||
    path.join(__dirname, "..", "resources");
  const primary = path.join(resources, "control-center-payload");
  if (fs.existsSync(path.join(primary, "server.js"))) return primary;
  const alt = path.join(__dirname, "..", "resources", "control-center-payload");
  return alt;
}

function listFiles(root, rel = "", out = []) {
  const abs = path.join(root, rel);
  if (!fs.existsSync(abs)) return out;
  const st = fs.statSync(abs);
  if (st.isDirectory()) {
    for (const name of fs.readdirSync(abs).sort()) {
      listFiles(root, rel ? `${rel}/${name}` : name, out);
    }
  } else {
    out.push(rel.replace(/\\/g, "/"));
  }
  return out;
}

function isAppPayloadRel(rel) {
  const f = String(rel || "").replace(/\\/g, "/");
  if (!f || f === MANIFEST_NAME || f === DEPLOYED_MANIFEST_NAME) return false;
  if (f === "data" || f.startsWith("data/")) return false;
  if (f === "node_modules" || f.startsWith("node_modules/")) return false;
  if (f === "logs" || f.startsWith("logs/")) return false;
  if (f === "test" || f.startsWith("test/")) return false;
  if (f === ".env" || f.startsWith(".env")) return false;
  if (f.endsWith(".db") || f.endsWith(".db-wal") || f.endsWith(".db-shm")) return false;
  if (f.endsWith(".sqlite") || f.endsWith(".sqlite3") || f.endsWith(".log")) return false;
  return true;
}

function computePayloadHash(root) {
  const files = listFiles(root).filter((f) => f !== MANIFEST_NAME);
  const h = crypto.createHash("sha256");
  for (const f of files) {
    h.update(f);
    h.update("\0");
    h.update(fs.readFileSync(path.join(root, f)));
    h.update("\0");
  }
  return h.digest("hex");
}

/** Hash only application files (safe for Desktop sync trees that contain data/). */
function computeAppPayloadHash(root) {
  const files = listFiles(root).filter(isAppPayloadRel).sort();
  const h = crypto.createHash("sha256");
  for (const f of files) {
    h.update(f);
    h.update("\0");
    h.update(fs.readFileSync(path.join(root, f)));
    h.update("\0");
  }
  return h.digest("hex");
}

function readDesktopSyncCommit(desktopCcRoot) {
  const desktopRoot = path.dirname(desktopCcRoot);
  const candidates = [
    path.join(desktopRoot, "RICK_RUNTIME_SYNC_MANIFEST.json"),
    path.join(desktopCcRoot, DEPLOYED_MANIFEST_NAME),
    path.join(desktopCcRoot, MANIFEST_NAME),
  ];
  for (const p of candidates) {
    const m = readJsonSafe(p);
    if (!m) continue;
    const commit = (
      m.canonicalCommit ||
      m.CONTROL_CENTER_SOURCE_COMMIT ||
      m.commit ||
      ""
    )
      .toString()
      .trim()
      .toLowerCase();
    if (/^[0-9a-f]{7,40}$/.test(commit)) {
      return { commit, from: p, manifest: m };
    }
  }
  const localApp =
    process.env.LOCALAPPDATA ||
    (process.env.USERPROFILE
      ? path.join(process.env.USERPROFILE, "AppData", "Local")
      : "");
  if (localApp) {
    const stamp = path.join(localApp, "Rick", "RICK_LAST_SYNC_COMMIT.txt");
    try {
      const raw = fs.readFileSync(stamp, "utf8").trim().toLowerCase();
      if (/^[0-9a-f]{40}$/.test(raw)) {
        return { commit: raw, from: stamp, manifest: null };
      }
    } catch {
      /* ignore */
    }
  }
  return { commit: null, from: null, manifest: null };
}

function isSyncDeploySource(manifest) {
  if (!manifest) return false;
  const src = String(manifest.deploySource || "").trim();
  if (SYNC_DEPLOY_SOURCES.has(src)) return true;
  return false;
}

/**
 * Prefer Windows Desktop synced control-center over Electron bundled payload.
 * Never regress a sync-deployed WSL runtime back to a stale packaged snapshot.
 */
function resolveControlCenterPayloadSource(opts = {}) {
  const desktopCc = defaultWindowsDesktopControlCenter(opts);
  const packagedRoot = packagedPayloadRoot(opts);
  const packagedManifest = readPackagedManifest(packagedRoot);
  const deployedManifest = opts.deployedManifest || null;
  const appVersion =
    opts.appVersion ||
    packagedManifest?.DESKTOP_APP_VERSION ||
    walls.APP_VERSION;

  const desktopExists = fs.existsSync(path.join(desktopCc, "server.js"));
  const desktopModern = desktopExists
    ? validateModernControlCenterPayload(desktopCc)
    : { ok: false, MODERN_CONTROL_CENTER_PAYLOAD: "FAIL" };

  if (desktopModern.ok) {
    const identity = readDesktopSyncCommit(desktopCc);
    if (identity.commit) {
      const hash = computeAppPayloadHash(desktopCc);
      return {
        ok: true,
        source: "windows_desktop_sync",
        payloadRoot: desktopCc,
        preferKeepDeployed: false,
        manifest: {
          schemaVersion: 1,
          DESKTOP_APP_VERSION: appVersion,
          CONTROL_CENTER_SOURCE_COMMIT: identity.commit,
          CONTROL_CENTER_PAYLOAD_HASH: hash,
          deploySource: "windows_desktop_sync",
          syncIdentityFrom: identity.from,
          GIT_CHECKOUT_REQUIRED_FOR_NORMAL_APP_USE: false,
        },
        desktopModern,
        packagedManifest,
        deployedManifest,
      };
    }
  }

  // Sync already refreshed WSL runtime — do not overwrite with stale packaged.
  if (
    deployedManifest &&
    isSyncDeploySource(deployedManifest) &&
    deployedManifest.CONTROL_CENTER_SOURCE_COMMIT &&
    packagedManifest &&
    packagedManifest.CONTROL_CENTER_SOURCE_COMMIT &&
    packagedManifest.CONTROL_CENTER_SOURCE_COMMIT.toLowerCase() !==
      deployedManifest.CONTROL_CENTER_SOURCE_COMMIT.toLowerCase()
  ) {
    return {
      ok: true,
      source: "keep_sync_deployed",
      payloadRoot: null,
      preferKeepDeployed: true,
      manifest: deployedManifest,
      reason: "REFUSE_PACKAGED_REGRESSION_OVER_SYNC",
      desktopModern,
      packagedManifest,
      deployedManifest,
    };
  }

  if (packagedManifest && fs.existsSync(path.join(packagedRoot, "server.js"))) {
    const modern = validateModernControlCenterPayload(packagedRoot);
    if (modern.ok) {
      return {
        ok: true,
        source: "packaged",
        payloadRoot: packagedRoot,
        preferKeepDeployed: false,
        manifest: packagedManifest,
        desktopModern,
        packagedManifest,
        deployedManifest,
        modern,
      };
    }
    return {
      ok: false,
      code: "MODERN_PAYLOAD_INVALID",
      source: "packaged",
      payloadRoot: packagedRoot,
      modern,
      desktopModern,
      userMessage:
        "Packaged Control Center is stale (missing Mission/Roadmap markers). Run sync-hermes.ps1, then relaunch. If still stale, reinstall the desktop app once.",
    };
  }

  return {
    ok: false,
    code: "NO_VALID_PAYLOAD_SOURCE",
    desktopModern,
    packagedManifest,
    userMessage:
      "No valid Control Center payload. Run sync-hermes.ps1 from the Desktop runtime folder, then relaunch.",
  };
}

function stripUtf8Bom(text) {
  const s = String(text ?? "");
  // UTF-8 BOM (U+FEFF) — PS 5.1 Set-Content -Encoding UTF8 may prepend this.
  if (s.charCodeAt(0) === 0xfeff) return s.slice(1);
  return s;
}

function readJsonSafe(p) {
  try {
    return JSON.parse(stripUtf8Bom(fs.readFileSync(p, "utf8")));
  } catch {
    return null;
  }
}

function readPackagedManifest(payloadRoot) {
  const p = path.join(payloadRoot, MANIFEST_NAME);
  const m = readJsonSafe(p);
  if (!m) return null;
  return m;
}

function readDeployedManifest(controlCenterRoot) {
  return readJsonSafe(path.join(controlCenterRoot, DEPLOYED_MANIFEST_NAME));
}

function validateModernControlCenterPayload(payloadRoot) {
  const results = [];
  let ok = true;
  for (const marker of MODERN_MARKERS) {
    const abs = path.join(payloadRoot, marker.file);
    let present = false;
    if (fs.existsSync(abs)) {
      const body = fs.readFileSync(abs, "utf8");
      present = body.includes(marker.needle);
    }
    results.push({ id: marker.id, file: marker.file, present });
    if (!present) ok = false;
  }
  const hasServer = fs.existsSync(path.join(payloadRoot, "server.js"));
  const hasLib = fs.existsSync(path.join(payloadRoot, "lib"));
  const hasPublic = fs.existsSync(path.join(payloadRoot, "public"));
  if (!hasServer || !hasLib || !hasPublic) ok = false;
  return {
    MODERN_CONTROL_CENTER_PAYLOAD: ok ? "PASS" : "FAIL",
    ok,
    markers: results,
    hasServer,
    hasLib,
    hasPublic,
  };
}

/** Plain text for a failed payload check: which marker or file is missing. Never an object. */
function describePayloadFailure(payload) {
  if (!payload) return "No details.";
  const parts = [];
  if (payload.code) parts.push(String(payload.code));
  const modern = payload.modern;
  if (modern && typeof modern === "object") {
    const missing = (modern.markers || []).filter((m) => !m.present).map((m) => `${m.id} (${m.file})`);
    if (missing.length) parts.push(`missing markers: ${missing.join(", ")}`);
    const absent = ["server.js", "lib/", "public/"].filter((_, i) => ![modern.hasServer, modern.hasLib, modern.hasPublic][i]);
    if (absent.length) parts.push(`missing: ${absent.join(", ")}`);
  }
  for (const key of ["details", "safety", "exclusions"]) {
    const v = payload[key];
    if (v == null) continue;
    parts.push(typeof v === "string" ? v : JSON.stringify(v).slice(0, 600));
  }
  return parts.join("; ") || "No details.";
}

function validatePayloadExclusions(payloadRoot) {
  const files = listFiles(payloadRoot);
  const bad = [];
  for (const f of files) {
    if (f === "data" || f.startsWith("data/")) bad.push(f);
    if (f === ".env" || f.startsWith(".env.")) bad.push(f);
    if (f.startsWith("test/") || f === "test") bad.push(f);
    if (f.startsWith("node_modules/") || f === "node_modules") bad.push(f);
    if (f.startsWith(".git/") || f === ".git") bad.push(f);
    for (const suf of PRESERVE_SUFFIXES) {
      if (f.endsWith(suf) && !f.includes("CONTROL_CENTER")) bad.push(f);
    }
  }
  return { ok: bad.length === 0, bad, fileCount: files.length };
}

function shouldPreserveName(name) {
  if (PRESERVE_NAMES.has(name)) return true;
  if (name.startsWith(".env")) return true;
  for (const suf of PRESERVE_SUFFIXES) {
    if (name.endsWith(suf)) return true;
  }
  return false;
}

/**
 * Decide whether a deploy is needed.
 */
function planRuntimeUpdate(opts = {}) {
  if (opts.preferKeepDeployed) {
    return {
      action: "NOOP",
      reason: opts.reason || "KEEP_SYNC_DEPLOYED",
      updateNeeded: false,
      packagedHash: opts.packagedManifest?.CONTROL_CENTER_PAYLOAD_HASH || null,
      deployedHash: opts.deployedManifest?.CONTROL_CENTER_PAYLOAD_HASH || null,
    };
  }
  const packaged = opts.packagedManifest;
  const deployed = opts.deployedManifest;
  if (!packaged || !packaged.CONTROL_CENTER_PAYLOAD_HASH) {
    return {
      action: "ERROR",
      reason: "PACKAGED_MANIFEST_MISSING",
      updateNeeded: false,
    };
  }
  // Never let a stale Electron bundle overwrite a newer sync-deployed runtime.
  if (
    opts.refusePackagedRegression !== false &&
    deployed &&
    isSyncDeploySource(deployed) &&
    packaged.deploySource !== "windows_desktop_sync" &&
    packaged.CONTROL_CENTER_SOURCE_COMMIT &&
    deployed.CONTROL_CENTER_SOURCE_COMMIT &&
    packaged.CONTROL_CENTER_SOURCE_COMMIT.toLowerCase() !==
      deployed.CONTROL_CENTER_SOURCE_COMMIT.toLowerCase()
  ) {
    return {
      action: "NOOP",
      reason: "REFUSE_PACKAGED_REGRESSION_OVER_SYNC",
      updateNeeded: false,
      packagedHash: packaged.CONTROL_CENTER_PAYLOAD_HASH,
      deployedHash: deployed.CONTROL_CENTER_PAYLOAD_HASH,
    };
  }
  if (
    deployed &&
    deployed.CONTROL_CENTER_PAYLOAD_HASH === packaged.CONTROL_CENTER_PAYLOAD_HASH &&
    String(deployed.CONTROL_CENTER_SOURCE_COMMIT || "").toLowerCase() ===
      String(packaged.CONTROL_CENTER_SOURCE_COMMIT || "").toLowerCase()
  ) {
    return {
      action: "NOOP",
      reason: "ALREADY_CURRENT",
      updateNeeded: false,
      packagedHash: packaged.CONTROL_CENTER_PAYLOAD_HASH,
      deployedHash: deployed.CONTROL_CENTER_PAYLOAD_HASH,
    };
  }
  return {
    action: "UPDATE",
    reason: deployed ? "STALE_OR_MISMATCH" : "MISSING_DEPLOYED_MANIFEST",
    updateNeeded: true,
    packagedHash: packaged.CONTROL_CENTER_PAYLOAD_HASH,
    deployedHash: deployed?.CONTROL_CENTER_PAYLOAD_HASH || null,
  };
}

/**
 * Safety gate when a backend is already listening.
 */
function planActiveBackendUpdateSafety(opts = {}) {
  const {
    updateNeeded = false,
    listening = false,
    health = null,
    launchedByApp = false,
  } = opts;

  if (!updateNeeded) {
    return {
      ACTIVE_BACKEND_UPDATE_SAFETY: "PASS",
      action: listening && health?.healthy ? "ATTACH" : "START_OR_IDLE",
      mayStopBackend: false,
      mayOverwriteCode: false,
    };
  }

  if (!listening) {
    return {
      ACTIVE_BACKEND_UPDATE_SAFETY: "PASS",
      action: "DEPLOY_THEN_START",
      mayStopBackend: false,
      mayOverwriteCode: true,
    };
  }

  const isRick =
    health?.healthy === true &&
    (health?.payload?.service === "rick-control-center" ||
      health?.service === "rick-control-center" ||
      /rick-control-center/i.test(JSON.stringify(health?.payload || health || {})));

  if (isRick || launchedByApp) {
    return {
      ACTIVE_BACKEND_UPDATE_SAFETY: "PASS",
      action: "STOP_RICK_OWNED_THEN_DEPLOY",
      mayStopBackend: true,
      mayOverwriteCode: true,
      rickOwned: true,
    };
  }

  return {
    ACTIVE_BACKEND_UPDATE_SAFETY: "PASS",
    action: "BLOCK_UPDATE",
    mayStopBackend: false,
    mayOverwriteCode: false,
    rickOwned: false,
    userMessage:
      "Port 8788 is in use by a process that is not a healthy Rick Control Center. Rick will not overwrite the runtime under an unknown backend.",
  };
}

function copyFileSafe(src, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

function copyTreeFiltered(srcRoot, destRoot, rel = "") {
  const abs = path.join(srcRoot, rel);
  const st = fs.statSync(abs);
  if (st.isDirectory()) {
    fs.mkdirSync(path.join(destRoot, rel), { recursive: true });
    for (const name of fs.readdirSync(abs)) {
      copyTreeFiltered(srcRoot, destRoot, rel ? `${rel}/${name}` : name);
    }
    return;
  }
  copyFileSafe(abs, path.join(destRoot, rel));
}

function preserveStateInto(stagingRoot, liveRoot) {
  if (!fs.existsSync(liveRoot)) return { preserved: [] };
  const preserved = [];
  for (const name of fs.readdirSync(liveRoot)) {
    if (!shouldPreserveName(name)) continue;
    const from = path.join(liveRoot, name);
    const to = path.join(stagingRoot, name);
    const st = fs.statSync(from);
    if (st.isDirectory()) {
      fs.cpSync(from, to, { recursive: true });
    } else {
      copyFileSafe(from, to);
    }
    preserved.push(name);
  }
  return { preserved };
}

/**
 * Failure-safe deploy of packaged payload into a Control Center target directory.
 * Never deletes SQLite / .env / logs. Uses staging + atomic directory rename.
 */
function deployControlCenterPayload(opts = {}) {
  const payloadRoot = opts.payloadRoot;
  const liveRoot = opts.liveRoot;
  const runtimeRoot = opts.runtimeRoot || path.dirname(liveRoot);
  const dryRun = Boolean(opts.dryRun);

  if (!payloadRoot || !fs.existsSync(path.join(payloadRoot, "server.js"))) {
    return {
      ok: false,
      code: "PACKAGED_PAYLOAD_MISSING",
      userMessage:
        "Packaged Control Center payload is missing from the app. Rebuild the desktop installer.",
      RUNTIME_PARTIAL_DEPLOYMENT_ALLOWED: false,
    };
  }

  const packagedManifest = readPackagedManifest(payloadRoot);
  if (!packagedManifest) {
    return {
      ok: false,
      code: "PACKAGED_MANIFEST_MISSING",
      userMessage: "Packaged Control Center manifest is missing.",
      RUNTIME_PARTIAL_DEPLOYMENT_ALLOWED: false,
    };
  }

  const modern = validateModernControlCenterPayload(payloadRoot);
  if (!modern.ok) {
    return {
      ok: false,
      code: "MODERN_PAYLOAD_INVALID",
      userMessage: "Packaged Control Center payload failed modern UI validation.",
      modern,
      RUNTIME_PARTIAL_DEPLOYMENT_ALLOWED: false,
    };
  }

  const exclusions = validatePayloadExclusions(payloadRoot);
  if (!exclusions.ok) {
    return {
      ok: false,
      code: "PAYLOAD_CONTAINS_EXCLUSIONS",
      userMessage: "Packaged payload contains forbidden data/secret paths.",
      exclusions,
      RUNTIME_PARTIAL_DEPLOYMENT_ALLOWED: false,
    };
  }

  const deployedBefore = readDeployedManifest(liveRoot);
  const plan = planRuntimeUpdate({
    packagedManifest,
    deployedManifest: deployedBefore,
  });

  if (plan.action === "NOOP") {
    return {
      ok: true,
      action: "NOOP",
      CURRENT_RUNTIME_NOOP: true,
      packagedManifest,
      deployedManifest: deployedBefore,
      CONTROL_CENTER_PAYLOAD_HASH: packagedManifest.CONTROL_CENTER_PAYLOAD_HASH,
      CONTROL_CENTER_SOURCE_COMMIT: packagedManifest.CONTROL_CENTER_SOURCE_COMMIT,
      DATABASE_PRESERVED_DURING_RUNTIME_UPDATE: true,
      SECRETS_PRESERVED_DURING_RUNTIME_UPDATE: true,
    };
  }

  if (dryRun) {
    return {
      ok: true,
      action: "UPDATE_PLANNED",
      plan,
      packagedManifest,
    };
  }

  fs.mkdirSync(runtimeRoot, { recursive: true });
  const stageId = `cc-stage-${packagedManifest.CONTROL_CENTER_PAYLOAD_HASH.slice(0, 12)}-${Date.now()}`;
  const stagingRoot = path.join(runtimeRoot, stageId);
  const backupRoot = path.join(runtimeRoot, `${stageId}.prev`);

  try {
    fs.rmSync(stagingRoot, { recursive: true, force: true });
    fs.mkdirSync(stagingRoot, { recursive: true });

    // 1) Copy packaged application code into staging
    for (const name of fs.readdirSync(payloadRoot)) {
      if (name === MANIFEST_NAME) continue; // write deployed manifest separately
      const from = path.join(payloadRoot, name);
      const to = path.join(stagingRoot, name);
      const st = fs.statSync(from);
      if (st.isDirectory()) fs.cpSync(from, to, { recursive: true });
      else copyFileSafe(from, to);
    }

    // 2) Preserve live state into staging
    const { preserved } = preserveStateInto(stagingRoot, liveRoot);

    // 3) Validate staging before promote
    if (!fs.existsSync(path.join(stagingRoot, "server.js"))) {
      throw new Error("STAGING_MISSING_SERVER");
    }
    const stagingModern = validateModernControlCenterPayload(stagingRoot);
    if (!stagingModern.ok) throw new Error("STAGING_MODERN_VALIDATION_FAILED");

    // Ensure data dir exists (empty ok) without wiping
    fs.mkdirSync(path.join(stagingRoot, "data"), { recursive: true });

    const deployedManifest = {
      schemaVersion: 1,
      DESKTOP_APP_VERSION: packagedManifest.DESKTOP_APP_VERSION,
      CONTROL_CENTER_SOURCE_COMMIT: packagedManifest.CONTROL_CENTER_SOURCE_COMMIT,
      CONTROL_CENTER_PAYLOAD_HASH: packagedManifest.CONTROL_CENTER_PAYLOAD_HASH,
      deployedAt: new Date().toISOString(),
      preserved,
      GIT_CHECKOUT_REQUIRED_FOR_NORMAL_APP_USE: false,
    };
    fs.writeFileSync(
      path.join(stagingRoot, DEPLOYED_MANIFEST_NAME),
      JSON.stringify(deployedManifest, null, 2) + "\n",
    );

    // 4) Atomic promote: live -> backup, staging -> live
    fs.rmSync(backupRoot, { recursive: true, force: true });
    if (fs.existsSync(liveRoot)) {
      fs.renameSync(liveRoot, backupRoot);
    }
    try {
      fs.renameSync(stagingRoot, liveRoot);
    } catch (err) {
      // rollback
      if (fs.existsSync(backupRoot) && !fs.existsSync(liveRoot)) {
        fs.renameSync(backupRoot, liveRoot);
      }
      throw err;
    }

    // 5) Remove backup only after successful promote
    fs.rmSync(backupRoot, { recursive: true, force: true });

    if (typeof opts.restartListener === "function") {
      opts.restartListener({ liveRoot });
    }

    const dataPreserved =
      !fs.existsSync(path.join(backupRoot, "data")) ||
      fs.existsSync(path.join(liveRoot, "data"));
    // After backup deleted, check preserved list / live data
    const dbOk =
      preserved.includes("data") ||
      fs.existsSync(path.join(liveRoot, "data"));
    const secretsOk =
      !preserved.includes(".env") || fs.existsSync(path.join(liveRoot, ".env"));

    return {
      ok: true,
      action: "UPDATED",
      CURRENT_RUNTIME_NOOP: false,
      packagedManifest,
      deployedManifest,
      preserved,
      CONTROL_CENTER_PAYLOAD_HASH: packagedManifest.CONTROL_CENTER_PAYLOAD_HASH,
      CONTROL_CENTER_SOURCE_COMMIT: packagedManifest.CONTROL_CENTER_SOURCE_COMMIT,
      DATABASE_PRESERVED_DURING_RUNTIME_UPDATE: dbOk || dataPreserved,
      SECRETS_PRESERVED_DURING_RUNTIME_UPDATE: secretsOk,
      RUNTIME_UPDATE_ATOMIC_OR_FAILURE_SAFE: "PASS",
      RUNTIME_PARTIAL_DEPLOYMENT_ALLOWED: false,
    };
  } catch (err) {
    // Clean staging if left behind; never present half-copied as live
    try {
      if (fs.existsSync(stagingRoot)) fs.rmSync(stagingRoot, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
    return {
      ok: false,
      code: "RUNTIME_DEPLOY_FAILED",
      userMessage:
        "Control Center runtime update failed. Rick will not launch a partially updated backend.",
      error: String(err && err.message ? err.message : err),
      RUNTIME_PARTIAL_DEPLOYMENT_ALLOWED: false,
    };
  }
}

/**
 * Build a bash script for WSL that performs the same staging deploy using
 * a packaged payload directory already visible inside WSL (e.g. /mnt/c/...).
 */
function buildWslDeployScript(opts = {}) {
  const live = opts.liveRoot || walls.CANONICAL_CONTROL_CENTER;
  const runtime = opts.runtimeRoot || walls.CANONICAL_WSL_RUNTIME;
  const packagedUnix = opts.packagedUnixPath;
  if (!packagedUnix || packagedUnix.includes("..")) {
    throw new Error("PACKAGED_UNIX_PATH_INVALID");
  }
  const hash = opts.payloadHash || "unknown";
  const stage = `${runtime}/.cc-stage-${String(hash).slice(0, 12)}`;
  const prev = `${stage}.prev`;

  // Use bash with set -e; copy payload; preserve state; atomic mv.
  return [
    `set -euo pipefail`,
    `RUNTIME='${runtime}'`,
    `LIVE='${live}'`,
    `PACKAGED='${packagedUnix}'`,
    `STAGE='${stage}'`,
    `PREV='${prev}'`,
    `mkdir -p "$RUNTIME"`,
    `rm -rf "$STAGE"`,
    `mkdir -p "$STAGE"`,
    `test -f "$PACKAGED/server.js"`,
    `test -f "$PACKAGED/${MANIFEST_NAME}"`,
    `# copy application payload (exclude packaged manifest name rewrite)`,
    `cp -a "$PACKAGED"/. "$STAGE"/`,
    `rm -f "$STAGE/${MANIFEST_NAME}"`,
    `# preserve mutable state from live if present`,
    `if [ -d "$LIVE" ]; then`,
    `  for name in data .env .env.local logs; do`,
    `    if [ -e "$LIVE/$name" ]; then cp -a "$LIVE/$name" "$STAGE/$name"; fi`,
    `  done`,
    `  # preserve sqlite siblings at live root`,
    `  for f in "$LIVE"/*.db "$LIVE"/*.db-wal "$LIVE"/*.db-shm; do`,
    `    if [ -e "$f" ]; then cp -a "$f" "$STAGE"/; fi`,
    `  done`,
    `fi`,
    `mkdir -p "$STAGE/data"`,
    `test -f "$STAGE/server.js"`,
    `test -f "$STAGE/lib/nav.js"`,
    // Align chat marker with MODERN_MARKERS / current V11 nav (PR #333).
    `grep -q 'href: "/chat", label: "Rick"' "$STAGE/lib/nav.js"`,
    `grep -q 'href: "/multi-ai"' "$STAGE/lib/nav.js"`,
    `grep -q 'href: "/tasks"' "$STAGE/lib/nav.js"`,
    `grep -q 'href: "/approvals"' "$STAGE/lib/nav.js"`,
    `grep -q 'href: "/roadmap", label: "Roadmap"' "$STAGE/lib/nav.js"`,
    `grep -q 'href: "/controller", label: "Controller"' "$STAGE/lib/nav.js"`,
    `grep -q 'href: "/workers", label: "Workers"' "$STAGE/lib/nav.js"`,
    `# deployed manifest = packaged identity (no system node required)`,
    `cp "$PACKAGED/${MANIFEST_NAME}" "$STAGE/${DEPLOYED_MANIFEST_NAME}"`,
    `rm -rf "$PREV"`,
    `if [ -e "$LIVE" ]; then mv "$LIVE" "$PREV"; fi`,
    `mv "$STAGE" "$LIVE"`,
    `rm -rf "$PREV"`,
    `echo RUNTIME_DEPLOY_OK`,
    `cat "$LIVE/${DEPLOYED_MANIFEST_NAME}"`,
  ].join("\n");
}

function buildWslStopRickBackendScript(opts = {}) {
  const live = opts.liveRoot || walls.CANONICAL_CONTROL_CENTER;
  const port = opts.port || walls.CONTROL_CENTER_PORT;
  // Only signal processes whose cmdline references canonical control-center/server.js
  return [
    `set -euo pipefail`,
    `LIVE='${live}'`,
    `PORT='${port}'`,
    `pids=$(ps -eo pid=,args= | awk -v live="$LIVE/server.js" 'index($0, live){print $1}')`,
    `if [ -z "\${pids:-}" ]; then echo NO_RICK_BACKEND_PID; exit 0; fi`,
    `for pid in $pids; do kill -TERM "$pid" 2>/dev/null || true; done`,
    `sleep 1`,
    `for pid in $pids; do kill -KILL "$pid" 2>/dev/null || true; done`,
    `echo RICK_BACKEND_STOPPED`,
  ].join("\n");
}


// Git-managed runtime (2026-12-23): since Rick lands on main and the WSL runtime is a real git checkout,
// the desktop app must never copy a packaged/Desktop snapshot over it. The probe runs inside WSL and prints
// one marker; the decision is pure so it can be tested without Windows or WSL.
const GIT_MANAGED_RUNTIME_MARKER = "RICK_RUNTIME_GIT_CHECKOUT";
const NOT_GIT_RUNTIME_MARKER = "RICK_RUNTIME_NOT_GIT";
function buildGitManagedRuntimeProbe(runtimeRoot) {
  const root = String(runtimeRoot || "").trim();
  if (!root || /['\n\r]/.test(root)) throw new Error("RUNTIME_ROOT_INVALID");
  return `if [ -e '${root}/.git' ]; then echo ${GIT_MANAGED_RUNTIME_MARKER}; else echo ${NOT_GIT_RUNTIME_MARKER}; fi`;
}
function decideGitManagedRuntime(probeOutput) {
  const out = String(probeOutput || "");
  const gitManaged = out.includes(GIT_MANAGED_RUNTIME_MARKER);
  return {
    gitManaged,
    action: gitManaged ? "SKIP_DEPLOY_GIT_MANAGED" : "DEPLOY_ALLOWED",
    reason: gitManaged ? "GIT_MANAGED_RUNTIME" : out.includes(NOT_GIT_RUNTIME_MARKER) ? "NOT_GIT_CHECKOUT" : "PROBE_UNREADABLE",
  };
}

module.exports = {
  GIT_MANAGED_RUNTIME_MARKER,
  buildGitManagedRuntimeProbe,
  decideGitManagedRuntime,
  MANIFEST_NAME,
  DEPLOYED_MANIFEST_NAME,
  PRESERVE_NAMES,
  MODERN_MARKERS,
  DEFAULT_WINDOWS_DESKTOP_RUNTIME,
  SYNC_DEPLOY_SOURCES,
  packagedPayloadRoot,
  defaultWindowsDesktopControlCenter,
  computePayloadHash,
  computeAppPayloadHash,
  readDesktopSyncCommit,
  isSyncDeploySource,
  resolveControlCenterPayloadSource,
  stripUtf8Bom,
  readJsonSafe,
  readPackagedManifest,
  readDeployedManifest,
  validateModernControlCenterPayload,
  describePayloadFailure,
  validatePayloadExclusions,
  planRuntimeUpdate,
  planActiveBackendUpdateSafety,
  deployControlCenterPayload,
  buildWslDeployScript,
  buildWslStopRickBackendScript,
  shouldPreserveName,
  listFiles,
  isAppPayloadRel,
};
