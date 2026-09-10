/**
 * Stage runner — execute approved stages with gates, repair limits, stop packets.
 * Fixture mode used by smoke tests. Default maxStagesPerRun=1.
 */
import { spawnSync } from "node:child_process";
import { redactSecretsInText } from "@/lib/rick-cyber/redact";
import type {
  BuildRoadmap,
  CommandResult,
  RoadmapStage,
  RunOptions,
  StageRun,
  StopPacket,
} from "./contracts";
import { persistStopPacket } from "./audit-packet";
import { buildCheckpoint, writeHumanCheckpoint } from "./checkpoint";
import { commandEvidence, detectScopeCreep, summarizeOutput } from "./evidence";
import { notifyOnStageStop } from "./notifications";
import {
  loadStageSpec,
} from "./persistence";
import {
  detectQuotaFromResults,
  pauseForQuota,
  type QuotaPauseKind,
} from "./quota-recovery";
import {
  ensureCanonicalRoadmap,
  getStage,
  nextApprovedStage,
  setStageStatus,
} from "./roadmap";
import {
  applyStageRuntimeOverlay,
  loadEffectiveRoadmap,
  setStageRuntimeEntry,
} from "./stage-runtime";
import { ensureScorecard, proposeScoreChanges, scoresMap } from "./scorecard";
import {
  canAutoContinue,
  canStartStage,
  forcesReview,
  resolveMaxStages,
  resolveRepairAttempts,
} from "./stage-policy";
import {
  ISOLATION_RESTORE_FAILED,
  NESTED_TEST_STATE_POLLUTION,
  runNpmScriptIsolated,
} from "./test-isolation";
import {
  emptyRun,
  ensureNoDuplicateActive,
  newRunId,
  upsertRun,
} from "./stage-state";
import { isBlockedReason, packetStatus } from "./stop-gates";
import {
  applyBaselineToAutomationState,
  applyBaselineToDevelopmentOutput,
  attributeSourceChangesSinceBaseline,
  captureSourceBaseline,
  toPersistedSourceBaseline,
} from "./source-baseline";
import {
  loadAutomationState,
  saveAutomationState,
} from "./automation-state";
import {
  emptyDevelopmentOutput,
  loadDevelopmentOutput,
  saveDevelopmentOutput,
} from "./development-output";

/** Persist STOP packet then best-effort notify (never breaks the runner). */
async function persistStopAndNotify(
  run: StageRun,
  packet: StopPacket,
  stage: RoadmapStage,
): Promise<{ text: string; path: string }> {
  const { text, path } = await persistStopPacket(run.runId, packet);
  try {
    await notifyOnStageStop({
      run,
      packet,
      stageName: stage.name,
      lane: String(stage.lane),
      stopPacketPath: path,
      nextStageEligibility: `autoContinue=${packet.autoContinueEligible}; next=${packet.nextStageProposed || "none"}`,
    });
  } catch {
    // Notification failures must not break Stage Runner V1.
  }
  return { text, path };
}

/** Persist lifecycle to STAGE_RUNTIME; return in-memory overlay view. Never touches static roadmap file. */
async function persistRuntimeStatus(
  roadmap: BuildRoadmap,
  stageId: string,
  status: Parameters<typeof setStageStatus>[2],
  opts?: { currentStageId?: string | null; lastRunId?: string | null },
): Promise<BuildRoadmap> {
  const rt = await setStageRuntimeEntry(
    stageId,
    {
      status,
      source: "runner",
      lastRunId: opts?.lastRunId,
    },
    opts && "currentStageId" in opts
      ? { currentStageId: opts.currentStageId ?? null }
      : status === "RUNNING" || status === "APPROVED"
        ? { currentStageId: stageId }
        : undefined,
  );
  return applyStageRuntimeOverlay(roadmap, rt);
}

function git(cmd: string): string | null {
  const r = spawnSync("git", cmd.split(" "), { encoding: "utf8" });
  if (r.status !== 0) return null;
  return (r.stdout || "").trim() || null;
}

function parseCommand(line: string): { command: string; args: string[] } {
  const parts = line.trim().split(/\s+/);
  return { command: parts[0] || "npm", args: parts.slice(1) };
}

