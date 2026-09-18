/**
 * TI-D6A migration / version / partial-state marker infrastructure.
 * May record ONLY D6A-truthful states. Never implies D6B–E completion.
 * Unknown version / state → FAIL CLOSED.
 */
import fs from "node:fs";
import path from "node:path";
import {
  D6A_MIGRATION_VERSION,
  D6A_SCHEMA_VERSION,
  D6A_MARKER_FILENAME,
  D6A_MARKER_STATES,
  FORBIDDEN_D6A_MARKER_IMPLICATIONS,
  RECONCILE_BEHAVIOR,
  isAllowedD6AMarkerState,
  isForbiddenD6AMarkerImplication,
  type D6AMarkerState,
} from "./backup-design";
import { isLiveDurablePath } from "./version-model";

export type D6AMarker = {
  schema: typeof D6A_SCHEMA_VERSION;
  component: "ti-d6a-backup-markers";
  migrationVersion: typeof D6A_MIGRATION_VERSION;
  state: D6AMarkerState;
  writtenAt: string;
  fixtureOnly: boolean;
  locationClass: "FIXTURE" | "TEMP" | "ISOLATED_SANDBOX" | "MARKER_ROOT";
  notes: string[];
  /** Explicit walls — never claim later segments done */
  impliesSchemaMigrated: false;
  impliesHermesRepartitioned: false;
  impliesLedgerMigrated: false;
  impliesHistoricalReconciled: false;
  impliesTenantIsolationVerified: false;
};

export type MarkerWriteResult =
  | { ok: true; path: string; noop: boolean; marker: D6AMarker }
  | {
      ok: false;
      blockedBy: "FAIL_CLOSED" | "FORBIDDEN_STATE" | "LIVE_DATA_PATH";
      reason: string;
    };

export function createD6AMarker(input: {
  state: D6AMarkerState;
  fixtureOnly?: boolean;
  locationClass?: D6AMarker["locationClass"];
  notes?: string[];
}): D6AMarker {
  if (!isAllowedD6AMarkerState(input.state)) {
    throw new Error(`unknown marker state: ${input.state}`);
  }
  if (isForbiddenD6AMarkerImplication(input.state)) {
    throw new Error(`forbidden marker implication: ${input.state}`);
  }
  return Object.freeze({
    schema: D6A_SCHEMA_VERSION,
    component: "ti-d6a-backup-markers" as const,
    migrationVersion: D6A_MIGRATION_VERSION,
    state: input.state,
    writtenAt: new Date().toISOString(),
    fixtureOnly: input.fixtureOnly ?? true,
    locationClass: input.locationClass ?? "FIXTURE",
    notes: Object.freeze([...(input.notes ?? [])]) as string[],
    impliesSchemaMigrated: false as const,
    impliesHermesRepartitioned: false as const,
    impliesLedgerMigrated: false as const,
    impliesHistoricalReconciled: false as const,
    impliesTenantIsolationVerified: false as const,
  });
}

export function validateMarkerPayload(raw: unknown): {
  ok: boolean;
  reason: string;
  marker?: D6AMarker;
} {
  if (raw == null || typeof raw !== "object") {
    return { ok: false, reason: "marker not an object" };
  }
  const m = raw as Record<string, unknown>;
  if (m.migrationVersion !== D6A_MIGRATION_VERSION) {
    return {
      ok: false,
      reason: `version mismatch: got ${String(m.migrationVersion)} want ${D6A_MIGRATION_VERSION} (${RECONCILE_BEHAVIOR.onVersionMismatch})`,
    };
  }
  if (m.schema !== D6A_SCHEMA_VERSION) {
    return { ok: false, reason: `unknown schema: ${String(m.schema)}` };
  }
  if (typeof m.state !== "string" || !isAllowedD6AMarkerState(m.state)) {
    return {
      ok: false,
      reason: `unknown marker state: ${String(m.state)} (${RECONCILE_BEHAVIOR.onUnknownMarkerState})`,
    };
  }
  if (isForbiddenD6AMarkerImplication(m.state)) {
    return { ok: false, reason: `forbidden implication state: ${m.state}` };
  }
  // Fail closed if any implication flag is truthy
  for (const key of [
    "impliesSchemaMigrated",
    "impliesHermesRepartitioned",
    "impliesLedgerMigrated",
    "impliesHistoricalReconciled",
    "impliesTenantIsolationVerified",
  ] as const) {
    if (m[key] === true) {
      return { ok: false, reason: `${key}=true forbidden on D6A marker` };
    }
  }
  return {
    ok: true,
    reason: "valid",
    marker: createD6AMarker({
      state: m.state,
      fixtureOnly: m.fixtureOnly !== false,
      locationClass:
        (m.locationClass as D6AMarker["locationClass"]) ?? "FIXTURE",
      notes: Array.isArray(m.notes) ? (m.notes as string[]) : [],
    }),
  };
}

