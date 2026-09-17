/**
 * Idempotency — same recoveryId+source+target is idempotent.
 * Conflicting or unknown prior state → RECONCILE_REQUIRED.
 */
import type {
  IdempotencyOutcome,
  RecoveryRecord,
  RecoveryStatus,
} from "./types";

export type IdempotencyKey = {
  recoveryId: string;
  sourceHash: string;
  targetKind: string;
  targetPath: string;
};

export type IdempotencyStore = {
  byKey: Map<string, RecoveryRecord>;
};

export function createIdempotencyStore(): IdempotencyStore {
  return { byKey: new Map() };
}

export function makeIdempotencyKey(key: IdempotencyKey): string {
  return [key.recoveryId, key.sourceHash, key.targetKind, key.targetPath].join(
    "|",
  );
}

export type IdempotencyDecision = {
  outcome: IdempotencyOutcome;
  status: RecoveryStatus;
  prior?: RecoveryRecord;
  detail: string;
};

/**
 * Decide whether a recovery attempt may proceed.
 * - Exact same key + matching prior outcome → IDEMPOTENT_HIT
 * - Same recoveryId but different source/target → RECONCILE_REQUIRED
 * - Unknown incomplete prior → RECONCILE_REQUIRED
 * - No prior → EXECUTED (caller may proceed)
 */
export function decideIdempotency(
  store: IdempotencyStore,
  key: IdempotencyKey,
  opts?: { proposedSourceHash?: string; proposedTargetPath?: string },
): IdempotencyDecision {
  const exact = makeIdempotencyKey(key);
  const priorExact = store.byKey.get(exact);

  if (priorExact) {
    if (
      priorExact.status === "VALIDATION_PASS" ||
      priorExact.status === "FIXTURE_ONLY"
    ) {
      return {
        outcome: "IDEMPOTENT_HIT",
        status: priorExact.status,
        prior: priorExact,
        detail: "same recoveryId+source+target already recorded",
      };
    }
    if (
      priorExact.status === "PARTIAL_RECOVERY" ||
      priorExact.status === "VALIDATING" ||
      priorExact.status === "UNKNOWN"
    ) {
      return {
        outcome: "RECONCILE_REQUIRED",
        status: "RECONCILE_REQUIRED",
        prior: priorExact,
        detail: "unknown/incomplete prior state",
      };
    }
  }

  // Same recoveryId with different source or target → conflict
  for (const [k, rec] of store.byKey) {
    if (rec.recoveryId !== key.recoveryId) continue;
    if (k === exact) continue;
    const sourceDiff = rec.sourceHash !== key.sourceHash;
    const targetDiff =
      rec.target.kind !== key.targetKind || rec.target.path !== key.targetPath;
    if (sourceDiff || targetDiff) {
      return {
        outcome: "RECONCILE_REQUIRED",
        status: "RECONCILE_REQUIRED",
        prior: rec,
        detail: "conflicting recoveryId with different source/target",
      };
    }
  }

  // Explicit unknown marker
  if (
    opts?.proposedSourceHash === "UNKNOWN" ||
    key.sourceHash === "UNKNOWN"
  ) {
    return {
      outcome: "RECONCILE_REQUIRED",
      status: "RECONCILE_REQUIRED",
      detail: "unknown source hash",
    };
  }

  return {
    outcome: "EXECUTED",
    status: "READY_FOR_VALIDATION",
    detail: "no prior — may execute fixture validation",
  };
}

export function rememberIdempotent(
  store: IdempotencyStore,
  key: IdempotencyKey,
  record: RecoveryRecord,
): void {
  store.byKey.set(makeIdempotencyKey(key), record);
}
