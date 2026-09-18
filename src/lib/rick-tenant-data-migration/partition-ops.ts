/**
 * TI-D3 — dry-run / validation / rollback / reconcile models (fixture-only).
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  D3_MIGRATION_VERSION,
  D3_SCHEMA_VERSION,
  DRY_RUN_DESIGN,
  ROLLBACK_DESIGN,
  RECONCILE_STATES,
  VALIDATION_DESIGN,
  VERSIONING_DESIGN,
} from "./partition-design";
import { planJsonPartition, hashJsonContent, type JsonPartitionPlan } from "./json-partition";
import {
  planJsonlPartition,
  verifyJsonlOrdering,
  type JsonlPartitionPlan,
} from "./jsonl-partition";
import { normalizeTenantId } from "./partition-paths";
import { isLiveDurablePath } from "./version-model";
import { assertWithinRoot } from "./path-guard";

export type D3DryRunReport = {
  schema: "rick.tenant-data-migration.d3-dry-run.v1";
  migrationVersion: typeof D3_MIGRATION_VERSION;
  component: string;
  storageClass: "JSON" | "JSONL";
  evidenceHash: string;
  sourceHash: string;
  wouldMutate: false;
  simulated: true;
  idempotentKey: string;
  legacyUnboundCount: number;
  boundTenantCount: number;
  reconcileCount: number;
  mixedTrustDetected: boolean;
  duplicateCount: number;
  orderingPreserved: boolean;
  sourcePreserved: true;
  liveHermesMutated: false;
  tenantIsolationVerified: "NO";
  blockedBy: string[];
  plan: JsonPartitionPlan | JsonlPartitionPlan;
};

export function dryRunJsonPartition(input: {
  component: string;
  source: unknown;
  explicitTenants?: Record<string, string | null>;
}): D3DryRunReport {
  const plan = planJsonPartition(input);
  const idempotentKey = [
    input.component,
    plan.sourceHash,
    D3_MIGRATION_VERSION,
  ].join("|");
  const evidenceHash = crypto
    .createHash("sha256")
    .update(
      JSON.stringify({
        component: input.component,
        sourceHash: plan.sourceHash,
        tenants: Object.keys(plan.tenantFiles).sort(),
        legacy: plan.legacyUnbound.length,
        reconcile: plan.reconcileRequired.length,
        mixed: plan.mixedTrustDetected,
        dupes: plan.duplicateKeys,
        version: D3_MIGRATION_VERSION,
      }),
    )
    .digest("hex");

  return Object.freeze({
    schema: "rick.tenant-data-migration.d3-dry-run.v1" as const,
    migrationVersion: D3_MIGRATION_VERSION,
    component: input.component,
    storageClass: "JSON" as const,
    evidenceHash,
    sourceHash: plan.sourceHash,
    wouldMutate: false as const,
    simulated: true as const,
    idempotentKey,
    legacyUnboundCount: plan.legacyUnbound.length,
    boundTenantCount: Object.keys(plan.tenantFiles).length,
    reconcileCount: plan.reconcileRequired.length,
    mixedTrustDetected: plan.mixedTrustDetected,
    duplicateCount: plan.duplicateKeys.length,
    orderingPreserved: true,
    sourcePreserved: true as const,
    liveHermesMutated: false as const,
    tenantIsolationVerified: "NO" as const,
    blockedBy: ["TI-D6"],
    plan,
  });
}

export function dryRunJsonlPartition(input: {
  component: string;
  sourceText: string;
  explicitTenantsByLine?: Record<number, string | null>;
}): D3DryRunReport {
  const plan = planJsonlPartition(input);
  const allStreams = [
    ...Object.values(plan.tenantStreams).flat(),
    ...plan.legacyStream,
  ];
  const orderingPreserved = verifyJsonlOrdering(
    [...allStreams].sort((a, b) => a.lineIndex - b.lineIndex),
  );
  const idempotentKey = [
    input.component,
    plan.sourceHash,
    D3_MIGRATION_VERSION,
  ].join("|");
  const evidenceHash = crypto
    .createHash("sha256")
    .update(
      JSON.stringify({
        component: input.component,
        sourceHash: plan.sourceHash,
        tenants: Object.keys(plan.tenantStreams).sort(),
        legacy: plan.legacyStream.length,
        reconcile: plan.reconcileStream.length,
        mixed: plan.mixedTrustDetected,
        dupes: plan.duplicateLineHashes,
        version: D3_MIGRATION_VERSION,
      }),
    )
    .digest("hex");

  return Object.freeze({
    schema: "rick.tenant-data-migration.d3-dry-run.v1" as const,
    migrationVersion: D3_MIGRATION_VERSION,
    component: input.component,
    storageClass: "JSONL" as const,
    evidenceHash,
    sourceHash: plan.sourceHash,
    wouldMutate: false as const,
    simulated: true as const,
    idempotentKey,
    legacyUnboundCount: plan.legacyStream.length,
    boundTenantCount: Object.keys(plan.tenantStreams).length,
    reconcileCount: plan.reconcileStream.length,
    mixedTrustDetected: plan.mixedTrustDetected,
    duplicateCount: plan.duplicateLineHashes.length,
    orderingPreserved,
    sourcePreserved: true as const,
    liveHermesMutated: false as const,
    tenantIsolationVerified: "NO" as const,
    blockedBy: ["TI-D6"],
    plan,
  });
}

export function dryRunIsIdempotent(
  a: D3DryRunReport,
  b: D3DryRunReport,
): boolean {
  return (
    a.evidenceHash === b.evidenceHash &&
    a.idempotentKey === b.idempotentKey &&
    a.sourceHash === b.sourceHash
  );
}

// —— Validation ——

export type D3ValidationResult = {
  ok: boolean;
  failures: string[];
  missingTenantFailsClosed: true;
  ambiguousTenantFailsClosed: true;
  silentRickForbidden: true;
  tenantIsolationVerified: "NO";
};

export function validateTenantContext(input: {
  tenantId?: string | null;
  ambiguous?: boolean;
}): D3ValidationResult {
  const failures: string[] = [];
  if (input.ambiguous) {
    failures.push("ambiguous_tenant_fail_closed");
  }
  const n = normalizeTenantId(input.tenantId ?? null);
  if (!n.ok) {
    failures.push(`tenant_${n.reason}`);
  }
  return {
    ok: failures.length === 0,
    failures,
    missingTenantFailsClosed: true,
    ambiguousTenantFailsClosed: true,
    silentRickForbidden: true,
    tenantIsolationVerified: "NO",
  };
}

export function validatePartitionPlan(
  plan: JsonPartitionPlan | JsonlPartitionPlan,
): D3ValidationResult {
  const failures: string[] = [];
  if (plan.wouldMutate !== false) failures.push("wouldMutate_must_be_false");
  if (plan.simulated !== true) failures.push("must_be_simulated_under_d3");
  if (plan.migrationVersion !== D3_MIGRATION_VERSION) {
    failures.push("version_mismatch");
  }
  if ("mixedTrustDetected" in plan && plan.mixedTrustDetected) {
    // Detection is success of validation model; mixed trust is not ok to execute
    failures.push("mixed_trust_detected");
  }
  if ("duplicateKeys" in plan && plan.duplicateKeys.length > 0) {
    failures.push("duplicate_keys");
  }
  if ("duplicateLineHashes" in plan && plan.duplicateLineHashes.length > 0) {
    failures.push("duplicate_line_hashes");
  }
  return {
    ok: failures.length === 0,
    failures,
    missingTenantFailsClosed: true,
    ambiguousTenantFailsClosed: true,
    silentRickForbidden: true,
    tenantIsolationVerified: "NO",
  };
}

export function detectVersionMismatchFailClosed(
  current: string | null,
  expected: string,
): { ok: boolean; disposition: "fail_closed" | "ok" } {
  if (current == null) {
    return { ok: false, disposition: "fail_closed" };
  }
  if (current !== expected) {
    return { ok: false, disposition: "fail_closed" };
  }
  return { ok: true, disposition: "ok" };
}

// —— Rollback ——

export type D3RollbackPlan = {
  schema: "rick.tenant-data-migration.d3-rollback.v1";
  backupRequirement: "REQUIRED";
  restoreStrategy: "restore_backup_checksum_match";
  rollbackWidensAccess: false;
  accessEnvelopeAfter: "SHARED_UNSCOPED_LEGACY_UNBOUND";
  deterministic: true;
  liveExecution: "BLOCKED_BY_TI_D6";
  steps: string[];
};

export function designHermesRollbackPlan(component: string): D3RollbackPlan {
  return Object.freeze({
    schema: "rick.tenant-data-migration.d3-rollback.v1" as const,
    backupRequirement: "REQUIRED" as const,
    restoreStrategy: "restore_backup_checksum_match" as const,
    rollbackWidensAccess: false as const,
    accessEnvelopeAfter: "SHARED_UNSCOPED_LEGACY_UNBOUND" as const,
    deterministic: true as const,
    liveExecution: "BLOCKED_BY_TI_D6" as const,
    steps: [
      `verify_backup_checksum:${component}`,
      "restore_source_from_backup",
      "remove_partial_partition_outputs_if_any",
      "write_reconcile_marker_if_partial",
      "never_widen_to_mixed_trust",
    ],
  });
}

export function validateHermesRollbackPlan(
  plan: D3RollbackPlan,
): { ok: true } | { ok: false; reason: string } {
  if (plan.rollbackWidensAccess !== false) {
    return { ok: false, reason: "rollback_must_not_widen_access" };
  }
  if (plan.backupRequirement !== "REQUIRED") {
    return { ok: false, reason: "backup_required" };
  }
  if (plan.liveExecution !== "BLOCKED_BY_TI_D6") {
    return { ok: false, reason: "live_rollback_must_stay_blocked" };
  }
  return { ok: true };
}

/**
 * Fixture-only rollback simulation: restore source from backup copy.
 */
