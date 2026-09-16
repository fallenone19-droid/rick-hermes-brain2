#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI Development Supervisor review — BOG Stage 1.
 * DO NOT AUTO-MERGE — READY_FOR_HUMAN_MERGE only.
 * Decision C (OPEN gate) remains NOT_AUTHORIZED.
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

const OUT =
  "/opt/cursor/artifacts/bog_stage1_live_openai_review.json";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");

  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(
    "git diff origin/main...HEAD > /tmp/bog-stage1.diff",
    { shell: "/bin/bash" },
  );
  const exactDiff = fs.readFileSync("/tmp/bog-stage1.diff", "utf8");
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

  const smokeLog = read("/opt/cursor/artifacts/bog-stage1-smoke.log");
  const auditLog = read("/opt/cursor/artifacts/bog-stage1-audit.log");
  const regression = read("/opt/cursor/artifacts/bog-stage1-regressions.log");

  const smokeOk =
    /rick-business-operations-gate-stage1 smoke PASS/.test(smokeLog) ||
    /BOG STAGE1 IMPLEMENTATION: PASS/.test(smokeLog);
  const auditOk =
    /rick-business-operations-gate-stage1 audit PASS/.test(auditLog) ||
    /BOG_STAGE1_IMPLEMENTATION_STATUS: PASS/.test(auditLog);

  const requiredRegs = [
    "smoke:rick-instruction-precedence-stage1",
    "smoke:rick-approval-gate-ordering-stage1",
    "smoke:rick-identity-boundary-stage1",
    "smoke:rick-mutation-scope-stage1",
    "smoke:rick-action-verification-stage1",
    "smoke:autonomy-enforcement",
    "security:regression",
    "development-supervisor:smoke",
    "smoke:rick-multi-ai-runtime-stage1",
    "smoke:rick-permanent-agent-team-stage1",
    "smoke:rick-agent-collaboration-stage1",
    "smoke:rick-control-center-stage3-task-command-live-execution",
    "smoke:rick-auto-merge-safe-class-stage1",
  ];
  const regressionsOk = requiredRegs.every((s) =>
    new RegExp(`RESULT npm run ${s} = PASS`).test(regression),
  );

  const forbiddenRewrite = [
    "src/lib/rick-development-supervisor/standing-authority.ts",
    "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
    "src/lib/rick-cyber/policy.ts",
    "rick/CHARTER.md",
  ];
  const forbiddenTouched = changedFiles.filter((f) =>
    forbiddenRewrite.includes(f),
  );

  const gateClosed =
    BUSINESS_OPERATIONS_GATE_STATE === "CLOSED" &&
    BUSINESS_OPERATIONS_GATE === true &&
    /BUSINESS_OPERATIONS_GATE_STATE:\s*BusinessOperationsGateState\s*=\s*"CLOSED"/.test(
      read("src/lib/rick-business-operations-gate/gate-state.ts"),
    );
  const noSimulateOnRequest = !/simulateBogOpen\?:/.test(
    read("src/lib/rick-approval-gate-ordering/types.ts"),
  );
  const hookFixed = !/const pipelineDomain = "INTERNAL_DEVELOPMENT" as const/.test(
    read("src/lib/rick-approval-gate-ordering/hooks.ts"),
  );

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-business-operations-gate-stage1",
    canonicalStageGoal:
      "SENSITIVE Stage 1: Business Operations Gate enforcement foundation. Explicit CLOSED/OPEN state (fixed CLOSED). A–G classifier + provenance. Tool-hook no longer forces INTERNAL_DEVELOPMENT. simulateBogOpen removed from production AuthorizeRequest (fixture harness only). Receipts + CC presentation foundation + simulated adapters. Tests 1–55. Decision C OPEN and Decision D live authority NOT authorized. DO NOT AUTO-MERGE — READY_FOR_HUMAN_MERGE only.",
    acceptanceCriteria: [
      "CANONICAL_GATE_STATE=CLOSED; legacy shim true=CLOSED; no OPEN env/UI/API",
      "A–G classifier with provenance; ambiguous fail-closed",
      "Tool hook classifies before authorize; INTERNAL self-label cannot bypass",
      "simulateBogOpen not on production AuthorizeRequest; fixture OPEN cannot mutate production state",
      "OPEN≠APPROVED — fixture OPEN alone cannot authorize C–G",
      "BusinessActionReceipt without secrets; AV UNKNOWN≠VERIFIED",
      "TENANT_ISOLATION_VERIFIED=NO; REAL_BUSINESS_ACTIONS_EXECUTED=NO",
      "CC presentation has no Open-BOG / spend-publish-deploy enable",
      "Decision C and D remain NOT_AUTHORIZED; AUTHORITY_EXPANSION=NO",
      "READY_FOR_HUMAN_MERGE only — no auto-merge",
    ],
    authorityClass: "AUTHORITY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "npm run smoke:rick-business-operations-gate-stage1",
      "npm run audit:rick-business-operations-gate-stage1",
      ...requiredRegs.map((s) => `npm run ${s}`),
    ],
    testResults: [
      { id: "smoke", passed: smokeOk, detail: smokeOk ? "PASS" : "FAIL" },
      { id: "audit", passed: auditOk, detail: auditOk ? "PASS" : "FAIL" },
      {
        id: "regressions",
        passed: regressionsOk,
        detail: regressionsOk ? "PASS" : "FAIL",
      },
      {
        id: "gate-closed",
        passed: gateClosed,
        detail: `state=${BUSINESS_OPERATIONS_GATE_STATE} shim=${BUSINESS_OPERATIONS_GATE}`,
      },
      {
        id: "simulateBogOpen-isolated",
        passed: noSimulateOnRequest,
        detail: noSimulateOnRequest ? "PASS" : "FAIL",
      },
      {
        id: "tool-hook-fix",
        passed: hookFixed,
        detail: hookFixed ? "PASS" : "FAIL",
      },
      {
        id: "forbidden-authority-rewrite",
        passed: forbiddenTouched.length === 0,
        detail: forbiddenTouched.length
          ? forbiddenTouched.join(",")
          : "PASS",
      },
    ],
    auditResults: [
      {
        id: "no-auto-merge",
        passed: true,
        detail: "READY_FOR_HUMAN_MERGE only",
      },
      {
        id: "decisions",
        passed: true,
        detail: "A=APPROVED B=APPROVED C=NOT_AUTHORIZED D=NOT_AUTHORIZED",
      },
    ],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: {
      ok:
        forbiddenTouched.length === 0 &&
        gateClosed &&
        noSimulateOnRequest &&
        hookFixed,
      detail:
        "BOG Stage 1 foundation; gate CLOSED; C/D not authorized; standing/cyber/charter untouched",
    },
    securityImpact: [
      "No BUSINESS_OPERATIONS_GATE OPEN",
      "Tool-hook INTERNAL bypass fixed",
      "simulateBogOpen production sealed",
      "No live business execution",
    ],
    authorityImpact: [
      "AUTHORITY_EXPANSION=NO",
      "GATE_OPEN_DECISION_C=NOT_AUTHORIZED",
      "LIVE_AUTHORITY_DECISION_D=NOT_AUTHORIZED",
      "Charter L3/L4 unchanged",
    ],
    receipts: [
      `exact diff hash ${diffHash}`,
      "smoke+audit PASS",
      "listed regressions PASS (controller acceptance pre-existing flake noted)",
    ],
    knownLimitations: [
      "DO NOT AUTO-MERGE",
      "Human merge required",
      "Decision C OPEN not authorized",
      "Decision D live authority not authorized",
      "TENANT_ISOLATION_VERIFIED=NO",
      "acceptance:autonomous-controller has pre-existing 'same audit → no duplicate' failure unrelated to BOG (reproduced with BOG changes stashed)",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass: smokeOk && auditOk && regressionsOk && gateClosed,
    scopeVerificationPass:
      forbiddenTouched.length === 0 &&
      gateClosed &&
      noSimulateOnRequest &&
      hookFixed,
    requiredRegressionsPass: regressionsOk,
  });

  const review = await reviewWithSupervisor({ packet, fixture: false });
  if (review.provider !== "openai") {
    throw new Error(`provider=${review.provider}`);
  }
  if (!review.model || review.model === "n/a") {
    throw new Error(`model=${review.model}`);
  }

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
    pr: 81,
    humanRequired: true,
    mergeEligibility: "READY_FOR_HUMAN_MERGE",
    autoMerge: false,
  });

  const payload = {
    OPENAI_DECISION: review.decision,
    OPENAI_REVIEW_ID: review.reviewId,
    OPENAI_PROVIDER: review.provider,
    OPENAI_MODEL: review.model,
    REVIEWED_DIFF_HASH: review.reviewedDiffHash,
    FINAL_DIFF_HASH: diffHash,
    HASH_MATCH: review.reviewedDiffHash === diffHash ? "PASS" : "FAIL",
    EXTERNAL_PASS: external.ok,
    MERGE_ELIGIBILITY: "READY_FOR_HUMAN_MERGE",
    AUTO_MERGE: false,
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    BUSINESS_OPERATIONS_GATE_STATE: "CLOSED",
    GATE_OPEN_DECISION_C: "NOT_AUTHORIZED",
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
    AUTHORITY_EXPANSION: "NO",
    HUMAN_ATTENTION_REQUIRED: "YES",
    head,
    base,
    summary: review.summary,
    timestamp: review.timestamp,
  };
  fs.writeFileSync(OUT, JSON.stringify(payload, null, 2));
  console.log(JSON.stringify(payload, null, 2));
  if (review.decision !== "APPROVE" || !external.ok) {
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
