/**
 * Control Center — read-only RUNTIME SYNC / anti-stale STATUS panel.
 * Authorization: APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A3_ANTI_STALE_STATUS_CI
 *
 * Reads RICK_RUNTIME_SYNC_MANIFEST.json only. No mutation. No Discord update.
 */
import fs from "node:fs";
import path from "node:path";
import { escapeHtml } from "./html.js";
import { rickRoot } from "./env.js";
import { BUSINESS_OPERATIONS_GATE_STATE } from "./bog-gate-state.js";
import { resolveTenantIsolationCertification } from "./tenant-isolation-cert.js";

export const RUNTIME_SYNC_MANIFEST_FILENAME = "RICK_RUNTIME_SYNC_MANIFEST.json";

export const RUNTIME_SYNC_MUTATION_CONTROLS_FORBIDDEN = [
  "Force Resync",
  "Open Business Operations Gate",
  "Authorize Decision D",
  "Start Multi-Agent",
  "Live Discord Update",
  "Rotate Secrets",
  "git pull in Windows runtime",
];

function tryReadJson(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    // Windows PowerShell writers may emit UTF-8 BOM (EF BB BF).
    // Node JSON.parse rejects a leading U+FEFF - strip exactly one leading BOM.
    const raw = fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function isComponent(v) {
  return (
    v &&
    typeof v === "object" &&
    typeof v.commit === "string" &&
    (v.current === "YES" || v.current === "NO" || v.current === "UNKNOWN")
  );
}

function isValidV2(m) {
  if (!m || typeof m !== "object") return false;
  if (m.schemaVersion !== 2) return false;
  if (m.stage !== "CANONICAL_REPO_RUNTIME_INTEGRATION") return false;
  if (typeof m.canonicalCommit !== "string" || !m.canonicalCommit) return false;
  if (typeof m.syncedAt !== "string") return false;
  if (typeof m.syncToolVersion !== "string") return false;
  if (!isComponent(m.windowsRuntimeStatus)) return false;
  if (!isComponent(m.hermesStatus)) return false;
  if (!isComponent(m.controlCenterStatus)) return false;
  if (!isComponent(m.discordStatus)) return false;
  if (m.gitPullAllowedInWindowsRuntime !== false) return false;
  return true;
}

function normalizeSha(raw) {
  if (!raw) return null;
  const cleaned = String(raw)
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "");
  if (!/^[0-9a-f]{7,40}$/.test(cleaned)) return null;
  return cleaned;
}

function shasEqual(a, b) {
  const aa = a.toLowerCase();
  const bb = b.toLowerCase();
  const n = Math.min(aa.length, bb.length);
  if (n < 7) return false;
  return aa.slice(0, n) === bb.slice(0, n) || aa === bb;
}

/**
 * Derive RUNTIME_STATUS (mirrors src/lib/.../anti-stale-status.ts).
 * Kept in CC without importing TS build for Node Common/ESM simplicity.
 */
export function deriveRuntimeFreshnessCc(opts = {}) {
  const manifest = opts.manifest;
  if (manifest === null || manifest === undefined) {
    return {
      status: "MISSING_MANIFEST",
      reason: "RICK_RUNTIME_SYNC_MANIFEST.json not found",
    };
  }
  if (!isValidV2(manifest)) {
    return {
      status: "INVALID_MANIFEST",
      reason:
        manifest?.schemaVersion === 1
          ? "schema v1 present; require schema v2"
          : "manifest failed schema v2 validation",
      schemaVersion: manifest?.schemaVersion,
    };
  }
  const observed = normalizeSha(opts.observedCanonicalCommit);
  const components = {
    windowsRuntime: manifest.windowsRuntimeStatus.current,
    hermes: manifest.hermesStatus.current,
    controlCenter: manifest.controlCenterStatus.current,
    discord: manifest.discordStatus.current,
  };
  const base = {
    canonicalCommit: manifest.canonicalCommit,
    syncedAt: manifest.syncedAt,
    syncToolVersion: manifest.syncToolVersion,
    schemaVersion: manifest.schemaVersion,
    componentCurrents: components,
  };
  if (
    components.windowsRuntime === "NO" ||
    components.hermes === "NO" ||
    components.controlCenter === "NO"
  ) {
    return {
      status: "STALE_RUNTIME",
      reason: "one or more runtime components marked current=NO",
      ...base,
      observedCanonicalCommit: observed || undefined,
    };
  }
  if (observed) {
    if (!shasEqual(manifest.canonicalCommit, observed)) {
      return {
        status: "STALE_RUNTIME",
        reason: "manifest canonicalCommit differs from observed origin/main",
        ...base,
        observedCanonicalCommit: observed,
      };
    }
    return {
      status: "CURRENT",
      reason: "manifest canonicalCommit matches observed origin/main",
      ...base,
      observedCanonicalCommit: observed,
    };
  }
  return {
    status: "UNKNOWN",
    reason:
      "manifest present but observed origin/main unavailable to Control Center",
    ...base,
  };
}

