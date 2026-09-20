/**
 * Slice A3 — anti-stale STATUS derivation (read-only).
 * Authorization: APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A3_ANTI_STALE_STATUS_CI
 *
 * Derives RUNTIME_STATUS from schema v2 manifest + optional live origin/main SHA.
 * Does not mutate sync, Discord, BOG, Decision D, or Multi-Agent.
 */
import {
  isValidRuntimeSyncManifestV2,
  type RuntimeSyncManifestV2,
} from "./runtime-sync-manifest";

export const SLICE_A3_AUTH =
  "APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A3_ANTI_STALE_STATUS_CI";

export type RuntimeFreshnessStatus =
  | "CURRENT"
  | "STALE_RUNTIME"
  | "MISSING_MANIFEST"
  | "INVALID_MANIFEST"
  | "UNKNOWN";

export type DeriveRuntimeFreshnessInput = {
  /** Parsed JSON (or null if file missing). */
  manifest: unknown | null | undefined;
  /** Live observed origin/main SHA (40 hex) when available. */
  observedCanonicalCommit?: string | null;
  /** Optional clock for age checks. */
  nowMs?: number;
  /** Optional max age for syncedAt (ms). Omit = no age gate. */
  maxAgeMs?: number;
};

export type DeriveRuntimeFreshnessResult = {
  status: RuntimeFreshnessStatus;
  reason: string;
  canonicalCommit?: string;
  observedCanonicalCommit?: string;
  syncedAt?: string;
  syncToolVersion?: string;
  schemaVersion?: number;
  componentCurrents?: {
    windowsRuntime: string;
    hermes: string;
    controlCenter: string;
    discord: string;
  };
};

function normalizeSha(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = String(raw)
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "");
  if (!/^[0-9a-f]{7,40}$/.test(cleaned)) return null;
  return cleaned;
}

function shasEqual(a: string, b: string): boolean {
  const aa = a.toLowerCase();
  const bb = b.toLowerCase();
  const n = Math.min(aa.length, bb.length);
  if (n < 7) return false;
  return aa.slice(0, n) === bb.slice(0, n) || aa === bb;
}

function anyComponentNotCurrent(m: RuntimeSyncManifestV2): boolean {
  return (
    m.windowsRuntimeStatus.current === "NO" ||
    m.hermesStatus.current === "NO" ||
    m.controlCenterStatus.current === "NO"
  );
}

/**
 * Derive RUNTIME_STATUS for rick-status / Control Center panel / CI.
 */
export function deriveRuntimeFreshness(
  input: DeriveRuntimeFreshnessInput,
): DeriveRuntimeFreshnessResult {
  if (input.manifest === null || input.manifest === undefined) {
    return {
      status: "MISSING_MANIFEST",
      reason: "RICK_RUNTIME_SYNC_MANIFEST.json not found",
    };
  }

  if (!isValidRuntimeSyncManifestV2(input.manifest)) {
    const schema =
      input.manifest &&
      typeof input.manifest === "object" &&
      "schemaVersion" in (input.manifest as object)
        ? Number((input.manifest as { schemaVersion?: unknown }).schemaVersion)
        : undefined;
    return {
      status: "INVALID_MANIFEST",
      reason:
        schema === 1
          ? "schema v1 present; require schema v2 for anti-stale STATUS"
          : "manifest failed schema v2 validation",
      schemaVersion: Number.isFinite(schema) ? schema : undefined,
    };
  }

  const m = input.manifest;
  const observed = normalizeSha(input.observedCanonicalCommit ?? null);
  const components = {
    windowsRuntime: m.windowsRuntimeStatus.current,
    hermes: m.hermesStatus.current,
    controlCenter: m.controlCenterStatus.current,
    discord: m.discordStatus.current,
  };

  const base = {
    canonicalCommit: m.canonicalCommit,
    syncedAt: m.syncedAt,
    syncToolVersion: m.syncToolVersion,
    schemaVersion: m.schemaVersion,
    componentCurrents: components,
  };

  if (input.maxAgeMs != null && input.maxAgeMs > 0) {
    const synced = Date.parse(m.syncedAt);
    const now = input.nowMs ?? Date.now();
    if (Number.isFinite(synced) && now - synced > input.maxAgeMs) {
      return {
        status: "STALE_RUNTIME",
        reason: `syncedAt older than maxAgeMs=${input.maxAgeMs}`,
        ...base,
        observedCanonicalCommit: observed ?? undefined,
      };
    }
  }

  if (anyComponentNotCurrent(m)) {
    return {
      status: "STALE_RUNTIME",
      reason: "one or more runtime components marked current=NO",
      ...base,
      observedCanonicalCommit: observed ?? undefined,
    };
  }

  if (observed) {
    if (!shasEqual(m.canonicalCommit, observed)) {
      return {
        status: "STALE_RUNTIME",
        reason: "manifest canonicalCommit behind/differ from observed origin/main",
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

  // No live observation — cannot prove CURRENT against origin/main.
  if (
    m.windowsRuntimeStatus.current === "YES" &&
    m.hermesStatus.current === "YES"
  ) {
    return {
      status: "UNKNOWN",
      reason:
        "manifest present and components YES but observed origin/main unavailable",
      ...base,
    };
  }

  return {
    status: "UNKNOWN",
    reason: "insufficient observation to classify CURRENT vs STALE_RUNTIME",
    ...base,
  };
}

/** Format one-line status for PowerShell / CI logs. */
export function formatRuntimeStatusLine(
  result: DeriveRuntimeFreshnessResult,
): string {
  return `RUNTIME_STATUS = ${result.status}`;
}

export function antiStaleStatusMarkers(src: string): {
  ok: boolean;
  missing: string[];
} {
  const required = [
    "RUNTIME_STATUS",
    "STALE_RUNTIME",
    "RICK_RUNTIME_SYNC_MANIFEST",
    "canonicalCommit",
    "APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A3_ANTI_STALE_STATUS_CI",
    "RICK_STATUS_CANONICAL_IDENTITY_SOURCE = RUNTIME_SYNC_MANIFEST",
    "STALE_WSL_WORKTREE_HEAD_CAN_OVERRIDE_MANIFEST = NO",
    "ACTIVE_PHASE_MANIFEST_FALLBACK = YES",
    "RICK_STATUS_ASCII_SAFE = YES",
    "LIVE_DISCORD_UPDATE_STARTED = NO",
    "NOT canonical identity",
  ];
  const missing = required.filter((m) => !src.includes(m));
  return { ok: missing.length === 0, missing };
}
