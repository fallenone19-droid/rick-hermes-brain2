/**
 * Canonical repo → Windows/Hermes runtime sync manifest.
 * Slice A: schema v1. Slice A2 anti-stale: schema v2 (+exact canonicalCommit).
 */
import fs from "node:fs";
import path from "node:path";

export const RUNTIME_SYNC_MANIFEST_SCHEMA = 1 as const;
export const RUNTIME_SYNC_MANIFEST_SCHEMA_V2 = 2 as const;
export const RUNTIME_SYNC_MANIFEST_FILENAME = "RICK_RUNTIME_SYNC_MANIFEST.json";

export type RuntimeComponentStatus = {
  commit: string;
  current: "YES" | "NO" | "UNKNOWN";
  path?: string;
  /** Optional reason (e.g. INSTALLED_PENDING_GATEWAY_VERIFICATION for Discord). */
  reason?: string;
  /** Optional Discord activationState mirror. */
  activationState?: string;
};

export type RuntimeSyncManifest = {
  schemaVersion: typeof RUNTIME_SYNC_MANIFEST_SCHEMA;
  stage: "CANONICAL_REPO_RUNTIME_INTEGRATION";
  syncedAt: string;
  repoRoot: string;
  brainHead: string;
  hermesHome: string;
  windowsRuntime: string;
  controlCenterSynced: boolean;
  activePhaseLine: string;
  soulInstalled: boolean;
};

export type RuntimeSyncManifestV2 = {
  schemaVersion: typeof RUNTIME_SYNC_MANIFEST_SCHEMA_V2;
  stage: "CANONICAL_REPO_RUNTIME_INTEGRATION";
  syncedAt: string;
  syncToolVersion: string;
  canonicalRepo: string;
  canonicalCommit: string;
  /** @deprecated alias of canonicalCommit for v1 readers */
  brainHead: string;
  repoRoot: string;
  hermesHome: string;
  windowsRuntime: string;
  controlCenterSynced: boolean;
  activePhaseLine: string;
  soulInstalled: boolean;
  payloadHashes: Record<string, string>;
  windowsRuntimeStatus: RuntimeComponentStatus;
  hermesStatus: RuntimeComponentStatus;
  controlCenterStatus: RuntimeComponentStatus;
  discordStatus: RuntimeComponentStatus;
  tenantIsolationCertificationRef: string;
  /** Optional Stage 605 display snapshot installed by Windows sync (fail-closed if absent/invalid). */
  tenantIsolationCertification?: {
    schemaVersion: 1;
    tenantIsolationVerified: "YES";
    acceptStatus: "APPROVED";
    finalAcceptance: "ISSUED";
    walls: RuntimeSyncManifestV2["walls"];
    sourcePath?: string;
    kind?: string;
  };
  walls: {
    BUSINESS_OPERATIONS_GATE: string;
    LIVE_AUTHORITY_DECISION_D: string;
    MULTI_AGENT_SYSTEM_COMPLETION_STARTED: string;
    AUTHORITY_EXPANSION: string;
    LIVE_SECRET_ROTATION: string;
  };
  gitPullAllowedInWindowsRuntime: false;
};

export function isValidRuntimeSyncManifest(
  raw: unknown,
): raw is RuntimeSyncManifest {
  if (!raw || typeof raw !== "object") return false;
  const m = raw as Record<string, unknown>;
  return (
    m.schemaVersion === RUNTIME_SYNC_MANIFEST_SCHEMA &&
    m.stage === "CANONICAL_REPO_RUNTIME_INTEGRATION" &&
    typeof m.syncedAt === "string" &&
    typeof m.repoRoot === "string" &&
    typeof m.brainHead === "string" &&
    typeof m.hermesHome === "string" &&
    typeof m.windowsRuntime === "string" &&
    typeof m.controlCenterSynced === "boolean" &&
    typeof m.activePhaseLine === "string" &&
    typeof m.soulInstalled === "boolean" &&
    m.brainHead.length > 0 &&
    m.brainHead !== "unknown"
  );
}

function isComponentStatus(v: unknown): v is RuntimeComponentStatus {
  if (!v || typeof v !== "object") return false;
  const c = v as Record<string, unknown>;
  if (typeof c.commit !== "string") return false;
  if (!(c.current === "YES" || c.current === "NO" || c.current === "UNKNOWN")) {
    return false;
  }
  if (c.reason !== undefined && typeof c.reason !== "string") return false;
  if (
    c.activationState !== undefined &&
    typeof c.activationState !== "string"
  ) {
    return false;
  }
  return true;
}

export function isValidRuntimeSyncManifestV2(
  raw: unknown,
): raw is RuntimeSyncManifestV2 {
  if (!raw || typeof raw !== "object") return false;
  const m = raw as Record<string, unknown>;
  if (m.schemaVersion !== RUNTIME_SYNC_MANIFEST_SCHEMA_V2) return false;
  if (m.stage !== "CANONICAL_REPO_RUNTIME_INTEGRATION") return false;
  if (typeof m.syncedAt !== "string") return false;
  if (typeof m.syncToolVersion !== "string") return false;
  if (typeof m.canonicalRepo !== "string") return false;
  if (typeof m.canonicalCommit !== "string") return false;
  if (!m.canonicalCommit || m.canonicalCommit === "unknown") return false;
  if (typeof m.brainHead !== "string") return false;
  if (typeof m.repoRoot !== "string") return false;
  if (typeof m.hermesHome !== "string") return false;
  if (typeof m.windowsRuntime !== "string") return false;
  if (typeof m.controlCenterSynced !== "boolean") return false;
  if (typeof m.activePhaseLine !== "string") return false;
  if (typeof m.soulInstalled !== "boolean") return false;
  if (!m.payloadHashes || typeof m.payloadHashes !== "object") return false;
  if (!isComponentStatus(m.windowsRuntimeStatus)) return false;
  if (!isComponentStatus(m.hermesStatus)) return false;
  if (!isComponentStatus(m.controlCenterStatus)) return false;
  if (!isComponentStatus(m.discordStatus)) return false;
  if (typeof m.tenantIsolationCertificationRef !== "string") return false;
  if (!m.walls || typeof m.walls !== "object") return false;
  if (m.gitPullAllowedInWindowsRuntime !== false) return false;
  return true;
}