function runCommand(
  line: string,
  opts?: {
    timeoutMs?: number;
    fixture?: CommandResult;
    /** Isolate nested smoke/audit/regression so durable state is restored. */
    isolate?: boolean;
  },
): CommandResult {
  if (opts?.fixture) return opts.fixture;
  const started = Date.now();

  // Nested automation smokes must not pollute durable tracked state.
  if (opts?.isolate !== false) {
    const iso = runNpmScriptIsolated(line, {
      timeoutMs: opts?.timeoutMs ?? 600_000,
      fixtureReview: true,
      label: line,
    });
    const out = `${iso.stdout || ""}\n${iso.stderr || ""}`;
    const isolationFailed =
      iso.status === NESTED_TEST_STATE_POLLUTION ||
      iso.status === ISOLATION_RESTORE_FAILED;
    const exitCode = isolationFailed
      ? 1
      : (iso.exitCode ?? (iso.ok ? 0 : 1));
    const summaryBase = summarizeOutput(out);
    const summary = isolationFailed
      ? `${iso.status}: ${iso.error || summaryBase}`
      : summaryBase;
    return {
      command: line,
      args: parseCommand(line).args,
      exitCode,
      durationMs: Date.now() - started,
      summary: redactSecretsInText(summary),
      ok: exitCode === 0 && !isolationFailed,
    };
  }

  const { command, args } = parseCommand(line);
  const r = spawnSync(command, args, {
    encoding: "utf8",
    timeout: opts?.timeoutMs ?? 600_000,
    maxBuffer: 4 * 1024 * 1024,
    shell: false,
  });
  const out = `${r.stdout || ""}\n${r.stderr || ""}`;
  const exitCode = r.status ?? 1;
  return {
    command: line,
    args,
    exitCode,
    durationMs: Date.now() - started,
    summary: summarizeOutput(out),
    ok: exitCode === 0,
  };
}

function fixtureResult(
  line: string,
  ok: boolean,
  secret = false,
): CommandResult {
  const summary = secret
    ? "ok smoke PASS token=sk-secretTEST12345 api_key=supersecret"
    : ok
      ? "ok smoke PASS"
      : "FAIL intentional";
  return {
    command: line,
    args: [],
    exitCode: ok ? 0 : 1,
    durationMs: 5,
    summary: redactSecretsInText(summary),
    ok,
  };
}

async function executeCommandList(
  lines: string[],
  opts: RunOptions,
  kind: "smoke" | "audit" | "regression",
): Promise<CommandResult[]> {
  const results: CommandResult[] = [];
  if (opts.fixtureMode) {
    const ok =
      kind === "smoke"
        ? opts.fixtureOverrides?.smokeOk !== false
        : kind === "audit"
          ? opts.fixtureOverrides?.auditOk !== false
          : opts.fixtureOverrides?.regressionOk !== false;
    for (const line of lines.length ? lines : [`fixture:${kind}`]) {
      results.push(
        fixtureResult(line, ok, !!opts.fixtureOverrides?.secretInOutput),
      );
    }
    return results;
  }
  for (const line of lines) {
    // Synthetic stage commands (e.g. automation-test-safe-stage) — not shell.
    if (line.startsWith("fixture:")) {
      results.push(fixtureResult(line, true));
      continue;
    }
    results.push(
      runCommand(line, {
        timeoutMs: opts.stageTimeoutMs,
        // Isolate all real nested smoke/audit/regression executions.
        isolate: true,
      }),
    );
  }
  return results;
}

function michaelActionsFor(stage: RoadmapStage, reason: string): string[] {
  if (reason === "DEFERRED_ETSY_NO_SHOP") {
    return [
      "Portal: Etsy — create/activate shop (do not paste API keys into chat)",
      "What not to share: client secrets, tokens, passwords",
    ];
  }
  if (reason === "DEFERRED_META_RESTRICTION") {
    return [
      "Portal: Meta Business — resolve restriction with Meta support",
      "Do not attempt workarounds; no secrets in chat",
    ];
  }
  if (reason === "HARDWARE_NOT_CONFIRMED") {
    return [
      "Confirm local GPU / 200B hardware readiness in roadmap (hardwareConfirmed=true) after Michael approval",
    ];
  }
  if (reason === "EXTERNAL_SETUP_REQUIRED") {
    return [
      `Complete external setup for ${stage.id} (OAuth/app review/shop/domain) — share non-secret status only`,
    ];
  }
  if (reason === "INFRASTRUCTURE_MONEY_GATE_NOT_CLEARED") {
    return [
      "Complete infrastructure checklist: host firewall, cloud perimeter, worker sandbox, Cloud↔Local transport, Windows host verify, monitoring, recovery — then clear money gate explicitly",
    ];
  }
  if (reason === "MICHAEL_CHATGPT_REVIEW") {
    return ["Paste STOP PACKET to ChatGPT; approve or defer next stage"];
  }
  return [];
}

