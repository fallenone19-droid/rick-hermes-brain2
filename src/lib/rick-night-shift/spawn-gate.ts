/**
 * Night Shift resume-before-spawn + discovery-guard admission gate.
 * Composes fingerprint matching with existing worker/branch/PR/review reuse.
 */
import {
  matchDiscoveryAgainstCompleted,
  type DiscoveryCandidateInput,
} from "./completed-fingerprints";
import type { SpawnGateInput, SpawnGateResult } from "./task-types";
import { findActiveLeaseForTask } from "./worker-lease";

/**
 * RESUME BEFORE SPAWN.
 * Never create duplicate worker/task/PR/review/repair when durable work exists.
 */
export function evaluateSpawnGate(input: SpawnGateInput): SpawnGateResult {
  const candidate: DiscoveryCandidateInput = {
    taskId: input.taskId,
    relatedPr: input.relatedPr,
    problemSignature: input.problemSignature,
    rootCauseSignature: input.rootCauseSignature,
    affectedFiles: input.affectedFiles,
    diagnostics: input.diagnostics,
    provesRegression: input.provesRegression,
  };

  const disposition = matchDiscoveryAgainstCompleted(candidate);

  if (disposition.disposition === "PARKED_HUMAN") {
    return {
      action: "PARK_HUMAN",
      reason: disposition.detail,
      matchedFingerprintId: disposition.matchedFingerprintId,
      resumeWorkerId: null,
      disposition: disposition.disposition,
    };
  }

  if (
    disposition.disposition === "ALREADY_COMPLETED" ||
    disposition.disposition === "NO_ACTION"
  ) {
    return {
      action: "SKIP_ALREADY_DONE",
      reason: disposition.detail,
      matchedFingerprintId: disposition.matchedFingerprintId,
      resumeWorkerId: null,
      disposition: disposition.disposition,
    };
  }

  if (disposition.disposition === "ALREADY_ACTIVE") {
    return {
      action: "RESUME",
      reason: disposition.detail,
      matchedFingerprintId: disposition.matchedFingerprintId,
      resumeWorkerId: input.existingWorkerId || null,
      disposition: disposition.disposition,
    };
  }

  // REAL_REGRESSION or NEW_ORDINARY_CANDIDATE — still prefer resume over spawn
  if (input.existingFingerprintId && !input.provesRegression) {
    return {
      action: "SKIP_ALREADY_DONE",
      reason: `existing completion fingerprint ${input.existingFingerprintId}`,
      matchedFingerprintId: input.existingFingerprintId,
      resumeWorkerId: null,
      disposition: "ALREADY_COMPLETED",
    };
  }

  if (input.existingWorkerId) {
    return {
      action: "RESUME",
      reason: `reuse existing worker ${input.existingWorkerId}`,
      matchedFingerprintId: disposition.matchedFingerprintId,
      resumeWorkerId: input.existingWorkerId,
      disposition: disposition.disposition,
    };
  }

  if (input.activeLease && input.activeLease.leaseState === "ACTIVE") {
    const now = input.nowMs ?? Date.now();
    if (Date.parse(input.activeLease.expiresAt) > now) {
      return {
        action: "RESUME",
        reason: `active lease owned by ${input.activeLease.ownerWorkerId}`,
        matchedFingerprintId: disposition.matchedFingerprintId,
        resumeWorkerId: input.activeLease.ownerWorkerId,
        disposition: disposition.disposition,
      };
    }
  }

  if (input.existingBranch || input.existingPr || input.existingReviewId) {
    return {
      action: "RESUME",
      reason: [
        input.existingBranch ? `branch=${input.existingBranch}` : null,
        input.existingPr ? `pr=#${input.existingPr}` : null,
        input.existingReviewId ? `review=${input.existingReviewId}` : null,
      ]
        .filter(Boolean)
        .join("; "),
      matchedFingerprintId: disposition.matchedFingerprintId,
      resumeWorkerId: null,
      disposition: disposition.disposition,
    };
  }

  if (
    disposition.disposition === "NEW_ORDINARY_CANDIDATE" ||
    disposition.disposition === "REAL_REGRESSION"
  ) {
    return {
      action: "SPAWN",
      reason: disposition.detail || disposition.disposition,
      matchedFingerprintId: disposition.matchedFingerprintId,
      resumeWorkerId: null,
      disposition: disposition.disposition,
    };
  }

  return {
    action: "BLOCK",
    reason: `unhandled disposition ${disposition.disposition}`,
    matchedFingerprintId: disposition.matchedFingerprintId,
    resumeWorkerId: null,
    disposition: disposition.disposition,
  };
}

/** Convenience: resolve active lease from session lease list then evaluate. */
export function evaluateSpawnGateWithLeases(
  input: SpawnGateInput & {
    leases: Parameters<typeof findActiveLeaseForTask>[0];
  },
): SpawnGateResult {
  const active = findActiveLeaseForTask(
    input.leases,
    input.taskId,
    input.nowMs,
  );
  return evaluateSpawnGate({ ...input, activeLease: active });
}
