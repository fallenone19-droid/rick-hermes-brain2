/**
 * Partial-migration detection model (fixture/plan states).
 * D1 must never create PARTIALLY_MIGRATED on a real store.
 */
import fs from "node:fs";
import type { MigrationState } from "./types";

export function detectMigrationState(input: {
  hasPlan?: boolean;
  hasDryRunReceipt?: boolean;
  fixturePartialMarker?: boolean;
  reconcileRequired?: boolean;
  liveStoreMutated?: boolean;
}): MigrationState {
  if (input.liveStoreMutated) {
    // D1 should never observe this from its own actions; treat as reconcile
    return "RECONCILE_REQUIRED";
  }
  if (input.reconcileRequired) return "RECONCILE_REQUIRED";
  if (input.fixturePartialMarker) return "PARTIALLY_MIGRATED";
  if (input.hasPlan && input.hasDryRunReceipt) return "MIGRATION_PLANNED";
  if (input.hasDryRunReceipt) return "DRY_RUN_ONLY";
  if (input.hasPlan) return "MIGRATION_PLANNED";
  return "NOT_STARTED";
}

export function readFixturePartialMarker(filePath: string): MigrationState | null {
  if (!fs.existsSync(filePath)) return null;
  const raw = JSON.parse(fs.readFileSync(filePath, "utf8")) as {
    state?: MigrationState;
    fixtureOnly?: boolean;
  };
  if (!raw.fixtureOnly) return null;
  return raw.state ?? null;
}

export function d1MayCreatePartialOnRealStore(): false {
  return false;
}
