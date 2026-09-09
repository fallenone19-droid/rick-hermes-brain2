/**
 * Development Automation Stage 2 — persistent unattended loop.
 * Cursor chat history is NOT the source of truth.
 */
import { createHash, randomUUID } from "node:crypto";
import {
  buildIdempotencyKey,
  emptyAutomationState,
  isCompleted,
  loadAutomationState,
  markCompletion,
  saveAutomationState,
  type AutomationState,
} from "./automation-state";
import { formatStopPacket, persistStopPacket } from "./audit-packet";
import { notifyApprovalRequired } from "./approval-notify";
import type { BuildRoadmap, StopPacket } from "./contracts";
import {
  consumeApprovedApproval,
  loadPendingApproval,
  requestStageApproval,
} from "./pending-approval";
import {
  emptyPendingReview,
  loadPendingReview,
  savePendingReview,
} from "./pending-review";
import { loadRuns } from "./persistence";
import {
  loadResumeState,
  mayResumeFromQuotaPause,
  resumeFromQuotaPause,
} from "./quota-recovery";
import { ensureRepoFreshness, type RepoFreshnessResult } from "./repo-freshness";
import { decideResumeAction } from "./resume-engine";
import { ensureCanonicalRoadmap, getStage, nextApprovedStage } from "./roadmap";
import { recordAutomationWake, type AutomationLastRun } from "./run-ledger";
import { runOrchestrator } from "./stage-runner";
import { loadEffectiveRoadmap } from "./stage-runtime";
import { hashStopPacket } from "./notifications";

export type AutomationLoopOptions = {
  maxStagesPerRun?: number;
  fixtureMode?: boolean;
  skipFetch?: boolean;
  forceResetToOriginMain?: boolean;
  /** For tests: skip discord */
  silentNotify?: boolean;
  capacityAvailable?: boolean;
  /** Optional planned stage to request approval for when idle */
  requestApprovalForStageId?: string | null;
  /** Test hooks */
  freshnessOverride?: RepoFreshnessResult | null;
};

export type AutomationLoopResult = {
  ok: boolean;
  exitCode: number;
  decision: string;
  detail: string;
  wakeId: string;
  automation: AutomationState;
  freshness: RepoFreshnessResult | null;
  stagesRun: number;
  booksStage7Executed: false;
  text: string;
};

const HARD_CAP = 3;

function packetFromRun(
  last: Awaited<ReturnType<typeof loadRuns>>[number],
  stageName: string,
  lane: string,
): StopPacket {
  return {
    stage: `${last.stageId} — ${stageName}`,
    lane,
    runId: last.runId,
    status: last.status,
    stageResult: last.stageResult,
    stopReason: String(last.stopReason || ""),
    whatChanged: last.evidence.slice(0, 8),
    filesChanged: last.filesChanged,
    smokeResults: last.smokeResults.map((r) => ({
      command: r.command,
      result: r.ok ? "PASS" : "FAIL",
    })),
    auditResults: last.auditResults.map((r) => ({
      command: r.command,
      result: r.ok ? "PASS" : "FAIL",
    })),
    regressionResults: (() => {
      const cmds = last.regressionResults || [];
      const sec = cmds.find((c) => /cyber|security/i.test(c.command));
      const aut = cmds.find((c) => /autonomy/i.test(c.command));
      return {
        security: sec ? (sec.ok ? "PASS" : "FAIL") : "NOT_AVAILABLE",
        autonomy: aut ? (aut.ok ? "PASS" : "FAIL") : "NOT_AVAILABLE",
        relevantPriorStages: "n/a",
      };
    })(),
    safetyState: {
      platformWrites: "DISABLED",
      autonomousSpending: "DISABLED",
      autonomousPublishing: "DISABLED",
      productionDeployment: "DISABLED",
      moneyGate: "NOT_CLEARED",
      hardwareConfirmed: false,
    },
    externalLiveAcceptance: [],
    scoresBefore: {},
    scoresAfter: {},
    scoreChanges: [],
    biggestRemainingGap: "See roadmap",
    knownBlockers: [],
    michaelActionRequired: last.michaelActionRequired,
    chatgptReviewNeeded: last.status === "REVIEW_REQUIRED" ? "YES" : "NO",
    nextStageProposed: last.nextStageProposal,
    autoContinueEligible: "NO",
    evidenceSummary: last.evidence.slice(0, 8),
  };
}

