/**
 * Post-merge failure handling — fail closed, no silent continue.
 */
import type { PostMergeFailureAction } from "./types";

export function handlePostMergeVerificationFailure(opts: {
  reason: string;
  escalate?: boolean;
}): PostMergeFailureAction {
  return {
    markStagePass: false,
    beginNextStage: false,
    controllerOutcome: opts.escalate ? "ESCALATE" : "BLOCK",
    notifyMichael: true,
    preserveReceipts: true,
    silentRetryDestructive: false,
    autoDestructiveRollback: false,
    reason: opts.reason,
  };
}

export function handlePostMergeVerificationSuccess(opts: {
  mergeCommit: string;
  reviewedDiffHash: string;
  landedDiffHash: string;
}): {
  markStagePassAllowed: boolean;
  beginNextStageAllowed: boolean;
  reason: string;
} {
  if (opts.reviewedDiffHash !== opts.landedDiffHash) {
    return {
      markStagePassAllowed: false,
      beginNextStageAllowed: false,
      reason: "landed_hash_mismatch",
    };
  }
  if (!opts.mergeCommit) {
    return {
      markStagePassAllowed: false,
      beginNextStageAllowed: false,
      reason: "missing_merge_commit",
    };
  }
  return {
    markStagePassAllowed: true,
    beginNextStageAllowed: true,
    reason: "post_merge_verified",
  };
}
