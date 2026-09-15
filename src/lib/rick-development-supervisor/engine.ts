/**
 * Development Supervisor Stage 1 engine.
 * Review → external PASS → next stage → Linear → notify → STOP.
 * Never starts Self-Coding Stage 2. Never edits source.
 */
import { FixtureDiscordNotifier } from "@/lib/rick-dev-orchestrator/discord-notifier";
import type { DiscordNotifier } from "@/lib/rick-dev-orchestrator/discord-notifier";
import { evaluateExternalPass } from "./external-pass";
import { upsertLinearStageIssue } from "./linear-handoff";
import { selectNextCanonicalStage } from "./next-stage";
import { notifyNextStageReady } from "./notifications";
import {
  emptySupervisorState,
  loadSupervisorState,
  saveSupervisorState,
  saveSupervisorReviewRecord,
} from "./persistence";
import { persistSupervisorReceipt } from "./receipts";
import {
  runSupervisorRevisionLoop,
  type RevisionLoopResult,
} from "./revision-loop";
import type { ReviewWithSupervisorOpts } from "./supervisor";
import type {
  ExternalPassVerdict,
  LinearStageIssue,
  NextStageSelection,
  SupervisorPersistedState,
  SupervisorReviewPacket,
  SupervisorReviewResult,
} from "./types";

export const CANONICAL_NEXT_STAGE_ID = "self-coding-stage2" as const;

export type SupervisorEngineResult = {
  ok: boolean;
  stopped: boolean;
  stageStarted: boolean;
  externalPass: ExternalPassVerdict | null;
  review: SupervisorReviewResult | null;
  nextStage: NextStageSelection | null;
  linearIssue: LinearStageIssue | null;
  notification: {
    sent: boolean;
    deduped: boolean;
    deliveryKey: string;
    detail: string;
  } | null;
  state: SupervisorPersistedState;
  revision: RevisionLoopResult | null;
  detail: string;
};