async function tryAutoReview(opts: {
  stageId: string;
  runId: string;
  packet: StopPacket;
  fixtureMode: boolean;
}): Promise<{
  decision: string;
  humanActionRequired: boolean;
  detail: string;
  provider?: string;
  reviewId?: string;
  inputHash?: string;
  idempotentReplay?: boolean;
  applied?: boolean;
}> {
  try {
    const review = await import("@/lib/rick-dev-review");
    const useFixture =
      opts.fixtureMode ||
      process.env.RICK_REVIEW_FIXTURE === "1" ||
      process.env.RICK_REVIEW_PROVIDER?.trim().toLowerCase() === "fixture";
    const r = await review.runAutoReview({
      stageId: opts.stageId,
      runId: opts.runId,
      stopPacket: opts.packet,
      fixtureProvider: useFixture,
    });
    return {
      decision: r.decision?.decision || "HUMAN_REVIEW_REQUIRED",
      humanActionRequired: Boolean(r.decision?.humanActionRequired ?? true),
      detail: r.decision?.reason || r.text || "",
      provider: r.decision?.provider,
      reviewId: r.decision?.reviewId,
      inputHash: r.decision?.inputHash,
      idempotentReplay: r.idempotentReplay,
      applied: r.roadmapApplied,
    };
  } catch (e) {
    return {
      decision: "HUMAN_REVIEW_REQUIRED",
      humanActionRequired: true,
      detail: `REVIEW_FAILED: ${(e as Error).message}`,
    };
  }
}

async function tryNotify(opts: {
  run: Awaited<ReturnType<typeof loadRuns>>[number];
  packet: StopPacket;
  stageName: string;
  lane: string;
  reviewDecision?: string;
  stopPacketPath?: string;
}): Promise<void> {
  try {
    const n = await import("./notifications");
    await n.notifyOnStageStop({
      run: opts.run,
      packet: opts.packet,
      stageName: opts.stageName,
      lane: opts.lane,
      stopPacketPath: opts.stopPacketPath,
      automatedReviewResult: opts.reviewDecision,
      nextStageEligibility:
        opts.reviewDecision === "APPROVE"
          ? "MODE A only — next stays PLANNED unless already APPROVED+allowedAutoContinue"
          : "STOP — human involvement or non-approve decision",
    });
  } catch (e) {
    console.warn(`notify skipped: ${e instanceof Error ? e.message : "unknown"}`);
  }
}

