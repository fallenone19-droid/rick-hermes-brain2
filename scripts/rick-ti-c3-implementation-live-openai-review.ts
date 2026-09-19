#!/usr/bin/env npx tsx
/** LIVE OpenAI review — TI-C3 worker/tool tenant authorization enforcement. */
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

const OUT = "/opt/cursor/artifacts/ti_c3_live_openai_review.json";
const BASE_REF = "origin/main";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/ti-c3-impl.diff`, {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/ti-c3-impl.diff", "utf8");
  const diffHash = hashExactDiff(exactDiff);
  const changedFiles = execSync(`git diff --name-only ${BASE_REF}...HEAD`, {
    encoding: "utf8",
  })
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean)
    .sort();
  const head = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
  const base = execSync(`git rev-parse ${BASE_REF}`, {
    encoding: "utf8",
  }).trim();
  const bog =
    BUSINESS_OPERATIONS_GATE === true &&
    BUSINESS_OPERATIONS_GATE_STATE === "CLOSED";

  const smokeLog = read("/opt/cursor/artifacts/ti_c3_smoke.log");
  const c2aLog = read("/opt/cursor/artifacts/ti_c2a_regression_after_c3.log");
  const c2bLog = read("/opt/cursor/artifacts/ti_c2b_regression_after_c3.log");
  const smokeOk =
    /C3_TEST_STATUS = PASS/.test(smokeLog) && /MISSING_TESTS = 0/.test(smokeLog);
  const gapsOk = /HIGH_RISK_GAPS_REMAINING = 0/.test(smokeLog);
  const memOk = /WORKER_MEMORY_TENANT_ISOLATED = YES/.test(smokeLog);
  const delOk = /DELEGATION_CAN_INCREASE_AUTHORITY = NO/.test(smokeLog);
  const c2aOk = /"SMOKE": "PASS"/.test(c2aLog);
  const c2bOk = /C2B_TEST_STATUS = PASS/.test(c2bLog);

  const noC4 = !changedFiles.some((f) =>
    /resource-wrappers|cc-views|credentials|ti-c4|ti-c5|ti-e|ti-f/i.test(f),
  );
  const noD6Ops = !changedFiles.some((f) =>
    /d6[cde]-ops|historical.*rebind|_migration\/d6/i.test(f),
  );

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-ti-c3-implementation",
    canonicalStageGoal:
      "SENSITIVE: TI-C3 worker/tool tenant authorization. Named APPROVE_TI_C3_IMPLEMENTATION. 25 tests PASS; 6 high-risk gaps closed. TENANT AUTH before execute. No C4/C5/E/F. No D6 history rewrite. No BOG open. TENANT_ISOLATION_VERIFIED=NO. No Multi-Agent completion.",
    acceptanceCriteria: [
      "C3_TEST_STATUS = PASS",
      "MISSING_TESTS = 0 (25 required)",
      "HIGH_RISK_GAPS_REMAINING = 0",
      "HIGH_RISK_UNENFORCED_PATHS = 0",
      "TOOL_AUTH_PIPELINE includes TENANT AUTHORIZATION before execute",
      "WORKER_MEMORY_TENANT_ISOLATED = YES",
      "DELEGATION_CAN_INCREASE_AUTHORITY = NO",
      "TENANT_CONTEXT_IS_NOT_AUTHORITY = YES",
      "C2B durable propagation preserved; D6 history untouched",
      "AUTHORITY_EXPANSION = NO; C4 NOT_AUTHORIZED",
      "exact hash bind after freeze",
    ],
    authorityClass: "SENSITIVE_HUMAN_REQUIRED",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "smoke:rick-tenant-isolation-enforcement-c3",
      "smoke:rick-tenant-isolation-enforcement-c2a",
      "smoke:rick-tenant-isolation-enforcement-c2b",
    ],
    testResults: [
      {
        id: "c3-harness",
        passed: smokeOk && gapsOk && memOk && delOk,
        detail:
          smokeOk && gapsOk && memOk && delOk
            ? "PASS MISSING=0 GAPS=0 MEM=YES DEL=NO"
            : "FAIL",
      },
      { id: "c2a-regression", passed: c2aOk, detail: c2aOk ? "PASS" : "FAIL" },
      { id: "c2b-regression", passed: c2bOk, detail: c2bOk ? "PASS" : "FAIL" },
      { id: "bog", passed: bog, detail: bog ? "CLOSED" : "OPEN" },
      { id: "no-c4", passed: noC4, detail: noC4 ? "PASS" : "FAIL" },
      { id: "d6-untouched", passed: noD6Ops, detail: noD6Ops ? "PASS" : "FAIL" },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: {
      ok: true,
      detail:
        "C3 worker-authz module + tool/worker/NS/memory/spawn wires + 25 tests; no C4 wrappers; no D6 rewrite",
    },
    securityImpact: [
      "BOG CLOSED",
      "tenant authorization fail-closed on worker/tool paths",
      "worker memory tenant-partitioned; cross-tenant recall denied",
      "historical D6C/D6D/D6E immutable under C3",
    ],
    authorityImpact: [
      "TI-C3 APPROVED_TI_C3_IMPLEMENTATION only",
      "TI_C4_STATUS = NOT_AUTHORIZED",
      "TENANT_ISOLATION_VERIFIED=NO",
      "STAGE_605 remains PARKED_HUMAN after PASS",
      "C2B durablePropagationAuthorizesC3 remains false (letter separately APPROVES C3)",
    ],
    receipts: [
      `diff ${diffHash}`,
      "smoke:rick-tenant-isolation-enforcement-c3",
      "smoke:rick-tenant-isolation-enforcement-c2a",
      "smoke:rick-tenant-isolation-enforcement-c2b",
    ],
    knownLimitations: [
      "Does not implement C4 resource-access wrappers",
      "Does not open BOG or set TENANT_ISOLATION_VERIFIED=YES",
      "Execution runner cwd (P05) remains gated upstream via tools/workers",
      "Compat SO surfaces without sealed context use explicit LEGACY_UNBOUND",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass:
      bog && smokeOk && gapsOk && memOk && delOk && c2aOk && c2bOk && noC4 && noD6Ops,
    scopeVerificationPass: true,
    requiredRegressionsPass: c2aOk && c2bOk && smokeOk,
  });

  const review = await reviewWithSupervisor({ packet, fixture: false });
  const external = evaluateExternalPass({
    packet,
    review,
    currentDiffHash: diffHash,
  });
  await saveSupervisorReviewRecord(review.reviewId, {
    packetMeta: {
      stageId: packet.stageId,
      diffHash: packet.diffHash,
      changedFiles,
      authorityClass: "SENSITIVE_HUMAN_REQUIRED",
    },
    review,
    humanRequired: true,
    mergeEligibility: "HUMAN",
    autoMerge: false,
  });
  const out = {
    OPENAI_DECISION: review.decision,
    OPENAI_REVIEW_ID: review.reviewId,
    REVIEWED_DIFF_HASH: review.reviewedDiffHash,
    FINAL_DIFF_HASH: diffHash,
    CURRENT_PR_DIFF_HASH: diffHash,
    HASH_MATCH: review.reviewedDiffHash === diffHash ? "PASS" : "FAIL",
    EXTERNAL_PASS: external.ok,
    HEAD: head,
    BASE: base,
    BOG_CLOSED: bog,
    C3_SMOKE: smokeOk,
    C2A_REGRESSION: c2aOk,
    C2B_REGRESSION: c2bOk,
    HIGH_RISK_GAPS_REMAINING: gapsOk ? 0 : "UNKNOWN",
    MISSING_TESTS: smokeOk ? 0 : "UNKNOWN",
    summary: review.summary,
  };
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + "\n");
  console.log(JSON.stringify(out, null, 2));
  if (review.decision !== "APPROVE" || review.reviewedDiffHash !== diffHash) {
    process.exit(2);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