/** Default WSL canonical runtime (desktop backend RICK_ROOT). */
export const DEFAULT_WSL_CANONICAL_RUNTIME =
  "/home/omni/rick-canonical-runtime";

/** Known Windows Hermes home as seen from WSL (/mnt/c). */
export const DEFAULT_WINDOWS_HERMES_WSL_MOUNT =
  "/mnt/c/Users/falle/AppData/Local/hermes";

/** Known Windows desktop runtime as seen from WSL (/mnt/c). */
export const DEFAULT_WINDOWS_RUNTIME_WSL_MOUNT =
  "/mnt/c/Users/falle/OneDrive/Desktop/rick-hermes-brain";

/**
 * Map a Windows path (C:\...) to a WSL /mnt/<drive>/... path when possible.
 * Returns null when the path cannot be mapped safely.
 */
export function windowsPathToWslMount(winPath) {
  if (!winPath || typeof winPath !== "string") return null;
  const cleaned = winPath.trim().replace(/\\/g, "/");
  const m = cleaned.match(/^([A-Za-z]):\/(.*)$/);
  if (!m) return null;
  const rest = m[2].replace(/\/+/g, "/").replace(/\/$/, "");
  if (rest.includes("..")) return null;
  return `/mnt/${m[1].toLowerCase()}/${rest}`;
}

/** Candidate roots that may hold the runtime sync manifest (read-only). */
export function runtimeSyncManifestCandidates(opts = {}) {
  const root = opts.rickRoot || rickRoot();
  const out = [];
  const seen = new Set();
  const push = (dir) => {
    if (!dir || typeof dir !== "string") return;
    const resolved = path.resolve(dir);
    if (seen.has(resolved)) return;
    seen.add(resolved);
    out.push(resolved);
  };

  if (process.env.RICK_WINDOWS_RUNTIME) {
    push(process.env.RICK_WINDOWS_RUNTIME);
    const mounted = windowsPathToWslMount(process.env.RICK_WINDOWS_RUNTIME);
    if (mounted) push(mounted);
  }
  if (process.env.LOCALAPPDATA) {
    push(path.join(process.env.LOCALAPPDATA, "hermes"));
  }
  if (process.env.RICK_WSL_CANONICAL_RUNTIME) {
    push(process.env.RICK_WSL_CANONICAL_RUNTIME);
  }
  // Durable sync mirror + desktop RICK_ROOT (preferred over /mnt/c fallbacks).
  const wslRuntime =
    process.env.RICK_WSL_CANONICAL_RUNTIME || DEFAULT_WSL_CANONICAL_RUNTIME;
  if (
    opts.includeDefaultWslRuntime === true ||
    path.resolve(root) === path.resolve(wslRuntime)
  ) {
    push(wslRuntime);
  }
  push(path.join(root, ".hermes"));
  push(root);
  // Fallback: same schema-v2 Windows/Hermes manifests via /mnt/c when WSL
  // runtime has not been mirrored yet (ordinary WSL has no LOCALAPPDATA).
  // Only enqueue when the file exists so test fixtures are not stolen.
  // RICK_RUNTIME_SYNC_NO_WSL_MOUNTS=1: do not look at the Windows folders under /mnt (a test, or a machine with no Windows side, must not read the real ones).
  if (process.platform !== "win32" && opts.includeWindowsWslMounts !== false && process.env.RICK_RUNTIME_SYNC_NO_WSL_MOUNTS !== "1") {
    for (const mount of [
      DEFAULT_WINDOWS_HERMES_WSL_MOUNT,
      DEFAULT_WINDOWS_RUNTIME_WSL_MOUNT,
    ]) {
      if (
        fs.existsSync(path.join(mount, RUNTIME_SYNC_MANIFEST_FILENAME))
      ) {
        push(mount);
      }
    }
  }
  return out;
}

export function loadRuntimeSyncManifest(opts = {}) {
  const candidates = runtimeSyncManifestCandidates(opts);
  let firstParseable = null;
  for (const dir of candidates) {
    const p = path.join(dir, RUNTIME_SYNC_MANIFEST_FILENAME);
    const raw = tryReadJson(p);
    if (!raw) continue;
    if (isValidV2(raw)) {
      return { path: p, manifest: raw };
    }
    // Remember first parseable-but-invalid so callers can report INVALID_MANIFEST
    // instead of MISSING when every candidate fails v2 validation.
    if (!firstParseable) firstParseable = { path: p, manifest: raw };
  }
  return firstParseable || { path: null, manifest: null };
}