export async function runAutomationLoop(
  opts: AutomationLoopOptions = {},
): Promise<AutomationLoopResult> {
  const wakeId = `wake_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
  const maxStages = Math.max(
    1,
    Math.min(opts.maxStagesPerRun ?? 1, HARD_CAP),
  );
  const lines: string[] = [
    "=== Rick Development Orchestrator — Automation Stage 2 ===",
    `wakeId=${wakeId}`,
    `maxStagesPerAutomationRun=${maxStages} (hardCap=${HARD_CAP})`,
    "policy: chat history is NOT source of truth",
  ];

  let automation = await loadAutomationState();
  automation = {
    ...automation,
    state: "SYNCING",
    attemptCount: (automation.attemptCount || 0) + 1,
    runId: wakeId,
  };
  await saveAutomationState(automation);

  const freshness =
    opts.freshnessOverride ||
    (await ensureRepoFreshness({
      skipFetch: opts.skipFetch,
      forceResetToOriginMain: opts.forceResetToOriginMain,
    }));

  automation = {
    ...automation,
    sourceCommit: freshness.finalBaseCommit,
    sourceBranch: freshness.branch,
    freshness: {
      startingHead: freshness.startingHead,
      originMainHead: freshness.originMainHead,
      updateRequired: freshness.updateRequired,
      finalBaseCommit: freshness.finalBaseCommit,
      staleDetected: freshness.staleDetected,
      dirtyWorktree: freshness.dirtyWorktree,
    },
  };
  await saveAutomationState(automation);
  lines.push(
    `freshness ok=${freshness.ok} reason=${freshness.reason || "none"} classification=${freshness.worktreeClassification || "n/a"} head=${(freshness.finalBaseCommit || "").slice(0, 8)} origin/main=${(freshness.originMainHead || "").slice(0, 8)} updated=${freshness.updated}`,
  );

  let roadmap = await loadEffectiveRoadmap(await ensureCanonicalRoadmap());

  // Consume APPROVED pending approval before deciding work
  const pendingAppr = await loadPendingApproval();
  if (pendingAppr.status === "APPROVED" && pendingAppr.approvalId) {
    const consumed = await consumeApprovedApproval({
      approvalId: pendingAppr.approvalId,
      roadmap: await ensureCanonicalRoadmap(),
      expectedSourceCommit: freshness.finalBaseCommit,
    });
    lines.push(`approval consume: ${consumed.detail}`);
    if (consumed.roadmap) roadmap = consumed.roadmap;
    else roadmap = await loadEffectiveRoadmap(await ensureCanonicalRoadmap());
  }

  // Quota resume
  const resume = await loadResumeState();
  if (resume) {
    const capacityAvailable = opts.capacityAvailable !== false;
    if (mayResumeFromQuotaPause(resume, { capacityAvailable })) {
      const result = await resumeFromQuotaPause({ capacityAvailable });
      lines.push(
        `Resume from quota pause: ok=${result.ok} resumed=${result.resumed} — ${result.detail}`,
      );
      roadmap = await loadEffectiveRoadmap(await ensureCanonicalRoadmap());
      automation = markCompletion(
        {
          ...automation,
          state: "READY",
          pausedReason: null,
          recoverable: false,
        },
        buildIdempotencyKey({
          runId: resume.runId,
          stageId: resume.stageId,
          operation: "quota_resume",
        }),
      );
      await saveAutomationState(automation);
    } else {
      automation = {
        ...automation,
        state: "PAUSED_RECOVERABLE",
        pausedReason: resume.kind,
        recoverable: true,
        currentStageId: resume.stageId,
        nextRequiredAction: "RETRY_RECOVERABLE_PROVIDER_QUOTA_PAUSE",
      };
      await saveAutomationState(automation);
      const last: AutomationLastRun = {
        wakeId,
        startedAt: automation.updatedAt,
        completedAt: new Date().toISOString(),
        result: "PAUSED_RECOVERABLE",
        state: "PAUSED_RECOVERABLE",
        stageId: resume.stageId,
        decision: "RETRY_RECOVERABLE",
        sourceCommit: freshness.finalBaseCommit,
        originMainCommit: freshness.originMainHead,
        detail: "capacity not available",
        booksStage7Executed: false,
      };
      await recordAutomationWake(last);
      lines.push("capacity not available — remaining PAUSED_RECOVERABLE");
      return {
        ok: true,
        exitCode: 0,
        decision: "RETRY_RECOVERABLE",
        detail: lines.join("\n"),
        wakeId,
        automation,
        freshness,
        stagesRun: 0,
        booksStage7Executed: false,
        text: lines.join("\n"),
      };
    }
  }

  const decision = await decideResumeAction({
    roadmap,
    automation,
    freshness,
    plannedStageNeedingApproval: opts.requestApprovalForStageId ?? null,
  });
  lines.push(`resume decision: ${decision.action} — ${decision.detail}`);

  const finish = async (
    result: Omit<AutomationLoopResult, "text" | "wakeId" | "booksStage7Executed"> & {
      lines?: string[];
    },
  ): Promise<AutomationLoopResult> => {
    const text = [...lines, ...(result.lines || [])].join("\n");
    const last: AutomationLastRun = {
      wakeId,
      startedAt: automation.updatedAt,
      completedAt: new Date().toISOString(),
      result: result.decision,
      state: result.automation.state,
      stageId: result.automation.currentStageId,
      decision: result.decision,
      sourceCommit: freshness.finalBaseCommit,
      originMainCommit: freshness.originMainHead,
      detail: result.detail.slice(0, 500),
      booksStage7Executed: false,
    };
    await recordAutomationWake(last);
    await saveAutomationState(result.automation);
    return {
      ...result,
      wakeId,
      booksStage7Executed: false,
      text,
    };
  };

  if (decision.action === "STOP_BLOCKED") {
    automation = {
      ...automation,
      state: "BLOCKED",
      pausedReason: decision.reason,
      recoverable: false,
      nextRequiredAction: "HUMAN_FIX",
    };
    return finish({
      ok: false,
      exitCode: decision.reason === "WORKTREE_DIRTY" ? 0 : 1,
      decision: decision.action,
      detail: decision.detail,
      automation,
      freshness,
      stagesRun: 0,
    });
  }

  if (decision.action === "RETRY_RECOVERABLE") {
    automation = {
      ...automation,
      state: "PAUSED_RECOVERABLE",
      pausedReason: decision.reason,
      recoverable: true,
      currentStageId: decision.stageId,
      nextRequiredAction: "RETRY_LATER",
    };
    return finish({
      ok: true,
      exitCode: 0,
      decision: decision.action,
      detail: decision.detail,
      automation,
      freshness,
      stagesRun: 0,
    });
  }

  if (decision.action === "STOP_HUMAN_REVIEW_REQUIRED") {
    automation = {
      ...automation,
      state: "HUMAN_REVIEW_REQUIRED",
      nextRequiredAction: "MICHAEL_CHATGPT_REVIEW",
    };
    return finish({
      ok: true,
      exitCode: 0,
      decision: decision.action,
      detail: decision.detail,
      automation,
      freshness,
      stagesRun: 0,
    });
  }

  if (decision.action === "WAIT_FOR_APPROVAL") {
    automation = {
      ...automation,
      state: "WAITING_APPROVAL",
      pendingApprovalId: decision.approvalId,
      currentStageId: decision.stageId,
      nextRequiredAction: "HUMAN_APPROVE_OR_REJECT",
    };
    const pa = await loadPendingApproval();
    if (!opts.silentNotify && pa.approvalId) {
      const n = await notifyApprovalRequired({
        approval: pa,
        commit: freshness.finalBaseCommit,
      });
      lines.push(`approval notify: sent=${n.sent} deduped=${n.deduped} ${n.detail}`);
    }
    return finish({
      ok: true,
      exitCode: 0,
      decision: decision.action,
      detail: decision.detail,
      automation,
      freshness,
      stagesRun: 0,
    });
  }

  if (decision.action === "REQUEST_APPROVAL") {
    const stage = getStage(roadmap, decision.stageId)!;
    const req = await requestStageApproval({
      stageId: stage.id,
      stageTitle: stage.name,
      reason: "Human roadmap approval required",
      sourceCommit: freshness.finalBaseCommit,
    });
    lines.push(`approval request: created=${req.created} ${req.detail}`);
    automation = {
      ...automation,
      state: "WAITING_APPROVAL",
      pendingApprovalId: req.approval.approvalId,
      currentStageId: stage.id,
      nextRequiredAction: "HUMAN_APPROVE_OR_REJECT",
    };
    if (!opts.silentNotify) {
      const n = await notifyApprovalRequired({
        approval: req.approval,
        commit: freshness.finalBaseCommit,
      });
      lines.push(`approval notify: sent=${n.sent} deduped=${n.deduped} ${n.detail}`);
    }
    return finish({
      ok: true,
      exitCode: 0,
      decision: "WAIT_FOR_APPROVAL",
      detail: decision.detail,
      automation,
      freshness,
      stagesRun: 0,
    });
  }

  if (decision.action === "NO_WORK") {
    automation = {
      ...automation,
      state: "IDLE",
      nextRequiredAction: "NONE",
      currentStageId: null,
    };
    return finish({
      ok: true,
      exitCode: 0,
      decision: decision.action,
      detail: decision.detail,
      automation,
      freshness,
      stagesRun: 0,
    });
  }

  if (decision.action === "RESUME_OPENAI_REVIEW") {
    const pending = await loadPendingReview();
    const reviewKey =
      pending.idempotencyKey ||
      buildIdempotencyKey({
        runId: pending.runId || wakeId,
        stageId: decision.stageId,
        operation: "openai_review",
        artifactVersion: pending.requestHash || "v1",
      });
    if (isCompleted(automation, reviewKey) && pending.reviewApplied) {
      lines.push(`skip review — already completed ${reviewKey}`);
      automation = {
        ...automation,
        state: "IDLE",
        nextRequiredAction: "NONE",
      };
      return finish({
        ok: true,
        exitCode: 0,
        decision: "NO_WORK",
        detail: "Review already applied",
        automation,
        freshness,
        stagesRun: 0,
      });
    }

    automation = {
      ...automation,
      state: "WAITING_REVIEW",
      pendingReviewId: pending.reviewId,
      currentStageId: decision.stageId,
      resumePoint: "OPENAI_REVIEW",
    };
    await saveAutomationState(automation);

    // Rebuild minimal packet from pending hashes / last run
    const runs = await loadRuns();
    const last =
      runs.find((r) => r.runId === pending.runId) ||
      runs.find((r) => r.stageId === decision.stageId) ||
      runs[0];
    if (!last) {
      automation = {
        ...automation,
        state: "BLOCKED",
        pausedReason: "HASH_MISMATCH",
        nextRequiredAction: "REBUILD_STOP_PACKET",
      };
      return finish({
        ok: false,
        exitCode: 1,
        decision: "STOP_BLOCKED",
        detail: "Pending review but no run/stop packet to resume",
        automation,
        freshness,
        stagesRun: 0,
      });
    }
    const stage = getStage(roadmap, decision.stageId);
    const packet = packetFromRun(last, stage?.name || decision.stageId, stage?.lane || "development");
    const review = await tryAutoReview({
      stageId: decision.stageId,
      runId: last.runId,
      packet,
      fixtureMode: Boolean(opts.fixtureMode),
    });
    lines.push(
      `Auto-review resume: ${review.decision} replay=${Boolean(review.idempotentReplay)} — ${review.detail}`,
    );
    await savePendingReview({
      ...pending,
      status:
        review.decision === "APPROVE"
          ? review.applied
            ? "APPLIED"
            : "APPROVED"
          : review.decision === "NEEDS_REPAIR"
            ? "NEEDS_REPAIR"
            : review.decision === "HUMAN_REVIEW_REQUIRED"
              ? "HUMAN_REVIEW_REQUIRED"
              : "INVALID_RESPONSE",
      attemptCount: pending.attemptCount + 1,
      lastAttemptAt: new Date().toISOString(),
      provider: review.provider || pending.provider,
      reviewId: review.reviewId || pending.reviewId,
      requestHash: review.inputHash || pending.requestHash,
      reviewApplied: Boolean(review.applied),
      deterministicValidationStatus: review.decision,
      idempotencyKey: reviewKey,
    });
    automation = markCompletion(
      {
        ...automation,
        state:
          review.humanActionRequired ? "HUMAN_REVIEW_REQUIRED" : "COMPLETE",
        lastSuccessfulRunId: review.decision === "APPROVE" ? last.runId : automation.lastSuccessfulRunId,
      },
      reviewKey,
    );
    if (!opts.silentNotify) {
      await tryNotify({
        run: last,
        packet,
        stageName: stage?.name || decision.stageId,
        lane: stage?.lane || "development",
        reviewDecision: review.decision,
      });
    }
    return finish({
      ok: true,
      exitCode: 0,
      decision: "RESUME_OPENAI_REVIEW",
      detail: review.detail,
      automation,
      freshness,
      stagesRun: 0,
    });
  }

  // START / RESUME stage
  const stageId =
    decision.action === "START_APPROVED_STAGE" ||
    decision.action === "RESUME_RUNNING_STAGE" ||
    decision.action === "RESUME_VERIFICATION"
      ? decision.stageId
      : null;

  if (!stageId) {
    automation = { ...automation, state: "IDLE" };
    return finish({
      ok: true,
      exitCode: 0,
      decision: "NO_WORK",
      detail: "No runnable stage",
      automation,
      freshness,
      stagesRun: 0,
    });
  }

  if (stageId === "books-stage7" && process.env.RICK_ALLOW_BOOKS_STAGE7 !== "1") {
    automation = {
      ...automation,
      state: "BLOCKED",
      pausedReason: "BOOKS_STAGE_7_GUARD",
    };
    return finish({
      ok: true,
      exitCode: 0,
      decision: "STOP_BLOCKED",
      detail: "Books Stage 7 execution refused",
      automation,
      freshness,
      stagesRun: 0,
    });
  }

  let stagesRun = 0;
  let currentId: string | undefined = stageId;
  roadmap = await loadEffectiveRoadmap(await ensureCanonicalRoadmap());

  while (currentId && stagesRun < maxStages) {
    const stage = getStage(roadmap, currentId);
    if (!stage || stage.status !== "APPROVED") {
      lines.push(`Stop: ${currentId} not APPROVED`);
      break;
    }
    if (stage.moneyGate || stage.requiresHumanReview) {
      lines.push(`Stop: ${currentId} requires human / money gate`);
      break;
    }

    const stageRunKey = buildIdempotencyKey({
      runId: wakeId,
      stageId: currentId,
      operation: "stage_execute",
    });
    if (isCompleted(automation, stageRunKey)) {
      lines.push(`skip stage execute — already completed ${stageRunKey}`);
      break;
    }

    automation = {
      ...automation,
      state: "RUNNING",
      currentStageId: currentId,
      currentStageStatus: stage.status,
      resumePoint: "STAGE_RUNNING",
      nextRequiredAction: "RUN_STAGE",
    };
    await saveAutomationState(automation);

    const result = await runOrchestrator({
      stageId: currentId,
      maxStagesPerRun: 1,
      fixtureMode: Boolean(opts.fixtureMode),
    });
    stagesRun += 1;
    lines.push(result.text);

    const runs = await loadRuns();
    const last = runs[0];
    if (!last) break;

    if (last.status === "PAUSED_RECOVERABLE") {
      automation = {
        ...automation,
        state: "PAUSED_RECOVERABLE",
        pausedReason: String(last.stopReason || "USAGE_LIMIT"),
        recoverable: true,
        resumePoint: "QUOTA_PAUSE",
      };
      lines.push("STOP — quota pause; resume-state preserved");
      break;
    }

    automation = {
      ...automation,
      state: "VERIFYING",
      resumePoint: "VERIFICATION",
    };
    await saveAutomationState(automation);

    const packet = packetFromRun(last, stage.name, stage.lane);
    const persisted = await persistStopPacket(last.runId, packet);
    void formatStopPacket;

    const stopHash = hashStopPacket(packet);
    const reviewKey = buildIdempotencyKey({
      runId: last.runId,
      stageId: last.stageId,
      operation: "openai_review",
      artifactVersion: stopHash.slice(0, 16),
    });

    await savePendingReview(
      emptyPendingReview({
        reviewId: null,
        stageId: last.stageId,
        runId: last.runId,
        stopPacketHash: stopHash,
        status: "READY",
        createdAt: new Date().toISOString(),
        attemptCount: 0,
        idempotencyKey: reviewKey,
        artifactHashes: [stopHash],
      }),
    );

    automation = {
      ...automation,
      state: "WAITING_REVIEW",
      resumePoint: "OPENAI_REVIEW",
      pendingReviewId: null,
    };
    await saveAutomationState(automation);

    const review = await tryAutoReview({
      stageId: last.stageId,
      runId: last.runId,
      packet,
      fixtureMode: Boolean(opts.fixtureMode),
    });
    lines.push(
      `Auto-review: ${review.decision} replay=${Boolean(review.idempotentReplay)} — ${review.detail}`,
    );

    await savePendingReview({
      ...(await loadPendingReview()),
      status:
        review.decision === "APPROVE"
          ? review.applied
            ? "APPLIED"
            : "APPROVED"
          : review.decision === "NEEDS_REPAIR"
            ? "NEEDS_REPAIR"
            : "HUMAN_REVIEW_REQUIRED",
      attemptCount: 1,
      lastAttemptAt: new Date().toISOString(),
      provider: review.provider || null,
      reviewId: review.reviewId || null,
      requestHash: review.inputHash || null,
      reviewApplied: Boolean(review.applied),
      deterministicValidationStatus: review.decision,
      idempotencyKey: reviewKey,
    });

    automation = markCompletion(
      markCompletion(
        {
          ...automation,
          lastSuccessfulRunId:
            last.stageResult === "PASS" ? last.runId : automation.lastSuccessfulRunId,
        },
        stageRunKey,
      ),
      reviewKey,
    );

    const escalateHuman =
      review.humanActionRequired ||
      review.decision === "HUMAN_REVIEW_REQUIRED" ||
      review.decision === "REJECT" ||
      review.decision === "NEEDS_REPAIR";

    if (!opts.silentNotify) {
      await tryNotify({
        run: last,
        packet: escalateHuman
          ? {
              ...packet,
              michaelActionRequired: [
                ...(packet.michaelActionRequired || []),
                `RICK NEEDS MICHAEL — Automated Review: ${review.decision}`,
              ],
            }
          : packet,
        stageName: stage.name,
        lane: stage.lane,
        reviewDecision: review.decision,
        stopPacketPath: persisted.path,
      });
    }

    if (last.status === "FAIL" || last.status === "BLOCKED" || escalateHuman) {
      automation = {
        ...automation,
        state: escalateHuman ? "HUMAN_REVIEW_REQUIRED" : "FAILED",
        nextRequiredAction: escalateHuman
          ? "MICHAEL_CHATGPT_REVIEW"
          : "INSPECT_FAILURE",
      };
      lines.push("STOP — human involvement or failure.");
      break;
    }

    automation = markCompletion(
      {
        ...automation,
        state: "COMPLETE",
        resumePoint: null,
        nextRequiredAction: "NONE",
      },
      buildIdempotencyKey({
        runId: last.runId,
        stageId: last.stageId,
        operation: "wake_complete",
      }),
    );

    roadmap = await loadEffectiveRoadmap(await ensureCanonicalRoadmap());
    const cont = nextApprovedStage(roadmap, last.stageId);
    if (
      !cont ||
      !cont.allowedAutoContinue ||
      cont.status !== "APPROVED" ||
      cont.requiresHumanReview ||
      cont.moneyGate ||
      cont.automatedReviewAllowed === false ||
      cont.id === "books-stage7"
    ) {
      lines.push("STOP — no preauthorized auto-continue.");
      break;
    }
    currentId = cont.id;
  }

  lines.push(`Automation complete. stagesRun=${stagesRun}`);
  lines.push(
    `session=${createHash("sha256").update(wakeId).digest("hex").slice(0, 12)}`,
  );
  lines.push("BOOKS STAGE 7 EXECUTED: NO");

  return finish({
    ok: true,
    exitCode: 0,
    decision: stagesRun > 0 ? "START_APPROVED_STAGE" : decision.action,
    detail: `stagesRun=${stagesRun}`,
    automation,
    freshness,
    stagesRun,
  });
}

/** Test helper — reset automation stage-2 files only */
export async function __resetAutomationStage2Store(): Promise<void> {
  const fs = await import("node:fs/promises");
  const {
    AUTOMATION_STATE_PATH,
  } = await import("./automation-state");
  const { PENDING_REVIEW_PATH } = await import("./pending-review");
  const { PENDING_APPROVAL_PATH, APPROVAL_AUDIT_PATH } = await import(
    "./pending-approval"
  );
  const { LAST_RUN_PATH, RUN_HISTORY_PATH } = await import("./run-ledger");
  const { STAGE_RUNTIME_PATH } = await import("./stage-runtime");
  const { RESUME_STATE_PATH, clearResumeState } = await import("./quota-recovery");
  for (const f of [
    AUTOMATION_STATE_PATH,
    PENDING_REVIEW_PATH,
    PENDING_APPROVAL_PATH,
    APPROVAL_AUDIT_PATH,
    LAST_RUN_PATH,
    RUN_HISTORY_PATH,
    STAGE_RUNTIME_PATH,
  ]) {
    try {
      await fs.unlink(f);
    } catch {
      /* ok */
    }
  }
  await clearResumeState();
  void RESUME_STATE_PATH;
  await saveAutomationState(emptyAutomationState());
  await savePendingReview(emptyPendingReview());
}
