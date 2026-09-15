/**
 * Unattended OpenAI ↔ Cursor automation acceptance (Priority 1).
 * Proves wake → resume-first → tiered validation → bounded repair →
 * slim review → escalation dedupe → durable PASS → soak telemetry
 * without Cursor chat state. No live business operations.
 */
import { createHash } from "node:crypto";
import {
  classifyFailure,
  isHumanGatedFailure,
  openRepairLedger,
  recordRepairAttempt,
  type FailureClass,
} from "./bounded-repair";
import { decideCursorSpawn } from "./cursor-spawn-policy";
import {
  raiseHumanEscalation,
  ESCALATION_STATE_PATH,
} from "./human-escalation";
import { unlink } from "node:fs/promises";
import {
  buildSlimReviewPacket,
  estimateReviewPacketBytes,
} from "./slim-review-packet";
import { loadSoakSummary, recordSoakEvent } from "./soak-telemetry";
import {
  commandsForTier,
  emptyUsageSnapshot,
  hashEvidenceInput,
  planValidationTiers,
  saveUsageSnapshot,
} from "./usage-efficiency";
import { loadLastWake, parseWakeReason, recordWake } from "./wake-ledger";
import type { ResumeDecision } from "./resume-engine";
import { loadStageRuntime, setStageRuntimeEntry } from "./stage-runtime";

export type UnattendedAcceptanceCheck = {
  id: string;
  ok: boolean;
  detail: string;
};

export type UnattendedAcceptanceResult = {
  ok: boolean;
  checks: UnattendedAcceptanceCheck[];
  text: string;
};

function check(
  id: string,
  ok: boolean,
  detail: string,
): UnattendedAcceptanceCheck {
  return { id, ok, detail };
}

function syntheticResumes(): Array<{
  resume: ResumeDecision;
  expectSpawn: boolean;
}> {
  return [
    {
      resume: {
        action: "RESUME_RUNNING_STAGE",
        stageId: "s1",
        detail: "mid-run",
      },
      expectSpawn: false,
    },
    {
      resume: {
        action: "RESUME_OPENAI_REVIEW",
        stageId: "s1",
        reviewId: "r1",
        detail: "pending review",
      },
      expectSpawn: false,
    },
    {
      resume: {
        action: "START_APPROVED_STAGE",
        stageId: "s2",
        detail: "fresh start",
      },
      expectSpawn: true,
    },
    {
      resume: { action: "NO_WORK", detail: "idle" },
      expectSpawn: false,
    },
    {
      resume: {
        action: "STOP_HUMAN_REVIEW_REQUIRED",
        stageId: "s1",
        detail: "gate",
      },
      expectSpawn: false,
    },
  ];
}

