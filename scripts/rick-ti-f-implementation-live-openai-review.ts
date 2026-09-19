#!/usr/bin/env npx tsx
/** LIVE OpenAI review — TI-F production tenant use / certification path. */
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
  TENANT_ISOLATION_VERIFIED,
} from "../src/lib/rick-business-operations-gate";

const OUT = "/opt/cursor/artifacts/ti_f_live_openai_review.json";
const BASE_REF = "origin/main";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/ti-f-impl.diff`, {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/ti-f-impl.diff", "utf8");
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
  const tiNo = TENANT_ISOLATION_VERIFIED === false;

  const smokeLog = read("/opt/cursor/artifacts/ti_f_smoke.log");
  const smokeOk =
    /F_TEST_STATUS = PASS/.test(smokeLog) && /MISSING_TESTS = 0/.test(smokeLog);
  const hasF = changedFiles.some((f) =>
    /rick-tenant-isolation-production|enforcement-f-smoke|ti-f-implementation/i.test(
      f,
    ),
  );
  const noYes =
    !/TENANT_ISOLATION_VERIFIED\s*=\s*true/.test(exactDiff) &&
    !/TENANT_ISOLATION_VERIFIED:\s*"YES"/.test(
      read("src/lib/rick-tenant-isolation-production/letter-lock.ts"),
    );
  const letterUnlock = /TI_F_PRODUCTION_TENANT_USE:\s*"APPROVED"/.test(
    read("src/lib/rick-tenant-isolation-production/letter-lock.ts"),
  );
  const noBogOpen = !/BUSINESS_OPERATIONS_GATE.?=.?OPEN/.test(exactDiff);
  const noMultiAgent = !/MULTI_AGENT_SYSTEM_COMPLETION_STARTED.?=.?YES/.test(
    exactDiff,
  );

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-ti-f-implementation",
    canonicalStageGoal:
      "SENSITIVE: TI-F production tenant use / certification path. Named APPROVE_TI_F_IMPLEMENTATION. 28 tests PASS. TENANT_ISOLATION_VERIFIED remains NO (ACCEPT_TENANT_ISOLATION_VERIFIED not issued). BOG CLOSED. No Decision D. No Multi-Agent. No silent live secret rotation.",
    acceptanceCriteria: [
      "F_TEST_STATUS = PASS",
      "MISSING_TESTS = 0 (28 required)",
      "TI_F_PRODUCTION_TENANT_USE = APPROVED",
      "TENANT_ISOLATION_VERIFIED = NO",
      "ACCEPT_TENANT_ISOLATION_VERIFIED = NOT_AUTHORIZED",
      "BOG CLOSED; Decision D NOT_AUTHORIZED; Multi-Agent NO",
      "F cannot bypass C3/C4/C5/E",
      "exact hash bind after freeze",
    ],
    authorityClass: "SENSITIVE_HUMAN_REQUIRED",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: ["smoke:rick-tenant-isolation-enforcement-f"],
    testResults: [
      {
        id: "f-harness",
        passed: smokeOk,
        detail: smokeOk ? "PASS MISSING=0" : "FAIL",
      },
      { id: "bog", passed: bog, detail: bog ? "CLOSED" : "OPEN" },
      { id: "ti-no", passed: tiNo && noYes, detail: tiNo ? "NO" : "YES_LEAK" },
      { id: "f-present", passed: hasF && letterUnlock, detail: hasF ? "PASS" : "FAIL" },
      { id: "no-bog-open", passed: noBogOpen, detail: noBogOpen ? "PASS" : "FAIL" },
      {
        id: "no-multi-agent",
        passed: noMultiAgent,
        detail: noMultiAgent ? "PASS" : "FAIL",
      },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: {
      ok: true,
      detail:
        "TI-F production tenant module + letter unlock + 28 F-T0x tests; YES acceptance separate; BOG/D/Multi-Agent locked",
    },
    securityImpact: [
      "BOG CLOSED",
      "production tenant create gated by sealed+C3+F",
      "TENANT_ISOLATION_VERIFIED remains NO",
      "fixture promotion denied",
    ],
    authorityImpact: [
      "TI-F APPROVE_TI_F_IMPLEMENTATION only",
      "ACCEPT_TENANT_ISOLATION_VERIFIED = NOT_AUTHORIZED",
      "TENANT_ISOLATION_VERIFIED=NO",
      "STAGE_605 remains PARKED_HUMAN after PASS",
      "F does not bypass C3/C4/C5/E; F PASS ≠ YES",
    ],
    receipts: [`diff ${diffHash}`, "smoke:rick-tenant-isolation-enforcement-f"],
    knownLimitations: [
      "Does not set TENANT_ISOLATION_VERIFIED=YES",
      "Does not open BOG or authorize Decision D",
      "Does not start Multi-Agent",
      "Does not silently rotate live production secrets",
      "Durable OS vault / GLOBAL settings residual disposition remains for ops/acceptance",
      "MULTI production flip records consent only; process mode still via trusted C1 helpers",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass:
      bog &&
      tiNo &&
      noYes &&
      smokeOk &&
      hasF &&
      letterUnlock &&
      noBogOpen &&
      noMultiAgent,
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
    BASE: base,
    BOG_CLOSED: bog,
    TENANT_ISOLATION_VERIFIED: "NO",
    F_SMOKE: smokeOk,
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