export async function runDevelopmentSupervisorEngine(opts: {
  packet: SupervisorReviewPacket;
  currentDiffHash?: string;
  preferNextStageId?: string | null;
  afterStageId?: string | null;
  repairFn?: Parameters<typeof runSupervisorRevisionLoop>[0]["repairFn"];
  reviewOpts?: Omit<ReviewWithSupervisorOpts, "packet">;
  notifier?: DiscordNotifier;
  /** Skip revision loop and use a precomputed review (advanced). */
  precomputedReview?: SupervisorReviewResult | null;
}): Promise<SupervisorEngineResult> {
  let state = await loadSupervisorState();
  state.currentStageId = opts.packet.stageId;
  state.executionStatus = "RUNNING";
  state.supervisorStatus = "PENDING_REVIEW";
  await saveSupervisorState(state);

  let review: SupervisorReviewResult | null = opts.precomputedReview ?? null;
  let revision: RevisionLoopResult | null = null;
  let packet = opts.packet;

  if (!review) {
    revision = await runSupervisorRevisionLoop({
      initialPacket: packet,
      state,
      repairFn: opts.repairFn,
      reviewOpts: opts.reviewOpts,
    });
    state = revision.state;
    review = revision.finalReview;
    packet = revision.finalPacket;
  } else {
    await saveSupervisorReviewRecord(review.reviewId, { packet, review });
    state.latestReviewId = review.reviewId;
    state.latestReviewedDiffHash = review.reviewedDiffHash;
    state.latestDecision = review.decision;
    state.supervisorStatus =
      review.decision === "APPROVE"
        ? "APPROVED"
        : review.decision === "REVISE"
          ? "REVISE_REQUIRED"
          : review.decision === "BLOCK"
            ? "BLOCKED"
            : "ESCALATED";
  }

  if (!review) {
    state.executionStatus = "FAILED";
    await saveSupervisorState(state);
    return {
      ok: false,
      stopped: true,
      stageStarted: false,
      externalPass: null,
      review: null,
      nextStage: null,
      linearIssue: null,
      notification: null,
      state,
      revision,
      detail: "No supervisor review produced",
    };
  }

  const currentDiffHash = opts.currentDiffHash ?? packet.diffHash;
  const externalPass = evaluateExternalPass({
    packet,
    review,
    currentDiffHash,
  });

  state.externalStageStatus = externalPass.externalStatus;
  state.latestDecision = review.decision;
  state.latestReviewId = review.reviewId;
  state.latestReviewedDiffHash = review.reviewedDiffHash;

  if (!externalPass.ok) {
    state.executionStatus = "COMPLETE";
    if (state.supervisorStatus === "NONE") {
      state.supervisorStatus =
        review.decision === "APPROVE" ? "APPROVED" : state.supervisorStatus;
    }
    await saveSupervisorState(state);
    await persistSupervisorReceipt({
      stageId: packet.stageId,
      executionStatus: "COMPLETE",
      supervisorStatus: state.supervisorStatus,
      externalStageStatus: state.externalStageStatus,
      reviewId: review.reviewId,
      reviewedDiffHash: review.reviewedDiffHash,
      decision: review.decision,
      evidence: externalPass.reasons,
    });
    return {
      ok: false,
      stopped: true,
      stageStarted: false,
      externalPass,
      review,
      nextStage: null,
      linearIssue: null,
      notification: null,
      state,
      revision,
      detail: `External PASS not granted: ${externalPass.reasons.join("; ")}`,
    };
  }

  // External PASS — select next canonical stage (prefer self-coding-stage2)
  const nextStage = await selectNextCanonicalStage({
    afterStageId: opts.afterStageId ?? packet.stageId,
    preferStageId: opts.preferNextStageId ?? CANONICAL_NEXT_STAGE_ID,
  });
  state.nextStage = nextStage;

  if (nextStage.outcome === "NO_NEXT_STAGE" || !nextStage.nextStageId) {
    state.executionStatus = "COMPLETE";
    state.externalStageStatus = "PASS";
    await saveSupervisorState(state);
    await persistSupervisorReceipt({
      stageId: packet.stageId,
      executionStatus: "COMPLETE",
      supervisorStatus: "APPROVED",
      externalStageStatus: "PASS",
      reviewId: review.reviewId,
      reviewedDiffHash: review.reviewedDiffHash,
      decision: "APPROVE",
      nextStageId: null,
      evidence: [nextStage.reason],
    });
    return {
      ok: true,
      stopped: true,
      stageStarted: false,
      externalPass,
      review,
      nextStage,
      linearIssue: null,
      notification: null,
      state,
      revision,
      detail: "External PASS; NO_NEXT_STAGE — stopped",
    };
  }

  let linearIssue: LinearStageIssue | null = null;
  let linearDetail = "no linear";
  if (nextStage.humanGate) {
    const upserted = await upsertLinearStageIssue({
      selection: nextStage,
      previousStageSummary: `External PASS for ${packet.stageId} (review ${review.reviewId})`,
      openAIReviewId: review.reviewId,
      riskClass: nextStage.riskClass,
    });
    linearIssue = upserted.issue;
    linearDetail = upserted.detail;
    state.linearIssueId = linearIssue?.issueId ?? null;
    state.linearIssueUrl = linearIssue?.issueUrl ?? null;
    state.linearProvider = upserted.provider;
    state.approvalState = {
      status: "READY_FOR_APPROVAL",
      stageId: nextStage.nextStageId,
      approvalId: null,
      approvedAt: null,
      consumedAt: null,
    };
    state.externalStageStatus = "WAITING_HUMAN";
  }

  let notification: SupervisorEngineResult["notification"] = null;
  if (linearIssue) {
    const n = await notifyNextStageReady({
      selection: nextStage,
      issue: linearIssue,
      previousStageId: packet.stageId,
      reviewId: review.reviewId,
      notifier: opts.notifier,
    });
    notification = {
      sent: n.sent,
      deduped: n.deduped,
      deliveryKey: n.deliveryKey,
      detail: n.detail,
    };
  }

  state.executionStatus = "COMPLETE";
  state.supervisorStatus = "APPROVED";
  await saveSupervisorState(state);
  await persistSupervisorReceipt({
    stageId: packet.stageId,
    executionStatus: "COMPLETE",
    supervisorStatus: "APPROVED",
    externalStageStatus: state.externalStageStatus,
    reviewId: review.reviewId,
    reviewedDiffHash: review.reviewedDiffHash,
    decision: "APPROVE",
    nextStageId: nextStage.nextStageId,
    linearIssueId: linearIssue?.issueId ?? null,
    evidence: [
      "External PASS",
      nextStage.reason,
      linearIssue
        ? `Linear ${linearIssue.status} (${linearIssue.issueId})`
        : `linear unavailable: ${linearDetail}`,
      "STOP — next stage not started",
    ],
  });

  return {
    ok: true,
    stopped: true,
    stageStarted: false,
    externalPass,
    review,
    nextStage,
    linearIssue,
    notification,
    state,
    revision,
    detail: nextStage.humanGate
      ? linearIssue
        ? `External PASS → Linear READY FOR APPROVAL for ${nextStage.nextStageId}; STOP`
        : `External PASS → next stage ${nextStage.nextStageId} handoff (Linear: ${linearDetail}); STOP`
      : `External PASS → next stage ${nextStage.nextStageId}; STOP (not auto-started)`,
  };
}

