#!/usr/bin/env npx tsx
/** LIVE OpenAI review — TI-D6E armed historical reconcile executor (0 binds expected). */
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

const OUT = "/opt/cursor/artifacts/ti_d6e_live_openai_review.json";
const BASE_REF = "origin/main";

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/ti-d6e-live.diff`, {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/ti-d6e-live.diff", "utf8");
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
  const smokeLog = fs.existsSync("/opt/cursor/artifacts/ti-d6e-live-smoke.log")
    ? fs.readFileSync("/opt/cursor/artifacts/ti-d6e-live-smoke.log", "utf8")
    : "";
  const smokeOk =
    /D6E_LIVE_EXECUTOR_TEST_STATUS = PASS/.test(smokeLog) &&
    /MISSING_TESTS = 0/.test(smokeLog);

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-ti-d6e-live-execution",
    canonicalStageGoal:
      "SENSITIVE: TI-D6E armed historical reconciliation executor + 20 harness tests. Named APPROVE_TI_D6E_LIVE_EXECUTION. Current evidence ⇒ TENANT_BIND_MUTATIONS=0. Preserve 51 UNKNOWN AGO. No C2B/BOG/TI verified/guessing/Multi-Agent.",
    acceptanceCriteria: [
      "D6E_LIVE_EXECUTOR_TEST_STATUS = PASS",
      "MISSING_TESTS = 0 (20 required)",
      "CURRENT_PROVEN_TENANT = 0; CURRENT_AUTO_BINDABLE = 0",
      "default deny; arm RICK_TI_D6E_LIVE_RECONCILE=1",
      "new proven evidence → REVALIDATION_REQUIRED (no bind under this auth)",
      "UNKNOWN rows preserved; replay/state-change/tenant-bound = 0",
      "C2B / BOG / TENANT_ISOLATION_VERIFIED walls intact",
    ],
    authorityClass: "SENSITIVE_HUMAN_REQUIRED",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: ["smoke:rick-ti-d6e-live"],
    testResults: [
      {
        id: "d6e-live-harness",
        passed: smokeOk,
        detail: smokeOk ? "PASS MISSING_TESTS=0" : "FAIL or missing log",
      },
      { id: "bog", passed: bog, detail: bog ? "CLOSED" : "OPEN" },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: {
      ok: true,
      detail: "D6E reconcile executor + harness; live gated post-merge; 0 binds expected",
    },
    securityImpact: [
      "BOG CLOSED",
      "armed-only; 0 tenant binds under current evidence",
      "UNKNOWN AGO must not be replayed",
    ],
    authorityImpact: [
      "TI-D6E APPROVED_TI_D6E_LIVE_EXECUTION only",
      "C2B remains DEFERRED_BLOCKED_BY_TI_D",
      "TENANT_ISOLATION_VERIFIED=NO",
    ],
    receipts: [`diff ${diffHash}`, "smoke:rick-ti-d6e-live"],
    knownLimitations: [
      "Live mutation only after merge + fresh backup + revalidation",
      "C2B still requires separate human decision",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass: bog && smokeOk,
    scopeVerificationPass: true,
    requiredRegressionsPass: smokeOk,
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
    summary: review.summary,
  };
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
  if (review.decision !== "APPROVE" || review.reviewedDiffHash !== diffHash) {
    process.exit(2);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
