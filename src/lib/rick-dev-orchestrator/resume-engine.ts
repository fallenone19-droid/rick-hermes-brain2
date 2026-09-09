/**
 * Deterministic resume engine — chat history is NOT the source of truth.
 * Returns exactly one next action for an automation wake.
 */
import type { BuildRoadmap } from "./contracts";
import type { AutomationState } from "./automation-state";
import { loadPendingApproval } from "./pending-approval";
import { isReviewResumable, loadPendingReview } from "./pending-review";
import { loadResumeState } from "./quota-recovery";
import { nextApprovedStage, getStage } from "./roadmap";
import type { RepoFreshnessResult } from "./repo-freshness";
import { loadDevelopmentOutput } from "./development-output";

export type ResumeDecision =
  | { action: "NO_WORK"; detail: string }
  | { action: "START_APPROVED_STAGE"; stageId: string; detail: string }
  | { action: "RESUME_RUNNING_STAGE"; stageId: string; detail: string }
  | { action: "RESUME_VERIFICATION"; stageId: string; detail: string }
  | { action: "RESUME_OPENAI_REVIEW"; stageId: string; reviewId: string | null; detail: string }
  | { action: "WAIT_FOR_APPROVAL"; stageId: string | null; approvalId: string | null; detail: string }
  | { action: "WAIT_FOR_MERGE"; stageId: string | null; prId: string | null; detail: string }
  | { action: "RECONCILE_MERGE"; stageId: string | null; prId: string | null; detail: string }
  | { action: "RETRY_RECOVERABLE"; stageId: string | null; reason: string; detail: string }
  | { action: "STOP_BLOCKED"; reason: string; detail: string }
  | { action: "STOP_HUMAN_REVIEW_REQUIRED"; stageId: string | null; detail: string }
  | { action: "REQUEST_APPROVAL"; stageId: string; detail: string };

