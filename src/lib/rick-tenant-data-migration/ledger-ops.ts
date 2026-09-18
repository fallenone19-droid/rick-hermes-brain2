/**
 * TI-D4 — ledger dry-run / validation / rollback / reconcile (fixture-only).
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  D4_MIGRATION_VERSION,
  RECONCILE_STATES,
  DRY_RUN_DESIGN,
  ROLLBACK_DESIGN,
  VERSIONING_DESIGN,
} from "./ledger-design";
import {
  classifyLedgerRawKey,
  designClaimRecord,
  handleCrashAfterClaim,
  mayBlindReplayAfterCrash,
  type ClaimRecord,
  type DurableKeyIdentity,
} from "./claim-namespace";
import { normalizeTenantId } from "./partition-paths";
import { isLiveDurablePath } from "./version-model";
import { assertWithinRoot } from "./path-guard";

export type LedgerDryRunReport = {
  schema: "rick.tenant-data-migration.d4-dry-run.v1";
  migrationVersion: typeof D4_MIGRATION_VERSION;
  component: string;
  evidenceHash: string;
  sourceHash: string;
  wouldMutate: false;
  simulated: true;
  idempotentKey: string;
  boundCount: number;
  legacyUnboundCount: number;
  reconcileCount: number;
  collisionCount: number;
  crossTenantRefs: string[];
  mixedTrustDetected: boolean;
  sourcePreserved: true;
  liveHermesMutated: false;
  tenantIsolationVerified: "NO";
  blockedBy: string[];
  identities: DurableKeyIdentity[];
  claims: ClaimRecord[];
};

function stableHash(obj: unknown): string {
  return crypto.createHash("sha256").update(JSON.stringify(obj)).digest("hex");
}

export function dryRunLedgerPartition(input: {
  component: string;
  rawKeys: Array<{
    rawKey: string;
    claimedTenantId?: string | null;
    provenBinding?: boolean;
    ambiguous?: boolean;
  }>;
  sourcePayload?: unknown;
}): LedgerDryRunReport {
  const identities = input.rawKeys.map((k) => classifyLedgerRawKey(k));
  const claims = identities.map((id) => designClaimRecord({ identity: id }));

  const byDurable = new Map<string, DurableKeyIdentity>();
  let collisionCount = 0;
  for (const id of identities) {
    if (byDurable.has(id.durableKey)) collisionCount++;
    byDurable.set(id.durableKey, id);
  }

  // Detect same rawKey appearing under multiple BOUND tenants (expected distinct)
  // and cross-tenant refs: rawKey of tenantB mentioned inside tenantA claim set
  const boundByRaw = new Map<string, string[]>();
  for (const id of identities) {
    if (id.namespaceClass === "BOUND" && id.tenant_id) {
      const list = boundByRaw.get(id.rawKey) ?? [];
      list.push(id.tenant_id);
      boundByRaw.set(id.rawKey, list);
    }
  }
  const crossTenantRefs: string[] = [];
  for (const [raw, tenants] of boundByRaw) {
    const uniq = [...new Set(tenants)];
    if (uniq.length > 1) {
      // Same raw under multiple tenants is OK (distinct namespaces) — not a ref.
      // Cross-tenant ref: a bound record's rawKey equals another tenant's durable suffix
      // while also carrying an explicit foreign tenant marker in the key payload.
      void raw;
    }
  }
  // Explicit foreign tenant markers in raw keys (fixture harness): "xref:<otherTenant>"
  for (const id of identities) {
    const m = /^xref:([a-z0-9._-]+):(.+)$/i.exec(id.rawKey);
    if (m && id.tenant_id && m[1].toLowerCase() !== id.tenant_id) {
      crossTenantRefs.push(`${id.tenant_id}->${m[1].toLowerCase()}:${m[2]}`);
    }
  }

  const boundCount = identities.filter((i) => i.namespaceClass === "BOUND").length;
  const legacyUnboundCount = identities.filter(
    (i) => i.namespaceClass === "LEGACY_UNBOUND",
  ).length;
  const reconcileCount = identities.filter(
    (i) =>
      i.tenant_binding_status === "RECONCILE_REQUIRED" ||
      i.namespaceClass === "QUARANTINED" ||
      i.namespaceClass === "UNKNOWN",
  ).length;

  const mixedTrustDetected =
    (boundCount > 0 && legacyUnboundCount > 0) ||
    reconcileCount > 0 ||
    crossTenantRefs.length > 0;

  const sourceHash = stableHash(input.sourcePayload ?? input.rawKeys);
  const idempotentKey = [input.component, sourceHash, D4_MIGRATION_VERSION].join(
    "|",
  );
  const evidenceHash = stableHash({
    component: input.component,
    sourceHash,
    durableKeys: identities.map((i) => i.durableKey).sort(),
    boundCount,
    legacyUnboundCount,
    reconcileCount,
    collisionCount,
    crossTenantRefs: [...crossTenantRefs].sort(),
    version: D4_MIGRATION_VERSION,
  });

  return Object.freeze({
    schema: "rick.tenant-data-migration.d4-dry-run.v1" as const,
    migrationVersion: D4_MIGRATION_VERSION,
    component: input.component,
    evidenceHash,
    sourceHash,
    wouldMutate: false as const,
    simulated: true as const,
    idempotentKey,
    boundCount,
    legacyUnboundCount,
    reconcileCount,
    collisionCount,
    crossTenantRefs: [...crossTenantRefs].sort(),
    mixedTrustDetected,
    sourcePreserved: true as const,
    liveHermesMutated: false as const,
    tenantIsolationVerified: "NO" as const,
    blockedBy: ["TI-D6"],
    identities,
    claims,
  });
}

export function dryRunIsIdempotent(
  a: LedgerDryRunReport,
  b: LedgerDryRunReport,
): boolean {
  return (
    a.evidenceHash === b.evidenceHash &&
    a.idempotentKey === b.idempotentKey &&
    a.sourceHash === b.sourceHash
  );
}

export function validateTenantContext(input: {
  tenantId?: string | null;
  ambiguous?: boolean;
}): { ok: boolean; failures: string[] } {
  const failures: string[] = [];
  if (input.ambiguous) failures.push("ambiguous_tenant_fail_closed");
  const n = normalizeTenantId(input.tenantId ?? null);
  if (!n.ok) failures.push(`tenant_${n.reason}`);
  return { ok: failures.length === 0, failures };
}

export function validateLedgerDryRun(
  report: LedgerDryRunReport,
): { ok: boolean; failures: string[] } {
  const failures: string[] = [];
  if (report.wouldMutate !== false) failures.push("wouldMutate_must_be_false");
  if (report.simulated !== true) failures.push("must_be_simulated");
  if (report.migrationVersion !== D4_MIGRATION_VERSION) {
    failures.push("version_mismatch");
  }
  if (report.mixedTrustDetected) failures.push("mixed_trust_or_cross_tenant");
  if (report.collisionCount > 0) failures.push("durable_key_collisions");
  return { ok: failures.length === 0, failures };
}

export function detectVersionMismatchFailClosed(
  current: string | null,
  expected: string,
): { ok: boolean; disposition: "fail_closed" | "ok" } {
  if (current == null || current !== expected) {
    return { ok: false, disposition: "fail_closed" };
  }
  return { ok: true, disposition: "ok" };
}

export type D4RollbackPlan = {
  schema: "rick.tenant-data-migration.d4-rollback.v1";
  backupRequirement: "REQUIRED";
  restoreStrategy: "restore_backup_checksum_match_dual_namespace";
  rollbackWidensAccess: false;
  accessEnvelopeAfter: "SHARED_UNSCOPED_LEGACY_UNBOUND";
  liveExecution: "BLOCKED_BY_TI_D6";
  steps: string[];
};

export function designLedgerRollbackPlan(component: string): D4RollbackPlan {
  return Object.freeze({
    schema: "rick.tenant-data-migration.d4-rollback.v1" as const,
    backupRequirement: "REQUIRED" as const,
    restoreStrategy: "restore_backup_checksum_match_dual_namespace" as const,
    rollbackWidensAccess: false as const,
    accessEnvelopeAfter: "SHARED_UNSCOPED_LEGACY_UNBOUND" as const,
    liveExecution: "BLOCKED_BY_TI_D6" as const,
    steps: [
      `verify_backup_checksum:${component}`,
      "restore_source_from_backup",
      "preserve_dual_namespace_until_reconcile",
      "never_widen_to_mixed_trust",
      "never_blind_replay_claims",
    ],
  });
}

export function validateLedgerRollbackPlan(
  plan: D4RollbackPlan,
): { ok: true } | { ok: false; reason: string } {
  if (plan.rollbackWidensAccess !== false) {
    return { ok: false, reason: "rollback_must_not_widen_access" };
  }
  if (plan.liveExecution !== "BLOCKED_BY_TI_D6") {
    return { ok: false, reason: "live_rollback_must_stay_blocked" };
  }
  return { ok: true };
}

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
  const bytes = fs.readFileSync(bak);
  fs.mkdirSync(path.dirname(src), { recursive: true });
  fs.writeFileSync(src, bytes);
  const sourceHash = crypto.createHash("sha256").update(fs.readFileSync(src)).digest("hex");
  const backupHash = crypto.createHash("sha256").update(bytes).digest("hex");
  if (sourceHash !== backupHash) return { ok: false, reason: "checksum_mismatch" };
  return { ok: true, sourceHash, backupHash, match: true };
}

export type D4ReconcileState =
  | "NOT_STARTED"
  | "DRY_RUN_ONLY"
  | "PARTIALLY_MIGRATED"
  | "RECONCILE_REQUIRED"
  | "VERSION_MISMATCH_FAIL_CLOSED"
  | "CRASH_AFTER_CLAIM_RECONCILE";

export function detectD4MigrationState(input: {
  hasDryRun?: boolean;
  partialOutputs?: boolean;
  versionMismatch?: boolean;
  mixedTrust?: boolean;
  crashAfterClaim?: boolean;
  liveMutated?: boolean;
}): D4ReconcileState {
  if (input.liveMutated) return "RECONCILE_REQUIRED";
  if (input.versionMismatch) return "VERSION_MISMATCH_FAIL_CLOSED";
  if (input.crashAfterClaim) return "CRASH_AFTER_CLAIM_RECONCILE";
  if (input.partialOutputs || input.mixedTrust) return "RECONCILE_REQUIRED";
  if (input.hasDryRun) return "DRY_RUN_ONLY";
  return "NOT_STARTED";
}

export function partialMigrationDisposition(): "RECONCILE_REQUIRED" {
  return RECONCILE_STATES.PARTIALLY_MIGRATED;
}

export function evaluateCrashAfterClaim(claim: ClaimRecord): {
  disposition: "RECONCILE_REQUIRED";
  mayBlindReplay: false;
  updated: ClaimRecord;
} {
  const updated = handleCrashAfterClaim(claim);
  return {
    disposition: "RECONCILE_REQUIRED",
    mayBlindReplay: mayBlindReplayAfterCrash(updated),
    updated,
  };
}

const processed = new Set<string>();

export function resetD4ReplayGuard(): void {
  processed.clear();
}

export function claimDryRunProcessingKey(key: string): {
  ok: boolean;
  reason?: string;
} {
  if (processed.has(key)) {
    return { ok: false, reason: "duplicate_processing_prevented" };
  }
  processed.add(key);
  return { ok: true };
}

/**
 * Simulate writing partitioned ledger outputs under fixture root only.
 */
