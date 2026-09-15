/**
 * Persist Linear RIC-7 APPROVED into supervisor + orchestrator pending-approval.
 * Does not mutate static RICK_BUILD_ROADMAP status (stays PLANNED).
 * Does not invoke wake — caller runs `npm run dev-orchestrator:wake`.
 */
import { saveLinearStageIssue } from "../src/lib/rick-development-supervisor/linear-handoff";
import {
  loadSupervisorState,
  saveSupervisorState,
} from "../src/lib/rick-development-supervisor/persistence";
import { persistSupervisorReceipt } from "../src/lib/rick-development-supervisor/receipts";
import { approveStageForAutomation } from "../src/lib/rick-dev-orchestrator/pending-approval";
import { execFileSync } from "node:child_process";

const STAGE_ID = "rick-control-center-stage1";
const LINEAR_ID = "dc5ed57b-064c-4099-a466-8bf3244eb790";
const APPROVAL_ID = "appr_linear_ric7_dc5ed57b";

function head(): string | null {
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  } catch {
    return null;
  }
}

async function main() {
  const now = new Date().toISOString();
  await saveLinearStageIssue({
    issueId: LINEAR_ID,
    stageId: STAGE_ID,
    title:
      "Rick Control Center — Stage 1 — Responsive Desktop + Phone/PWA Core",
    status: "APPROVED",
    goal: "Build the first production-ready responsive Rick Control Center that works on desktop and phone/PWA.",
    acceptanceCriteria: [
      "Canonical status remains PLANNED until Michael explicitly approves",
      "humanGate=true",
      "autoApprovalEligible=false",
      "autoMergeEligible=false",
      "Responsive Control Center shell (desktop + phone/PWA)",
      "Task Inbox + Queue + Active Jobs views backed by durable task store",
      "Approvals view with explicit bound APPROVE / consume semantics",
    ],
    requiredCapabilities: [
      "Responsive Control Center shell (desktop + phone/PWA)",
      "Task Inbox + Queue + Active Jobs views backed by durable task store",
      "Approvals view with explicit bound APPROVE / consume semantics",
      "OpenAI Review + Status views reading supervisor/orchestrator state",
      "Logs + Receipts views with requested/attempted/verified distinction",
      "Auth / session foundation (HTTPS-ready; no secrets exposed)",
      "Audit trail for approvals and privileged actions",
      "smoke/audit for Control Center Stage 1",
    ],
    forbiddenScope: [
      "open BUSINESS_OPERATIONS_GATE",
      "add money/spending capability",
      "add publishing capability",
      "weaken approval semantics",
      "weaken security/authority controls",
      "expose secrets",
      "auto-approve this stage",
    ],
    riskClass: "MEDIUM",
    humanApprovalRequired: true,
    previousStageSummary: "Handoff after self-coding-stage2",
    openAIReviewId: null,
    canonicalStatus: "PLANNED",
    provider: "live",
    identifier: "RIC-7",
    issueUrl:
      "https://linear.app/rick-development/issue/RIC-7/rick-control-center-stage-1-responsive-desktop-phonepwa-core",
    createdAt: now,
    updatedAt: now,
    completionEvidence: {
      approvalId: APPROVAL_ID,
      approvedAt: now,
      source: "human-linear",
      linearStateName: "APPROVED",
    },
  });

  let state = await loadSupervisorState();
  state = {
    ...state,
    currentStageId: STAGE_ID,
    linearIssueId: LINEAR_ID,
    linearIssueUrl:
      "https://linear.app/rick-development/issue/RIC-7/rick-control-center-stage-1-responsive-desktop-phonepwa-core",
    linearProvider: "live",
    approvalState: {
      status: "APPROVED",
      stageId: STAGE_ID,
      approvalId: APPROVAL_ID,
      approvedAt: now,
      consumedAt: null,
    },
    supervisorStatus: "PENDING_REVIEW",
    latestReviewId: null,
    latestReviewedDiffHash: null,
    latestDecision: null,
    latestReviewProvider: null,
    latestReviewModel: null,
    externalStageStatus: "WAITING_HUMAN",
    nextStage: {
      nextStageId: STAGE_ID,
      nextStageTitle:
        "Rick Control Center — Stage 1 — Responsive Desktop + Phone/PWA Core",
      nextStageStatus: "PLANNED",
      humanGate: true,
      riskClass: "MEDIUM",
      reason: "Linear RIC-7 APPROVED — persist then wake consume",
      outcome: "NEXT_STAGE",
    },
    knownLimitations: [
      ...(state.knownLimitations || []).filter(
        (l) => !/No further PLANNED canonical/.test(l),
      ),
      "RIC-7 Linear APPROVED persisted; static roadmap remains PLANNED until wake consume",
      "autoApprovalEligible=false autoMergeEligible=false humanGate=true",
    ],
  };
  await saveSupervisorState(state);

  const orch = await approveStageForAutomation({
    stageId: STAGE_ID,
    approvedBy: "michael-linear-ric7",
    sourceCommit: head(),
    reason: `Linear RIC-7 APPROVED (${APPROVAL_ID}) — managed PENDING_APPROVAL; static roadmap unchanged`,
  });
  if (!orch.ok) {
    console.error(orch.detail);
    process.exit(1);
  }

  await persistSupervisorReceipt({
    stageId: STAGE_ID,
    executionStatus: "PENDING",
    supervisorStatus: state.supervisorStatus,
    externalStageStatus: "WAITING_HUMAN",
    reviewId: state.latestReviewId,
    reviewedDiffHash: state.latestReviewedDiffHash,
    decision: state.latestDecision,
    nextStageId: STAGE_ID,
    linearIssueId: LINEAR_ID,
    evidence: [
      `Linear APPROVED ingested (${APPROVAL_ID})`,
      orch.detail,
      "Wake not invoked by persist script",
    ],
  });

  console.log(
    JSON.stringify(
      {
        ok: true,
        stageId: STAGE_ID,
        approvalId: APPROVAL_ID,
        linear: "RIC-7 APPROVED",
        pendingApproval: orch.approval.status,
        pendingApprovalId: orch.approval.approvalId,
        detail: orch.detail,
      },
      null,
      2,
    ),
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
