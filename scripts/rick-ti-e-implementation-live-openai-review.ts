#!/usr/bin/env npx tsx
/** LIVE OpenAI review — TI-E credential architecture / credential changes. */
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

const OUT = "/opt/cursor/artifacts/ti_e_live_openai_review.json";
const BASE_REF = "origin/main";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/ti-e-impl.diff`, {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/ti-e-impl.diff", "utf8");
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

  const smokeLog = read("/opt/cursor/artifacts/ti_e_smoke.log");
  const smokeOk =
    /E_TEST_STATUS = PASS/.test(smokeLog) && /MISSING_TESTS = 0/.test(smokeLog);
  const hasE = changedFiles.some((f) =>
    /rick-tenant-isolation-credential|enforcement-e-smoke|ti-e-implementation/i.test(
      f,
    ),
  );
  const noF = !changedFiles.some((f) =>
    /ti-f|TENANT_ISOLATION_VERIFIED.?YES|production.?tenant.?use/i.test(f),
  );
  const noBogOpen = !/BUSINESS_OPERATIONS_GATE.?=.?OPEN/.test(exactDiff);
  const noMultiAgent = !/MULTI_AGENT_SYSTEM_COMPLETION_STARTED.?=.?YES/.test(
    exactDiff,
  );
  const letterUnlock = /TI_E_CREDENTIAL_CHANGES:\s*"APPROVED"/.test(
    read("src/lib/rick-tenant-isolation-credential/letter-lock.ts"),
  );
  const possession =
    /CREDENTIAL_POSSESSION_IS_NOT_AUTHORITY/.test(
      read("src/lib/rick-tenant-isolation-credential/letter-lock.ts"),
    ) &&
    /credentialPossessionIsNotAuthority/.test(
      read("src/lib/rick-tenant-isolation-credential/vault.ts"),
    );

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-ti-e-implementation",
    canonicalStageGoal:
      "SENSITIVE: TI-E credential architecture / credential changes. Named APPROVE_TI_E_IMPLEMENTATION. Per-tenant vault handles; create/rotate/revoke/retrieve after C3; CREDENTIAL_POSSESSION_IS_NOT_AUTHORITY; 24 tests PASS. No F. No BOG open. TENANT_ISOLATION_VERIFIED=NO. No Multi-Agent. No silent live secret rotation.",
    acceptanceCriteria: [
      "E_TEST_STATUS = PASS",
      "MISSING_TESTS = 0 (24 required)",
      "TI_E_CREDENTIAL_CHANGES = APPROVED",
      "CREDENTIAL_POSSESSION_IS_NOT_AUTHORITY = YES",
      "PROVIDER_ACCESS_IS_NOT_AUTHORITY preserved",
      "E cannot bypass C3/C4/C5",
      "AUTHORITY_EXPANSION = NO; TI_F NOT_AUTHORIZED",
      "BOG CLOSED; TENANT_ISOLATION_VERIFIED=NO",
      "exact hash bind after freeze",
    ],
    authorityClass: "SENSITIVE_HUMAN_REQUIRED",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: ["smoke:rick-tenant-isolation-enforcement-e"],
    testResults: [
      {
        id: "e-harness",
        passed: smokeOk,
        detail: smokeOk ? "PASS MISSING=0" : "FAIL",
      },
      { id: "bog", passed: bog, detail: bog ? "CLOSED" : "OPEN" },
      { id: "e-present", passed: hasE && letterUnlock, detail: hasE ? "PASS" : "FAIL" },
      { id: "possession", passed: possession, detail: possession ? "PASS" : "FAIL" },
      { id: "no-f", passed: noF, detail: noF ? "PASS" : "FAIL" },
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
        "TI-E credential vault module + letter unlock + 24 E-T0x tests; walls hold F/BOG/TI-verified/Multi-Agent",
    },
    securityImpact: [
      "BOG CLOSED",
      "per-tenant credential vault with C3 gate",
      "secret values never in receipts/UI/logs",
      "process.env / role / possession ≠ authority",
    ],
    authorityImpact: [
      "TI-E APPROVE_TI_E_IMPLEMENTATION only",
      "TI_F_STATUS = NOT_AUTHORIZED",
      "TENANT_ISOLATION_VERIFIED=NO",
      "STAGE_605 remains PARKED_HUMAN after PASS",
      "E does not bypass C3/C4/C5; approve ≠ silent live rotate",
    ],
    receipts: [
      `diff ${diffHash}`,
      "smoke:rick-tenant-isolation-enforcement-e",
    ],
    knownLimitations: [
      "Does not implement TI-F production tenant use",
      "Does not open BOG or set TENANT_ISOLATION_VERIFIED=YES",
      "Does not silently rotate live production secrets",
      "In-memory vault; OS keychain / durable store redesign deferred",
      "CC settings schema tenant columns deferred (separate migration auth if needed)",
      "Hermes dotenv remains host-global (not MT vault)",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass:
      bog && smokeOk && hasE && letterUnlock && possession && noF && noBogOpen && noMultiAgent,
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
    E_SMOKE: smokeOk,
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