/**
 * Read-only observe of local refs/remotes/origin/main (no fetch).
 * Prefer packed-refs / loose ref files under known Rick repo roots.
 * Returns a 40-hex SHA or null.
 */
export function tryObserveOriginMainSha(opts = {}) {
  if (opts.observedCanonicalCommit) {
    return normalizeSha(opts.observedCanonicalCommit);
  }
  const roots = [];
  const push = (d) => {
    if (!d || typeof d !== "string") return;
    const r = path.resolve(d);
    if (!roots.includes(r)) roots.push(r);
  };
  push(opts.rickRoot || rickRoot());
  push(process.env.RICK_ROOT);
  push("/home/omni/rick-hermes-brain2");
  push(path.resolve(rickRoot()));

  for (const root of roots) {
    const loose = path.join(root, ".git", "refs", "remotes", "origin", "main");
    try {
      if (fs.existsSync(loose)) {
        const sha = normalizeSha(
          fs.readFileSync(loose, "utf8").replace(/^\uFEFF/, "").trim().split(/\s+/)[0],
        );
        if (sha && sha.length === 40) return sha;
      }
    } catch {
      /* try packed-refs */
    }
    const packed = path.join(root, ".git", "packed-refs");
    try {
      if (!fs.existsSync(packed)) continue;
      const text = fs.readFileSync(packed, "utf8").replace(/^\uFEFF/, "");
      for (const line of text.split(/\r?\n/)) {
        if (!line || line.startsWith("#") || line.startsWith("^")) continue;
        const m = line.match(/^([0-9a-f]{40})\s+refs\/remotes\/origin\/main\s*$/i);
        if (m) return m[1].toLowerCase();
      }
    } catch {
      /* next root */
    }
  }
  return null;
}

export function buildRuntimeSyncStatusView(opts = {}) {
  const loaded = loadRuntimeSyncManifest(opts);
  const cert = resolveTenantIsolationCertification(opts.rickRoot, {
    manifestCert: loaded.manifest?.tenantIsolationCertification,
  });
  const observed =
    opts.observedCanonicalCommit != null
      ? opts.observedCanonicalCommit
      : opts.skipObserveOriginMain === true
        ? null
        : tryObserveOriginMainSha(opts);
  const freshness = deriveRuntimeFreshnessCc({
    manifest: loaded.manifest,
    observedCanonicalCommit: observed,
  });
  const m = isValidV2(loaded.manifest) ? loaded.manifest : null;

  return {
    title: "RUNTIME SYNC STATUS",
    readOnly: true,
    mutationControlsPresent: false,
    forbiddenControls: [...RUNTIME_SYNC_MUTATION_CONTROLS_FORBIDDEN],
    postActionEndpoints: [],
    authorization:
      "APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A3_ANTI_STALE_STATUS_CI",
    RUNTIME_STATUS: freshness.status,
    reason: freshness.reason,
    manifestPath: loaded.path,
    schemaVersion: m?.schemaVersion ?? freshness.schemaVersion ?? null,
    syncedAt: m?.syncedAt ?? null,
    syncToolVersion: m?.syncToolVersion ?? null,
    canonicalRepo: m?.canonicalRepo ?? null,
    canonicalCommit: m?.canonicalCommit ?? null,
    observedCanonicalCommit: freshness.observedCanonicalCommit ?? observed,
    componentCurrents: freshness.componentCurrents || null,
    discordStatusDetail: m?.discordStatus
      ? {
          current: m.discordStatus.current || null,
          commit: m.discordStatus.commit || null,
          path: m.discordStatus.path || null,
          reason: m.discordStatus.reason || null,
          activationState: m.discordStatus.activationState || null,
        }
      : null,
    walls: m?.walls || {
      BUSINESS_OPERATIONS_GATE: BUSINESS_OPERATIONS_GATE_STATE,
      LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
      MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "NO",
      AUTHORITY_EXPANSION: "NO",
      LIVE_SECRET_ROTATION: "NO",
    },
    TENANT_ISOLATION_VERIFIED: cert.TENANT_ISOLATION_VERIFIED,
    ACCEPT_TENANT_ISOLATION_VERIFIED: cert.ACCEPT_TENANT_ISOLATION_VERIFIED,
    FINAL_TENANT_ISOLATION_ACCEPTANCE: cert.FINAL_TENANT_ISOLATION_ACCEPTANCE,
    TENANT_ISOLATION_CERT_SOURCE: cert.TENANT_ISOLATION_CERT_SOURCE || cert.source,
    DISCORD_AUTO_UPDATE: "NO",
    SLICE_A3_STARTED: "YES",
  };
}

