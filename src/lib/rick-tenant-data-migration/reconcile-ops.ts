/**
 * TI-D5 — reconciliation dry-run / partial / versioning (fixture-only).
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  D5_MIGRATION_VERSION,
  DRY_RUN_DESIGN,
  PARTIAL_RECONCILIATION_DESIGN,
  ROLLBACK_ACCESS_DESIGN,
  VERSIONING_DESIGN,
  type HistoricalReconcileDisposition,
} from "./reconcile-design";
import {
  classifyHistoricalRecord,
  issueAssociationReceipt,
  type ClassificationInput,
  type ClassificationResult,
  type ReconciliationAssociationReceipt,
} from "./evidence-model";
import {
  detectDurableKeyCollision,
  reconcileLedgerHistoricalKey,
  type LedgerKeyReconcileInput,
} from "./reconcile-ledger";
import { isLiveDurablePath } from "./version-model";
import { assertWithinRoot } from "./path-guard";

export type D5DryRunReport = {
  schema: "rick.tenant-data-migration.d5-dry-run.v1";
  migrationVersion: typeof D5_MIGRATION_VERSION;
  planHash: string;
  sourceHash: string;
  wouldMutate: false;
  simulated: true;
  idempotentKey: string;
  dispositionCounts: Record<HistoricalReconcileDisposition, number>;
  unresolvedCount: number;
  crossTenantRefs: string[];
  collisionCount: number;
  mixedTrustGroups: string[];
  classifications: ClassificationResult[];
  associationReceipts: ReconciliationAssociationReceipt[];
  sourcePreserved: true;
  liveHermesMutated: false;
  liveAppDbMutated: false;
  liveLedgerRewritten: false;
  authorityExpanded: false;
  tenantIsolationVerified: "NO";
  complete: boolean;
  partial: boolean;
  blockedBy: string[];
};

function emptyCounts(): Record<HistoricalReconcileDisposition, number> {
  return {
    LEGACY_UNBOUND: 0,
    TENANT_BINDING_UNKNOWN: 0,
    QUARANTINED_LEGACY: 0,
    SINGLE_OPERATOR_LEGACY_PARTITION: 0,
    RECONCILE_REQUIRED: 0,
    PROVEN_BOUND: 0,
    PARTIAL_RECONCILE: 0,
  };
}

function stableHash(obj: unknown): string {
  return crypto.createHash("sha256").update(JSON.stringify(obj)).digest("hex");
}

export function dryRunHistoricalReconcile(input: {
  planId: string;
  records: ClassificationInput[];
  ledgerKeys?: LedgerKeyReconcileInput[];
  sourcePayload?: unknown;
  partial?: boolean;
}): D5DryRunReport {
  const classifications = input.records.map((r) =>
    classifyHistoricalRecord({
      ...r,
      partial: input.partial === true ? true : r.partial,
    }),
  );

  const associationReceipts: ReconciliationAssociationReceipt[] = [];
  for (const c of classifications) {
    if (c.disposition === "PROVEN_BOUND" && c.evidence && c.tenant_id) {
      associationReceipts.push(
        issueAssociationReceipt({
          receiptId: `assoc-${c.recordId}`,
          originalRecordId: c.recordId,
          associatedTenantId: c.tenant_id,
          evidence: c.evidence,
          humanAccepted:
            c.evidence.evidenceClass === "HUMAN_ACCEPTED_BINDING_RECEIPT" ||
            !c.evidence.humanAcceptanceRequired,
        }),
      );
    }
  }

  const dispositionCounts = emptyCounts();
  for (const c of classifications) {
    dispositionCounts[c.disposition]++;
  }

  const crossTenantRefs = classifications
    .filter((c) => c.reasons.includes("cross_tenant_reference"))
    .map((c) => c.recordId)
    .sort();

  const mixedTrustGroups = [
    ...new Set(
      classifications
        .filter((c) => c.reasons.includes("mixed_trust_stream"))
        .map((c) => c.surface),
    ),
  ].sort();

  const ledgerIdentities = (input.ledgerKeys ?? []).map(
    (k) => reconcileLedgerHistoricalKey(k).identity,
  );
  const { collisionCount } = detectDurableKeyCollision(ledgerIdentities);

  // Also count duplicate historical IDs among classifications
  const idCounts = new Map<string, number>();
  for (const c of classifications) {
    idCounts.set(c.recordId, (idCounts.get(c.recordId) ?? 0) + 1);
  }
  let dupIdCollisions = 0;
  for (const n of idCounts.values()) {
    if (n > 1) dupIdCollisions += n - 1;
  }

  const unresolvedCount =
    dispositionCounts.LEGACY_UNBOUND +
    dispositionCounts.TENANT_BINDING_UNKNOWN +
    dispositionCounts.RECONCILE_REQUIRED +
    dispositionCounts.QUARANTINED_LEGACY +
    dispositionCounts.SINGLE_OPERATOR_LEGACY_PARTITION +
    dispositionCounts.PARTIAL_RECONCILE;

  const partial =
    input.partial === true || dispositionCounts.PARTIAL_RECONCILE > 0;
  const complete =
    !partial &&
    dispositionCounts.RECONCILE_REQUIRED === 0 &&
    dispositionCounts.PARTIAL_RECONCILE === 0;

  const sourceHash = stableHash(input.sourcePayload ?? input.records);
  const planBody = {
    planId: input.planId,
    sourceHash,
    dispositions: dispositionCounts,
    crossTenantRefs,
    mixedTrustGroups,
    collisionCount: collisionCount + dupIdCollisions,
    version: D5_MIGRATION_VERSION,
    classifications: classifications.map((c) => ({
      id: c.recordId,
      d: c.disposition,
      t: c.tenant_id,
    })),
  };
  const planHash = stableHash(planBody);
  const idempotentKey = [input.planId, sourceHash, D5_MIGRATION_VERSION].join(
    "|",
  );

  return Object.freeze({
    schema: "rick.tenant-data-migration.d5-dry-run.v1" as const,
    migrationVersion: D5_MIGRATION_VERSION,
    planHash,
    sourceHash,
    wouldMutate: false as const,
    simulated: true as const,
    idempotentKey,
    dispositionCounts,
    unresolvedCount,
    crossTenantRefs,
    collisionCount: collisionCount + dupIdCollisions,
    mixedTrustGroups,
    classifications,
    associationReceipts,
    sourcePreserved: true as const,
    liveHermesMutated: false as const,
    liveAppDbMutated: false as const,
    liveLedgerRewritten: false as const,
    authorityExpanded: false as const,
    tenantIsolationVerified: "NO" as const,
    complete,
    partial,
    blockedBy: ["TI-D6"],
  });
}

export function dryRunIsIdempotent(
  a: D5DryRunReport,
  b: D5DryRunReport,
): boolean {
  return (
    a.planHash === b.planHash &&
    a.idempotentKey === b.idempotentKey &&
    a.sourceHash === b.sourceHash
  );
}

export function validateReconcileDryRun(
  report: D5DryRunReport,
): { ok: boolean; failures: string[] } {
  const failures: string[] = [];
  if (report.wouldMutate !== false) failures.push("wouldMutate_must_be_false");
  if (report.simulated !== true) failures.push("must_be_simulated");
  if (report.migrationVersion !== D5_MIGRATION_VERSION) {
    failures.push("version_mismatch");
  }
  if (report.liveHermesMutated !== false) failures.push("live_hermes");
  if (report.liveAppDbMutated !== false) failures.push("live_app_db");
  if (report.liveLedgerRewritten !== false) failures.push("live_ledger");
  if (report.authorityExpanded !== false) failures.push("authority_expanded");
  if (report.partial && report.complete) {
    failures.push("partial_cannot_claim_complete");
  }
  return { ok: failures.length === 0, failures };
}

export function detectVersionMismatchFailClosed(
  current: string | null,
  expected: string,
): { ok: boolean; disposition: "fail_closed" | "ok" } {
  if (current == null || current === "" || current !== expected) {
    return { ok: false, disposition: "fail_closed" };
  }
  return { ok: true, disposition: "ok" };
}

export type D5ReconcileState =
  | "NOT_STARTED"
  | "DRY_RUN_ONLY"
  | "PARTIAL_RECONCILE"
  | "RECONCILE_REQUIRED"
  | "VERSION_MISMATCH_FAIL_CLOSED"
  | "COMPLETE_FIXTURE_ONLY";

export function detectD5ReconcileState(input: {
  hasDryRun?: boolean;
  partial?: boolean;
  versionMismatch?: boolean;
  mixedTrust?: boolean;
  crossTenant?: boolean;
  liveMutated?: boolean;
  completeFixture?: boolean;
}): D5ReconcileState {
  if (input.liveMutated) return "RECONCILE_REQUIRED";
  if (input.versionMismatch) return "VERSION_MISMATCH_FAIL_CLOSED";
  if (input.partial) return "PARTIAL_RECONCILE";
  if (input.mixedTrust || input.crossTenant) return "RECONCILE_REQUIRED";
  if (input.completeFixture) return "COMPLETE_FIXTURE_ONLY";
  if (input.hasDryRun) return "DRY_RUN_ONLY";
  return "NOT_STARTED";
}

export function partialReconcileDisposition(): "PARTIAL_RECONCILE" {
  return PARTIAL_RECONCILIATION_DESIGN.halfwayStopDispositions[0];
}

export function claimCompleteWhilePartial(partial: boolean): {
  ok: boolean;
  reason?: string;
} {
  if (partial) {
    return { ok: false, reason: "partial_cannot_claim_complete" };
  }
  return { ok: true };
}

/** Crash/restart: recompute from same inputs → same planHash. */
export function restartDeterministicReconcile(
  input: Parameters<typeof dryRunHistoricalReconcile>[0],
): { before: D5DryRunReport; after: D5DryRunReport; match: boolean } {
  const before = dryRunHistoricalReconcile(input);
  const after = dryRunHistoricalReconcile(input);
  return {
    before,
    after,
    match:
      before.planHash === after.planHash &&
      before.idempotentKey === after.idempotentKey,
  };
}