/**
 * Real handoff: prepare self-coding-stage2 as Linear READY FOR APPROVAL, notify once, STOP.
 * Does NOT start Stage 2.
 * production=true → requireLive Linear + live Discord (no FixtureDiscordNotifier default).
 */
export async function prepareSelfCodingStage2Handoff(opts?: {
  previousStageId?: string | null;
  openAIReviewId?: string | null;
  notifier?: DiscordNotifier;
  fixtureDiscord?: boolean;
  /** Production closeout path: require live Linear; live Discord. */
  production?: boolean;
  forceFile?: boolean;
}): Promise<{
  ok: boolean;
  selection: NextStageSelection;
  issue: LinearStageIssue | null;
  linearIntegrationStatus: import("./types").IntegrationStatus | null;
  linearDetail: string | null;
  notification: Awaited<ReturnType<typeof notifyNextStageReady>> | null;
  state: SupervisorPersistedState;
  stageStarted: false;
  detail: string;
}> {
  const selection = await selectNextCanonicalStage({
    preferStageId: CANONICAL_NEXT_STAGE_ID,
    afterStageId: opts?.previousStageId ?? null,
  });

  if (
    selection.outcome !== "NEXT_STAGE" ||
    selection.nextStageId !== CANONICAL_NEXT_STAGE_ID
  ) {
    const state = await loadSupervisorState();
    return {
      ok: false,
      selection,
      issue: null,
      linearIntegrationStatus: null,
      linearDetail: null,
      notification: null,
      state,
      stageStarted: false,
      detail: `Expected ${CANONICAL_NEXT_STAGE_ID}; got ${selection.nextStageId} (${selection.outcome})`,
    };
  }

  if (!selection.humanGate) {
    const state = await loadSupervisorState();
    return {
      ok: false,
      selection,
      issue: null,
      linearIntegrationStatus: null,
      linearDetail: null,
      notification: null,
      state,
      stageStarted: false,
      detail: "self-coding-stage2 must remain human-gated",
    };
  }

  const upserted = await upsertLinearStageIssue({
    selection,
    previousStageSummary: opts?.previousStageId
      ? `Handoff after ${opts.previousStageId}`
      : "Development Supervisor Stage 1 handoff",
    openAIReviewId: opts?.openAIReviewId ?? null,
    requireLive: opts?.production === true,
    // Fixtures/smoke: always file. Production: never file fallback.
    forceFile:
      opts?.forceFile === true ||
      (opts?.production !== true && opts?.forceFile !== false),
  });
  const issue = upserted.issue;

  const notifier =
    opts?.notifier ||
    (opts?.production === true || opts?.fixtureDiscord === false
      ? undefined
      : new FixtureDiscordNotifier());

  let notification: Awaited<ReturnType<typeof notifyNextStageReady>> | null =
    null;
  if (issue) {
    notification = await notifyNextStageReady({
      selection,
      issue,
      previousStageId: opts?.previousStageId ?? null,
      reviewId: opts?.openAIReviewId ?? null,
      notifier,
    });
  }

  let state = await loadSupervisorState();
  state = {
    ...emptySupervisorState(state),
    nextStage: selection,
    linearIssueId: issue?.issueId ?? null,
    linearIssueUrl: issue?.issueUrl ?? null,
    linearProvider: upserted.provider,
    latestReviewId: opts?.openAIReviewId ?? state.latestReviewId,
    externalStageStatus: "WAITING_HUMAN",
    approvalState: {
      status: "READY_FOR_APPROVAL",
      stageId: CANONICAL_NEXT_STAGE_ID,
      approvalId: null,
      approvedAt: null,
      consumedAt: null,
    },
    executionStatus: "COMPLETE",
    supervisorStatus: state.supervisorStatus || "APPROVED",
  };
  await saveSupervisorState(state);

  const linearOk =
    upserted.integrationStatus === "PASS" ||
    upserted.integrationStatus === "FIXTURE";
  return {
    ok: linearOk || opts?.production === true,
    selection,
    issue,
    linearIntegrationStatus: upserted.integrationStatus,
    linearDetail: upserted.detail,
    notification,
    state,
    stageStarted: false,
    detail: issue
      ? "Prepared self-coding-stage2 Linear READY FOR APPROVAL + Discord notify; Stage 2 NOT started"
      : `self-coding-stage2 handoff prepared without live Linear (${upserted.integrationStatus}: ${upserted.detail}); Stage 2 NOT started`,
  };
}
