/**
 * Supervisor-driven revision loop — Rick repairs; supervisor re-reviews.
 */
import type {
  SupervisorPersistedState,
  SupervisorReviewPacket,
  SupervisorReviewResult,
} from "./types";
import { evaluateExternalPass } from "./external-pass";
import {
  reviewWithSupervisor,
  type ReviewWithSupervisorOpts,
} from "./supervisor";
import {
  saveSupervisorState,
  saveSupervisorReviewRecord,
} from "./persistence";
import { persistSupervisorReceipt } from "./receipts";

export type RevisionLoopResult = {
  ok: boolean;
  cycles: number;
  finalReview: SupervisorReviewResult | null;
  finalPacket: SupervisorReviewPacket;
  externalPass: boolean;
  exhausted: boolean;
  state: SupervisorPersistedState;
  history: SupervisorReviewResult[];
};

export async function runSupervisorRevisionLoop(opts: {
  initialPacket: SupervisorReviewPacket;
  state: SupervisorPersistedState;
  repairFn?: (args: {
    packet: SupervisorReviewPacket;
    review: SupervisorReviewResult;
    cycle: number;
  }) => Promise<SupervisorReviewPacket> | SupervisorReviewPacket;
  reviewOpts?: Omit<ReviewWithSupervisorOpts, "packet">;
}): Promise<RevisionLoopResult> {
  const state = { ...opts.state };
  let packet = opts.initialPacket;
  const history: SupervisorReviewResult[] = [];
  const max = state.maxRevisionCycles;
  let exhausted = false;
  let finalReview: SupervisorReviewResult | null = null;

  state.currentStageId = packet.stageId;
  state.executionStatus = "COMPLETE";
  state.supervisorStatus = "PENDING_REVIEW";
  state.externalStageStatus = "NOT_PASS";

  for (let cycle = 0; cycle <= max; cycle++) {
    state.reviewCycle = cycle;
    const review = await reviewWithSupervisor({
      packet,
      ...(opts.reviewOpts || {}),
    });
    history.push(review);
    finalReview = review;
    await saveSupervisorReviewRecord(review.reviewId, { packet, review });

    state.latestReviewId = review.reviewId;
    state.latestReviewedDiffHash = review.reviewedDiffHash;
    state.latestDecision = review.decision;

    if (review.decision === "APPROVE") {
      const verdict = evaluateExternalPass({
        packet,
        review,
        currentDiffHash: packet.diffHash,
      });
      state.supervisorStatus = "APPROVED";
      state.externalStageStatus = verdict.ok ? "PASS" : "NOT_PASS";
      state.revisionInstructions = null;
      await saveSupervisorState(state);
      await persistSupervisorReceipt({
        stageId: packet.stageId,
        executionStatus: "COMPLETE",
        supervisorStatus: state.supervisorStatus,
        externalStageStatus: state.externalStageStatus,
        reviewId: review.reviewId,
        reviewedDiffHash: review.reviewedDiffHash,
        decision: review.decision,
        evidence: verdict.reasons,
      });
      return {
        ok: verdict.ok,
        cycles: cycle,
        finalReview: review,
        finalPacket: packet,
        externalPass: verdict.ok,
        exhausted: false,
        state,
        history,
      };
    }

    if (review.decision === "BLOCK" || review.decision === "ESCALATE") {
      const providerUnavailable =
        review.issues.some(
          (i) => i.code === "OPENAI_SUPERVISOR_UNAVAILABLE",
        ) || review.nextAction === "PERSIST_RECOVERABLE_AND_WAIT";
      state.supervisorStatus = providerUnavailable
        ? "PROVIDER_UNAVAILABLE"
        : review.decision === "BLOCK"
          ? "BLOCKED"
          : "ESCALATED";
      state.externalStageStatus =
        review.decision === "BLOCK" ? "BLOCKED" : "NOT_PASS";
      state.revisionInstructions = {
        issues: review.issues,
        requiredChanges: review.requiredChanges,
        requiredRetests: review.requiredRetests,
      };
      await saveSupervisorState(state);
      await persistSupervisorReceipt({
        stageId: packet.stageId,
        executionStatus: "COMPLETE",
        supervisorStatus: state.supervisorStatus,
        externalStageStatus: state.externalStageStatus,
        reviewId: review.reviewId,
        reviewedDiffHash: review.reviewedDiffHash,
        decision: review.decision,
        evidence: [review.summary],
      });
      return {
        ok: false,
        cycles: cycle,
        finalReview: review,
        finalPacket: packet,
        externalPass: false,
        exhausted: false,
        state,
        history,
      };
    }

    // REVISE
    state.supervisorStatus = "REVISE_REQUIRED";
    state.revisionInstructions = {
      issues: review.issues,
      requiredChanges: review.requiredChanges,
      requiredRetests: review.requiredRetests,
    };
    await saveSupervisorState(state);

    if (cycle >= max) {
      exhausted = true;
      state.supervisorStatus = "ESCALATED";
      state.latestDecision = "ESCALATE";
      await saveSupervisorState(state);
      await persistSupervisorReceipt({
        stageId: packet.stageId,
        executionStatus: "COMPLETE",
        supervisorStatus: "ESCALATED",
        externalStageStatus: "NOT_PASS",
        reviewId: review.reviewId,
        reviewedDiffHash: review.reviewedDiffHash,
        decision: "ESCALATE",
        evidence: ["Revision budget exhausted"],
      });
      break;
    }

    if (!opts.repairFn) {
      await persistSupervisorReceipt({
        stageId: packet.stageId,
        executionStatus: "COMPLETE",
        supervisorStatus: "REVISE_REQUIRED",
        externalStageStatus: "NOT_PASS",
        reviewId: review.reviewId,
        reviewedDiffHash: review.reviewedDiffHash,
        decision: "REVISE",
        evidence: review.requiredChanges,
      });
      return {
        ok: false,
        cycles: cycle,
        finalReview: review,
        finalPacket: packet,
        externalPass: false,
        exhausted: false,
        state,
        history,
      };
    }

    packet = await opts.repairFn({ packet, review, cycle });
    state.latestReviewedDiffHash = null;
    state.latestReviewId = null;
  }

  return {
    ok: false,
    cycles: history.length,
    finalReview,
    finalPacket: packet,
    externalPass: false,
    exhausted,
    state,
    history,
  };
}