export function renderRuntimeSyncStatusSection(vm) {
  const esc = escapeHtml;
  const status = vm.RUNTIME_STATUS || "UNKNOWN";
  const comps = vm.componentCurrents || {};
  const walls = vm.walls || {};
  const forbidden = (vm.forbiddenControls || [])
    .map((c) => `<li>${esc(c)} — denied</li>`)
    .join("");

  return `<section class="runtime-sync-status" data-readonly="true">
  <h1>${esc(vm.title || "RUNTIME SYNC STATUS")}</h1>
  <p class="lede">Read-only anti-stale STATUS (Slice A3). Compares installed runtime sync manifest to observed origin/main when available. No force-resync, Discord update, or authority expansion from this page.</p>
  <dl>
    <dt>RUNTIME_STATUS</dt><dd><strong>${esc(status)}</strong></dd>
    <dt>Reason</dt><dd>${esc(vm.reason || "n/a")}</dd>
    <dt>Manifest path</dt><dd><code>${esc(vm.manifestPath || "missing")}</code></dd>
    <dt>schemaVersion</dt><dd>${esc(String(vm.schemaVersion ?? "n/a"))}</dd>
    <dt>syncToolVersion</dt><dd>${esc(vm.syncToolVersion || "n/a")}</dd>
    <dt>syncedAt</dt><dd>${esc(vm.syncedAt || "n/a")}</dd>
    <dt>canonicalRepo</dt><dd><code>${esc(vm.canonicalRepo || "n/a")}</code></dd>
    <dt>canonicalCommit</dt><dd><code>${esc(vm.canonicalCommit || "n/a")}</code></dd>
    <dt>observedCanonicalCommit</dt><dd><code>${esc(vm.observedCanonicalCommit || "unavailable")}</code></dd>
  </dl>
  <h2>Component currents</h2>
  <table class="data"><thead><tr><th>Component</th><th>current</th></tr></thead><tbody>
    <tr><td>windowsRuntime</td><td>${esc(comps.windowsRuntime || "n/a")}</td></tr>
    <tr><td>hermes</td><td>${esc(comps.hermes || "n/a")}</td></tr>
    <tr><td>controlCenter</td><td>${esc(comps.controlCenter || "n/a")}</td></tr>
    <tr><td>discord</td><td>${esc(comps.discord || "n/a")}</td></tr>
  </tbody></table>
  <h2>Discord identity (display only)</h2>
  <ul>
    <li>discord.current = ${esc((vm.discordStatusDetail && vm.discordStatusDetail.current) || comps.discord || "n/a")}</li>
    <li>discord.commit = ${esc((vm.discordStatusDetail && vm.discordStatusDetail.commit) || "n/a")}</li>
    <li>discord.reason = ${esc((vm.discordStatusDetail && vm.discordStatusDetail.reason) || "n/a")}</li>
    <li>discord.activationState = ${esc((vm.discordStatusDetail && vm.discordStatusDetail.activationState) || "n/a")}</li>
    <li>discord.path = ${esc((vm.discordStatusDetail && vm.discordStatusDetail.path) || "n/a")}</li>
    <li>SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES = NO</li>
    <li>DISCORD_AUTO_UPDATE = ${esc(vm.DISCORD_AUTO_UPDATE || "NO")}</li>
  </ul>
  <h2>Walls (display)</h2>
  <ul>
    <li>BUSINESS_OPERATIONS_GATE = ${esc(walls.BUSINESS_OPERATIONS_GATE || "CLOSED")}</li>
    <li>LIVE_AUTHORITY_DECISION_D = ${esc(walls.LIVE_AUTHORITY_DECISION_D || "NOT_AUTHORIZED")}</li>
    <li>MULTI_AGENT_SYSTEM_COMPLETION_STARTED = ${esc(walls.MULTI_AGENT_SYSTEM_COMPLETION_STARTED || "NO")}</li>
    <li>DISCORD_AUTO_UPDATE = ${esc(vm.DISCORD_AUTO_UPDATE || "NO")}</li>
    <li>TENANT_ISOLATION_VERIFIED = ${esc(vm.TENANT_ISOLATION_VERIFIED || "NO")}</li>
    <li>ACCEPT_TENANT_ISOLATION_VERIFIED = ${esc(vm.ACCEPT_TENANT_ISOLATION_VERIFIED || "n/a")}</li>
    <li>FINAL_TENANT_ISOLATION_ACCEPTANCE = ${esc(vm.FINAL_TENANT_ISOLATION_ACCEPTANCE || "n/a")}</li>
    <li>TENANT_ISOLATION_CERT_SOURCE = ${esc(vm.TENANT_ISOLATION_CERT_SOURCE || "n/a")}</li>
  </ul>
  <h2>Forbidden mutation controls</h2>
  <ul>${forbidden}</ul>
  <p class="note">mutationControlsPresent=${esc(String(vm.mutationControlsPresent))} · readOnly=${esc(String(vm.readOnly))} · authorization=${esc(vm.authorization || "")}</p>
</section>`;
}
