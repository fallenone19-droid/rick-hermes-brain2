/**
 * Canonical repo → Windows/Hermes runtime sync manifest (Slice A).
 * Written by sync-hermes.ps1; validated by Node smokes.
 */
import fs from "node:fs";
import path from "node:path";

export const RUNTIME_SYNC_MANIFEST_SCHEMA = 1 as const;
export const RUNTIME_SYNC_MANIFEST_FILENAME = "RICK_RUNTIME_SYNC_MANIFEST.json";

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

export function readRuntimeSyncManifest(
  destRoot: string,
): RuntimeSyncManifest | null {
  const p = runtimeSyncManifestPath(destRoot);
  if (!fs.existsSync(p)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(p, "utf8"));
    return isValidRuntimeSyncManifest(raw) ? raw : null;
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
  // Must match scripts/rick-status.ps1 Select-String pattern.
  return "^\\*\\*Current:";
}