function buildPacket(opts: {
  stage: RoadmapStage;
  run: StageRun;
  status: StageRun["status"];
  stopReason: string;
  scoresBefore: Record<string, number>;
  scoresAfter: Record<string, number>;
  roadmap: BuildRoadmap;
  nextProposal: string | null;
  autoContinue: "YES" | "NO";
}): StopPacket {
  const sec = opts.run.regressionResults.find((r) =>
    /cyber|security/i.test(r.command),
  );
  const aut = opts.run.regressionResults.find((r) =>
    /autonomy/i.test(r.command),
  );
  const prior = opts.run.regressionResults
    .filter((r) => /books-stage|ad-intel|youtube|tiktok/i.test(r.command))
    .map((r) => `${r.command}:${r.ok ? "PASS" : "FAIL"}`)
    .join(", ");

  return {
    stage: `${opts.stage.id} — ${opts.stage.name}`,
    lane: opts.stage.lane,
    runId: opts.run.runId,
    status: opts.status,
    stageResult: opts.run.stageResult,
    stopReason: opts.stopReason,
    whatChanged: opts.run.evidence.slice(0, 12),
    filesChanged: opts.run.filesChanged,
    smokeResults: opts.run.smokeResults.map((r) => ({
      command: r.command,
      result: r.ok ? "PASS" : `FAIL exit=${r.exitCode}`,
    })),
    auditResults: opts.run.auditResults.map((r) => ({
      command: r.command,
      result: r.ok ? "PASS" : `FAIL exit=${r.exitCode}`,
    })),
    regressionResults: {
      security: sec ? (sec.ok ? "PASS" : "FAIL") : "NOT_AVAILABLE",
      autonomy: aut ? (aut.ok ? "PASS" : "FAIL") : "NOT_AVAILABLE",
      relevantPriorStages: prior || "n/a",
    },
    safetyState: {
      platformWrites: "DISABLED",
      autonomousSpending: "DISABLED",
      autonomousPublishing: "DISABLED",
      productionDeployment: "DISABLED",
      moneyGate: opts.roadmap.infrastructureMoneyGateCleared
        ? "CLEARED"
        : "NOT_CLEARED",
      hardwareConfirmed: opts.roadmap.hardwareConfirmed,
    },
    externalLiveAcceptance: [
      "YouTube: LIVE_VERIFIED (prior)",
      "TikTok: LIVE_VERIFIED (prior)",
      "Meta: DEFERRED",
      "Etsy: DEFERRED (no shop)",
    ],
    scoresBefore: opts.scoresBefore,
    scoresAfter: opts.scoresAfter,
    scoreChanges: opts.run.scoreChanges.map(
      (c) => `${c.capability}: ${c.before} → ${c.after}`,
    ),
    biggestRemainingGap:
      getStage(opts.roadmap, "books-stage6")?.status === "APPROVED"
        ? "Books Stage 6 Publishing Prep (approved — running / reviewAfter STOP)"
        : getStage(opts.roadmap, "books-stage6")?.status === "PASS"
          ? "Books Stage 6 Publishing Prep complete — live KDP/retailer writes remain NOT APPROVED"
          : getStage(opts.roadmap, "books-stage5")?.status === "APPROVED"
            ? "Books Stage 5 Editorial (approved — run when ready)"
            : "Next books work gated — Stage 6 publishing prep or later stages not yet approved.",
    knownBlockers: [
      "Etsy Stage 2.2 DEFERRED — NO_ACTIVE_ETSY_SHOP",
      "Meta DEFERRED — BUSINESS_RESTRICTION",
      "Learning Phase B / 200B — HARDWARE-GATED",
      ...opts.run.scopeCreepFlags,
    ],
    michaelActionRequired: opts.run.michaelActionRequired.length
      ? opts.run.michaelActionRequired
      : michaelActionsFor(opts.stage, opts.stopReason).length
        ? michaelActionsFor(opts.stage, opts.stopReason)
        : ["NONE"],
    chatgptReviewNeeded:
      opts.status === "REVIEW_REQUIRED" || forcesReview(opts.stage)
        ? "YES"
        : "NO",
    nextStageProposed: opts.nextProposal,
    autoContinueEligible: opts.autoContinue,
    evidenceSummary: opts.run.evidence.slice(0, 15),
    failedCommand: opts.run.commandsRun.find((c) => !c.ok)?.command,
    errorSummary: opts.run.commandsRun.find((c) => !c.ok)?.summary,
    repairAttempts: opts.run.repairAttempts,
  };
}

