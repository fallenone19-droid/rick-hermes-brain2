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
import { loadCheckpoint, loadStageSpec } from "./persistence";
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

export type WakeAutoApprovalResult = ProgressionResult & {
  priorStageId: string | null;
  evaluated: boolean;
};

/**
 * Wake-time safe auto-approval (Stage 2.3.1).
 *
 * When a wake has no APPROVED work / pending review / pending approval /
 * recoverable resume, still inspect the exact next canonical PLANNED stage
 * and apply the deterministic Stage 2.2 auto-approval policy before NO_WORK.
 *
 * Chat history is NOT evidence. Prior PASS + reviewApproved on the completed
 * stage (checkpoint / roadmap) is the authority for prior review decision.
 */
export async function tryWakeAutoApproval(opts: {
  roadmap: BuildRoadmap;
  sourceCommit: string | null;
  unexpectedDirty: boolean;
  silentNotify?: boolean;
  notifier?: DiscordNotifier;
}): Promise<WakeAutoApprovalResult> {
  const empty = (
    partial: Partial<WakeAutoApprovalResult> &
      Pick<WakeAutoApprovalResult, "autoApproval" | "reasons">,
  ): WakeAutoApprovalResult => ({
    nextStageId: null,
    blockingGates: [],
    approvalId: null,
    roadmap: opts.roadmap,
    mayAutoContinue: false,
    priorStageId: null,
    evaluated: false,
    ...partial,
  });

  const checkpoint = await loadCheckpoint();
  let prior: RoadmapStage | null = null;
  if (checkpoint?.lastStage) {
    const fromCp = getStage(opts.roadmap, checkpoint.lastStage);
    if (
      fromCp &&
      (fromCp.status === "PASS" || fromCp.status === "COMPLETE") &&
      (checkpoint.lastStatus === "PASS" ||
        checkpoint.lastStatus === "COMPLETE" ||
        checkpoint.lastStatus == null)
    ) {
      prior = fromCp;
    }
  }
  if (!prior) {
    const completed = opts.roadmap.stages
      .filter((s) => s.status === "PASS" || s.status === "COMPLETE")
      .sort((a, b) => b.sequence - a.sequence);
    prior = completed[0] || null;
  }
  if (!prior) {
    return empty({
      autoApproval: "not_evaluated",
      reasons: ["No prior PASS/COMPLETE stage for wake auto-approval"],
    });
  }

  const next = nextPlannedStage(opts.roadmap, prior.id);
  if (!next) {
    return empty({
      autoApproval: "not_evaluated",
      reasons: [`No next PLANNED stage after ${prior.id}`],
      priorStageId: prior.id,
      evaluated: true,
    });
  }

  const priorReviewDecision = prior.reviewApproved === true ? "APPROVE" : null;
  if (priorReviewDecision !== "APPROVE") {
    return empty({
      nextStageId: next.id,
      autoApproval: "denied",
      reasons: [
        `Prior stage ${prior.id} lacks reviewApproved=true — wake auto-approval refused`,
      ],
      blockingGates: ["PRIOR_REVIEW_NOT_APPROVE"],
      priorStageId: prior.id,
      evaluated: true,
    });
  }

  const priorReviewId =
    checkpoint?.lastRunId ||
    extractReviewIdFromNotes(prior.notes) ||
    `prior-pass:${prior.id}`;

  const prog = await trySafeAutoProgression({
    roadmap: opts.roadmap,
    completedStageId: prior.id,
    priorReviewDecision,
    priorReviewId,
    deterministicValidationStatus: "APPROVE",
    sourceCommit: opts.sourceCommit,
    unexpectedDirty: opts.unexpectedDirty,
    silentNotify: opts.silentNotify,
    notifier: opts.notifier,
  });

  return {
    ...prog,
    priorStageId: prior.id,
    evaluated: true,
  };
}

function extractReviewIdFromNotes(notes: string | undefined | null): string | null {
  if (!notes) return null;
  const m = notes.match(/\b(rev_[a-z0-9]+|review_[a-z0-9]+)\b/i);
  return m ? m[1]! : null;
}
