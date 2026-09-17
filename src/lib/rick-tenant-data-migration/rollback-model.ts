/**
 * Rollback plan model — design only; never execute against live stores.
 */
import type { MigrationDescriptor, RollbackPlan } from "./types";
import { getDescriptor } from "./descriptors";

export function describeRollback(component: string): RollbackPlan {
  const d = getDescriptor(component);
  if (!d) throw new Error(`unknown_component:${component}`);
  return buildRollbackFromDescriptor(d);
}

export function buildRollbackFromDescriptor(d: MigrationDescriptor): RollbackPlan {
  const ephemeral = d.storageClass === "EPHEMERAL_RAM";
  return Object.freeze({
    component: d.component,
    backupRequirement: ephemeral ? ("N_A_EPHEMERAL" as const) : ("REQUIRED" as const),
    restoreStrategy: d.rollbackStrategy,
    accessEnvelopeBefore: "SHARED_UNSCOPED_LEGACY_UNBOUND",
    accessEnvelopeAfter: "SHARED_UNSCOPED_LEGACY_UNBOUND",
    rollbackWidensAccess: false as const,
    partialMigrationDetection: "marker_and_inventory_diff",
    resumeMarkerModel: "fixture_or_d6_version_marker_only",
  });
}

export function validateRollbackPlan(
  plan: RollbackPlan,
): { ok: true } | { ok: false; reason: string } {
  if (plan.rollbackWidensAccess !== false) {
    return { ok: false, reason: "rollback_must_not_widen_access" };
  }
  if (!plan.restoreStrategy) return { ok: false, reason: "missing_restore_strategy" };
  if (plan.backupRequirement === "REQUIRED" && !plan.restoreStrategy) {
    return { ok: false, reason: "backup_required_without_restore" };
  }
  return { ok: true };
}

/** D1 must not execute live rollback */
export function executeLiveRollback(): {
  ok: false;
  blockedBy: "BLOCKED_BY_TI_D6";
} {
  return { ok: false, blockedBy: "BLOCKED_BY_TI_D6" };
}