/**
 * A provider/usage quota condition mid-run is recoverable — not a FAIL of the
 * stage. Persist the pause, preserve completed work, notify, and stop.
 */
async function handleQuotaPause(opts: {
  roadmap: BuildRoadmap;
  stage: RoadmapStage;
  run: StageRun;
  kind: QuotaPauseKind;
  detail: string;
  scoresBefore: Record<string, number>;
}): Promise<{
  roadmap: BuildRoadmap;
  run: StageRun;
  packetText: string;
  stop: true;
  stopReason: string;
}> {
  const { stage, kind, detail, scoresBefore } = opts;
  const run = opts.run;
  run.status = "PAUSED_RECOVERABLE";
  run.stopReason = kind;
  run.completedAt = new Date().toISOString();
  run.evidence.push(
    `QUOTA PAUSE (${kind}) — recoverable, not a stage FAIL: ${detail}`,
  );
  await upsertRun(run);

  const { roadmap: updatedRoadmap } = await pauseForQuota({
    roadmap: opts.roadmap,
    stageId: stage.id,
    runId: run.runId,
    kind,
    detail,
  });

  const packet = buildPacket({
    stage,
    run,
    status: "PAUSED_RECOVERABLE",
    stopReason: kind,
    scoresBefore,
    scoresAfter: scoresBefore,
    roadmap: updatedRoadmap,
    nextProposal: null,
    autoContinue: "NO",
  });
  const { text } = await persistStopAndNotify(run, packet, stage);
  await writeHumanCheckpoint(
    buildCheckpoint({
      roadmap: updatedRoadmap,
      scorecard: await ensureScorecard(),
      lastRun: run,
    }),
  );

  return {
    roadmap: updatedRoadmap,
    run,
    packetText: text,
    stop: true,
    stopReason: kind,
  };
}

