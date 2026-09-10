/**
 * Operator-facing automation status — plain English, one glance.
 * Stage 2.2 adds AUTO-APPROVAL / SOURCE OUTPUT / PR / MERGE sections.
 */
import { loadAutomationState } from "./automation-state";
import { loadCheckpoint } from "./persistence";
import { loadPendingApproval } from "./pending-approval";
import { loadPendingReview } from "./pending-review";
import { loadResumeState } from "./quota-recovery";
import {
  ensureCanonicalRoadmap,
  getStage,
  nextApprovedStage,
  nextPlannedStage,
} from "./roadmap";
import { ensureRepoFreshness } from "./repo-freshness";
import { loadLastRun } from "./run-ledger";
import { ensureScorecard } from "./scorecard";
import { loadEffectiveRoadmap } from "./stage-runtime";
import { loadDevelopmentOutput,
  deriveMergeState,
} from "./development-output";
import { evaluateAutoApprovalEligibility, hashRoadmap, hashStageSpec } from "./auto-approval-policy";
import { loadStageSpec } from "./persistence";

export async function formatAutomationStatus(opts?: {
  skipFetch?: boolean;
}): Promise<string> {
  const roadmap = await loadEffectiveRoadmap(await ensureCanonicalRoadmap());
  const sc = await ensureScorecard();
  const automation = await loadAutomationState();
  const pendingReview = await loadPendingReview();
  const pendingApproval = await loadPendingApproval();
  const resume = await loadResumeState();
  const lastRun = await loadLastRun();
  const checkpoint = await loadCheckpoint();
  const devOut = await loadDevelopmentOutput();

  let freshnessLine = "SOURCE: (freshness not probed)";
  try {
    const f = await ensureRepoFreshness({
      skipFetch: opts?.skipFetch ?? true,
      forceResetToOriginMain: false,
    });
    const freshLabel = !f.ok
      ? f.reason === "WORKTREE_DIRTY"
        ? "DIRTY"
        : "STALE/BLOCKED"
      : f.worktreeClassification === "MANAGED_STATE_DIRTY"
        ? "FRESH (managed-state dirty)"
        : f.staleDetected
          ? "STALE"
          : "FRESH";
    freshnessLine = [
      "SOURCE:",
      `  branch: ${f.branch || "unknown"}`,
      `  HEAD: ${(f.startingHead || "unknown").slice(0, 12)}`,
      `  origin/main: ${(f.originMainHead || "unknown").slice(0, 12)}`,
      `  freshness: ${freshLabel}`,
      f.worktreeClassification
        ? `  worktree: ${f.worktreeClassification}`
        : null,
    ]
      .filter(Boolean)
      .join("\n");
  } catch {
    /* ignore */
  }

  const nextApproved = nextApprovedStage(roadmap, null);
  const plannedBooks7 = getStage(roadmap, "books-stage7");
  const lastPass = checkpoint?.lastStage
    ? getStage(roadmap, checkpoint.lastStage)
    : [...roadmap.stages]
        .filter((s) => s.status === "PASS" || s.status === "COMPLETE")
        .sort((a, b) => b.sequence - a.sequence)[0];

  const nextPlanned = [...roadmap.stages]
    .filter((s) => s.status === "PLANNED")
    .sort((a, b) => a.sequence - b.sequence)[0];

  const autoState =
    automation.state === "IDLE" && resume
      ? "PAUSED_RECOVERABLE"
      : automation.state === "WAITING_MERGE" ||
          devOut.status === "MERGE_PENDING"
        ? "WAITING_MERGE"
        : automation.state;

  // Auto-approval evaluation for next planned (informational)
  let autoApprLine = "not evaluated";
  let autoApprReason = "";
  const evalTarget =
    nextPlannedStage(roadmap, lastPass?.id || null) || nextPlanned;
  if (evalTarget && evalTarget.status === "PLANNED") {
    const spec = await loadStageSpec(evalTarget.id);
    const rh = hashRoadmap(roadmap);
    const sh = hashStageSpec(spec);
    const el = evaluateAutoApprovalEligibility({
      roadmap,
      stage: evalTarget,
      stageSpec: spec,
      priorStageId: lastPass?.id || null,
      priorStageStatus: lastPass?.status || null,
      priorReviewDecision:
        lastPass?.reviewApproved || pendingReview.status === "APPLIED"
          ? "APPROVE"
          : pendingReview.deterministicValidationStatus,
      priorReviewId: pendingReview.reviewId,
      deterministicValidationStatus:
        pendingReview.deterministicValidationStatus ||
        (lastPass?.reviewApproved ? "APPROVE" : null),
      unresolvedHighCritical: false,
      roadmapHash: rh,
      expectedRoadmapHash: rh,
      stageSpecHash: sh,
      expectedStageSpecHash: sh,
      sourceCommit: automation.sourceCommit,
      expectedSourceCommit: automation.sourceCommit,
      unexpectedDirty: false,
    });
    autoApprLine = el.eligible ? "eligible" : "denied";
    autoApprReason = el.eligible
      ? el.reasons[0] || "policy ok"
      : el.blockingGates[0] || el.reasons[0] || "denied";
  }

  const sourceOutLabel =
    devOut.status === "NONE"
      ? "none"
      : devOut.status === "VERIFIED"
        ? "verified"
        : devOut.status;

  const mergeState = deriveMergeState(devOut);
  const mergePolicyLabel =
    devOut.mergeEligible === true
      ? "ELIGIBLE"
      : devOut.mergeDecision === "BLOCKED" || mergeState === "BLOCKED"
        ? "BLOCKED"
        : devOut.mergeEligible === false
          ? "DENIED"
          : "NOT_EVALUATED";
  const autoMergeLabel = devOut.autoMergeEnabled ? "ENABLED" : "DISABLED";
  const mergeLabel =
    mergeState === "NONE"
      ? "n/a"
      : mergeState;

  let nextAction =
    automation.nextRequiredAction ||
    (devOut.status === "MERGE_PENDING" && devOut.prId
      ? `Waiting for PR ${devOut.prId} merge; no stage rerun required.`
      : nextApproved
        ? `Run approved stage ${nextApproved.id}`
        : pendingApproval.status === "APPROVED" && pendingApproval.stageId
          ? `Automation wake will consume approval for ${pendingApproval.stageId}`
          : pendingApproval.status === "REQUESTED"
            ? `Approve or reject ${pendingApproval.approvalId}`
            : pendingReview.status === "READY" ||
                pendingReview.status === "SUBMITTED"
              ? `Resume pending review for ${pendingReview.stageId}`
              : evalTarget && autoApprLine === "eligible"
                ? `Auto-approve and execute ${evalTarget.id} on next automation wake`
                : "No approved work — waiting");

  if (
    typeof nextAction === "string" &&
    nextAction.startsWith("Waiting for PR")
  ) {
    // keep plain English
  } else if (devOut.status === "MERGE_PENDING" && devOut.prId) {
    nextAction = `Waiting for PR ${devOut.prId} merge; no stage rerun required.`;
  }

  const autoContinue =
    nextApproved?.allowedAutoContinue && nextApproved.status === "APPROVED"
      ? `YES — ${nextApproved.id}`
      : "NO — reviewAfter / not preauthorized";

  return [
    "=== Rick Development Automation Status ===",
    "",
    "AUTOMATION:",
    `  ${autoState}`,
    "",
    freshnessLine,
    "",
    "CURRENT STAGE:",
    `  ${automation.currentStageId || roadmap.currentStageId || "(none)"} (${automation.currentStageStatus || "n/a"})`,
    "",
    "LAST PASS:",
    `  ${lastPass ? `${lastPass.id} — ${lastPass.name}` : "(none)"}`,
    "",
    "NEXT PLANNED:",
    `  ${nextPlanned ? `${nextPlanned.id} — ${nextPlanned.name} [${nextPlanned.status}]` : "(none)"}`,
    "",
    "NEXT APPROVED:",
    `  ${nextApproved ? `${nextApproved.id} — ${nextApproved.name}` : "NONE"}`,
    "",
    "AUTO-APPROVAL:",
    `  ${autoApprLine === "eligible" ? "ELIGIBLE" : autoApprLine === "denied" ? "DENIED" : autoApprLine}`,
    `  next stage: ${evalTarget?.id || "none"}`,
    `  reason: ${autoApprReason || "n/a"}`,
    "",
    "SOURCE OUTPUT:",
    `  ${sourceOutLabel}`,
    "",
    "PR:",
    `  id: ${devOut.prId || "none"}`,
    `  branch: ${devOut.branch || "n/a"}`,
    `  target: ${devOut.targetBranch || "main"}`,
    "",
    "MERGE POLICY:",
    `  ${mergePolicyLabel}`,
    "",
    "AUTO-MERGE:",
    `  ${autoMergeLabel}`,
    "",
    "MERGE STATE:",
    `  ${mergeLabel}`,
    "",
    "MERGE REASON:",
    `  ${devOut.mergeReason || "n/a"}`,
    "",
    "PENDING REVIEW:",
    `  ${pendingReview.status === "NOT_REQUIRED" || !pendingReview.stageId ? "no" : `yes — ${pendingReview.status} (${pendingReview.stageId})`}`,
    "",
    "PENDING APPROVAL:",
    `  ${pendingApproval.status === "NONE" || !pendingApproval.stageId ? "no" : `yes — ${pendingApproval.status} (${pendingApproval.stageId} / ${pendingApproval.approvalId})`}`,
    "",
    "RECOVERY:",
    `  ${resume ? `${resume.kind} for ${resume.stageId}` : automation.recoverable ? automation.pausedReason || "recoverable" : "none"}`,
    "",
    "LAST RUN:",
    `  ${lastRun ? `${lastRun.completedAt || lastRun.startedAt} — ${lastRun.result}` : checkpoint?.lastRunId || "(none)"}`,
    "",
    "NEXT ACTION:",
    `  ${nextAction}`,
    "",
    "AUTO-CONTINUE:",
    `  ${autoContinue}`,
    "",
    "BOOKS STAGE 7:",
    `  ${plannedBooks7?.status || "missing"} / ${
      plannedBooks7?.status === "PASS" || plannedBooks7?.status === "COMPLETE"
        ? "COMPLETED"
        : "NOT EXECUTED by automation Stage 2.2"
    }`,
    "",
    "LEARNING SYSTEM PHASE A:",
    `  ${getStage(roadmap, "learning-system-phase-a")?.status || "missing"} / ${
      getStage(roadmap, "learning-system-phase-a")?.status === "PASS" ||
      getStage(roadmap, "learning-system-phase-a")?.status === "COMPLETE"
        ? "COMPLETED"
        : "NOT EXECUTED"
    }`,
    "",
    "VIRTUAL CREATOR CHARACTER ENGINE:",
    `  ${getStage(roadmap, "virtual-creator-character-engine")?.status || "missing"} / ${
      getStage(roadmap, "virtual-creator-character-engine")?.status === "PASS" ||
      getStage(roadmap, "virtual-creator-character-engine")?.status === "COMPLETE"
        ? "COMPLETED"
        : "NOT EXECUTED"
    }`,
    "",
    "VIRTUAL CREATOR CONTENT FACTORY:",
    `  ${getStage(roadmap, "virtual-creator-content-factory")?.status || "missing"} / ${
      getStage(roadmap, "virtual-creator-content-factory")?.status === "PASS" ||
      getStage(roadmap, "virtual-creator-content-factory")?.status === "COMPLETE"
        ? "COMPLETED"
        : "NOT EXECUTED"
    }`,
    "",
    "VIRTUAL CREATOR CONSISTENCY SYSTEM:",
    `  ${getStage(roadmap, "virtual-creator-consistency-system")?.status || "missing"} / ${
      getStage(roadmap, "virtual-creator-consistency-system")?.status === "PASS" ||
      getStage(roadmap, "virtual-creator-consistency-system")?.status === "COMPLETE"
        ? "COMPLETED"
        : getStage(roadmap, "virtual-creator-consistency-system")?.status === "PLANNED"
          ? "PLANNED"
          : "NOT EXECUTED"
    }`,
    "",
    "SAFETY:",
    "  platform writes: DISABLED",
    "  spend: DISABLED",
    "  publish: DISABLED",
    "  deploy: DISABLED",
    `  hardware gate: ${roadmap.hardwareConfirmed ? "CLEARED" : "NOT_CLEARED"}`,
    `  money gate: ${roadmap.infrastructureMoneyGateCleared ? "CLEARED" : "NOT_CLEARED"}`,
    "",
    "Scores (sample):",
    ...sc.scores.slice(0, 8).map((s) => `  - ${s.capability}: ${s.score}`),
  ].join("\n");
}