export function simulateFixtureRollback(input: {
  fixtureRoot: string;
  sourceRelative: string;
  backupRelative: string;
}):
  | { ok: true; sourceHash: string; backupHash: string; match: true }
  | { ok: false; reason: string } {
  if (isLiveDurablePath(input.fixtureRoot)) {
    return { ok: false, reason: "live_hermes_path_forbidden" };
  }
  const srcGuard = assertWithinRoot(input.fixtureRoot, input.sourceRelative);
  const bakGuard = assertWithinRoot(input.fixtureRoot, input.backupRelative);
  if (!srcGuard.ok) return { ok: false, reason: srcGuard.reason };
  if (!bakGuard.ok) return { ok: false, reason: bakGuard.reason };

  const bak = path.join(input.fixtureRoot, input.backupRelative);
  const src = path.join(input.fixtureRoot, input.sourceRelative);
  if (!fs.existsSync(bak)) return { ok: false, reason: "backup_missing" };
  const backupBytes = fs.readFileSync(bak);
  fs.mkdirSync(path.dirname(src), { recursive: true });
  fs.writeFileSync(src, backupBytes);
  const sourceHash = crypto.createHash("sha256").update(fs.readFileSync(src)).digest("hex");
  const backupHash = crypto.createHash("sha256").update(backupBytes).digest("hex");
  if (sourceHash !== backupHash) return { ok: false, reason: "checksum_mismatch" };
  return { ok: true, sourceHash, backupHash, match: true };
}