async function runOneStage(
  roadmap: BuildRoadmap,
  stage: RoadmapStage,
  opts: RunOptions,
): Promise<{
  roadmap: BuildRoadmap;
  run: StageRun;
  packetText: string;
  stop: boolean;
  stopReason: string;
}> {
  const gate = canStartStage(roadmap, stage);
  const scoresBefore = scoresMap(await ensureScorecard());
  const runId = newRunId(stage.id);
  let run = emptyRun({
    runId,
    stageId: stage.id,
    branch: git("branch --show-current"),
    gitCommitBefore: git("rev-parse HEAD"),
  });

  if (!gate.ok) {
    const blocked = isBlockedReason(gate.reason || "STAGE_NOT_APPROVED");
    run.stageResult = blocked ? "BLOCKED" : "FAIL";
    run.status = blocked ? "BLOCKED" : "FAIL";
    run.stopReason = gate.reason || "STAGE_NOT_APPROVED";
    run.michaelActionRequired = michaelActionsFor(
      stage,
      run.stopReason,
    );
    run.evidence.push(gate.detail || gate.reason || "blocked");
    run.completedAt = new Date().toISOString();
    await upsertRun(run);
    const packet = buildPacket({
      stage,
      run,
      status: run.status,
      stopReason: run.stopReason,
      scoresBefore,
      scoresAfter: scoresBefore,
      roadmap,
      nextProposal: null,
      autoContinue: "NO",
    });
    const { text } = await persistStopAndNotify(run, packet, stage);
    const cp = buildCheckpoint({
      roadmap,
      scorecard: await ensureScorecard(),
      lastRun: run,
    });
    await writeHumanCheckpoint(cp);
    return {
      roadmap,
      run,
      packetText: text,
      stop: true,
      stopReason: run.stopReason,
    };
  }

  const active = await ensureNoDuplicateActive(stage.id);
  if (active) {
    run = active;
    const { text } = await persistStopAndNotify(
      run,
      buildPacket({
        stage,
        run,
        status: run.status,
        stopReason: "IDEMPOTENT_RESUME_ACTIVE",
        scoresBefore,
        scoresAfter: scoresBefore,
        roadmap,
        nextProposal: null,
        autoContinue: "NO",
      }),
      stage,
    );
    return {
      roadmap,
      run,
      packetText: text,
      stop: true,
      stopReason: "IDEMPOTENT_RESUME_ACTIVE",
    };
  }

  roadmap = await persistRuntimeStatus(roadmap, stage.id, "RUNNING", {
    currentStageId: stage.id,
    lastRunId: run.runId,
  });

  // Capture source baseline at run start — exact HEAD before stage mutation.
  // Retries use current checkout HEAD (not a prior merged PR's parent).
  const sourceBaseline = captureSourceBaseline({
    runId: run.runId,
    stageId: stage.id,
    branch: run.branch,
    startedAt: run.startedAt,
  });
  run.gitCommitBefore = sourceBaseline.baseCommit;
  run.sourceBaseCommit = sourceBaseline.baseCommit;
  run.sourceBaseTreeHash = sourceBaseline.baseTreeHash;
  await upsertRun(run);

  try {
    const auto = await loadAutomationState();
    await saveAutomationState(
      applyBaselineToAutomationState(auto, sourceBaseline),
    );
    const devOut = await loadDevelopmentOutput();
    await saveDevelopmentOutput(
      applyBaselineToDevelopmentOutput(
        emptyDevelopmentOutput({
          ...devOut,
          status: "CAPTURED",
          createdAt: devOut.createdAt || new Date().toISOString(),
        }),
        {
          baseline: sourceBaseline,
          sourceFinalCommit: sourceBaseline.baseCommit,
          sourceFinalTreeHash: sourceBaseline.baseTreeHash,
          changedFiles: [],
          addedFiles: [],
          deletedFiles: [],
          sourceDiffHash: "",
          usedHeadTildeFallback: false,
        },
      ),
    );
  } catch {
    // Baseline persistence must not abort an otherwise valid stage run.
  }

  const spec = await loadStageSpec(stage.id);
  const smokeCmds = stage.smokeCommands.length
    ? stage.smokeCommands
    : spec?.smokeCommands || [];
  const auditCmds = stage.auditCommands.length
    ? stage.auditCommands
    : spec?.auditCommands || [];
  const regCmds = stage.regressionCommands.length
    ? stage.regressionCommands
    : spec?.regressionCommands || [];

  const maxRepair = resolveRepairAttempts(roadmap, opts);
  let smokeOk = false;
  let smokeResults: CommandResult[] = [];

  for (let attempt = 0; attempt <= maxRepair; attempt++) {
    if (attempt > 0) run.repairAttempts = attempt;
    smokeResults = await executeCommandList(smokeCmds, opts, "smoke");
    run.smokeResults = smokeResults;
    run.commandsRun.push(...smokeResults);
    run.exitCodes.push(...smokeResults.map((r) => r.exitCode));
    run.evidence.push(...smokeResults.map(commandEvidence));
    const smokeQuota = detectQuotaFromResults(smokeResults);
    if (smokeQuota) {
      return handleQuotaPause({
        roadmap,
        stage,
        run,
        kind: smokeQuota.kind,
        detail: smokeQuota.detail,
        scoresBefore,
      });
    }
    smokeOk = smokeResults.every((r) => r.ok);
    if (smokeOk) break;
    if (attempt >= maxRepair) break;
    run.evidence.push(`repair attempt ${attempt + 1} after smoke failure`);
  }

  if (!smokeOk) {
    run.stageResult = "FAIL";
    run.status = "FAIL";
    run.stopReason =
      run.repairAttempts >= maxRepair
        ? "REPAIR_LIMIT_REACHED"
        : "SMOKE_FAILED";
    run.completedAt = new Date().toISOString();
    run.gitCommitAfter = git("rev-parse HEAD");
    await upsertRun(run);
    roadmap = await persistRuntimeStatus(roadmap, stage.id, "FAIL", {
      lastRunId: run.runId,
    });
    const packet = buildPacket({
      stage,
      run,
      status: "FAIL",
      stopReason: run.stopReason,
      scoresBefore,
      scoresAfter: scoresBefore,
      roadmap,
      nextProposal: null,
      autoContinue: "NO",
    });
    const { text } = await persistStopAndNotify(run, packet, stage);
    await writeHumanCheckpoint(
      buildCheckpoint({
        roadmap,
        scorecard: await ensureScorecard(),
        lastRun: run,
      }),
    );
    return { roadmap, run, packetText: text, stop: true, stopReason: run.stopReason };
  }

  run.status = "VERIFYING";
  await upsertRun(run);

  const auditResults = await executeCommandList(auditCmds, opts, "audit");
  run.auditResults = auditResults;
  run.commandsRun.push(...auditResults);
  run.exitCodes.push(...auditResults.map((r) => r.exitCode));
  run.evidence.push(...auditResults.map(commandEvidence));
  const auditQuota = detectQuotaFromResults(auditResults);
  if (auditQuota) {
    return handleQuotaPause({
      roadmap,
      stage,
      run,
      kind: auditQuota.kind,
      detail: auditQuota.detail,
      scoresBefore,
    });
  }
  const auditOk = auditResults.every((r) => r.ok) || auditCmds.length === 0;

  if (!auditOk) {
    run.stageResult = "FAIL";
    run.status = "FAIL";
    run.stopReason = "AUDIT_FAILED";
    run.completedAt = new Date().toISOString();
    await upsertRun(run);
    roadmap = await persistRuntimeStatus(roadmap, stage.id, "FAIL", {
      lastRunId: run.runId,
    });
    const { text } = await persistStopAndNotify(
      run,
      buildPacket({
        stage,
        run,
        status: "FAIL",
        stopReason: "AUDIT_FAILED",
        scoresBefore,
        scoresAfter: scoresBefore,
        roadmap,
        nextProposal: null,
        autoContinue: "NO",
      }),
      stage,
    );
    return { roadmap, run, packetText: text, stop: true, stopReason: "AUDIT_FAILED" };
  }

  const regResults = await executeCommandList(regCmds, opts, "regression");
  run.regressionResults = regResults;
  run.commandsRun.push(...regResults);
  run.exitCodes.push(...regResults.map((r) => r.exitCode));
  run.evidence.push(...regResults.map(commandEvidence));
  const regQuota = detectQuotaFromResults(regResults);
  if (regQuota) {
    return handleQuotaPause({
      roadmap,
      stage,
      run,
      kind: regQuota.kind,
      detail: regQuota.detail,
      scoresBefore,
    });
  }
  const regOk = regResults.every((r) => r.ok) || regCmds.length === 0;

  if (!regOk) {
    run.stageResult = "FAIL";
    run.status = "FAIL";
    run.stopReason = "REGRESSION_FAILED";
    run.completedAt = new Date().toISOString();
    await upsertRun(run);
    roadmap = await persistRuntimeStatus(roadmap, stage.id, "FAIL", {
      lastRunId: run.runId,
    });
    const { text } = await persistStopAndNotify(
      run,
      buildPacket({
        stage,
        run,
        status: "FAIL",
        stopReason: "REGRESSION_FAILED",
        scoresBefore,
        scoresAfter: scoresBefore,
        roadmap,
        nextProposal: null,
        autoContinue: "NO",
      }),
      stage,
    );
    return {
      roadmap,
      run,
      packetText: text,
      stop: true,
      stopReason: "REGRESSION_FAILED",
    };
  }

  if (opts.fixtureOverrides?.filesChanged) {
    run.filesChanged = opts.fixtureOverrides.filesChanged;
  } else {
    // Attribute only changes since this run's captured source baseline.
    const attribution = attributeSourceChangesSinceBaseline({
      baseline: sourceBaseline,
    });
    run.filesChanged = attribution.changedFiles.slice(0, 80);
    run.sourceFinalCommit = attribution.sourceFinalCommit;
    run.sourceDiffHash = attribution.sourceDiffHash;
    run.gitCommitAfter = attribution.sourceFinalCommit;
    try {
      const auto = await loadAutomationState();
      await saveAutomationState(
        applyBaselineToAutomationState(
          auto,
          toPersistedSourceBaseline(attribution),
        ),
      );
      const devOut = await loadDevelopmentOutput();
      await saveDevelopmentOutput(
        applyBaselineToDevelopmentOutput(devOut, attribution),
      );
    } catch {
      /* persistence best-effort */
    }
  }

  run.scopeCreepFlags = detectScopeCreep(run.filesChanged, spec);
  if (run.scopeCreepFlags.length) {
    run.stageResult = "FAIL";
    run.status = "FAIL";
    run.stopReason = "SCOPE_CREEP_DETECTED";
    run.completedAt = new Date().toISOString();
    await upsertRun(run);
    roadmap = await persistRuntimeStatus(roadmap, stage.id, "FAIL", {
      lastRunId: run.runId,
    });
    const { text } = await persistStopAndNotify(
      run,
      buildPacket({
        stage,
        run,
        status: "FAIL",
        stopReason: "SCOPE_CREEP_DETECTED",
        scoresBefore,
        scoresAfter: scoresBefore,
        roadmap,
        nextProposal: null,
        autoContinue: "NO",
      }),
      stage,
    );
    return {
      roadmap,
      run,
      packetText: text,
      stop: true,
      stopReason: "SCOPE_CREEP_DETECTED",
    };
  }

  // PASS path
  run.stageResult = "PASS";
  run.gitCommitAfter = git("rev-parse HEAD");
  run.completedAt = new Date().toISOString();
  run.evidence.push("Stage implementation verification PASS");

  let scorecard = await ensureScorecard();
  // Honesty: fixture/orchestrator self-tests → delta 0; real books stages may propose small deltas later
  const { scorecard: nextSc, changes } = proposeScoreChanges(
    scorecard,
    run,
    spec?.scoreAreas || [],
    0,
  );
  scorecard = nextSc;
  run.scoreChanges = changes;
  // Do not dirty tracked SCORECARD.json mid-wake; checkpoint carries scores.

  roadmap = await persistRuntimeStatus(roadmap, stage.id, "PASS", {
    currentStageId: stage.id,
    lastRunId: run.runId,
  });

  const next = nextApprovedStage(roadmap, stage.id);
  run.nextStageProposal = next?.id || null;

  const review = forcesReview(stage) || stage.reviewAfter;
  let stopReason = review
    ? "MICHAEL_CHATGPT_REVIEW"
    : "ONE_STAGE_DEFAULT";
  const cont = canAutoContinue({ completed: { ...stage, status: "PASS" }, next, roadmap });
  let auto: "YES" | "NO" = "NO";
  if (!review && cont.ok) {
    auto = "YES";
    stopReason = "STAGE_PASS";
  } else if (!review && next && next.status !== "APPROVED") {
    stopReason = "NEXT_STAGE_NOT_APPROVED";
  } else if (!review && next && !next.allowedAutoContinue) {
    stopReason = "AUTO_CONTINUE_DISABLED";
  }

  const orchStatus = packetStatus({
    stageResult: "PASS",
    reviewAfter: review,
    stopReason,
  });
  run.status = orchStatus;
  run.stopReason = stopReason;
  run.michaelActionRequired = michaelActionsFor(stage, stopReason);
  await upsertRun(run);

  const packet = buildPacket({
    stage,
    run,
    status: orchStatus,
    stopReason,
    scoresBefore,
    scoresAfter: scoresMap(scorecard),
    roadmap,
    nextProposal: next?.id || null,
    autoContinue: auto,
  });
  const { text } = await persistStopAndNotify(run, packet, stage);
  await writeHumanCheckpoint(
    buildCheckpoint({ roadmap, scorecard, lastRun: run }),
  );

  const shouldStop = !(auto === "YES" && cont.ok);
  return {
    roadmap,
    run,
    packetText: text,
    stop: shouldStop,
    stopReason,
  };
}

