/**
 * Post-stage safe auto-progression (Stage 2.2).
 * After PASS + OpenAI APPROVE + deterministic validation → evaluate next PLANNED.
 */
import { createHash } from "node:crypto";
import {
  evaluateAutoApprovalEligibility,
  hashRoadmap,
  hashStageSpec,
} from "./auto-approval-policy";
import { issueAutoApproval } from "./auto-approval";
import type { BuildRoadmap, RoadmapStage, StopPacket } from "./contracts";
import { loadStageSpec } from "./persistence";
import { getStage, nextPlannedStage } from "./roadmap";
import { notifyAutoApprovalDenied } from "./stage22-notify";
import type { DiscordNotifier } from "./discord-notifier";

export type ProgressionResult = {
  nextStageId: string | null;
  autoApproval: "eligible" | "denied" | "not_evaluated" | "issued" | "replay";
  reasons: string[];
  blockingGates: string[];
  approvalId: string | null;
  roadmap: BuildRoadmap;
  mayAutoContinue: boolean;
};

export async function trySafeAutoProgression(opts: {
  roadmap: BuildRoadmap;
  completedStageId: string;
  priorReviewDecision: string;
  priorReviewId: string | null;
  deterministicValidationStatus: string;
  unresolvedHighCritical?: boolean;
  sourceCommit: string | null;
  unexpectedDirty: boolean;
  packet?: StopPacket | null;
  silentNotify?: boolean;
  notifier?: DiscordNotifier;
}): Promise<ProgressionResult> {
  const next = nextPlannedStage(opts.roadmap, opts.completedStageId);
  if (!next) {
    return {
      nextStageId: null,
      autoApproval: "not_evaluated",
      reasons: ["No next PLANNED canonical stage"],
      blockingGates: [],
      approvalId: null,
      roadmap: opts.roadmap,
      mayAutoContinue: false,
    };
  }

  // Never invent / never touch these
  if (
    next.id === "books-stage7" ||
    next.id === "learning-system-phase-a" ||
    next.id === "learning-system-phase-b" ||
    next.id.startsWith("books-stage8")
  ) {
    return {
      nextStageId: next.id,
      autoApproval: "denied",
      reasons: [`Hard refuse auto-approval for ${next.id}`],
      blockingGates: ["HARD_REFUSE_STAGE"],
      approvalId: null,
      roadmap: opts.roadmap,
      mayAutoContinue: false,
    };
  }

  const stageSpec = await loadStageSpec(next.id);
  const roadmapHash = hashRoadmap(opts.roadmap);
  const stageSpecHash = hashStageSpec(stageSpec);
  const prior = getStage(opts.roadmap, opts.completedStageId);

  const eligibility = evaluateAutoApprovalEligibility({
    roadmap: opts.roadmap,
    stage: next,
    stageSpec,
    priorStageId: opts.completedStageId,
    priorStageStatus: prior?.status || null,
    priorReviewDecision: opts.priorReviewDecision,
    priorReviewId: opts.priorReviewId,
    deterministicValidationStatus: opts.deterministicValidationStatus,
    unresolvedHighCritical: Boolean(opts.unresolvedHighCritical),
    roadmapHash,
    expectedRoadmapHash: roadmapHash,
    stageSpecHash,
    expectedStageSpecHash: stageSpecHash,
    sourceCommit: opts.sourceCommit,
    expectedSourceCommit: opts.sourceCommit,
    unexpectedDirty: opts.unexpectedDirty,
  });

  if (!eligibility.eligible) {
    if (!opts.silentNotify) {
      const deliveryKey = createHash("sha256")
        .update(
          [
            "auto-approval-denied",
            next.id,
            eligibility.blockingGates.join(","),
            opts.sourceCommit || "",
          ].join("|"),
        )
        .digest("hex");
      await notifyAutoApprovalDenied({
        stageId: next.id,
        reason: eligibility.reasons[0] || "policy denied",
        blockingGates: eligibility.blockingGates,
        deliveryKey,
        notifier: opts.notifier,
      });
    }
    return {
      nextStageId: next.id,
      autoApproval: "denied",
      reasons: eligibility.reasons,
      blockingGates: eligibility.blockingGates,
      approvalId: null,
      roadmap: opts.roadmap,
      mayAutoContinue: false,
    };
  }

  const issued = await issueAutoApproval({
    roadmap: opts.roadmap,
    eligibility,
    priorStageId: opts.completedStageId,
    priorReviewId: opts.priorReviewId,
    deterministicValidationId: opts.deterministicValidationStatus,
  });

  if (!issued.ok || !issued.roadmap) {
    return {
      nextStageId: next.id,
      autoApproval: "denied",
      reasons: [issued.detail],
      blockingGates: ["ISSUE_FAILED"],
      approvalId: null,
      roadmap: opts.roadmap,
      mayAutoContinue: false,
    };
  }

  const approved = getStage(issued.roadmap, next.id);
  const mayAutoContinue = Boolean(
    approved &&
      approved.status === "APPROVED" &&
      approved.allowedAutoContinue === true &&
      approved.requiresHumanReview !== true &&
      approved.moneyGate !== true &&
      approved.id !== "books-stage7" &&
      approved.id !== "learning-system-phase-a",
  );

  return {
    nextStageId: next.id,
    autoApproval: issued.idempotentReplay ? "replay" : "issued",
    reasons: eligibility.reasons,
    blockingGates: [],
    approvalId: issued.record?.approvalId || null,
    roadmap: issued.roadmap,
    mayAutoContinue,
  };
}

export function stageBranchName(stage: RoadmapStage, runId: string): string {
  const short = runId.replace(/^run_/, "").slice(0, 12);
  return `rick/dev/${stage.id}-${short}`.toLowerCase().replace(/[^a-z0-9/_-]/g, "-");
}
