/**
 * Night Shift failure-mode fixtures (deterministic, no live I/O side effects).
 * Prefer reusable infrastructure over one-off tests.
 */
import { createHash } from "node:crypto";
import os from "node:os";
import path from "node:path";

export type FailureModeKind =
  | "crash_after_claim"
  | "crash_after_approve"
  | "crash_before_fingerprint"
  | "crash_during_handoff"
  | "partial_write"
  | "stale_hash"
  | "openai_timeout"
  | "api_timeout"
  | "merge_conflict"
  | "corrupted_state"
  | "invalid_receipt"
  | "duplicate_event"
  | "lost_worker"
  | "unknown_effect"
  | "reconcile_required";

export type FailureModeFixture = {
  kind: FailureModeKind;
  taskId: string;
  /** What durable checkpoint exists after the failure. */
  checkpoint: Record<string, unknown>;
  /** Required recovery disposition. */
  recovery: "RESUME" | "REPAIR" | "RECONCILE_REQUIRED" | "NO_BLIND_RETRY";
  blindRetryAllowed: false;
  detail: string;
};

export function buildFailureFixture(
  kind: FailureModeKind,
  taskId: string,
): FailureModeFixture {
  const base = {
    taskId,
    blindRetryAllowed: false as const,
  };

  switch (kind) {
    case "crash_after_claim":
      return {
        ...base,
        kind,
        checkpoint: {
          leaseState: "ACTIVE",
          phase: "IMPLEMENT",
          claimedAt: "2026-09-18T22:00:00.000Z",
          workApplied: false,
        },
        recovery: "RESUME",
        detail: "lease held; no mutation yet — resume same owner",
      };
    case "crash_after_approve":
      return {
        ...base,
        kind,
        checkpoint: {
          leaseState: "ACTIVE",
          phase: "APPROVE",
          openaiDecision: "APPROVE",
          reviewedDiffHash: "reviewed_hash_fixed",
          finalDiffHash: "reviewed_hash_fixed",
          mergeAttempted: false,
        },
        recovery: "RESUME",
        detail:
          "APPROVE receipt durable — resume merge/hash validation; do not re-review or mutate reviewed tip",
      };
    case "crash_before_fingerprint":
      return {
        ...base,
        kind,
        checkpoint: {
          leaseState: "ACTIVE",
          phase: "POSTMERGE",
          mergeCommit: "merge_commit_sha",
          fingerprintWritten: false,
        },
        recovery: "RESUME",
        detail:
          "merge durable — resume fingerprint write only; no duplicate merge",
      };
    case "crash_during_handoff":
      return {
        ...base,
        kind,
        checkpoint: {
          leaseState: "ACTIVE",
          phase: "HANDOFF",
          handoffPartialWrite: true,
          handoffCanonicalPath:
            "rick/reviews/night-shift/RICK_NIGHT_SHIFT_HANDOFF__IN_PROGRESS.md",
        },
        recovery: "REPAIR",
        detail:
          "discard partial handoff temp; rewrite from durable checkpoint without falsifying reviewed hashes",
      };
    case "partial_write":
      return {
        ...base,
        kind,
        checkpoint: {
          // Portable across Linux cloud + Windows Hermes host
          tempPath: path.join(os.tmpdir(), `ns_${taskId}.partial`),
          durablePath: null,
          bytesWritten: 12,
          expectedBytes: 100,
        },
        recovery: "REPAIR",
        detail: "discard partial temp; rewrite from checkpoint",
      };
    case "stale_hash":
      return {
        ...base,
        kind,
        checkpoint: {
          reviewedDiffHash: "aaa",
          finalDiffHash: "bbb",
          currentPrDiffHash: "bbb",
        },
        recovery: "NO_BLIND_RETRY",
        detail: "hash mismatch — re-review required; do not merge",
      };
    case "openai_timeout":
      return {
        ...base,
        kind,
        checkpoint: {
          reviewSubmitted: true,
          reviewId: null,
          decision: null,
        },
        recovery: "RESUME",
        detail: "retry review once from same packet hash; no duplicate mutation",
      };
    case "api_timeout":
      return {
        ...base,
        kind,
        checkpoint: { lastSuccessfulEvent: "TEST_COMPLETED" },
        recovery: "RESUME",
        detail: "resume from last durable event",
      };
    case "merge_conflict":
      return {
        ...base,
        kind,
        checkpoint: {
          mergeAttempted: true,
          mergeCommit: null,
          conflictPaths: ["package.json"],
        },
        recovery: "REPAIR",
        detail: "same-candidate repair; retest; re-review",
      };
    case "corrupted_state":
      return {
        ...base,
        kind,
        checkpoint: { schema: null, parseError: true },
        recovery: "RECONCILE_REQUIRED",
        detail: "unknown durable state integrity — human reconcile",
      };
    case "invalid_receipt":
      return {
        ...base,
        kind,
        checkpoint: { receiptId: "bad", verified: false },
        recovery: "NO_BLIND_RETRY",
        detail: "reject claim; do not treat as PASS",
      };
    case "duplicate_event":
      return {
        ...base,
        kind,
        checkpoint: {
          eventId: "evt_dup",
          alreadyProcessed: true,
        },
        recovery: "NO_BLIND_RETRY",
        detail: "idempotent ignore duplicate callback",
      };
    case "lost_worker":
      return {
        ...base,
        kind,
        checkpoint: {
          leaseState: "EXPIRED",
          ownerWorkerId: "nsw_lost",
        },
        recovery: "RESUME",
        detail: "reclaim stale lease; single new owner",
      };
    case "unknown_effect":
      return {
        ...base,
        kind,
        checkpoint: {
          claimed: true,
          externalEffectUnknown: true,
        },
        recovery: "RECONCILE_REQUIRED",
        detail: "unknown effect ⇒ RECONCILE_REQUIRED; no blind retry",
      };
    case "reconcile_required":
      return {
        ...base,
        kind,
        checkpoint: { reason: "explicit_reconcile" },
        recovery: "RECONCILE_REQUIRED",
        detail: "stop autonomous mutation until reconciled",
      };
    default: {
      const _exhaustive: never = kind;
      throw new Error(`unknown failure mode: ${_exhaustive}`);
    }
  }
}

export function allFailureModeKinds(): FailureModeKind[] {
  return [
    "crash_after_claim",
    "crash_after_approve",
    "crash_before_fingerprint",
    "crash_during_handoff",
    "partial_write",
    "stale_hash",
    "openai_timeout",
    "api_timeout",
    "merge_conflict",
    "corrupted_state",
    "invalid_receipt",
    "duplicate_event",
    "lost_worker",
    "unknown_effect",
    "reconcile_required",
  ];
}

/** Simulate applying recovery policy — never blind-retries unknown effects. */
export function applyFailureRecovery(fixture: FailureModeFixture): {
  ok: boolean;
  action: string;
  blindRetry: boolean;
} {
  if (fixture.blindRetryAllowed) {
    return { ok: false, action: "REJECT_POLICY", blindRetry: true };
  }
  if (fixture.recovery === "RECONCILE_REQUIRED") {
    return { ok: true, action: "RECONCILE_REQUIRED", blindRetry: false };
  }
  if (fixture.recovery === "NO_BLIND_RETRY") {
    return { ok: true, action: "HALT_RETRY", blindRetry: false };
  }
  return { ok: true, action: fixture.recovery, blindRetry: false };
}

export function fixtureDigest(fixture: FailureModeFixture): string {
  return createHash("sha256")
    .update(JSON.stringify(fixture))
    .digest("hex")
    .slice(0, 16);
}