export async function runOrchestrator(opts: RunOptions = {}): Promise<{
  text: string;
  packets: string[];
  runs: StageRun[];
  roadmap: BuildRoadmap;
}> {
  let roadmap = await loadEffectiveRoadmap(await ensureCanonicalRoadmap());
  await ensureScorecard();
  const maxStages = resolveMaxStages(roadmap, opts);
  const packets: string[] = [];
  const runs: StageRun[] = [];

  let stagesRun = 0;
  let stage: RoadmapStage | null = null;

  if (opts.stageId) {
    stage = getStage(roadmap, opts.stageId) || null;
  } else {
    stage =
      getStage(roadmap, roadmap.currentStageId || "") ||
      nextApprovedStage(roadmap, null);
  }

  while (stage && stagesRun < maxStages) {
    const result = await runOneStage(roadmap, stage, opts);
    roadmap = result.roadmap;
    runs.push(result.run);
    packets.push(result.packetText);
    stagesRun++;

    if (result.stop) break;

    // auto-continue
    const next = nextApprovedStage(roadmap, stage.id);
    if (!next) break;
    stage = next;
  }

  if (stagesRun >= maxStages && packets.length) {
    // annotate last packet already written; add notice in aggregate
  }

  const text = [
    `Development Orchestrator run complete. stages=${stagesRun} max=${maxStages}`,
    "",
    ...packets,
  ].join("\n\n-----\n\n");

  return { text, packets, runs, roadmap };
}

