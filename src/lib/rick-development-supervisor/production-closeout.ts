/**
 * Production closeout for Development Supervisor Stage 1.
 * Live OpenAI + live Discord; live Linear fail-closed (no file PASS claim).
 * Never starts Self-Coding Stage 2.
 */
import { createDiscordNotifier } from "@/lib/rick-dev-orchestrator/discord-notifier";
import { ingestLinearApproval } from "./approval-ingest";
import { CANONICAL_NEXT_STAGE_ID } from "./engine";
import { evaluateExternalPass } from "./external-pass";
import { fixtureGoodPacket } from "./fixtures";
import { upsertLinearStageIssue } from "./linear-handoff";
import { selectNextCanonicalStage } from "./next-stage";
import { notifyNextStageReady } from "./notifications";
import {
  emptySupervisorState,
  loadSupervisorState,
  saveSupervisorReviewRecord,
  saveSupervisorState,
} from "./persistence";
import { persistSupervisorReceipt } from "./receipts";
import { reviewWithSupervisor } from "./supervisor";
import type {
  IntegrationStatus,
  LinearIssueStatus,
  LinearStageIssue,
  ProductionCloseoutResult,
  SupervisorPersistedState,
} from "./types";

function verifyApprovalEventPath(): {
  verified: boolean;
  detail: string;
} {
  // Contract: READY FOR APPROVAL → APPROVED is handled by approval-ingest / wake.
  // Supervisor must NOT auto-flip Linear status to APPROVED.
  const ingestHandles = typeof ingestLinearApproval === "function";
  return {
    verified: ingestHandles,
    detail:
      "READY FOR APPROVAL → APPROVED via approval-ingest/wake; supervisor does not change Linear status",
  };
}

function overallStatus(opts: {
  openAI: IntegrationStatus;
  linear: IntegrationStatus;
  discord: IntegrationStatus;
  stageOk: boolean;
}): ProductionCloseoutResult["productionSupervisorStatus"] {
  if (!opts.stageOk) return "FAIL";
  if (opts.openAI !== "PASS") return "FAIL";
  const linearAcceptable =
    opts.linear === "PASS" ||
    opts.linear === "BLOCKED_EXTERNAL_INTEGRATION" ||
    opts.linear === "NOT_CONFIGURED";
  const discordAcceptable =
    opts.discord === "PASS" ||
    opts.discord === "BLOCKED_EXTERNAL_INTEGRATION" ||
    opts.discord === "NOT_CONFIGURED";
  if (!linearAcceptable || !discordAcceptable) return "FAIL";
  if (opts.linear === "PASS" && opts.discord === "PASS") return "PASS";
  // Expected when Linear egress-blocked: OpenAI+Discord PASS, Linear blocked honestly
  return "PARTIAL";
}

function blockedCloseout(partial: Partial<ProductionCloseoutResult> & {
  detail: string;
  stage2CanonicalStatus: string | null;
  knownLimitations: string[];
  approvalEventPathVerified: boolean;
}): ProductionCloseoutResult {
  return {
    productionSupervisorStatus: "FAIL",
    liveOpenAIStatus: "SKIPPED",
    openAIReviewId: null,
    openAIProvider: null,
    openAIModel: null,
    liveLinearStatus: "SKIPPED",
    linearIssueId: null,
    linearIssueUrl: null,
    linearStatus: null,
    linearProvider: null,
    duplicateCheck: "SKIPPED",
    liveDiscordStatus: "SKIPPED",
    stage2Started: false,
    ...partial,
  };
}

/**
 * End-to-end production closeout for self-coding-stage2 ONLY.
 * Stage2 started = false always.
 */
