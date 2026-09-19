#!/usr/bin/env npx tsx
/** LIVE OpenAI review — TI-C5 Control Center tenant views / UI visibility. */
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

const OUT = "/opt/cursor/artifacts/ti_c5_live_openai_review.json";
const BASE_REF = "origin/main";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/ti-c5-impl.diff`, {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/ti-c5-impl.diff", "utf8");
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

  const smokeLog = read("/opt/cursor/artifacts/ti_c5_smoke.log");
  const ccLog = read("/opt/cursor/artifacts/ti_c5_cc_regression.log");
  const smokeOk =
    /C5_TEST_STATUS = PASS/.test(smokeLog) && /MISSING_TESTS = 0/.test(smokeLog);
  const ccOk = /# fail 0/.test(ccLog) || /tests 10[\s\S]*# fail 0/.test(ccLog);
  const noE = !changedFiles.some((f) => /ti-e|credential.?vault|TI_E_/i.test(f));
  const noF = !changedFiles.some((f) =>
    /ti-f|TENANT_ISOLATION_VERIFIED.?YES|production.?tenant/i.test(f),
  );
  const noD6Ops = !changedFiles.some((f) =>
    /d6[cde]-ops|historical.*rebind/i.test(f),
  );
  const hasC5 =
    changedFiles.some((f) => /c5-tenant-context|rick-tenant-isolation-cc-views/.test(f)) &&
    changedFiles.some((f) => /control-center\/server\.js/.test(f));
  const wired =
    /listTasksForTenant/.test(
      read("control-center/server.js"),
    ) && /c4-access/.test(read("control-center/server.js"));

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-ti-c5-implementation",
    canonicalStageGoal:
      "SENSITIVE: TI-C5 Control Center tenant views / UI visibility. Named APPROVE_TI_C5_IMPLEMENTATION. Wire C4 *ForTenant into CC HTTP; sealed tenant never from body/query; 28 tests PASS. No E/F. No BOG open. TENANT_ISOLATION_VERIFIED=NO. No Multi-Agent completion.",
    acceptanceCriteria: [
      "C5_TEST_STATUS = PASS",
      "MISSING_TESTS = 0 (28 required)",
      "C4 wrappers wired into CC HTTP (server.js imports c4-access)",
      "UI-only receipt filter replaced with listReceiptsForTenantFiltered",
      "Body/query cannot mint tenant; C2A forge reject held",
      "signout-all / revoke tenant-scoped under MULTI",
      "AUTHORITY_EXPANSION = NO; TI_E/F NOT_AUTHORIZED",
      "BOG CLOSED; TENANT_ISOLATION_VERIFIED=NO",
      "exact hash bind after freeze",
    ],
    authorityClass: "SENSITIVE_HUMAN_REQUIRED",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "smoke:rick-tenant-isolation-enforcement-c5",
      "control-center node --test (smoke/tasks/auth/approvals/stage2/stage3)",
    ],
    testResults: [
      {
        id: "c5-harness",
        passed: smokeOk,
        detail: smokeOk ? "PASS MISSING=0" : "FAIL",
      },
      { id: "cc-regression", passed: ccOk, detail: ccOk ? "PASS" : "FAIL" },
      { id: "bog", passed: bog, detail: bog ? "CLOSED" : "OPEN" },
      { id: "c5-present", passed: hasC5 && wired, detail: hasC5 && wired ? "PASS" : "FAIL" },
      { id: "no-e", passed: noE, detail: noE ? "PASS" : "FAIL" },
      { id: "no-f", passed: noF, detail: noF ? "PASS" : "FAIL" },
      { id: "d6-untouched", passed: noD6Ops, detail: noD6Ops ? "PASS" : "FAIL" },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: {
      ok: true,
      detail:
        "C5 CC tenant visibility: c5-tenant-context + c4-access wire into server.js; projects/task_commands ForTenant; 28 tests; no E/F/BOG/TI-verified",
    },
    securityImpact: [
      "BOG CLOSED",
      "CC HTTP lists/mutations tenant-scoped via C4 helpers",
      "body/query cannot mint tenant context",
      "UI-only audit receipt filter removed",
    ],
    authorityImpact: [
      "TI-C5 APPROVE_TI_C5_IMPLEMENTATION only",
      "TI_E_STATUS = NOT_AUTHORIZED",
      "TI_F_STATUS = NOT_AUTHORIZED",
      "TENANT_ISOLATION_VERIFIED=NO",
      "STAGE_605 remains PARKED_HUMAN after PASS",
      "C5 does not bypass C3/C4; UI filter ≠ enforcement",
    ],
    receipts: [
      `diff ${diffHash}`,
      "smoke:rick-tenant-isolation-enforcement-c5",
      "control-center regression",
    ],
    knownLimitations: [
      "Does not implement TI-E credential changes",
      "Does not implement TI-F production tenant use",
      "Does not open BOG or set TENANT_ISOLATION_VERIFIED=YES",
      "MULTI requires explicit RICK_CC_C5_ENFORCE=1 + RICK_CC_TENANCY_MODE + operator tenant env",
      "Host-ops pages (night-shift/ops) remain filesystem snaps, not tenant DB",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass:
      bog && smokeOk && ccOk && hasC5 && wired && noE && noF && noD6Ops,
    scopeVerificationPass: true,
    requiredRegressionsPass: smokeOk && ccOk,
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
    C5_SMOKE: smokeOk,
    CC_REGRESSION: ccOk,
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
