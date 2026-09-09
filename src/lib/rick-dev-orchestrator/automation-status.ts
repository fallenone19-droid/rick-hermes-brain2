/**
 * Operator-facing automation status — plain English, one glance.
 */
import { loadAutomationState } from "./automation-state";
import { loadCheckpoint } from "./persistence";
import { loadPendingApproval } from "./pending-approval";
import { loadPendingReview } from "./pending-review";
import { loadResumeState } from "./quota-recovery";
import { ensureCanonicalRoadmap, getStage, nextApprovedStage } from "./roadmap";
import { ensureRepoFreshness } from "./repo-freshness";
import { loadLastRun } from "./run-ledger";
import { ensureScorecard } from "./scorecard";
import { loadEffectiveRoadmap } from "./stage-runtime";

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
      : automation.state;

  const nextAction =
    automation.nextRequiredAction ||
    (nextApproved
      ? `Run approved stage ${nextApproved.id}`
      : pendingApproval.status === "APPROVED" && pendingApproval.stageId
        ? `Automation wake will consume approval for ${pendingApproval.stageId}`
      : pendingApproval.status === "REQUESTED"
        ? `Approve or reject ${pendingApproval.approvalId}`
        : pendingReview.status === "READY" || pendingReview.status === "SUBMITTED"
          ? `Resume pending review for ${pendingReview.stageId}`
          : "No approved work — waiting");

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
    `  ${plannedBooks7?.status || "missing"} / NOT EXECUTED by automation Stage 2`,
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