export async function decideResumeAction(opts: {
  roadmap: BuildRoadmap;
  automation: AutomationState;
  freshness: RepoFreshnessResult;
  /** Optional: request approval for this planned stage when no approved work */
  plannedStageNeedingApproval?: string | null;
}): Promise<ResumeDecision> {
  const { roadmap, automation, freshness } = opts;

  if (!freshness.ok) {
    if (freshness.reason === "WORKTREE_DIRTY") {
      return {
        action: "STOP_BLOCKED",
        reason: "WORKTREE_DIRTY",
        detail: `Dirty worktree — refuse destructive sync. files=${freshness.dirtyFiles.slice(0, 5).join(",")}`,
      };
    }
    if (
      freshness.reason === "NETWORK_TEMPORARY" ||
      freshness.reason === "STALE_CHECKOUT"
    ) {
      return {
        action: "RETRY_RECOVERABLE",
        stageId: automation.currentStageId,
        reason: freshness.reason,
        detail: freshness.reason,
      };
    }
    return {
      action: "STOP_BLOCKED",
      reason: freshness.reason || "UNKNOWN_CONSEQUENTIAL_STATE",
      detail: freshness.reason || "freshness failed",
    };
  }

  // Books Stage 7 must never be started by this engine unless explicitly APPROVED
  // (and this Stage 2 work forbids executing it entirely during implementation).
  const books7 = getStage(roadmap, "books-stage7");
  if (books7?.status === "APPROVED") {
    // Still refuse during Stage 2 soak/automation implementation unless env override
    if (process.env.RICK_ALLOW_BOOKS_STAGE7 !== "1") {
      return {
        action: "STOP_BLOCKED",
        reason: "BOOKS_STAGE_7_GUARD",
        detail:
          "Books Stage 7 is APPROVED in roadmap but Development Automation Stage 2 refuses execution (guard).",
      };
    }
  }

  const resume = await loadResumeState();
  if (resume) {
    return {
      action: "RETRY_RECOVERABLE",
      stageId: resume.stageId,
      reason: resume.kind,
      detail: `Quota/resume-state present for ${resume.stageId} (${resume.kind})`,
    };
  }

  if (automation.state === "HUMAN_REVIEW_REQUIRED") {
    return {
      action: "STOP_HUMAN_REVIEW_REQUIRED",
      stageId: automation.currentStageId,
      detail: automation.pausedReason || "HUMAN_REVIEW_REQUIRED",
    };
  }

  if (automation.state === "BLOCKED" || automation.state === "FAILED") {
    return {
      action: "STOP_BLOCKED",
      reason: automation.pausedReason || automation.state,
      detail: automation.nextRequiredAction || automation.state,
    };
  }

  // Stage 2.2 — merge wait / reconcile before starting new stage work
  const devOut = await loadDevelopmentOutput();
  if (
    devOut.status === "MERGE_PENDING" ||
    devOut.status === "PR_CREATED" ||
    devOut.status === "MERGE_POLICY_PASS" ||
    devOut.status === "AUTO_MERGE_REQUESTED" ||
    automation.state === "WAITING_MERGE"
  ) {
    if (devOut.prId) {
      return {
        action: "RECONCILE_MERGE",
        stageId: devOut.stageId,
        prId: devOut.prId,
        detail: `Waiting/reconciling merge for PR ${devOut.prId} (no stage rerun)`,
      };
    }
    return {
      action: "WAIT_FOR_MERGE",
      stageId: devOut.stageId,
      prId: null,
      detail: "WAITING_MERGE — no PR id yet",
    };
  }

  const pendingReview = await loadPendingReview();
  if (isReviewResumable(pendingReview.status) && pendingReview.stageId) {
    return {
      action: "RESUME_OPENAI_REVIEW",
      stageId: pendingReview.stageId,
      reviewId: pendingReview.reviewId,
      detail: `Pending review status=${pendingReview.status}`,
    };
  }

  const pendingApproval = await loadPendingApproval();
  if (pendingApproval.status === "REQUESTED") {
    return {
      action: "WAIT_FOR_APPROVAL",
      stageId: pendingApproval.stageId,
      approvalId: pendingApproval.approvalId,
      detail: `Waiting for human approval ${pendingApproval.approvalId}`,
    };
  }
  if (
    pendingApproval.status === "APPROVED" &&
    pendingApproval.approvalId &&
    pendingApproval.stageId
  ) {
    return {
      action: "START_APPROVED_STAGE",
      stageId: pendingApproval.stageId,
      detail: `Unconsumed APPROVED approval ${pendingApproval.approvalId} → consume then run`,
    };
  }

  if (
    automation.state === "RUNNING" &&
    automation.currentStageId &&
    automation.resumePoint === "STAGE_RUNNING"
  ) {
    return {
      action: "RESUME_RUNNING_STAGE",
      stageId: automation.currentStageId,
      detail: "Resume incomplete stage run",
    };
  }
  if (
    automation.state === "VERIFYING" &&
    automation.currentStageId &&
    automation.resumePoint === "VERIFICATION"
  ) {
    return {
      action: "RESUME_VERIFICATION",
      stageId: automation.currentStageId,
      detail: "Resume verification",
    };
  }

  const next = nextApprovedStage(roadmap, null);
  if (next) {
    if (next.id === "books-stage7" && process.env.RICK_ALLOW_BOOKS_STAGE7 !== "1") {
      return {
        action: "STOP_BLOCKED",
        reason: "BOOKS_STAGE_7_GUARD",
        detail: "Refusing to start books-stage7 during Automation Stage 2",
      };
    }
    // Do not auto-start learning-system during Stage 2.2 implementation
    if (
      next.id === "learning-system-phase-a" &&
      process.env.RICK_ALLOW_LEARNING_PHASE_A !== "1"
    ) {
      return {
        action: "NO_WORK",
        detail:
          "learning-system-phase-a is APPROVED but Stage 2.2 refuses execution (guard)",
      };
    }
    return {
      action: "START_APPROVED_STAGE",
      stageId: next.id,
      detail: `Next approved stage ${next.id}`,
    };
  }

  const plannedId = opts.plannedStageNeedingApproval;
  if (plannedId) {
    const planned = getStage(roadmap, plannedId);
    if (planned && planned.status === "PLANNED") {
      return {
        action: "REQUEST_APPROVAL",
        stageId: plannedId,
        detail: `No approved work — request approval for planned ${plannedId}`,
      };
    }
  }

  return {
    action: "NO_WORK",
    detail: "No APPROVED stage, no pending review/approval, no resume-state",
  };
}