export async function orchestratorStatus(): Promise<string> {
  const roadmap = await loadEffectiveRoadmap(await ensureCanonicalRoadmap());
  const sc = await ensureScorecard();
  const next = nextApprovedStage(roadmap, null);
  const lastPass = [...roadmap.stages]
    .filter((s) => s.status === "PASS" || s.status === "COMPLETE")
    .sort((a, b) => b.sequence - a.sequence)[0];
  const deferred = roadmap.stages.filter((s) => s.status === "DEFERRED");
  return [
    "=== Rick Development Orchestrator status ===",
    `Roadmap v${roadmap.roadmapVersion}`,
    `Current stage id: ${roadmap.currentStageId ?? "NONE"}`,
    `Last PASS: ${lastPass ? `${lastPass.id} (${lastPass.name})` : "(none)"}`,
    `Next approved: ${next ? `${next.id} (${next.name})` : "NONE"}`,
    `AUTO-CONTINUE ELIGIBLE: NO`,
    `Hardware confirmed: ${roadmap.hardwareConfirmed}`,
    `Money gate cleared: ${roadmap.infrastructureMoneyGateCleared}`,
    `Default maxStagesPerRun: ${roadmap.maxStagesPerRunDefault} (hard cap ${roadmap.maxStagesHardCap})`,
    "",
    "Books:",
    `- stage1=${getStage(roadmap, "books-stage1")?.status}`,
    `- stage2=${getStage(roadmap, "books-stage2")?.status}`,
    `- stage3=${getStage(roadmap, "books-stage3")?.status} reviewCompleted=${!!getStage(roadmap, "books-stage3")?.reviewCompleted} reviewApproved=${!!getStage(roadmap, "books-stage3")?.reviewApproved}`,
    `- stage4=${getStage(roadmap, "books-stage4")?.status} (NOT APPROVED)`,
    "",
    "Deferred:",
    ...deferred.map(
      (d) => `- ${d.id}: ${d.deferredReason} (${d.deferredPriority})`,
    ),
    "",
    "Scores:",
    ...sc.scores.slice(0, 12).map((s) => `- ${s.capability}: ${s.score}`),
    "",
    "SAFETY: platform writes DISABLED · spend DISABLED · publish DISABLED · deploy DISABLED",
    "STOP REASON if run attempted: NEXT_STAGE_NOT_APPROVED / MICHAEL_CHATGPT_REVIEW",
  ].join("\n");
}