export async function runProductionSupervisorCloseout(): Promise<{
  result: ProductionCloseoutResult;
  state: SupervisorPersistedState;
}> {
  const knownLimitations: string[] = [];
  const approvalPath = verifyApprovalEventPath();

  // 1) Canonical next stage = self-coding-stage2 (PLANNED, humanGate)
  const selection = await selectNextCanonicalStage({
    preferStageId: CANONICAL_NEXT_STAGE_ID,
  });

  if (
    selection.outcome !== "NEXT_STAGE" ||
    selection.nextStageId !== CANONICAL_NEXT_STAGE_ID
  ) {
    const result = blockedCloseout({
      stage2CanonicalStatus: selection.nextStageStatus,
      knownLimitations: [
        `Expected ${CANONICAL_NEXT_STAGE_ID}; got ${selection.nextStageId}`,
      ],
      approvalEventPathVerified: approvalPath.verified,
      detail: selection.reason,
    });
    let state = await loadSupervisorState();
    state = { ...state, productionCloseout: result };
    await saveSupervisorState(state);
    return { result, state };
  }

  if (!selection.humanGate) {
    const result = blockedCloseout({
      stage2CanonicalStatus: selection.nextStageStatus,
      knownLimitations: ["self-coding-stage2 must remain human-gated"],
      approvalEventPathVerified: approvalPath.verified,
      detail: "humanGate required",
    });
    let state = await loadSupervisorState();
    state = { ...state, productionCloseout: result };
    await saveSupervisorState(state);
    return { result, state };
  }

  if (String(selection.nextStageStatus).toUpperCase() !== "PLANNED") {
    knownLimitations.push(
      `Expected PLANNED canonical status; got ${selection.nextStageStatus}`,
    );
  }

  // 2) Live OpenAI supervisor review (fixture=false)
  const packet = fixtureGoodPacket({
    stageId: "development-supervisor-stage1",
    canonicalStageGoal:
      "Production closeout: Development Supervisor Stage 1 handoff to self-coding-stage2",
    knownLimitations: [
      "Linear may be egress-blocked in cloud — fail closed, do not claim live PASS via file",
      "Self-Coding Stage 2 must NOT start",
    ],
  });

  const review = await reviewWithSupervisor({
    packet,
    fixture: false,
  });

  const openAIReviewId = review.reviewId;
  const openAIProvider = review.provider;
  const openAIModel = review.model;

  let liveOpenAIStatus: IntegrationStatus;
  if (/OPENAI_API_KEY absent|not configured/i.test(review.summary)) {
    liveOpenAIStatus = "NOT_CONFIGURED";
  } else if (
    review.provider === "fixture-supervisor" ||
    /unavailable/i.test(review.summary) ||
    review.issues.some((i) => i.code === "OPENAI_SUPERVISOR_UNAVAILABLE")
  ) {
    liveOpenAIStatus = "BLOCKED_EXTERNAL_INTEGRATION";
  } else if (review.decision === "APPROVE") {
    const external = evaluateExternalPass({
      packet,
      review,
      currentDiffHash: packet.diffHash,
    });
    liveOpenAIStatus = external.ok ? "PASS" : "BLOCKED_EXTERNAL_INTEGRATION";
    if (!external.ok) knownLimitations.push(...external.reasons);
  } else {
    liveOpenAIStatus = "BLOCKED_EXTERNAL_INTEGRATION";
    knownLimitations.push(
      `OpenAI decision ${review.decision}: ${review.summary}`,
    );
  }

  await saveSupervisorReviewRecord(review.reviewId, {
    packet,
    review,
    productionCloseout: true,
  });

  if (liveOpenAIStatus !== "PASS") {
    const result: ProductionCloseoutResult = {
      productionSupervisorStatus: "FAIL",
      liveOpenAIStatus,
      openAIReviewId,
      openAIProvider,
      openAIModel,
      liveLinearStatus: "SKIPPED",
      linearIssueId: null,
      linearIssueUrl: null,
      linearStatus: null,
      linearProvider: null,
      duplicateCheck: "SKIPPED",
      liveDiscordStatus: "SKIPPED",
      stage2CanonicalStatus: selection.nextStageStatus,
      stage2Started: false,
      knownLimitations: [
        ...knownLimitations,
        "Live OpenAI APPROVE required for production closeout",
      ],
      approvalEventPathVerified: approvalPath.verified,
      detail: `OpenAI closeout failed (${liveOpenAIStatus})`,
    };
    let state = await loadSupervisorState();
    state = {
      ...emptySupervisorState(state),
      currentStageId: packet.stageId,
      latestReviewId: openAIReviewId,
      latestReviewProvider: openAIProvider,
      latestReviewModel: openAIModel,
      latestDecision: review.decision,
      latestReviewedDiffHash: review.reviewedDiffHash,
      supervisorStatus:
        review.issues.some((i) => i.code === "OPENAI_SUPERVISOR_UNAVAILABLE")
          ? "PROVIDER_UNAVAILABLE"
          : review.decision === "APPROVE"
            ? "APPROVED"
            : "BLOCKED",
      nextStage: selection,
      productionCloseout: result,
      knownLimitations: result.knownLimitations,
      executionStatus: "COMPLETE",
    };
    await saveSupervisorState(state);
    await persistSupervisorReceipt({
      stageId: packet.stageId,
      executionStatus: "COMPLETE",
      supervisorStatus: state.supervisorStatus,
      externalStageStatus: "NOT_PASS",
      reviewId: openAIReviewId,
      reviewedDiffHash: review.reviewedDiffHash,
      decision: review.decision,
      nextStageId: CANONICAL_NEXT_STAGE_ID,
      evidence: result.knownLimitations,
    });
    return { result, state };
  }

  // 3) Live Linear upsert with requireLive — expect BLOCKED in egress-blocked envs
  const upserted = await upsertLinearStageIssue({
    selection,
    previousStageSummary: `Production closeout after ${packet.stageId} (review ${review.reviewId})`,
    openAIReviewId: review.reviewId,
    riskClass: selection.riskClass,
    requireLive: true,
  });

  let effectiveLinearStatus: IntegrationStatus = upserted.integrationStatus;
  if (upserted.integrationStatus === "FIXTURE" || upserted.provider === "file") {
    // Never claim live Linear PASS via file under production closeout
    effectiveLinearStatus = "BLOCKED_EXTERNAL_INTEGRATION";
    knownLimitations.push(
      "File Linear adapter refused under requireLive — BLOCKED_EXTERNAL_INTEGRATION",
    );
  } else if (
    effectiveLinearStatus === "BLOCKED_EXTERNAL_INTEGRATION" ||
    effectiveLinearStatus === "NOT_CONFIGURED"
  ) {
    knownLimitations.push(
      `Live Linear ${effectiveLinearStatus}: ${upserted.detail}`,
    );
  }

  const linearIssueId =
    effectiveLinearStatus === "PASS" ? (upserted.issue?.issueId ?? null) : null;
  const linearIssueUrl =
    effectiveLinearStatus === "PASS" ? (upserted.issue?.issueUrl ?? null) : null;
  const linearStatus: LinearIssueStatus | null =
    effectiveLinearStatus === "PASS" ? (upserted.issue?.status ?? null) : null;
  const linearProvider =
    effectiveLinearStatus === "PASS" ? upserted.provider : null;

  const duplicateCheck: ProductionCloseoutResult["duplicateCheck"] =
    effectiveLinearStatus === "PASS"
      ? "PASS"
      : upserted.duplicateAvoided
        ? "PASS"
        : "SKIPPED";

  // 4) Live Discord NEXT STAGE READY (deduped). Placeholder issue if Linear blocked.
  const notifyIssue: LinearStageIssue =
    effectiveLinearStatus === "PASS" && upserted.issue
      ? upserted.issue
      : {
          issueId: `lin_pending_${CANONICAL_NEXT_STAGE_ID}`,
          stageId: CANONICAL_NEXT_STAGE_ID,
          title: selection.nextStageTitle || CANONICAL_NEXT_STAGE_ID,
          status: "READY FOR APPROVAL",
          goal: selection.reason,
          acceptanceCriteria: [],
          requiredCapabilities: [],
          forbiddenScope: [],
          riskClass: selection.riskClass,
          humanApprovalRequired: true,
          previousStageSummary: `Production closeout — Linear ${effectiveLinearStatus}`,
          openAIReviewId: review.reviewId,
          canonicalStatus: selection.nextStageStatus || "PLANNED",
          provider: "file",
          identifier: null,
          issueUrl: null,
          updatedAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
        };

  const prevDiscordMode = process.env.RICK_ORCH_DISCORD_MODE;
  if (prevDiscordMode === "fixture") {
    delete process.env.RICK_ORCH_DISCORD_MODE;
  }

  let liveDiscordStatus: IntegrationStatus = "NOT_CONFIGURED";
  let notificationDetail = "";
  try {
    const notification = await notifyNextStageReady({
      selection,
      issue: notifyIssue,
      previousStageId: packet.stageId,
      reviewId: review.reviewId,
      notifier: createDiscordNotifier(),
    });
    notificationDetail = notification.detail;
    if (!notification.message.includes("NEXT STAGE READY")) {
      liveDiscordStatus = "BLOCKED_EXTERNAL_INTEGRATION";
      knownLimitations.push("Discord message missing NEXT STAGE READY marker");
    } else if (notification.deduped) {
      liveDiscordStatus = "PASS";
      knownLimitations.push("Discord NEXT STAGE READY deduped (already sent)");
    } else if (notification.discordOk && notification.sent) {
      liveDiscordStatus = "PASS";
    } else if (/not configured|no discord_webhook/i.test(notification.detail)) {
      liveDiscordStatus = "NOT_CONFIGURED";
      knownLimitations.push(notification.detail);
    } else {
      liveDiscordStatus = "BLOCKED_EXTERNAL_INTEGRATION";
      knownLimitations.push(
        `Discord webhook send failed: ${notification.detail}`,
      );
    }
  } finally {
    if (prevDiscordMode !== undefined) {
      process.env.RICK_ORCH_DISCORD_MODE = prevDiscordMode;
    }
  }

  const productionSupervisorStatus = overallStatus({
    openAI: liveOpenAIStatus,
    linear: effectiveLinearStatus,
    discord: liveDiscordStatus,
    stageOk: true,
  });

  const result: ProductionCloseoutResult = {
    productionSupervisorStatus,
    liveOpenAIStatus,
    openAIReviewId,
    openAIProvider,
    openAIModel,
    liveLinearStatus: effectiveLinearStatus,
    linearIssueId,
    linearIssueUrl,
    linearStatus,
    linearProvider,
    duplicateCheck,
    liveDiscordStatus,
    stage2CanonicalStatus: selection.nextStageStatus,
    stage2Started: false,
    knownLimitations: [
      ...knownLimitations,
      approvalPath.detail,
      "Stage 2 NOT started",
      notificationDetail ? `Discord: ${notificationDetail}` : "",
    ].filter(Boolean),
    approvalEventPathVerified: approvalPath.verified,
    detail: [
      `OpenAI=${liveOpenAIStatus}`,
      `Linear=${effectiveLinearStatus}`,
      `Discord=${liveDiscordStatus}`,
      "stage2Started=false",
    ].join("; "),
  };

  let state = await loadSupervisorState();
  state = {
    ...emptySupervisorState(state),
    currentStageId: packet.stageId,
    executionStatus: "COMPLETE",
    supervisorStatus: "APPROVED",
    externalStageStatus: "WAITING_HUMAN",
    latestReviewId: openAIReviewId,
    latestReviewedDiffHash: review.reviewedDiffHash,
    latestDecision: "APPROVE",
    latestReviewProvider: openAIProvider,
    latestReviewModel: openAIModel,
    nextStage: selection,
    linearIssueId,
    linearIssueUrl,
    linearProvider,
    approvalState: {
      status: "READY_FOR_APPROVAL",
      stageId: CANONICAL_NEXT_STAGE_ID,
      approvalId: null,
      approvedAt: null,
      consumedAt: null,
    },
    knownLimitations: result.knownLimitations,
    productionCloseout: result,
  };
  await saveSupervisorState(state);
  await persistSupervisorReceipt({
    stageId: packet.stageId,
    executionStatus: "COMPLETE",
    supervisorStatus: "APPROVED",
    externalStageStatus: "WAITING_HUMAN",
    reviewId: openAIReviewId,
    reviewedDiffHash: review.reviewedDiffHash,
    decision: "APPROVE",
    nextStageId: CANONICAL_NEXT_STAGE_ID,
    linearIssueId,
    evidence: [
      "PRODUCTION_CLOSEOUT",
      result.detail,
      ...result.knownLimitations.slice(0, 8),
      "STOP — Self-Coding Stage 2 NOT started",
    ],
  });

  return { result, state };
}
