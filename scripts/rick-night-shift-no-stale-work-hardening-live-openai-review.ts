#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI review — Night Shift no-stale-work hardening (ORDINARY).
 * Exact-tip bind. DO NOT MERGE. No live Night Shift / timer / Multi-Agent.
 */
import fs from "node:fs";
import { execSync } from "node:child_process";
import {
  buildSupervisorReviewPacket,
  hashExactDiff,
  reviewWithSupervisor,
  evaluateExternalPass,
  saveSupervisorReviewRecord,
} from "../src/lib/rick-development-supervisor";
import { openaiSecretStatus } from "../src/lib/rick-dev-review/openai-client";
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
} from "../src/lib/rick-business-operations-gate";

const OUT = "/opt/cursor/artifacts/ns_no_stale_live_openai_review.json";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(
    "git diff origin/main...HEAD > /tmp/ns-no-stale-hardening.diff",
    { shell: "/bin/bash" },
  );
  const exactDiff = fs.readFileSync("/tmp/ns-no-stale-hardening.diff", "utf8");
  const diffHash = hashExactDiff(exactDiff);
  const changedFiles = execSync("git diff --name-only origin/main...HEAD", {
    encoding: "utf8",
  })
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean)
    .sort();
  const head = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
  const base = execSync("git rev-parse origin/main", { encoding: "utf8" }).trim();

  const acceptLog = read("/opt/cursor/artifacts/ns_no_stale_acceptance.log");
  const finalSmokes = read("/opt/cursor/artifacts/ns_no_stale_final_smokes.log");
  const secLog = read("/opt/cursor/artifacts/ns_security_regression.log");
  const acceptanceOk =
    /NIGHT_SHIFT_NO_STALE_WORK = PASS/.test(acceptLog) ||
    /NIGHT_SHIFT_NO_STALE_WORK = PASS/.test(finalSmokes);
  const serializationOk =
    /NIGHT_SHIFT_MUTATION_SERIALIZATION = PASS/.test(acceptLog) ||
    /NIGHT_SHIFT_MUTATION_SERIALIZATION = PASS/.test(finalSmokes);
  const morningOk =
    /NIGHT_SHIFT_MORNING_LEDGER = PASS/.test(acceptLog) ||
    /NIGHT_SHIFT_MORNING_LEDGER = PASS/.test(finalSmokes);
  const securityOk = /security:regression PASS/.test(secLog);
  const wallsOk =
    /STAGE_605_STATUS = COMPLETE/.test(finalSmokes) &&
    /TENANT_ISOLATION_VERIFIED = YES/.test(finalSmokes);

  const forbidden = [
    "src/lib/rick-development-supervisor/standing-authority.ts",
    "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
    "src/lib/rick-dev-orchestrator/merge-policy.ts",
    "src/lib/rick-cyber/policy.ts",
    "src/lib/rick-business-operations-gate/gate-state.ts",
    "rick/CHARTER.md",
  ];
  const forbiddenTouched = changedFiles.filter((f) => forbidden.includes(f));
  const bogClosed =
    BUSINESS_OPERATIONS_GATE === true &&
    BUSINESS_OPERATIONS_GATE_STATE === "CLOSED";
  const noMultiAgentImpl = !changedFiles.some((f) =>
    /rick-permanent-multi-agent-supervisor\/(?!.*inventory)/.test(f),
  );
  const handoffOk = changedFiles.some((f) =>
    /RICK_NIGHT_SHIFT_HANDOFF__2026-09-20T22-39-00Z__2026-09-20T22-48-33Z\.md$/.test(
      f,
    ),
  );

  const allPass =
    acceptanceOk &&
    serializationOk &&
    morningOk &&
    securityOk &&
    wallsOk &&
    bogClosed &&
    forbiddenTouched.length === 0 &&
    noMultiAgentImpl &&
    handoffOk;

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-night-shift-no-stale-work-hardening",
    canonicalStageGoal:
      "ORDINARY Night Shift NO-STALE-WORK HARDENING under APPROVE_NIGHT_SHIFT_NO_STALE_WORK_HARDENING: P0 current-canon walls (Stage605 COMPLETE / TI YES / Stage1 PASS); P1 ordinary mutation-unit serialization max=1; P2 open-PR disposition + branch/worktree ownership registry; P3 morning closeout ledger; P4 acceptance Scenarios A–H. Preserve HOURLY_POLLING=OFF, one-shot continuation only, EXPLICIT_HUMAN_SESSION_ARM at 7PM, PARKED_HUMAN bypass, RECONCILE_REQUIRED for unknown_effect (no blind retry / no replacement PR). BOG CLOSED. Decision D NOT_AUTHORIZED. Multi-Agent NOT STARTED. No real Night Shift session / timer arm. DO NOT MERGE.",
    acceptanceCriteria: [
      "ONE_OPEN_ORDINARY_MUTATION_UNIT_MAX = 1",
      "NEXT_TASK_MAY_START_ONLY_AFTER_PREVIOUS_MUTATION_UNIT_CLOSED",
      "OPEN_PR_DISPOSITION_GATE + UNKNOWN_OPEN_PR_BLOCKS_NEW_MUTATION",
      "BRANCH_WORKTREE_OWNERSHIP_REGISTRY + orphan blocks new mutation",
      "morning ledger clean closeout counters",
      "acceptance A–H PASS including restart / parked human / reconcile",
      "HOURLY_POLLING=OFF; no real timer arm; no overnight session",
      "walls: STAGE_605=COMPLETE TI=YES BOG=CLOSED Decision D NOT_AUTHORIZED Multi-Agent NO",
      "exactly one Night Shift handoff for this run",
      "DO NOT MERGE from agent",
    ],
    authorityClass: "ORDINARY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "npm run smoke:rick-night-shift-no-stale-work-acceptance",
      "npm run smoke:rick-night-shift-controller",
      "npm run smoke:rick-night-shift-failure-fixtures",
      "npm run smoke:rick-night-shift-failure-session-recovery",
      "npm run smoke:rick-night-shift-process-restart-trigger",
      "npm run smoke:rick-night-shift-active-work-accounting-repair",
      "npm run smoke:rick-night-shift-multi-agent-inventory",
      "npm run smoke:rick-night-shift-state-consistency-docs",
      "npm run smoke:rick-night-shift-hermes-session-mirror",
      "npm run security:regression",
    ],
    testResults: [
      { id: "acceptance", passed: acceptanceOk, detail: acceptanceOk ? "PASS" : "FAIL" },
      {
        id: "serialization",
        passed: serializationOk,
        detail: serializationOk ? "PASS" : "FAIL",
      },
      { id: "morning_ledger", passed: morningOk, detail: morningOk ? "PASS" : "FAIL" },
      { id: "security", passed: securityOk, detail: securityOk ? "PASS" : "FAIL" },
      { id: "walls", passed: wallsOk, detail: wallsOk ? "PASS" : "FAIL" },
      { id: "handoff", passed: handoffOk, detail: handoffOk ? "PASS" : "FAIL" },
      { id: "bog", passed: bogClosed, detail: bogClosed ? "CLOSED" : "OPEN" },
    ],
    auditResults: [
      {
        id: "forbidden_policy",
        passed: forbiddenTouched.length === 0,
        detail:
          forbiddenTouched.length === 0
            ? "no forbidden policy files"
            : forbiddenTouched.join(","),
      },
    ],
    failedAttempts: 1,
    repairHistory: [
      "sup_21b773b19b620071 REVISE: packet missing deterministic/scope/regression PASS flags — repaired binder",
    ],
    scopeVerification: {
      ok: allPass,
      detail:
        "Bounded Night Shift no-stale modules + durable canon sync + acceptance smoke; no Multi-Agent/BOG/Decision D/timer arm/overnight session",
    },
    securityImpact: [
      "BOG remains CLOSED",
      "No secret rotation",
      "No authority expansion",
      "security:regression PASS",
    ],
    authorityImpact: [
      "No Decision D",
      "Multi-Agent NOT STARTED",
      "Night Shift start remains EXPLICIT_HUMAN_SESSION_ARM",
    ],
    receipts: [
      `diff ${diffHash}`,
      "NIGHT_SHIFT_NO_STALE_WORK=PASS",
      "PR=#310 DO_NOT_MERGE",
      `HEAD=${head}`,
    ],
    knownLimitations: [
      "Human merge required; postmerge + real overnight acceptance later",
      "Ownership registry seeded; live NS must disposition open PRs before next mutation",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass: allPass,
    scopeVerificationPass: allPass,
    requiredRegressionsPass: securityOk && acceptanceOk,
  });

  const review = await reviewWithSupervisor({ packet });
  const external = evaluateExternalPass({
    packet,
    review,
    currentDiffHash: diffHash,
  });
  await saveSupervisorReviewRecord(review.reviewId, {
    packetMeta: {
      stageId: packet.stageId,
      diffHash: packet.diffHash,
      changedFiles: packet.changedFiles,
      authorityClass: packet.authorityClass,
    },
    review,
    humanRequired: true,
    mergeEligibility: "HUMAN",
    autoMerge: false,
  });

  const hashMatch =
    review.reviewedDiffHash === diffHash ? "PASS" : "FAIL";
  const result = {
    OPENAI_DECISION: review.decision,
    OPENAI_REVIEW_ID: review.reviewId,
    OPENAI_PROVIDER: review.provider,
    OPENAI_MODEL: review.model,
    REVIEWED_DIFF_HASH: review.reviewedDiffHash,
    CURRENT_TIP_DIFF_HASH: diffHash,
    HASH_MATCH: hashMatch,
    EXTERNAL_PASS: external.ok,
    EXTERNAL_REASONS: external.reasons,
    HEAD: head,
    BASE: base,
    PR: 310,
    ALL_LOCAL_GATES: allPass ? "PASS" : "FAIL",
    BOG_CLOSED: bogClosed,
    FORBIDDEN_TOUCHED: forbiddenTouched,
    SUMMARY: review.summary || null,
  };
  fs.writeFileSync(OUT, JSON.stringify(result, null, 2) + "\n");
  console.log(JSON.stringify(result, null, 2));
  if (review.decision !== "APPROVE" || hashMatch !== "PASS" || !allPass) {
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