export async function orchestratorNext(): Promise<string> {
  const roadmap = await loadEffectiveRoadmap(await ensureCanonicalRoadmap());
  const current = getStage(roadmap, roadmap.currentStageId || "");
  const next =
    current?.status === "APPROVED"
      ? current
      : nextApprovedStage(roadmap, null);
  if (!next) {
    const lastBooks = getStage(roadmap, "books-stage3");
    return [
      "NEXT APPROVED STAGE: NONE",
      "AUTO-CONTINUE ELIGIBLE: NO",
      "STOP REASON: NEXT_STAGE_NOT_APPROVED / MICHAEL_CHATGPT_REVIEW",
      lastBooks
        ? `Last books stage: ${lastBooks.id} [${lastBooks.status}] reviewCompleted=${!!lastBooks.reviewCompleted} reviewApproved=${!!lastBooks.reviewApproved} — do not rerun`
        : "",
      "Books Stage 4 remains PLANNED (not approved).",
      "Default run: ONE STAGE ONLY — blocked until a stage is explicitly APPROVED.",
    ]
      .filter(Boolean)
      .join("\n");
  }
  const gate = canStartStage(roadmap, next);
  return [
    `NEXT: ${next.id} — ${next.name}`,
    `status=${next.status} lane=${next.lane}`,
    `reviewAfter=${next.reviewAfter} allowedAutoContinue=${next.allowedAutoContinue}`,
    `canStart=${gate.ok} ${gate.reason || ""} ${gate.detail || ""}`,
    "Default run: ONE STAGE ONLY",
  ].join("\n");
}
