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
import { loadRuns, loadStageSpec } from "./persistence";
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
import {
  clearDevelopmentOutputIfMerged,
  loadDevelopmentOutput,
  saveDevelopmentOutput,
} from "./development-output";
import {
  applyBaselineToAutomationState,
  applyBaselineToDevelopmentOutput,
  attributeSourceChangesSinceBaseline,
  baselineFromKnownCommit,
  toPersistedSourceBaseline,
  readHeadCommit,
} from "./source-baseline";
import { upsertRun } from "./stage-state";
import {
  FixturePrHandoffDriver,
  prepareDevelopmentPrHandoff,
  reconcileMergeStatus,
  attemptSafeAutoMerge,
  type PrHandoffDriver,
} from "./pr-handoff";
import { createOrdinaryOriginMergeDriver } from "./origin-merge-auth";
import { classifySourceOutput } from "./source-output";
import { stageBranchName, trySafeAutoProgression, tryWakeAutoApproval } from "./safe-progression";
import { notifyMergeRequired } from "./stage22-notify";

import { parseWakeReason, recordWake, type WakeReason } from "./wake-ledger";
import { decideCursorSpawn } from "./cursor-spawn-policy";
import {
  emptyUsageSnapshot,
  hashEvidenceInput,
  loadUsageSnapshot,
  planValidationTiers,
  saveUsageSnapshot,
} from "./usage-efficiency";
import {
  classifyFailure,
  isHumanGatedFailure,
  openRepairLedger,
  recordRepairAttempt,
} from "./bounded-repair";
import {
  buildSlimReviewPacket,
  estimateReviewPacketBytes,
} from "./slim-review-packet";
import { raiseHumanEscalation } from "./human-escalation";
import { recordSoakEvent } from "./soak-telemetry";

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
  /** Stage 2.2 — injectable PR driver (defaults to fixture in fixtureMode) */
  prDriver?: PrHandoffDriver | null;
  /** When true, stages may declare expected source output for PR handoff tests */
  expectSourceChanges?: boolean;
  /** Fixture files changed for source classification / PR tests */
  fixtureFilesChanged?: string[];
  /** Scheduled / CLI / post-merge wake reason (chat-independent). */
  wakeReason?: WakeReason | string;
  /** Fixture-only: force smoke failure for repair drills. */
  fixtureSmokeOk?: boolean;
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

/**
 * Re-attribute source output for an existing PASS run using its run baseline
 * (gitCommitBefore / sourceBaseCommit). Does not re-execute the stage.
 */