export function writeSimulatedLedgerPartition(input: {
  fixtureRoot: string;
  report: LedgerDryRunReport;
}):
  | { ok: true; written: string[]; sourceDestroyed: false }
  | { ok: false; reason: string } {
  if (isLiveDurablePath(input.fixtureRoot)) {
    return { ok: false, reason: "live_hermes_path_forbidden" };
  }
  const written: string[] = [];
  const byTenant = new Map<string, DurableKeyIdentity[]>();
  const legacy: DurableKeyIdentity[] = [];

  for (const id of input.report.identities) {
    if (id.namespaceClass === "BOUND" && id.tenant_id) {
      const list = byTenant.get(id.tenant_id) ?? [];
      list.push(id);
      byTenant.set(id.tenant_id, list);
    } else {
      legacy.push(id);
    }
  }

  for (const [tenantId, ids] of byTenant) {
    const rel = path.posix.join("tenants", tenantId, "ledger", "claims.json");
    const within = assertWithinRoot(input.fixtureRoot, rel);
    if (!within.ok) return { ok: false, reason: within.reason };
    const full = path.join(input.fixtureRoot, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(
      full,
      JSON.stringify(
        {
          schema: "rick.hermes.tenant-ledger.claims.v1",
          tenant_id: tenantId,
          tenant_binding_status: "BOUND",
          migrationVersion: D4_MIGRATION_VERSION,
          keys: ids.map((i) => i.durableKey).sort(),
        },
        null,
        2,
      ),
      "utf8",
    );
    written.push(full);
  }

  if (legacy.length) {
    const rel = "legacy-unbound/ledger/claims.json";
    const within = assertWithinRoot(input.fixtureRoot, rel);
    if (!within.ok) return { ok: false, reason: within.reason };
    const full = path.join(input.fixtureRoot, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(
      full,
      JSON.stringify(
        {
          schema: "rick.hermes.legacy-unbound.ledger.v1",
          tenant_id: null,
          tenant_binding_status: "LEGACY_UNBOUND",
          migrationVersion: D4_MIGRATION_VERSION,
          keys: legacy.map((i) => i.durableKey).sort(),
        },
        null,
        2,
      ),
      "utf8",
    );
    written.push(full);
  }

  return { ok: true, written, sourceDestroyed: false };
}

export function d4DryRunDesign() {
  return DRY_RUN_DESIGN;
}
export function d4RollbackDesign() {
  return ROLLBACK_DESIGN;
}
export function d4VersioningDesign() {
  return VERSIONING_DESIGN;
}