/**
 * Write D6A marker. Same-version + same-state → safe no-op.
 * Version mismatch / unknown state → FAIL CLOSED.
 * Refuses live durable DATA paths (app.db, memory stores); allows
 * `_migration/` marker roots under fixture/temp/sandbox trees.
 */
export function writeD6AMarker(
  targetPath: string,
  marker: D6AMarker,
): MarkerWriteResult {
  const norm = path.normalize(targetPath).replace(/\\/g, "/");

  // Refuse writing markers that pretend to be live data surfaces
  if (
    isLiveDurablePath(norm) &&
    !norm.includes("/_migration/") &&
    !norm.endsWith(D6A_MARKER_FILENAME) &&
    !norm.includes("_migration/")
  ) {
    return {
      ok: false,
      blockedBy: "LIVE_DATA_PATH",
      reason: `refusing live durable data path: ${targetPath}`,
    };
  }

  if (!isAllowedD6AMarkerState(marker.state)) {
    return {
      ok: false,
      blockedBy: "FORBIDDEN_STATE",
      reason: `unknown state ${marker.state}`,
    };
  }
  if (isForbiddenD6AMarkerImplication(marker.state)) {
    return {
      ok: false,
      blockedBy: "FORBIDDEN_STATE",
      reason: `forbidden implication ${marker.state}`,
    };
  }
  if (
    marker.impliesSchemaMigrated ||
    marker.impliesHermesRepartitioned ||
    marker.impliesLedgerMigrated ||
    marker.impliesHistoricalReconciled ||
    marker.impliesTenantIsolationVerified
  ) {
    return {
      ok: false,
      blockedBy: "FORBIDDEN_STATE",
      reason: "marker implies later segment completion",
    };
  }

  if (fs.existsSync(targetPath)) {
    try {
      const existing = JSON.parse(fs.readFileSync(targetPath, "utf8"));
      const v = validateMarkerPayload(existing);
      if (!v.ok) {
        return {
          ok: false,
          blockedBy: "FAIL_CLOSED",
          reason: v.reason,
        };
      }
      if (
        v.marker &&
        v.marker.migrationVersion === marker.migrationVersion &&
        v.marker.state === marker.state
      ) {
        return {
          ok: true,
          path: targetPath,
          noop: true,
          marker: v.marker,
        };
      }
      if (
        v.marker &&
        v.marker.migrationVersion !== marker.migrationVersion
      ) {
        return {
          ok: false,
          blockedBy: "FAIL_CLOSED",
          reason: `version mismatch existing=${v.marker.migrationVersion} new=${marker.migrationVersion}`,
        };
      }
    } catch {
      return {
        ok: false,
        blockedBy: "FAIL_CLOSED",
        reason: "existing marker unreadable — reconcile required",
      };
    }
  }

  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(targetPath, JSON.stringify(marker, null, 2), "utf8");
  return { ok: true, path: targetPath, noop: false, marker };
}

export function readD6AMarker(targetPath: string): {
  ok: boolean;
  reason: string;
  marker?: D6AMarker;
} {
  if (!fs.existsSync(targetPath)) {
    return { ok: false, reason: "marker missing" };
  }
  try {
    const raw = JSON.parse(fs.readFileSync(targetPath, "utf8"));
    return validateMarkerPayload(raw);
  } catch {
    return { ok: false, reason: "marker unreadable — FAIL_CLOSED" };
  }
}

export function partialStateTriggersReconcile(state: D6AMarkerState): boolean {
  return state === "PARTIAL" || state === "RECONCILE_REQUIRED" || state === "FAILED";
}

export function markerStateAllowsDownstream(state: D6AMarkerState): boolean {
  // D6A itself never authorizes D6B–E; READY_FOR_NEXT_SEGMENT is informational only.
  void state;
  return false;
}

export function d6aMarkerFilename(): string {
  return D6A_MARKER_FILENAME;
}

export function allowedMarkerStates(): readonly D6AMarkerState[] {
  return D6A_MARKER_STATES;
}

export function forbiddenMarkerImplications(): readonly string[] {
  return FORBIDDEN_D6A_MARKER_IMPLICATIONS;
}