const processed = new Set<string>();

export function resetD5ReplayGuard(): void {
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
 * Write simulated reconcile plan outputs under fixture root only.
 * Never mutates source history files.
 */
export function writeSimulatedReconcilePlan(input: {
  fixtureRoot: string;
  report: D5DryRunReport;
  sourceRelative?: string;
}):
  | {
      ok: true;
      written: string[];
      sourceDestroyed: false;
      sourceHashUnchanged: boolean;
    }
  | { ok: false; reason: string } {
  if (isLiveDurablePath(input.fixtureRoot)) {
    return { ok: false, reason: "live_path_forbidden" };
  }

  let sourceHashBefore: string | null = null;
  if (input.sourceRelative) {
    const guard = assertWithinRoot(input.fixtureRoot, input.sourceRelative);
    if (!guard.ok) return { ok: false, reason: guard.reason };
    const src = path.join(input.fixtureRoot, input.sourceRelative);
    if (fs.existsSync(src)) {
      sourceHashBefore = crypto
        .createHash("sha256")
        .update(fs.readFileSync(src))
        .digest("hex");
    }
  }

  const written: string[] = [];
  const rel = path.posix.join("_migration", "reconcile-plan-report.json");
  const within = assertWithinRoot(input.fixtureRoot, rel);
  if (!within.ok) return { ok: false, reason: within.reason };
  const full = path.join(input.fixtureRoot, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(
    full,
    JSON.stringify(
      {
        schema: "rick.tenant-reconcile.plan-report.v1",
        migrationVersion: D5_MIGRATION_VERSION,
        planHash: input.report.planHash,
        dispositionCounts: input.report.dispositionCounts,
        complete: input.report.complete,
        partial: input.report.partial,
        fixtureOnly: true,
      },
      null,
      2,
    ),
    "utf8",
  );
  written.push(full);

  // Association receipts as separate files — never rewrite originals
  for (const receipt of input.report.associationReceipts) {
    const rRel = path.posix.join(
      "_migration",
      "association-receipts",
      `${receipt.receiptId}.json`,
    );
    const rGuard = assertWithinRoot(input.fixtureRoot, rRel);
    if (!rGuard.ok) return { ok: false, reason: rGuard.reason };
    const rFull = path.join(input.fixtureRoot, rRel);
    fs.mkdirSync(path.dirname(rFull), { recursive: true });
    fs.writeFileSync(rFull, JSON.stringify(receipt, null, 2), "utf8");
    written.push(rFull);
  }

  let sourceHashUnchanged = true;
  if (input.sourceRelative && sourceHashBefore) {
    const src = path.join(input.fixtureRoot, input.sourceRelative);
    const after = crypto
      .createHash("sha256")
      .update(fs.readFileSync(src))
      .digest("hex");
    sourceHashUnchanged = after === sourceHashBefore;
  }

  return {
    ok: true,
    written,
    sourceDestroyed: false,
    sourceHashUnchanged,
  };
}

export function d5DryRunDesign() {
  return DRY_RUN_DESIGN;
}
export function d5VersioningDesign() {
  return VERSIONING_DESIGN;
}
export function d5RollbackAccessDesign() {
  return ROLLBACK_ACCESS_DESIGN;
}