export function runtimeSyncManifestPath(
  destRoot: string,
  filename = RUNTIME_SYNC_MANIFEST_FILENAME,
): string {
  return path.join(destRoot, filename);
}

export function writeRuntimeSyncManifest(
  destRoot: string,
  partial: Omit<RuntimeSyncManifest, "schemaVersion" | "stage"> & {
    schemaVersion?: number;
    stage?: string;
  },
): RuntimeSyncManifest {
  const manifest: RuntimeSyncManifest = {
    schemaVersion: RUNTIME_SYNC_MANIFEST_SCHEMA,
    stage: "CANONICAL_REPO_RUNTIME_INTEGRATION",
    syncedAt: partial.syncedAt,
    repoRoot: partial.repoRoot,
    brainHead: partial.brainHead,
    hermesHome: partial.hermesHome,
    windowsRuntime: partial.windowsRuntime,
    controlCenterSynced: partial.controlCenterSynced,
    activePhaseLine: partial.activePhaseLine,
    soulInstalled: partial.soulInstalled,
  };
  if (!isValidRuntimeSyncManifest(manifest)) {
    throw new Error("REFUSE: invalid runtime sync manifest");
  }
  fs.mkdirSync(destRoot, { recursive: true });
  const p = runtimeSyncManifestPath(destRoot);
  fs.writeFileSync(p, JSON.stringify(manifest, null, 2) + "\n", "utf8");
  return manifest;
}

export function writeRuntimeSyncManifestV2(
  destRoot: string,
  partial: Omit<RuntimeSyncManifestV2, "schemaVersion" | "stage" | "brainHead"> & {
    brainHead?: string;
  },
): RuntimeSyncManifestV2 {
  const commit = partial.canonicalCommit;
  const manifest: RuntimeSyncManifestV2 = {
    schemaVersion: RUNTIME_SYNC_MANIFEST_SCHEMA_V2,
    stage: "CANONICAL_REPO_RUNTIME_INTEGRATION",
    syncedAt: partial.syncedAt,
    syncToolVersion: partial.syncToolVersion,
    canonicalRepo: partial.canonicalRepo,
    canonicalCommit: commit,
    brainHead: partial.brainHead || commit,
    repoRoot: partial.repoRoot,
    hermesHome: partial.hermesHome,
    windowsRuntime: partial.windowsRuntime,
    controlCenterSynced: partial.controlCenterSynced,
    activePhaseLine: partial.activePhaseLine,
    soulInstalled: partial.soulInstalled,
    payloadHashes: partial.payloadHashes,
    windowsRuntimeStatus: partial.windowsRuntimeStatus,
    hermesStatus: partial.hermesStatus,
    controlCenterStatus: partial.controlCenterStatus,
    discordStatus: partial.discordStatus,
    tenantIsolationCertificationRef: partial.tenantIsolationCertificationRef,
    walls: partial.walls,
    gitPullAllowedInWindowsRuntime: false,
  };
  if (!isValidRuntimeSyncManifestV2(manifest)) {
    throw new Error("REFUSE: invalid runtime sync manifest v2");
  }
  fs.mkdirSync(destRoot, { recursive: true });
  const p = runtimeSyncManifestPath(destRoot);
  fs.writeFileSync(p, JSON.stringify(manifest, null, 2) + "\n", "utf8");
  return manifest;
}

export function readRuntimeSyncManifest(
  destRoot: string,
): RuntimeSyncManifest | null {
  const p = runtimeSyncManifestPath(destRoot);
  if (!fs.existsSync(p)) return null;
  try {
    const raw = JSON.parse(
      fs.readFileSync(p, "utf8").replace(/^\uFEFF/, ""),
    );
    return isValidRuntimeSyncManifest(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function readRuntimeSyncManifestV2(
  destRoot: string,
): RuntimeSyncManifestV2 | null {
  const p = runtimeSyncManifestPath(destRoot);
  if (!fs.existsSync(p)) return null;
  try {
    const raw = JSON.parse(
      fs.readFileSync(p, "utf8").replace(/^\uFEFF/, ""),
    );
    return isValidRuntimeSyncManifestV2(raw) ? raw : null;
  } catch {
    return null;
  }
}

/** Parse ACTIVE-PHASE.md **Current:** line (parity with rick-status.ps1). */
export function parseActivePhaseCurrentLine(md: string): string | null {
  const lines = md.split(/\r?\n/);
  for (const line of lines) {
    if (/^\*\*Current:/.test(line)) return line.trim();
  }
  return null;
}

export function activePhaseParseRegexSource(): string {
  return "^\\*\\*Current:";
}