async function tryContinueAfterSourceBaselineRepair(opts: {
  automation: AutomationState;
  stageId: string;
  freshness: RepoFreshnessResult;
  fixtureFilesChanged?: string[];
  expectSourceChanges?: boolean;
  silentNotify?: boolean;
  prDriver?: PrHandoffDriver | null;
}): Promise<{
  handled: boolean;
  ok: boolean;
  exitCode: number;
  decision: string;
  detail: string;
  automation: AutomationState;
  extraLines: string[];
}> {
  const extraLines: string[] = [];
  const runs = await loadRuns();
  const last =
    runs.find(
      (r) =>
        r.stageId === opts.stageId &&
        r.stageResult === "PASS" &&
        (r.status === "PASS" ||
          r.status === "REVIEW_REQUIRED" ||
          r.status === "COMPLETE"),
    ) || runs.find((r) => r.stageId === opts.stageId && r.stageResult === "PASS");

  if (!last) {
    return {
      handled: false,
      ok: false,
      exitCode: 1,
      decision: "STOP_BLOCKED",
      detail: "No PASS run to re-attribute",
      automation: opts.automation,
      extraLines,
    };
  }

  const pending = await loadPendingReview();
  if (
    pending.stageId === opts.stageId &&
    pending.status !== "APPLIED" &&
    pending.status !== "APPROVED"
  ) {
    return {
      handled: false,
      ok: false,
      exitCode: 1,
      decision: "STOP_BLOCKED",
      detail: `Pending review not APPROVE/APPLIED (${pending.status})`,
      automation: opts.automation,
      extraLines,
    };
  }

  // Retry baseline = current checkout HEAD (prior CF implementation already on main).
  // Do not inherit the historical run's pre-merge parent commit.
  const baseCommit =
    readHeadCommit() ||
    opts.freshness.finalBaseCommit ||
    last.sourceBaseCommit ||
    last.gitCommitBefore;

  if (!baseCommit) {
    return {
      handled: false,
      ok: false,
      exitCode: 1,
      decision: "STOP_BLOCKED",
      detail: "Missing source baseline commit on PASS run",
      automation: opts.automation,
      extraLines,
    };
  }

  const baseline = baselineFromKnownCommit({
    runId: last.runId,
    stageId: last.stageId,
    baseCommit,
    branch: last.branch,
    startedAt: new Date().toISOString(),
  });
  extraLines.push(
    `retry baseline from current HEAD: ${baseCommit.slice(0, 8)} (not historical parent)`,
  );

  const liveAttr = attributeSourceChangesSinceBaseline({ baseline });
  const changedForClass =
    opts.fixtureFilesChanged !== undefined
      ? opts.fixtureFilesChanged
      : liveAttr.changedFiles;

  const finalAttr = {
    ...liveAttr,
    changedFiles: changedForClass,
  };

  last.filesChanged = changedForClass;
  last.sourceBaseCommit = baseline.baseCommit;
  last.sourceBaseTreeHash = baseline.baseTreeHash;
  last.sourceFinalCommit = liveAttr.sourceFinalCommit;
  last.sourceDiffHash = liveAttr.sourceDiffHash;
  await upsertRun(last);

  let automation = applyBaselineToAutomationState(
    opts.automation,
    toPersistedSourceBaseline(finalAttr),
  );

  const stageSpec = await loadStageSpec(opts.stageId);

  const sourceClass = classifySourceOutput({
    changedFiles: changedForClass,
    stageSpec,
    expectsSourceChanges:
      opts.expectSourceChanges === true ||
      Boolean(stageSpec?.scopeAllowPrefixes?.length) ||
      changedForClass.length === 0,
  });

  extraLines.push(
    `source baseline repair: base=${baseline.baseCommit.slice(0, 8)} files=${changedForClass.length} class=${sourceClass.classification} blocked=${sourceClass.blocked}`,
  );

  automation = applyBaselineToAutomationState(
    automation,
    toPersistedSourceBaseline(finalAttr),
  );
  await saveDevelopmentOutput(
    applyBaselineToDevelopmentOutput(await loadDevelopmentOutput(), finalAttr),
  );

  if (sourceClass.blocked) {
    automation = {
      ...automation,
      state: "BLOCKED",
      pausedReason: "UNEXPECTED_SOURCE_CHANGE",
      nextRequiredAction: "INSPECT_SOURCE_OUTPUT",
      currentStageId: opts.stageId,
    };
    extraLines.push(
      `STOP — source output still blocked after baseline repair: ${sourceClass.reasons.join("; ")}`,
    );
    return {
      handled: true,
      ok: true,
      exitCode: 0,
      decision: "STOP_BLOCKED",
      detail: sourceClass.reasons.join("; "),
      automation,
      extraLines,
    };
  }

  // Clear block — continue handoff / progression without re-running stage
  const roadmap = await loadEffectiveRoadmap(await ensureCanonicalRoadmap());
  const stage = getStage(roadmap, opts.stageId);
  if (!stage) {
    return {
      handled: true,
      ok: false,
      exitCode: 1,
      decision: "STOP_BLOCKED",
      detail: `Stage not found: ${opts.stageId}`,
      automation,
      extraLines,
    };
  }

  const reviewDecision = "APPROVE";
  const prog = await trySafeAutoProgression({
    roadmap,
    completedStageId: opts.stageId,
    priorReviewDecision: reviewDecision,
    priorReviewId: pending.reviewId,
    deterministicValidationStatus: reviewDecision,
    sourceCommit: opts.freshness.finalBaseCommit,
    unexpectedDirty: Boolean(
      opts.freshness.unexpectedDirtyFiles &&
        opts.freshness.unexpectedDirtyFiles.length > 0,
    ),
    silentNotify: opts.silentNotify,
  });
  extraLines.push(
    `auto-progression: ${prog.autoApproval} next=${prog.nextStageId} gates=${prog.blockingGates.join(",") || "none"} continue=${prog.mayAutoContinue}`,
  );

  if (
    sourceClass.classification === "SOURCE_CHANGE_EXPECTED" &&
    changedForClass.length > 0
  ) {
    const handoff = await prepareDevelopmentPrHandoff({
      runId: last.runId,
      stage,
      stageSpec,
      baseCommit: baseline.baseCommit,
      branch: stageBranchName(stage, last.runId),
      changedFiles: changedForClass,
      verifiedFiles: changedForClass.filter((f) =>
        sourceClass.changedFiles.includes(f),
      ),
      testResults: last.smokeResults.map((r) => ({
        command: r.command,
        result: r.ok ? "PASS" : "FAIL",
      })),
      auditResults: last.auditResults.map((a) => ({
        command: a.command,
        result: a.ok ? "PASS" : "FAIL",
      })),
      reviewDecision,
      deterministicValidation: reviewDecision,
      policyValidation: "PASS",
      sourceClassification: sourceClass.classification,
      nextPlannedStage: prog.nextStageId,
      autoApprovalDecision: `${prog.autoApproval}:${prog.nextStageId || "none"}`,
      driver: opts.prDriver || undefined,
    });
    extraLines.push(
      `PR handoff: ok=${handoff.ok} status=${handoff.manifest.status} pr=${handoff.manifest.prId || "none"}`,
    );
    if (handoff.waitingMerge) {
      automation = {
        ...automation,
        state: "WAITING_MERGE",
        pausedReason: null,
        nextRequiredAction: "WAIT_FOR_MERGE",
        currentStageId: opts.stageId,
        resumePoint: "WAITING_MERGE",
      };
      return {
        handled: true,
        ok: true,
        exitCode: 0,
        decision: "WAIT_FOR_MERGE",
        detail: "PR handoff waiting merge after baseline repair",
        automation,
        extraLines,
      };
    }
  } else {
    extraLines.push(
      `PR handoff: NOT REQUIRED (source=${sourceClass.classification} files=${changedForClass.length})`,
    );
  }

  automation = markCompletion(
    {
      ...automation,
      state: "COMPLETE",
      pausedReason: null,
      resumePoint: null,
      nextRequiredAction: prog.mayAutoContinue
        ? "AUTO_CONTINUE_NEXT"
        : "NONE",
      currentStageId: opts.stageId,
      lastSuccessfulRunId: last.runId,
    },
    buildIdempotencyKey({
      runId: last.runId,
      stageId: opts.stageId,
      operation: "source_baseline_repair_complete",
    }),
  );
  extraLines.push("STOP — no preauthorized auto-continue (baseline repair).");
  extraLines.push("NEXT STAGE STARTED: NO");

  return {
    handled: true,
    ok: true,
    exitCode: 0,
    decision: "SOURCE_BASELINE_REPAIR",
    detail: `source=${sourceClass.classification}; PR ${
      sourceClass.classification === "SOURCE_CHANGE_EXPECTED" &&
      changedForClass.length > 0
        ? "attempted"
        : "NOT REQUIRED"
    }`,
    automation,
    extraLines,
  };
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
    "=== Rick Development Orchestrator — Automation Stage 2.2 ===",
    `wakeId=${wakeId}`,
    `maxStagesPerAutomationRun=${maxStages} (hardCap=${HARD_CAP})`,
    "policy: chat history is NOT source of truth",
    "policy: safe auto-approval + PR handoff (Stage 2.2)",
  ];

  let automation = await loadAutomationState();
  automation = {
    ...automation,
    state: "SYNCING",
    attemptCount: (automation.attemptCount || 0) + 1,
    runId: wakeId,
  };
  await saveAutomationState(automation);

  const wakeReason = parseWakeReason(
    typeof opts.wakeReason === "string" ? opts.wakeReason : undefined,
  );
  const wakeRecord = await recordWake({
    reason: wakeReason === "UNKNOWN" ? "CURSOR_AUTOMATION" : wakeReason,
    stageId: automation.currentStageId,
    sourceCommit: null,
    detail: `automation-loop wakeId=${wakeId}`,
  });
  lines.push(
    `wakeLedger: id=${wakeRecord.wakeId} reason=${wakeRecord.reason} suppressed=${wakeRecord.suppressed} at=${wakeRecord.triggeredAt}`,
  );
  await recordSoakEvent({
    type: wakeRecord.suppressed ? "WAKE_SUPPRESSED" : "WAKE",
    wakeId: wakeRecord.wakeId,
    stageId: automation.currentStageId,
    detail: wakeRecord.detail,
  });
  // Duplicate wake must not spawn a *new* Cursor run, but must still
  // resume WAIT_FOR_MERGE / RECONCILE / review / recoverable work.
  if (wakeRecord.suppressed) {
    lines.push(
      `duplicate wake noted (duplicateOf=${wakeRecord.duplicateOf}) — resume-first continues; new Cursor spawn blocked`,
    );
  }

  // Ordinary AUTO merge: prefer Origin API-key child-env driver when present.
  // Fixture mode / explicit driver / missing CURSOR_API_KEY → fixture driver.
  const prDriver: PrHandoffDriver =
    opts.prDriver ||
    (opts.fixtureMode
      ? new FixturePrHandoffDriver()
      : createOrdinaryOriginMergeDriver() || new FixturePrHandoffDriver());

  // Stage 2.2 — if waiting on merge, allow reconcile even when verified source dirt remains
  const earlyDevOut = await loadDevelopmentOutput();
  const mergeWaitActive =
    earlyDevOut.status === "MERGE_PENDING" ||
    earlyDevOut.status === "PR_CREATED" ||
    automation.state === "WAITING_MERGE";

  let freshness =
    opts.freshnessOverride ||
    (await ensureRepoFreshness({
      skipFetch: opts.skipFetch,
      forceResetToOriginMain: opts.forceResetToOriginMain,
    }));

  if (
    !freshness.ok &&
    freshness.reason === "WORKTREE_DIRTY" &&
    mergeWaitActive &&
    earlyDevOut.changedFiles.length > 0
  ) {
    const dirty = freshness.dirtyFiles || [];
    const allowed = new Set(earlyDevOut.changedFiles);
    const unexpected = dirty.filter((f) => !allowed.has(f));
    if (unexpected.length === 0) {
      freshness = {
        ...freshness,
        ok: true,
        reason: null,
        dirtyWorktree: true,
        worktreeClassification: "MANAGED_STATE_DIRTY",
      };
      lines.push(
        "freshness: MERGE_PENDING allows verified source dirt (no unexpected files)",
      );
    }
  }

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

  // Source-output baseline repair — before resume decision so IDLE+pausedReason
  // or BLOCKED UNEXPECTED_SOURCE_CHANGE both re-attribute without re-running.
  const sourceBlockStageId =
    automation.currentStageId ||
    (await loadPendingReview()).stageId ||
    automation.sourceBaseline?.stageId ||
    null;
  if (
    automation.pausedReason === "UNEXPECTED_SOURCE_CHANGE" &&
    sourceBlockStageId &&
    (automation.state === "BLOCKED" ||
      automation.state === "IDLE" ||
      automation.state === "FAILED" ||
      automation.state === "COMPLETE")
  ) {
    const repaired = await tryContinueAfterSourceBaselineRepair({
      automation: {
        ...automation,
        currentStageId: sourceBlockStageId,
      },
      stageId: sourceBlockStageId,
      freshness,
      fixtureFilesChanged: opts.fixtureFilesChanged,
      expectSourceChanges: opts.expectSourceChanges,
      silentNotify: opts.silentNotify,
      prDriver:
        opts.prDriver ||
        (opts.fixtureMode ? new FixturePrHandoffDriver() : null),
    });
    lines.push(...repaired.extraLines);
    if (repaired.handled) {
      const last: AutomationLastRun = {
        wakeId,
        startedAt: automation.updatedAt,
        completedAt: new Date().toISOString(),
        result: repaired.decision,
        state: repaired.automation.state,
        stageId: repaired.automation.currentStageId,
        decision: repaired.decision,
        sourceCommit: freshness.finalBaseCommit,
        originMainCommit: freshness.originMainHead,
        detail: repaired.detail.slice(0, 500),
        booksStage7Executed: false,
        sourceBaseCommit:
          repaired.automation.sourceBaseline?.baseCommit ?? null,
        sourceBaseTreeHash:
          repaired.automation.sourceBaseline?.baseTreeHash ?? null,
        sourceFinalCommit:
          repaired.automation.sourceBaseline?.sourceFinalCommit ?? null,
        sourceDiffHash:
          repaired.automation.sourceBaseline?.sourceDiffHash ?? null,
        changedFiles: repaired.automation.sourceBaseline?.changedFiles ?? [],
      };
      await recordAutomationWake(last);
      await saveAutomationState(repaired.automation);
      return {
        ok: repaired.ok,
        exitCode: repaired.exitCode,
        decision: repaired.decision,
        detail: [...lines].join("\n"),
        wakeId,
        automation: repaired.automation,
        freshness,
        stagesRun: 0,
        booksStage7Executed: false,
        text: [...lines].join("\n"),
      };
    }
    automation = repaired.automation;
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

  let decision = await decideResumeAction({
    roadmap,
    automation,
    freshness,
    plannedStageNeedingApproval: opts.requestApprovalForStageId ?? null,
  });
  lines.push(`resume decision: ${decision.action} — ${decision.detail}`);

  let spawnDecision = decideCursorSpawn({
    resume: decision,
    wakeSuppressed: wakeRecord.suppressed,
  });
  lines.push(
    `cursorSpawn: spawnNew=${spawnDecision.spawnNewCursorAgent} reason=${spawnDecision.reason} — ${spawnDecision.detail}`,
  );
  await recordSoakEvent({
    type: spawnDecision.spawnNewCursorAgent
      ? "NEW_RUN"
      : decision.action === "NO_WORK"
        ? "IDLE"
        : "RESUME",
    stageId:
      "stageId" in decision
        ? ((decision as { stageId?: string | null }).stageId ?? null)
        : null,
    detail: spawnDecision.detail,
  });
  const usageMode = spawnDecision.spawnNewCursorAgent ? "NEW_RUN" : "RESUME";
  await saveUsageSnapshot(
    emptyUsageSnapshot({
      ...(await loadUsageSnapshot()),
      mode: usageMode,
      stageId:
        "stageId" in decision
          ? ((decision as { stageId?: string | null }).stageId ?? null)
          : null,
      model: process.env.RICK_CURSOR_MODEL || "glm-5.3",
    }),
  );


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
      sourceBaseCommit: result.automation.sourceBaseline?.baseCommit ?? null,
      sourceBaseTreeHash:
        result.automation.sourceBaseline?.baseTreeHash ?? null,
      sourceFinalCommit:
        result.automation.sourceBaseline?.sourceFinalCommit ?? null,
      sourceDiffHash: result.automation.sourceBaseline?.sourceDiffHash ?? null,
      changedFiles: result.automation.sourceBaseline?.changedFiles ?? [],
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
    const isSourceAttrBlock =
      (automation.pausedReason === "UNEXPECTED_SOURCE_CHANGE" ||
        decision.reason === "UNEXPECTED_SOURCE_CHANGE") &&
      Boolean(automation.currentStageId);

    if (isSourceAttrBlock && automation.currentStageId) {
      const repaired = await tryContinueAfterSourceBaselineRepair({
        automation,
        stageId: automation.currentStageId,
        freshness,
        fixtureFilesChanged: opts.fixtureFilesChanged,
        expectSourceChanges: opts.expectSourceChanges,
        silentNotify: opts.silentNotify,
        prDriver:
          opts.prDriver ||
          (opts.fixtureMode ? new FixturePrHandoffDriver() : null),
      });
      lines.push(...repaired.extraLines);
      if (repaired.handled) {
        return finish({
          ok: repaired.ok,
          exitCode: repaired.exitCode,
          decision: repaired.decision,
          detail: repaired.detail,
          automation: repaired.automation,
          freshness,
          stagesRun: 0,
        });
      }
    }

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

  if (
    decision.action === "WAIT_FOR_MERGE" ||
    decision.action === "RECONCILE_MERGE"
  ) {
    // Stage 2.3 — if policy already passed, attempt safe auto-merge before reconcile
    const pendingOut = await loadDevelopmentOutput();
    if (
      pendingOut.mergeEligible &&
      pendingOut.prId &&
      (pendingOut.status === "MERGE_POLICY_PASS" ||
        pendingOut.status === "MERGE_PENDING" ||
        pendingOut.status === "PR_CREATED" ||
        pendingOut.status === "AUTO_MERGE_REQUESTED")
    ) {
      const stageForMerge =
        (pendingOut.stageId && getStage(roadmap, pendingOut.stageId)) ||
        null;
      if (stageForMerge) {
        const driverAllowsMerge = Boolean(
          (prDriver as { allowAutoMerge?: boolean }).allowAutoMerge,
        );
        const auto = await attemptSafeAutoMerge({
          driver: prDriver,
          stage: stageForMerge,
          repositoryMergePolicyAllows: Boolean(
            stageForMerge.autoMergeEligible && driverAllowsMerge,
          ),
          sourceCommit: freshness.finalBaseCommit,
        });
        lines.push(
          `auto-merge attempt: ok=${auto.ok} merged=${auto.autoMerged} ${auto.detail}`,
        );
      }
    }
    const recon = await reconcileMergeStatus({
      driver: prDriver,
      expectedDiffHash: (await loadDevelopmentOutput()).reviewedDiffHash,
    });
    lines.push(`merge reconcile: ${recon.detail}`);
    if (recon.status === "MERGED" && recon.resumeFreshMain) {
      await clearDevelopmentOutputIfMerged();
      automation = {
        ...automation,
        state: "READY",
        resumePoint: null,
        nextRequiredAction: "DETECT_WORK",
        workingTreeExpectedClean: true,
        sourceCommit: freshness.originMainHead || freshness.finalBaseCommit,
      };
      lines.push("POST-MERGE: fresh main resume — DEVELOPMENT_OUTPUT cleared");
      // Re-decide work after merge (may auto-approve next if already APPROVED in runtime)
      roadmap = await loadEffectiveRoadmap(await ensureCanonicalRoadmap());
      const nextDec = await decideResumeAction({
        roadmap,
        automation,
        freshness: { ...freshness, ok: true, reason: null, dirtyWorktree: false },
        plannedStageNeedingApproval: opts.requestApprovalForStageId ?? null,
      });
      lines.push(`post-merge resume decision: ${nextDec.action} — ${nextDec.detail}`);
      if (nextDec.action === "START_APPROVED_STAGE") {
        // Fall through by rewriting decision path — set current and continue loop below
        automation = {
          ...automation,
          state: "READY",
          currentStageId: nextDec.stageId,
          nextRequiredAction: "START_APPROVED_STAGE",
        };
        await saveAutomationState(automation);
        // Jump into stage execution by setting decision-like state
        const stageId = nextDec.stageId;
        const contStage = getStage(roadmap, stageId);
        if (contStage && contStage.status === "APPROVED") {
          // Use a labeled path: run one stage then stop for budget unless auto-continue
          let stagesRun = 0;
          let currentId: string | null = stageId;
          while (currentId && stagesRun < maxStages) {
            const stage = getStage(roadmap, currentId);
            if (!stage || stage.status !== "APPROVED") break;
            if (stage.id === "books-stage7" || stage.id === "learning-system-phase-a") {
              lines.push(`GUARD refuse ${stage.id}`);
              break;
            }
            const stageRunKey = buildIdempotencyKey({
              runId: wakeId,
              stageId: stage.id,
              operation: "stage_run",
            });
            if (isCompleted(automation, stageRunKey)) {
              lines.push(`skip duplicate stage_run ${stage.id}`);
              break;
            }
            automation = {
              ...automation,
              state: "RUNNING",
              currentStageId: stage.id,
              currentStageStatus: "RUNNING",
              resumePoint: "STAGE_RUNNING",
            };
            await saveAutomationState(automation);
            const orch = await runOrchestrator({
              stageId: stage.id,
              maxStagesPerRun: 1,
              fixtureMode: Boolean(opts.fixtureMode),
              fixtureOverrides: opts.fixtureMode
                ? {
                    filesChanged: opts.fixtureFilesChanged || [],
                    smokeOk: opts.fixtureSmokeOk,
                  }
                : undefined,
            });
            stagesRun += 1;
            lines.push(
              `post-merge stage run: ${stage.id} packets=${orch.packets?.length ?? 0} runs=${orch.runs?.length ?? 0}`,
            );
            roadmap = await loadEffectiveRoadmap(await ensureCanonicalRoadmap());
            const runs = await loadRuns();
            const last = runs[0];
            if (!last) break;
            const packet = packetFromRun(last, stage.name, stage.lane);
            await persistStopPacket(last.runId, packet);
            const stopHash = hashStopPacket(packet);
            const reviewKey = buildIdempotencyKey({
              runId: last.runId,
              stageId: last.stageId,
              operation: "openai_review",
              artifactVersion: stopHash.slice(0, 16),
            });
            const review = await tryAutoReview({
              stageId: last.stageId,
              runId: last.runId,
              packet,
              fixtureMode: Boolean(opts.fixtureMode),
            });
            lines.push(`post-merge review: ${review.decision}`);
            automation = markCompletion(
              markCompletion(automation, stageRunKey),
              reviewKey,
            );
            if (review.decision !== "APPROVE") {
              automation = {
                ...automation,
                state: "HUMAN_REVIEW_REQUIRED",
                nextRequiredAction: "MICHAEL_CHATGPT_REVIEW",
              };
              break;
            }
            const prog = await trySafeAutoProgression({
              roadmap,
              completedStageId: last.stageId,
              priorReviewDecision: review.decision,
              priorReviewId: review.reviewId || null,
              deterministicValidationStatus: review.decision,
              sourceCommit: freshness.finalBaseCommit,
              unexpectedDirty: false,
              silentNotify: opts.silentNotify,
            });
            lines.push(
              `auto-progression: ${prog.autoApproval} next=${prog.nextStageId} continue=${prog.mayAutoContinue}`,
            );
            roadmap = prog.roadmap;
            if (prog.mayAutoContinue && prog.nextStageId) {
              currentId = prog.nextStageId;
              continue;
            }
            currentId = null;
            automation = {
              ...automation,
              state: "COMPLETE",
              nextRequiredAction: prog.nextStageId
                ? "NEXT_WAKE_OR_APPROVED"
                : "NONE",
            };
          }
          return finish({
            ok: true,
            exitCode: 0,
            decision: "RECONCILE_MERGE",
            detail: `post-merge resume stagesRun=${stagesRun}`,
            automation,
            freshness,
            stagesRun,
          });
        }
      }
      return finish({
        ok: true,
        exitCode: 0,
        decision: "RECONCILE_MERGE",
        detail: recon.detail,
        automation,
        freshness,
        stagesRun: 0,
      });
    }
    if (recon.status === "BLOCKED") {
      automation = {
        ...automation,
        state: "BLOCKED",
        pausedReason: recon.detail,
        nextRequiredAction: "HUMAN_FIX_MERGE",
      };
      return finish({
        ok: false,
        exitCode: 1,
        decision: "STOP_BLOCKED",
        detail: recon.detail,
        automation,
        freshness,
        stagesRun: 0,
      });
    }
    // Still waiting
    automation = {
      ...automation,
      state: "WAITING_MERGE",
      currentStageId: recon.manifest.stageId,
      nextRequiredAction: `Waiting for PR ${recon.manifest.prId || "?"} merge; no stage rerun required.`,
      resumePoint: "WAITING_MERGE",
    };
    if (!opts.silentNotify && recon.manifest.prId) {
      const n = await notifyMergeRequired({ manifest: recon.manifest });
      lines.push(`merge notify: sent=${n.sent} deduped=${n.deduped} ${n.detail}`);
    }
    return finish({
      ok: true,
      exitCode: 0,
      decision: "WAIT_FOR_MERGE",
      detail: recon.detail,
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
    // Stage 2.3.1 — before accepting NO_WORK, evaluate next PLANNED for safe auto-approval
    const wakeAppr = await tryWakeAutoApproval({
      roadmap,
      sourceCommit: freshness.finalBaseCommit,
      unexpectedDirty: Boolean(
        freshness.unexpectedDirtyFiles &&
          freshness.unexpectedDirtyFiles.length > 0,
      ),
      silentNotify: opts.silentNotify,
    });
    lines.push(
      `wake auto-approval: evaluated=${wakeAppr.evaluated} result=${wakeAppr.autoApproval} prior=${wakeAppr.priorStageId || "none"} next=${wakeAppr.nextStageId || "none"} gates=${wakeAppr.blockingGates.join(",") || "none"}`,
    );
    if (
      (wakeAppr.autoApproval === "issued" ||
        wakeAppr.autoApproval === "replay") &&
      wakeAppr.nextStageId
    ) {
      roadmap = wakeAppr.roadmap;
      decision = {
        action: "START_APPROVED_STAGE",
        stageId: wakeAppr.nextStageId,
        detail: `Wake auto-approval ${wakeAppr.autoApproval} (${wakeAppr.approvalId || "n/a"}) → start ${wakeAppr.nextStageId}`,
      };
      lines.push(
        `resume decision (after wake auto-approval): ${decision.action} — ${decision.detail}`,
      );
      // Spawn was computed under NO_WORK; re-evaluate for the newly approved stage.
      spawnDecision = decideCursorSpawn({
        resume: decision,
        wakeSuppressed: wakeRecord.suppressed,
      });
      lines.push(
        `cursorSpawn (after wake auto-approval): spawnNew=${spawnDecision.spawnNewCursorAgent} reason=${spawnDecision.reason} — ${spawnDecision.detail}`,
      );
      // fall through to START_APPROVED_STAGE execution
    } else {
      const detail =
        wakeAppr.evaluated && wakeAppr.autoApproval === "denied"
          ? `NO_WORK after wake auto-approval denied for ${wakeAppr.nextStageId || "next"}: ${wakeAppr.reasons[0] || wakeAppr.blockingGates.join(",")}`
          : decision.detail;
      automation = {
        ...automation,
        state: "IDLE",
        nextRequiredAction: "NONE",
        currentStageId: null,
      };
      return finish({
        ok: true,
        exitCode: 0,
        decision: "NO_WORK",
        detail,
        automation,
        freshness,
        stagesRun: 0,
      });
    }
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
  // Duplicate wake may still *resume*, but must not start a new implementation run.
  if (
    decision.action === "START_APPROVED_STAGE" &&
    !spawnDecision.spawnNewCursorAgent
  ) {
    automation = {
      ...automation,
      state: "IDLE",
      nextRequiredAction: "NONE",
    };
    return finish({
      ok: true,
      exitCode: 0,
      decision: "NO_WORK",
      detail: `New Cursor spawn blocked (${spawnDecision.reason}): ${spawnDecision.detail}`,
      automation,
      freshness,
      stagesRun: 0,
    });
  }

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
      fixtureOverrides: opts.fixtureMode
        ? {
            filesChanged: opts.fixtureFilesChanged || [],
            smokeOk: opts.fixtureSmokeOk,
          }
        : undefined,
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

    let packet = packetFromRun(last, stage.name, stage.lane);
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

    

    {
      const priorUsage = await loadUsageSnapshot();
      const evidenceDiffHash = hashEvidenceInput({
        stageId: last.stageId,
        changedFiles: last.filesChanged || [],
        sourceDiffHash: last.sourceDiffHash || null,
      });
      const tierPlan = planValidationTiers({
        phase: "stabilize",
        evidenceDiffHash,
        prior: priorUsage,
      });
      const slimPacket = buildSlimReviewPacket({
        stageId: last.stageId,
        stageGoal: stage.name || last.stageId,
        changedFiles: last.filesChanged || [],
        sourceDiffHash: last.sourceDiffHash || evidenceDiffHash,
        smokeResults: packet.smokeResults || [],
        auditResults: packet.auditResults || [],
        unresolvedWarnings: packet.knownBlockers || [],
        usage: {
          mode: priorUsage.mode,
          repairAttempts: priorUsage.repairAttempts,
          priorEvidenceReused: tierPlan.reusePrior,
          tiersRun: tierPlan.tiers,
        },
      });
      const slimBytes = estimateReviewPacketBytes(slimPacket);
      lines.push(
        `slimReviewPacket bytes=${slimBytes} reusePrior=${tierPlan.reusePrior} tiers=${tierPlan.tiers.join(",")}`,
      );
      packet = {
        ...packet,
        evidenceSummary: [
          ...(packet.evidenceSummary || []).slice(0, 8),
          `slim_review_v1_bytes=${slimBytes}`,
          `evidenceDiffHash=${evidenceDiffHash}`,
        ],
        whatChanged: [
          ...(packet.whatChanged || []).slice(0, 12),
          ...slimPacket.diffSummary.slice(0, 8),
        ],
      };
      await saveUsageSnapshot({
        ...priorUsage,
        stageId: last.stageId,
        evidenceDiffHash,
        reviewAttempts: (priorUsage.reviewAttempts || 0) + 1,
        priorEvidenceReused: tierPlan.reusePrior,
        lastTierRun: tierPlan.tiers,
      });
      await recordSoakEvent({
        type: "REVIEW",
        stageId: last.stageId,
        detail: `slim_bytes=${slimBytes}`,
      });
    }

    let review = await tryAutoReview({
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

    let escalateHuman =
      review.humanActionRequired ||
      review.decision === "HUMAN_REVIEW_REQUIRED" ||
      review.decision === "REJECT";

    if (review.decision === "NEEDS_REPAIR" || last.status === "FAIL") {
      const failureClass = classifyFailure({
        stopReason: String(last.stopReason || ""),
        reviewDecision: review.decision,
        failedCommands: [
          ...last.smokeResults.filter((r) => !r.ok).map((r) => r.command),
          ...last.auditResults.filter((r) => !r.ok).map((r) => r.command),
        ],
        message: review.detail,
      });
      lines.push(`failureClass=${failureClass}`);
      await recordSoakEvent({
        type: isHumanGatedFailure(failureClass)
          ? "HUMAN_ESCALATION"
          : "RECOVERABLE_FAILURE",
        stageId: last.stageId,
        detail: failureClass,
      });

      if (isHumanGatedFailure(failureClass)) {
        escalateHuman = true;
        const esc = await raiseHumanEscalation({
          kind:
            failureClass === "BUDGET_EXHAUSTED"
              ? "REPAIR_BUDGET_EXHAUSTED"
              : failureClass === "HUMAN_GATE_SECURITY"
                ? "SECURITY_SENSITIVE"
                : failureClass === "HUMAN_GATE_AUTH"
                  ? "CREDENTIALS_AUTH"
                  : failureClass === "HUMAN_GATE_MONEY" ||
                      failureClass === "HUMAN_GATE_PUBLISH" ||
                      failureClass === "HUMAN_GATE_DEPLOY"
                    ? "MONEY_PUBLISH_DEPLOY"
                    : "AMBIGUOUS_HUMAN_DECISION",
          stageId: last.stageId,
          whatStopped: "Stage verification / review",
          why: `${failureClass}: ${review.detail || last.stopReason || last.status}`,
          alreadyTried: [`review=${review.decision}`, `status=${last.status}`],
          repositoryChanged: (last.filesChanged || []).length > 0,
          decisionNeeded:
            "Provide human decision / credentials / policy clearance",
        });
        lines.push(
          `humanEscalation sent=${esc.sent} suppressed=${esc.suppressed}`,
        );
      } else {
        await openRepairLedger({
          stageId: last.stageId,
          runId: last.runId,
        });
        const repair = await recordRepairAttempt({
          stageId: last.stageId,
          runId: last.runId,
          failureClass,
          summary: `auto repair after ${review.decision || last.status}`,
          commandsFailed: last.smokeResults
            .filter((r) => !r.ok)
            .map((r) => r.command),
          repaired: false,
          detail: "starting bounded repair",
        });
        await recordSoakEvent({
          type: "REPAIR",
          stageId: last.stageId,
          detail: `attempt=${repair.ledger.attempts.length}`,
        });
        const usagePrior = await loadUsageSnapshot();
        await saveUsageSnapshot({
          ...usagePrior,
          stageId: last.stageId,
          repairAttempts: (usagePrior.repairAttempts || 0) + 1,
        });

        if (repair.mayContinue && opts.fixtureMode) {
          lines.push(
            "bounded repair: re-running stage with targeted Tier1 validation",
          );
          const repairedOrch = await runOrchestrator({
            stageId: last.stageId,
            maxStagesPerRun: 1,
            fixtureMode: true,
            fixtureOverrides: {
              filesChanged:
                opts.fixtureFilesChanged || last.filesChanged || [],
              smokeOk: true,
            },
          });
          lines.push(repairedOrch.text);
          const runsAfter = await loadRuns();
          const repairedLast = runsAfter[0];
          if (repairedLast && repairedLast.stageResult === "PASS") {
            await recordRepairAttempt({
              stageId: last.stageId,
              runId: repairedLast.runId,
              failureClass,
              summary: "bounded repair recovered",
              commandsFailed: [],
              repaired: true,
              detail: "tier1 revalidation PASS",
            });
            last.status = repairedLast.status;
            last.stageResult = repairedLast.stageResult;
            last.smokeResults = repairedLast.smokeResults;
            last.auditResults = repairedLast.auditResults;
            last.filesChanged = repairedLast.filesChanged;
            packet = packetFromRun(last, stage.name, stage.lane);
            review = await tryAutoReview({
              stageId: last.stageId,
              runId: last.runId,
              packet,
              fixtureMode: true,
            });
            lines.push(
              `Auto-review after repair: ${review.decision} — ${review.detail}`,
            );
            escalateHuman =
              review.humanActionRequired ||
              review.decision === "HUMAN_REVIEW_REQUIRED" ||
              review.decision === "REJECT" ||
              review.decision === "NEEDS_REPAIR";
          } else if (repair.escalate) {
            escalateHuman = true;
          }
        } else if (repair.escalate) {
          escalateHuman = true;
          const esc = await raiseHumanEscalation({
            kind: "REPAIR_BUDGET_EXHAUSTED",
            stageId: last.stageId,
            whatStopped: "Bounded repair",
            why: "Repair budget exhausted",
            alreadyTried: repair.ledger.attempts.map(
              (a) => `${a.failureClass}:${a.summary}`,
            ),
            repositoryChanged: (last.filesChanged || []).length > 0,
            decisionNeeded: "Approve wider repair scope or stop stage",
          });
          lines.push(
            `humanEscalation sent=${esc.sent} suppressed=${esc.suppressed}`,
          );
        } else {
          automation = {
            ...automation,
            state: "PAUSED_RECOVERABLE",
            recoverable: true,
            currentStageId: last.stageId,
            nextRequiredAction: "RETRY_RECOVERABLE",
          };
          lines.push(
            "STOP — recoverable failure recorded; resume on next wake",
          );
          break;
        }
      }
    }

    if (!opts.silentNotify && escalateHuman) {
      await tryNotify({
        run: last,
        packet: {
          ...packet,
          michaelActionRequired: [
            ...(packet.michaelActionRequired || []),
            `RICK NEEDS MICHAEL — Automated Review: ${review.decision}`,
          ],
        },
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

    // Stage 2.2 — source output classification + optional PR handoff
    const stageSpec = await loadStageSpec(last.stageId);
    let filesChanged =
      opts.fixtureFilesChanged ||
      last.filesChanged ||
      [];
    let sourceBaseCommit =
      last.sourceBaseCommit ||
      last.gitCommitBefore ||
      automation.sourceBaseline?.baseCommit ||
      freshness.finalBaseCommit ||
      null;

    // Re-attribute from run baseline when present (never HEAD~1).
    if (!opts.fixtureFilesChanged && sourceBaseCommit) {
      try {
        const baseline = baselineFromKnownCommit({
          runId: last.runId,
          stageId: last.stageId,
          baseCommit: sourceBaseCommit,
          branch: last.branch,
          startedAt: last.startedAt,
        });
        const attr = attributeSourceChangesSinceBaseline({ baseline });
        filesChanged = attr.changedFiles;
        last.filesChanged = filesChanged;
        last.sourceBaseCommit = baseline.baseCommit;
        last.sourceBaseTreeHash = baseline.baseTreeHash;
        last.sourceFinalCommit = attr.sourceFinalCommit;
        last.sourceDiffHash = attr.sourceDiffHash;
        await upsertRun(last);
        automation = applyBaselineToAutomationState(
          automation,
          toPersistedSourceBaseline(attr),
        );
        await saveDevelopmentOutput(
          applyBaselineToDevelopmentOutput(
            await loadDevelopmentOutput(),
            attr,
          ),
        );
        sourceBaseCommit = baseline.baseCommit;
      } catch (e) {
        lines.push(
          `source baseline attribution failed: ${e instanceof Error ? e.message : "unknown"}`,
        );
      }
    }

    const sourceClass = classifySourceOutput({
      changedFiles: filesChanged,
      stageSpec,
      expectsSourceChanges:
        opts.expectSourceChanges === true ||
        Boolean(stageSpec?.scopeAllowPrefixes?.length) ||
        filesChanged.length === 0,
    });
    lines.push(
      `source output: ${sourceClass.classification} blocked=${sourceClass.blocked} base=${(sourceBaseCommit || "none").slice(0, 8)} files=${filesChanged.length}`,
    );

    if (sourceClass.blocked) {
      automation = {
        ...automation,
        state: "BLOCKED",
        pausedReason: "UNEXPECTED_SOURCE_CHANGE",
        nextRequiredAction: "INSPECT_SOURCE_OUTPUT",
      };
      lines.push(`STOP — source output blocked: ${sourceClass.reasons.join("; ")}`);
      break;
    }

    let autoApprovalDecision: string | null = null;
    let progNext: string | null = null;

    // Stage 2.2 — safe auto-progression after PASS + APPROVE + validation
    roadmap = await loadEffectiveRoadmap(await ensureCanonicalRoadmap());
    const prog = await trySafeAutoProgression({
      roadmap,
      completedStageId: last.stageId,
      priorReviewDecision: review.decision,
      priorReviewId: review.reviewId || null,
      deterministicValidationStatus: review.decision,
      sourceCommit: freshness.finalBaseCommit,
      unexpectedDirty: Boolean(
        freshness.unexpectedDirtyFiles &&
          freshness.unexpectedDirtyFiles.length > 0,
      ),
      silentNotify: opts.silentNotify,
    });
    lines.push(
      `auto-progression: ${prog.autoApproval} next=${prog.nextStageId} gates=${prog.blockingGates.join(",") || "none"} continue=${prog.mayAutoContinue}`,
    );
    roadmap = prog.roadmap;
    autoApprovalDecision = `${prog.autoApproval}:${prog.nextStageId || "none"}`;
    progNext = prog.nextStageId;

    if (
      sourceClass.classification === "SOURCE_CHANGE_EXPECTED" &&
      filesChanged.length > 0
    ) {
      const handoff = await prepareDevelopmentPrHandoff({
        runId: last.runId,
        stage,
        stageSpec,
        baseCommit: sourceBaseCommit || freshness.finalBaseCommit || "unknown",
        branch: stageBranchName(stage, last.runId),
        changedFiles: filesChanged,
        verifiedFiles: filesChanged.filter((f) =>
          sourceClass.changedFiles.includes(f),
        ),
        testResults: last.smokeResults.map((r) => ({
          command: r.command,
          result: r.ok ? "PASS" : "FAIL",
        })),
        auditResults: last.auditResults.map((a) => ({
          command: a.command,
          result: a.ok ? "PASS" : "FAIL",
        })),
        reviewDecision: review.decision,
        deterministicValidation: review.decision,
        policyValidation: "PASS",
        sourceClassification: sourceClass.classification,
        nextPlannedStage: progNext,
        autoApprovalDecision,
        driver: prDriver,
        repositoryMergePolicyAllows: Boolean(
          stage.autoMergeEligible &&
            (prDriver as { allowAutoMerge?: boolean }).allowAutoMerge,
        ),
      });
      lines.push(
        `PR handoff: ${handoff.detail} waiting=${handoff.waitingMerge} created=${handoff.prCreated}`,
      );
      if (handoff.waitingMerge) {
        automation = {
          ...automation,
          state: "WAITING_MERGE",
          resumePoint: "WAITING_MERGE",
          nextRequiredAction: `Waiting for PR ${handoff.manifest.prId || "?"} merge; no stage rerun required.`,
          currentStageId: last.stageId,
        };
        if (!opts.silentNotify) {
          const n = await notifyMergeRequired({ manifest: handoff.manifest });
          lines.push(
            `merge notify: sent=${n.sent} deduped=${n.deduped} ${n.detail}`,
          );
        }
        lines.push("STOP — WAITING_MERGE");
        break;
      }
    }

    automation = markCompletion(
      {
        ...automation,
        state: "COMPLETE",
        resumePoint: null,
        nextRequiredAction: prog.mayAutoContinue
          ? "AUTO_CONTINUE_NEXT"
          : progNext && prog.autoApproval === "issued"
            ? "NEXT_WAKE_APPROVED_READY"
            : "NONE",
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
      !prog.mayAutoContinue ||
      !cont ||
      !cont.allowedAutoContinue ||
      cont.status !== "APPROVED" ||
      cont.requiresHumanReview ||
      cont.moneyGate ||
      cont.automatedReviewAllowed === false ||
      cont.id === "books-stage7" ||
      cont.id === "learning-system-phase-a"
    ) {
      lines.push("STOP — no preauthorized auto-continue (or budget/gate).");
      break;
    }
    currentId = cont.id;
  }

  lines.push(`Automation complete. stagesRun=${stagesRun}`);
  lines.push(
    `session=${createHash("sha256").update(wakeId).digest("hex").slice(0, 12)}`,
  );
  lines.push("BOOKS STAGE 7 EXECUTED: NO");
  lines.push("LEARNING SYSTEM PHASE A EXECUTED: NO");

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
  const { WAKE_LEDGER_PATH, LAST_WAKE_PATH } = await import("./wake-ledger");
  const { USAGE_TELEMETRY_PATH } = await import("./usage-efficiency");
  const { REPAIR_LEDGER_PATH } = await import("./bounded-repair");
  const { ESCALATION_STATE_PATH } = await import("./human-escalation");
  const { SOAK_EVENTS_PATH, SOAK_SUMMARY_PATH } = await import("./soak-telemetry");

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
  const { DEVELOPMENT_OUTPUT_PATH } = await import("./development-output");
  const { AUTO_APPROVAL_LEDGER_PATH } = await import("./auto-approval");
  for (const f of [
    AUTOMATION_STATE_PATH,
    PENDING_REVIEW_PATH,
    PENDING_APPROVAL_PATH,
    APPROVAL_AUDIT_PATH,
    LAST_RUN_PATH,
    RUN_HISTORY_PATH,
    STAGE_RUNTIME_PATH,
    DEVELOPMENT_OUTPUT_PATH,
    AUTO_APPROVAL_LEDGER_PATH,
    WAKE_LEDGER_PATH,
    LAST_WAKE_PATH,
    USAGE_TELEMETRY_PATH,
    REPAIR_LEDGER_PATH,
    ESCALATION_STATE_PATH,
    SOAK_EVENTS_PATH,
    SOAK_SUMMARY_PATH,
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