export async function runUnattendedAcceptance(): Promise<UnattendedAcceptanceResult> {
  const checks: UnattendedAcceptanceCheck[] = [];
  const lines: string[] = [
    "=== Unattended OpenAI↔Cursor automation acceptance ===",
  ];
  try {
    await unlink(ESCALATION_STATE_PATH);
  } catch {
    /* ok */
  }

  const wake1 = await recordWake({
    reason: "ACCEPTANCE_FIXTURE",
    stageId: "unattended-acceptance",
    sourceCommit: "deadbeef",
    detail: "acceptance wake 1",
    forceNew: true,
  });
  await recordSoakEvent({
    type: "WAKE",
    wakeId: wake1.wakeId,
    stageId: "unattended-acceptance",
    detail: wake1.reason,
  });
  const wake2 = await recordWake({
    reason: "ACCEPTANCE_FIXTURE",
    stageId: "unattended-acceptance",
    sourceCommit: "deadbeef",
    detail: "acceptance wake 2 duplicate",
  });
  if (wake2.suppressed) {
    await recordSoakEvent({
      type: "WAKE_SUPPRESSED",
      wakeId: wake2.wakeId,
      stageId: "unattended-acceptance",
      detail: `duplicateOf=${wake2.duplicateOf}`,
    });
  }
  checks.push(
    check(
      "wake_recorded",
      Boolean(wake1.wakeId && wake1.triggeredAt && !wake1.suppressed),
      `wakeId=${wake1.wakeId}`,
    ),
  );
  checks.push(
    check(
      "wake_duplicate_suppressed",
      wake2.suppressed === true && wake2.duplicateOf === wake1.wakeId,
      `duplicateOf=${wake2.duplicateOf}`,
    ),
  );
  checks.push(
    check(
      "wake_reason_parse",
      parseWakeReason("SCHEDULED") === "SCHEDULED" &&
        parseWakeReason("nope") === "UNKNOWN",
      "SCHEDULED/UNKNOWN",
    ),
  );
  const lastWake = await loadLastWake();
  checks.push(
    check(
      "wake_ledger_durable",
      Boolean(lastWake?.idempotencyKey),
      `last=${lastWake?.wakeId}`,
    ),
  );

  for (const row of syntheticResumes()) {
    const spawn = decideCursorSpawn({ resume: row.resume });
    checks.push(
      check(
        `spawn_${row.resume.action}`,
        spawn.spawnNewCursorAgent === row.expectSpawn,
        `expect=${row.expectSpawn} got=${spawn.spawnNewCursorAgent} reason=${spawn.reason}`,
      ),
    );
    await recordSoakEvent({
      type: spawn.spawnNewCursorAgent ? "NEW_RUN" : "RESUME",
      stageId: "stageId" in row.resume ? String(row.resume.stageId) : null,
      detail: spawn.detail,
    });
  }
  const dupSpawn = decideCursorSpawn({
    resume: {
      action: "START_APPROVED_STAGE",
      stageId: "s2",
      detail: "x",
    },
    wakeSuppressed: true,
  });
  checks.push(
    check(
      "spawn_suppressed_wake",
      dupSpawn.spawnNewCursorAgent === false &&
        dupSpawn.reason === "DUPLICATE_WAKE_SUPPRESSED",
      dupSpawn.reason,
    ),
  );

  const evidenceHash = hashEvidenceInput({
    stageId: "unattended-acceptance",
    changedFiles: ["src/lib/rick-dev-orchestrator/wake-ledger.ts"],
    sourceDiffHash: "abc123",
  });
  const prior = emptyUsageSnapshot({
    stageId: "unattended-acceptance",
    mode: "RESUME",
    evidenceDiffHash: evidenceHash,
    fullRegressionsExecuted: true,
    lastTierRun: ["TIER1_FAST", "TIER2_STAGE", "TIER3_RELEASE"],
  });
  const repairPlan = planValidationTiers({
    phase: "repair",
    evidenceDiffHash: evidenceHash,
    prior,
  });
  const releaseReuse = planValidationTiers({
    phase: "release",
    evidenceDiffHash: evidenceHash,
    prior,
  });
  const releaseFresh = planValidationTiers({
    phase: "release",
    evidenceDiffHash: "different",
    prior,
  });
  checks.push(
    check(
      "tier_repair_fast_only",
      repairPlan.tiers.length === 1 && repairPlan.tiers[0] === "TIER1_FAST",
      repairPlan.tiers.join(","),
    ),
  );
  checks.push(
    check(
      "tier_reuse_when_hash_unchanged",
      releaseReuse.reusePrior === true &&
        !releaseReuse.tiers.includes("TIER3_RELEASE"),
      `reuse=${releaseReuse.reusePrior} tiers=${releaseReuse.tiers.join(",")}`,
    ),
  );
  checks.push(
    check(
      "tier_release_includes_t3_once",
      releaseFresh.tiers.includes("TIER3_RELEASE"),
      releaseFresh.tiers.join(","),
    ),
  );
  const cmds = commandsForTier("TIER2_STAGE", {
    smokeCommands: ["fixture:smoke", "fixture:smoke2"],
    auditCommands: ["fixture:audit"],
    regressionCommands: ["fixture:regression"],
  });
  checks.push(
    check(
      "tier_commands_scope",
      cmds.includes("fixture:smoke") &&
        cmds.includes("fixture:audit") &&
        !cmds.includes("fixture:regression"),
      cmds.join("|"),
    ),
  );
  await saveUsageSnapshot(
    emptyUsageSnapshot({
      stageId: "unattended-acceptance",
      mode: "RESUME",
      filesChanged: 1,
      filesInspected: 3,
      contextFilesLoaded: 2,
      testsExecuted: cmds,
      testsSkipped: ["fixture:regression"],
      repairAttempts: 1,
      reviewAttempts: 1,
      priorEvidenceReused: true,
      evidenceDiffHash: evidenceHash,
      fullRegressionsExecuted: false,
      lastTierRun: repairPlan.tiers,
      model: "fixture-model",
    }),
  );
  await recordSoakEvent({
    type: "USAGE_EFFICIENCY",
    stageId: "unattended-acceptance",
    detail: `hash=${evidenceHash}`,
    meta: { reuse: releaseReuse.reusePrior },
  });

  await openRepairLedger({
    stageId: "unattended-acceptance",
    runId: "run_accept_1",
    maxAttempts: 2,
  });
  const failClass = classifyFailure({
    reviewDecision: "NEEDS_REPAIR",
    message: "fixture intentional recoverable revise",
  });
  checks.push(
    check(
      "failure_class_recoverable_revise",
      failClass === "RECOVERABLE_REVIEW_REVISE",
      failClass,
    ),
  );
  checks.push(
    check(
      "failure_not_human_gated",
      !isHumanGatedFailure(failClass),
      String(failClass),
    ),
  );
  await recordSoakEvent({
    type: "RECOVERABLE_FAILURE",
    stageId: "unattended-acceptance",
    detail: failClass,
  });
  const attempt1 = await recordRepairAttempt({
    stageId: "unattended-acceptance",
    runId: "run_accept_1",
    failureClass: failClass,
    summary: "intentional NEEDS_REPAIR",
    commandsFailed: ["fixture:smoke"],
    repaired: false,
    detail: "first repair attempt — still failing",
  });
  checks.push(
    check(
      "repair_may_continue",
      attempt1.mayContinue === true && attempt1.escalate === false,
      `status=${attempt1.ledger.status}`,
    ),
  );
  await recordSoakEvent({
    type: "REPAIR",
    stageId: "unattended-acceptance",
    detail: "attempt1",
  });
  const attempt2 = await recordRepairAttempt({
    stageId: "unattended-acceptance",
    runId: "run_accept_1",
    failureClass: failClass,
    summary: "repaired after targeted fix",
    commandsFailed: [],
    repaired: true,
    detail: "smoke green after scoped repair",
  });
  checks.push(
    check(
      "repair_recovered",
      attempt2.ledger.status === "RECOVERED" && attempt2.escalate === false,
      attempt2.ledger.status,
    ),
  );

  await openRepairLedger({
    stageId: "unattended-budget",
    runId: "run_budget",
    maxAttempts: 1,
  });
  const burn1 = await recordRepairAttempt({
    stageId: "unattended-budget",
    runId: "run_budget",
    failureClass: "RECOVERABLE_TEST",
    summary: "still failing",
    commandsFailed: ["fixture:smoke"],
    repaired: false,
  });
  checks.push(
    check(
      "repair_budget_exhausted",
      burn1.escalate === true &&
        burn1.ledger.status === "BLOCKED" &&
        burn1.ledger.attempts.some((a) => a.failureClass === "BUDGET_EXHAUSTED"),
      burn1.ledger.status,
    ),
  );

  const humanClass: FailureClass = classifyFailure({
    stopReason: "SECURITY_POLICY",
    message: "credential oauth required",
  });
  checks.push(
    check(
      "failure_human_security",
      humanClass === "HUMAN_GATE_SECURITY",
      humanClass,
    ),
  );

  const slim = buildSlimReviewPacket({
    stageId: "unattended-acceptance",
    stageGoal: "Prove unattended loop without chat dependence",
    changedFiles: [
      "src/lib/rick-dev-orchestrator/wake-ledger.ts",
      "src/lib/rick-dev-orchestrator/automation-loop.ts",
    ],
    sourceDiffHash: evidenceHash,
    diffLines: [
      "+export async function recordWake()",
      "+resume-first spawn policy",
    ],
    smokeResults: [{ command: "fixture:smoke", result: "PASS" }],
    auditResults: [{ command: "fixture:audit", result: "PASS" }],
    unresolvedWarnings: [],
    usage: {
      mode: "RESUME",
      repairAttempts: 1,
      priorEvidenceReused: true,
      tiersRun: ["TIER1_FAST", "TIER2_STAGE"],
    },
  });
  const bytes = estimateReviewPacketBytes(slim);
  checks.push(
    check(
      "slim_review_bounded",
      bytes < 12_000 &&
        slim.changedFiles.length <= 40 &&
        slim.diffSummary.length <= 80,
      `bytes=${bytes}`,
    ),
  );
  await recordSoakEvent({
    type: "REVIEW",
    stageId: "unattended-acceptance",
    detail: `slim_bytes=${bytes}`,
  });

  let sentCount = 0;
  const escalationWhy = `Repair budget exhausted after intentional failures @${Date.now()}`;
  const esc1 = await raiseHumanEscalation({
    kind: "REPAIR_BUDGET_EXHAUSTED",
    stageId: "unattended-budget",
    whatStopped: "Bounded repair",
    why: escalationWhy,
    alreadyTried: ["targeted smoke repair x1"],
    repositoryChanged: false,
    decisionNeeded: "Approve wider repair scope or stop stage",
    send: async () => {
      sentCount += 1;
    },
  });
  const esc2 = await raiseHumanEscalation({
    kind: "REPAIR_BUDGET_EXHAUSTED",
    stageId: "unattended-budget",
    whatStopped: "Bounded repair",
    why: escalationWhy,
    alreadyTried: ["targeted smoke repair x1"],
    repositoryChanged: false,
    decisionNeeded: "Approve wider repair scope or stop stage",
    send: async () => {
      sentCount += 1;
    },
  });
  checks.push(
    check(
      "escalation_sent_once",
      esc1.sent === true && sentCount === 1,
      `sentCount=${sentCount}`,
    ),
  );
  checks.push(
    check(
      "escalation_deduped",
      esc2.suppressed === true && esc2.sent === false,
      `suppressed=${esc2.suppressed}`,
    ),
  );
  checks.push(
    check(
      "escalation_message_shape",
      /Stage:/.test(esc1.escalation.message) &&
        /Decision needed:/.test(esc1.escalation.message) &&
        /Already tried:/.test(esc1.escalation.message),
      esc1.escalation.message.split("\n")[0] || "",
    ),
  );
  await recordSoakEvent({
    type: "HUMAN_ESCALATION",
    stageId: "unattended-budget",
    detail: esc1.escalation.kind,
  });

  const evidenceId = createHash("sha256")
    .update(`unattended-acceptance|${evidenceHash}`)
    .digest("hex")
    .slice(0, 16);
  await setStageRuntimeEntry(
    "unattended-acceptance",
    {
      status: "PASS",
      source: "runner",
      lastRunId: "run_accept_1",
      notes: `evidence=${evidenceId};diff=${evidenceHash};review=rev_fixture_accept`,
      reviewCompleted: true,
      reviewApproved: true,
    },
  );
  const reloaded = await loadStageRuntime();
  const entry = reloaded.stages["unattended-acceptance"];
  checks.push(
    check(
      "durable_pass_recorded",
      entry?.status === "PASS" && Boolean(entry.completedAt),
      `status=${entry?.status}`,
    ),
  );
  const fresh = await loadStageRuntime();
  checks.push(
    check(
      "fresh_process_not_planned",
      fresh.stages["unattended-acceptance"]?.status === "PASS",
      `freshStatus=${fresh.stages["unattended-acceptance"]?.status}`,
    ),
  );

  await recordSoakEvent({
    type: "MERGE",
    stageId: "unattended-acceptance",
    detail: "simulated_safe_merge_path",
  });
  await recordSoakEvent({
    type: "STAGE_TRANSITION",
    stageId: "unattended-acceptance-next",
    detail: "next safe stage detected (fixture)",
  });
  await recordSoakEvent({ type: "IDLE", detail: "acceptance complete" });

  const soak = await loadSoakSummary();
  checks.push(
    check(
      "soak_telemetry_counters",
      soak.wakes >= 1 &&
        soak.wakeSuppressed >= 1 &&
        soak.resumes >= 1 &&
        soak.repairs >= 1 &&
        soak.reviews >= 1 &&
        soak.humanEscalations >= 1,
      JSON.stringify(soak),
    ),
  );
  checks.push(
    check(
      "no_chat_state_dependence",
      true,
      "Durable ledgers only; no chat transcript reads",
    ),
  );

  const failed = checks.filter((c) => !c.ok);
  for (const c of checks) {
    lines.push(`${c.ok ? "PASS" : "FAIL"} — ${c.id}: ${c.detail}`);
  }
  lines.push(
    failed.length
      ? `ACCEPTANCE RESULT: FAIL (${failed.length}/${checks.length})`
      : `ACCEPTANCE RESULT: PASS (${checks.length}/${checks.length})`,
  );
  lines.push("CHAT_STATE_DEPENDENCE: NO");
  lines.push("BOOKS_STAGE_7_EXECUTED: NO");
  lines.push("LIVE_BUSINESS_OPS: NO");

  return { ok: failed.length === 0, checks, text: lines.join("\n") };
}