// —— Reconcile / partial / duplicate ——

export type D3ReconcileState =
  | "NOT_STARTED"
  | "DRY_RUN_ONLY"
  | "PARTIALLY_MIGRATED"
  | "RECONCILE_REQUIRED"
  | "VERSION_MISMATCH_FAIL_CLOSED";

export function detectD3MigrationState(input: {
  hasDryRun?: boolean;
  partialOutputs?: boolean;
  versionMismatch?: boolean;
  mixedTrust?: boolean;
  liveMutated?: boolean;
}): D3ReconcileState {
  if (input.liveMutated) return "RECONCILE_REQUIRED";
  if (input.versionMismatch) return "VERSION_MISMATCH_FAIL_CLOSED";
  if (input.partialOutputs || input.mixedTrust) return "RECONCILE_REQUIRED";
  if (input.hasDryRun) return "DRY_RUN_ONLY";
  return "NOT_STARTED";
}

export function partialMigrationDisposition(): "RECONCILE_REQUIRED" {
  return RECONCILE_STATES.PARTIALLY_MIGRATED;
}

const processedKeys = new Set<string>();

export function resetD3ReplayGuard(): void {
  processedKeys.clear();
}

export function claimDryRunProcessingKey(key: string): {
  ok: boolean;
  reason?: string;
} {
  if (processedKeys.has(key)) {
    return { ok: false, reason: "duplicate_processing_prevented" };
  }
  processedKeys.add(key);
  return { ok: true };
}

export function d3DryRunDesign() {
  return DRY_RUN_DESIGN;
}

export function d3ValidationDesign() {
  return VALIDATION_DESIGN;
}

export function d3RollbackDesign() {
  return ROLLBACK_DESIGN;
}

export function d3VersioningDesign() {
  return VERSIONING_DESIGN;
}

export function d3SchemaVersion(): string {
  return D3_SCHEMA_VERSION;
}

export function hashJsonContentPublic(data: unknown): string {
  return hashJsonContent(data);
}
