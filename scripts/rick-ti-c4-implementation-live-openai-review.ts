#!/usr/bin/env npx tsx
/** LIVE OpenAI review — TI-C4 tenant-aware resource access wrappers. */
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

const OUT = "/opt/cursor/artifacts/ti_c4_live_openai_review.json";
const BASE_REF = "origin/main";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/ti-c4-impl.diff`, {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/ti-c4-impl.diff", "utf8");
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

  const smokeLog = read("/opt/cursor/artifacts/ti_c4_smoke.log");
  const c2aLog = read("/opt/cursor/artifacts/ti_c2a_regression_after_c4.log");
  const c2bLog = read("/opt/cursor/artifacts/ti_c2b_regression_after_c4.log");
  const c3Log = read("/opt/cursor/artifacts/ti_c3_regression_after_c4.log");
  const smokeOk =
    /C4_TEST_STATUS = PASS/.test(smokeLog) && /MISSING_TESTS = 0/.test(smokeLog);
  const gapsOk = /HIGH_RISK_GAPS_REMAINING = 0/.test(smokeLog);
  const unwrapOk = /HIGH_RISK_UNWRAPPED_PATHS = 0/.test(smokeLog);
  const bypassOk = /UNJUSTIFIED_BYPASSES = 0/.test(smokeLog);
  const hermesOk =
    /HERMES_READ_ISOLATION = YES/.test(smokeLog) &&
    /HERMES_WRITE_ISOLATION = YES/.test(smokeLog) &&
    /HERMES_LIST_ISOLATION = YES/.test(smokeLog);
  const getDbOk = /RAW_GETDB_TENANT_BYPASS = CLOSED/.test(smokeLog);
  const memOk = /PROMPT_CROSS_TENANT_MEMORY_LEAKAGE = 0/.test(smokeLog);
  const c3Preserved =
    /C3_AUTH_PRESERVED = YES/.test(smokeLog) &&
    /C4_CAN_BYPASS_C3 = NO/.test(smokeLog);
  const c2aOk = /"SMOKE": "PASS"/.test(c2aLog);
  const c2bOk = /C2B_TEST_STATUS = PASS/.test(c2bLog);
  const c3Ok = /C3_TEST_STATUS = PASS/.test(c3Log);

  const noC5 = !changedFiles.some((f) =>
    /rick-tenant-isolation-cc-views|ti-c5|ti-e|ti-f/i.test(f),
  );
  const noD6Ops = !changedFiles.some((f) =>
    /d6[cde]-ops|historical.*rebind|_migration\/d6/i.test(f),
  );
  const hasWrappers = changedFiles.some((f) =>
    /rick-tenant-isolation-resource-wrappers/.test(f),
  );

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-ti-c4-implementation",
    canonicalStageGoal:
      "SENSITIVE: TI-C4 tenant-aware resource access wrappers. Named APPROVE_TI_C4_IMPLEMENTATION. 30 tests PASS; 10 high-risk gaps closed; getDb + loadCoreMemory sealed; Hermes R/W/L isolation; C3 required before C4. No C5/E/F. No D6 history rewrite. No BOG open. TENANT_ISOLATION_VERIFIED=NO. No Multi-Agent completion.",
    acceptanceCriteria: [
      "C4_TEST_STATUS = PASS",
      "MISSING_TESTS = 0 (30 required)",
      "HIGH_RISK_GAPS_REMAINING = 0",
      "HIGH_RISK_UNWRAPPED_PATHS = 0",
      "UNJUSTIFIED_BYPASSES = 0",
      "HERMES_READ/WRITE/LIST_ISOLATION = YES",
      "RAW_GETDB_TENANT_BYPASS = CLOSED",
      "PROMPT_CROSS_TENANT_MEMORY_LEAKAGE = 0",
      "C3_AUTH_PRESERVED = YES; C4_CAN_BYPASS_C3 = NO",
      "D6_HISTORY_UNTOUCHED = YES",
      "AUTHORITY_EXPANSION = NO; C5 NOT_AUTHORIZED",
      "exact hash bind after freeze",
    ],
    authorityClass: "SENSITIVE_HUMAN_REQUIRED",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "smoke:rick-tenant-isolation-enforcement-c4",
      "smoke:rick-tenant-isolation-enforcement-c2a",
      "smoke:rick-tenant-isolation-enforcement-c2b",
      "smoke:rick-tenant-isolation-enforcement-c3",
    ],
    testResults: [
      {
        id: "c4-harness",
        passed:
          smokeOk &&
          gapsOk &&
          unwrapOk &&
          bypassOk &&
          hermesOk &&
          getDbOk &&
          memOk &&
          c3Preserved,
        detail:
          smokeOk && gapsOk && unwrapOk && bypassOk && hermesOk && getDbOk && memOk && c3Preserved
            ? "PASS MISSING=0 GAPS=0 UNWRAP=0 BYPASS=0 HERMES=YES GETDB=CLOSED MEM=0 C3=YES"
            : "FAIL",
      },
      { id: "c2a-regression", passed: c2aOk, detail: c2aOk ? "PASS" : "FAIL" },
      { id: "c2b-regression", passed: c2bOk, detail: c2bOk ? "PASS" : "FAIL" },
      { id: "c3-regression", passed: c3Ok, detail: c3Ok ? "PASS" : "FAIL" },
      { id: "bog", passed: bog, detail: bog ? "CLOSED" : "OPEN" },
      { id: "wrappers-present", passed: hasWrappers, detail: hasWrappers ? "PASS" : "FAIL" },
      { id: "no-c5", passed: noC5, detail: noC5 ? "PASS" : "FAIL" },
      { id: "d6-untouched", passed: noD6Ops, detail: noD6Ops ? "PASS" : "FAIL" },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: {
      ok: true,
      detail:
        "C4 resource-wrappers + CC c4-access + getDb/loadCoreMemory seals + hermes ACL + 30 tests; no C5 UI; no D6 rewrite",
    },
    securityImpact: [
      "BOG CLOSED",
      "tenant resource access fail-closed after C3",
      "raw getDb sealed; core memory filtered; Hermes tenant roots only",
      "historical D6C/D6D/D6E immutable under C4",
    ],
    authorityImpact: [
      "TI-C4 APPROVED_TI_C4_IMPLEMENTATION only",
      "TI_C5_STATUS = NOT_AUTHORIZED",
      "TENANT_ISOLATION_VERIFIED=NO",
      "STAGE_605 remains PARKED_HUMAN after PASS",
      "C4 does not bypass C3; authorization ≠ resource access",
    ],
    receipts: [
      `diff ${diffHash}`,
      "smoke:rick-tenant-isolation-enforcement-c4",
      "smoke:rick-tenant-isolation-enforcement-c2a",
      "smoke:rick-tenant-isolation-enforcement-c2b",
      "smoke:rick-tenant-isolation-enforcement-c3",
    ],
    knownLimitations: [
      "Does not implement C5 Control Center tenant views/UI",
      "Does not open BOG or set TENANT_ISOLATION_VERIFIED=YES",
      "Some medium surfaces remain UPSTREAM_C4_GATED pending caller migration",
      "Compat SO surfaces without sealed context use explicit LEGACY_UNBOUND special access",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass:
      bog &&
      smokeOk &&
      gapsOk &&
      unwrapOk &&
      bypassOk &&
      hermesOk &&
      getDbOk &&
      memOk &&
      c3Preserved &&
      c2aOk &&
      c2bOk &&
      c3Ok &&
      hasWrappers &&
      noC5 &&
      noD6Ops,
    scopeVerificationPass: true,
    requiredRegressionsPass: c2aOk && c2bOk && c3Ok && smokeOk,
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
    C4_SMOKE: smokeOk,
    C2A_REGRESSION: c2aOk,
    C2B_REGRESSION: c2bOk,
    C3_REGRESSION: c3Ok,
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
