#!/usr/bin/env npx tsx
/** LIVE OpenAI review — TI-C2B durable tenant-context propagation implementation. */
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

const OUT = "/opt/cursor/artifacts/ti_c2b_live_openai_review.json";
const BASE_REF = "origin/main";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/ti-c2b-impl.diff`, {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/ti-c2b-impl.diff", "utf8");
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

  const smokeLog = read("/opt/cursor/artifacts/ti_c2b_smoke.log");
  const auditLog = read("/opt/cursor/artifacts/ti_c2b_audit.log");
  const c2aLog = read("/opt/cursor/artifacts/ti_c2a_regression_after_c2b.log");
  const smokeOk =
    /C2B_TEST_STATUS = PASS/.test(smokeLog) && /MISSING_TESTS = 0/.test(smokeLog);
  const gapsOk = /HIGH_RISK_GAPS_REMAINING = 0/.test(smokeLog);
  const auditOk = /rick-tenant-isolation-enforcement-c2b audit PASS/.test(auditLog);
  const c2aOk = /"SMOKE": "PASS"/.test(c2aLog);

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-ti-c2b-implementation",
    canonicalStageGoal:
      "SENSITIVE: TI-C2B durable tenant-context propagation for NEW writes only. Named APPROVE_TI_C2B_IMPLEMENTATION. 23 tests PASS; 10 high-risk gaps dispositioned. No C3/C4/C5/E/F. No historical D6 rebind. No BOG open. TENANT_ISOLATION_VERIFIED=NO. No Multi-Agent completion.",
    acceptanceCriteria: [
      "C2B_TEST_STATUS = PASS",
      "MISSING_TESTS = 0 (23 required)",
      "HIGH_RISK_GAPS_REMAINING = 0",
      "NEW writes TENANT_BOUND (sealed) OR EXPLICIT_LEGACY_UNBOUND",
      "no default-to-rick; no flat Hermes NEW writes",
      "AGO keys tenant/{id}:: or legacy-unbound::",
      "D6C/D6D/D6E history untouched; UNKNOWN AGO untouched",
      "AUTHORITY_EXPANSION = NO; C3 NOT_AUTHORIZED",
      "exact hash bind after freeze",
    ],
    authorityClass: "SENSITIVE_HUMAN_REQUIRED",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "smoke:rick-tenant-isolation-enforcement-c2b",
      "audit:rick-tenant-isolation-enforcement-c2b",
      "smoke:rick-tenant-isolation-enforcement-c2a",
    ],
    testResults: [
      {
        id: "c2b-harness",
        passed: smokeOk && gapsOk,
        detail: smokeOk && gapsOk ? "PASS MISSING=0 GAPS=0" : "FAIL",
      },
      { id: "c2b-audit", passed: auditOk, detail: auditOk ? "PASS" : "FAIL" },
      { id: "c2a-regression", passed: c2aOk, detail: c2aOk ? "PASS" : "FAIL" },
      { id: "bog", passed: bog, detail: bog ? "CLOSED" : "OPEN" },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: {
      ok: true,
      detail:
        "C2B durable adapters + CC/Hermes/AGO NEW-write wiring + 23 tests; no C3 authz; no D6 replay",
    },
    securityImpact: [
      "BOG CLOSED",
      "tenant-aware NEW durable writes fail closed or explicit legacy-unbound",
      "historical D6C/D6D/D6E immutable under C2B",
    ],
    authorityImpact: [
      "TI-C2B APPROVED_TI_C2B_IMPLEMENTATION only",
      "TI_C3_STATUS = NOT_AUTHORIZED",
      "TENANT_ISOLATION_VERIFIED=NO",
      "STAGE_605 remains PARKED_HUMAN after PASS",
    ],
    receipts: [
      `diff ${diffHash}`,
      "smoke:rick-tenant-isolation-enforcement-c2b",
      "audit:rick-tenant-isolation-enforcement-c2b",
    ],
    knownLimitations: [
      "Does not implement C3 worker/tool authorization",
      "Does not rebind historical legacy-unbound / UNKNOWN AGO",
      "Compat call sites without sealed context still write LEGACY_UNBOUND (explicit)",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass: bog && smokeOk && gapsOk && auditOk && c2aOk,
    scopeVerificationPass: true,
    requiredRegressionsPass: c2aOk && smokeOk,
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
    C2B_SMOKE: smokeOk,
    C2B_AUDIT: auditOk,
    C2A_REGRESSION: c2aOk,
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
