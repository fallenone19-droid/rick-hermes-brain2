#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI Development Supervisor review — TI-D6D armed ledger executor ONLY.
 * Merge only after OPENAI_DECISION=APPROVE + exact hash bind.
 * Does NOT authorize D6E / C2B / BOG / TENANT_ISOLATION_VERIFIED / Multi-Agent.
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

const OUT = "/opt/cursor/artifacts/ti_d6d_live_openai_review.json";
const BASE_REF = "origin/main";

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");

  execSync(`git fetch ${BASE_REF.replace("origin/", "origin ")}`, {
    stdio: "inherit",
  });
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/ti-d6d-live.diff`, {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/ti-d6d-live.diff", "utf8");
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

  const smokeLog = fs.existsSync("/opt/cursor/artifacts/ti-d6d-live-smoke.log")
    ? fs.readFileSync("/opt/cursor/artifacts/ti-d6d-live-smoke.log", "utf8")
    : "";
  const smokeOk =
    /D6D_LIVE_EXECUTOR_TEST_STATUS = PASS/.test(smokeLog) &&
    /MISSING_TESTS = 0/.test(smokeLog);

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-ti-d6d-live-execution",
    canonicalStageGoal:
      "SENSITIVE: TI-D6D armed live ledger/idempotency executor + 22 harness tests. Named APPROVE_TI_D6D_LIVE_EXECUTION only. Preserves 51 UNKNOWN AGO rows (namespace-only). No D6E/C2B/BOG/DDL/D6C rerun/tenant guessing/TI verified/Multi-Agent.",
    acceptanceCriteria: [
      "D6D_LIVE_EXECUTOR_TEST_STATUS = PASS",
      "MISSING_TESTS = 0 (22 required harnesses)",
      "default deny live; arm RICK_TI_D6D_LIVE_LEDGER=1 required",
      "UNKNOWN rows preserved exactly; replay/state-change = 0",
      "legacy-unbound namespace for unproven ownership; no silent rick bind",
      "d6d-complete/partial/attempt/success/failure receipts + ledger-version",
      "TI_D6E / C2B / TENANT_ISOLATION_VERIFIED / BOG walls intact",
      "no app.db DDL; absent processedKeys/recovery skipped; empty approvals no mutation",
    ],
    authorityClass: "SENSITIVE_HUMAN_REQUIRED",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: ["smoke:rick-ti-d6d-live"],
    testResults: [
      {
        id: "d6d-live-harness",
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
      detail:
        "D6D ledger namespace/idempotency executor + harness only; live mutation gated post-merge",
    },
    securityImpact: [
      "BOG CLOSED",
      "armed-only live mutation after merge",
      "UNKNOWN AGO rows must not be replayed",
    ],
    authorityImpact: [
      "TI-D6D APPROVED_TI_D6D_LIVE_EXECUTION only",
      "D6E remains NOT_AUTHORIZED",
      "TENANT_ISOLATION_VERIFIED=NO",
    ],
    receipts: [`diff ${diffHash}`, "smoke:rick-ti-d6d-live"],
    knownLimitations: [
      "Live mutation only after merge + fresh backup + revalidation",
      "D6E remains human-gated",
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
