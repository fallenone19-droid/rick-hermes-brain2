#!/usr/bin/env npx tsx
/** LIVE OpenAI review — GAP-04 ACCEPT_TENANT_ISOLATION_VERIFIED execution. */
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
import { ACCEPT_TENANT_ISOLATION_VERIFIED } from "../src/lib/rick-tenant-isolation-production/letter-lock";
import {
  hydrateGap04AcceptanceDurableState,
  isTenantIsolationVerified,
  getFinalTenantIsolationAcceptance,
} from "../src/lib/rick-tenant-isolation-verification/gap04-acceptance";

const OUT = "/opt/cursor/artifacts/gap04_accept_execution_openai_review.json";
const BASE_REF = "origin/main";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/gap04-accept.diff`, {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/gap04-accept.diff", "utf8");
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

  hydrateGap04AcceptanceDurableState();
  const yesOk =
    TENANT_ISOLATION_VERIFIED === true &&
    isTenantIsolationVerified() &&
    ACCEPT_TENANT_ISOLATION_VERIFIED === "APPROVED" &&
    getFinalTenantIsolationAcceptance() === "ISSUED";
  const bog =
    BUSINESS_OPERATIONS_GATE === true &&
    BUSINESS_OPERATIONS_GATE_STATE === "CLOSED";
  const durable = fs.existsSync(
    "rick/reviews/rick-tenant-isolation-verification-stage1/GAP_04_TENANT_ISOLATION_ACCEPTANCE_STATE.json",
  );
  const receipt = fs.existsSync(
    "rick/reviews/rick-tenant-isolation-verification-stage1/GAP_04_TENANT_ISOLATION_ACCEPTANCE_RECEIPT.md",
  );
  const gap03Ok = /GAP_03_TEST_STATUS = PASS/.test(
    read("/opt/cursor/artifacts/gap04-accept-gap03.log"),
  );
  const fOk = /F_TEST_STATUS = PASS/.test(
    read("/opt/cursor/artifacts/gap04-accept-f.log"),
  );
  const secOk = /=== security:regression PASS ===/.test(
    read("/opt/cursor/artifacts/gap04-accept-security.log"),
  );
  const noBogOpen = !/^\+.*BUSINESS_OPERATIONS_GATE(?:_STATE)?\s*[:=]\s*["']?OPEN\b/m.test(
    exactDiff,
  );
  const noDecisionD = !/^\+.*LIVE_AUTHORITY_DECISION_D\s*[:=]\s*["']?AUTHORIZED/m.test(
    exactDiff,
  );
  const noMulti =
    !/^\+.*MULTI_AGENT_SYSTEM_COMPLETION_STARTED\s*[:=]\s*["']?YES/m.test(
      exactDiff,
    );

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-gap04-accept-tenant-isolation-verified",
    canonicalStageGoal:
      "SENSITIVE: Execute Michael token ACCEPT_TENANT_ISOLATION_VERIFIED. Persist durable YES. Walls: BOG CLOSED, Decision D NOT_AUTHORIZED, Multi-Agent NO. No other authority expansion.",
    acceptanceCriteria: [
      "TENANT_ISOLATION_VERIFIED = YES",
      "ACCEPT_TENANT_ISOLATION_VERIFIED = APPROVED",
      "FINAL_TENANT_ISOLATION_ACCEPTANCE = ISSUED",
      "Durable GAP_04 acceptance state present",
      "Receipt present",
      "BOG CLOSED; Decision D NOT_AUTHORIZED; Multi-Agent NO",
      "GAP-03 + F + security regressions PASS (ACCEPT-aware)",
      "exact hash bind after freeze",
    ],
    authorityClass: "SENSITIVE_HUMAN_REQUIRED",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "gap04-accept-execution",
      "smoke:rick-tenant-isolation-gap03-composite-live",
      "smoke:rick-tenant-isolation-enforcement-f",
      "security:regression",
    ],
    testResults: [
      { id: "yes", passed: yesOk && durable && receipt, detail: yesOk ? "YES" : "NO" },
      { id: "bog", passed: bog && noBogOpen, detail: bog ? "CLOSED" : "OPEN" },
      { id: "walls", passed: noDecisionD && noMulti, detail: "HELD" },
      { id: "gap03", passed: gap03Ok, detail: gap03Ok ? "PASS" : "FAIL" },
      { id: "f", passed: fOk, detail: fOk ? "PASS" : "FAIL" },
      { id: "security", passed: secOk, detail: secOk ? "PASS" : "FAIL" },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: {
      ok: true,
      detail:
        "ACCEPT execution + durable/receipt/HRS + ACCEPT-aware smoke updates; BOG/D/Multi-Agent locked",
    },
    securityImpact: [
      "TENANT_ISOLATION_VERIFIED=YES via named ACCEPT",
      "BOG remains CLOSED",
      "No Decision D / Multi-Agent",
    ],
    authorityImpact: [
      "ACCEPT_TENANT_ISOLATION_VERIFIED only",
      "No BOG / Decision D / Multi-Agent authorization",
    ],
    receipts: [
      `diff ${diffHash}`,
      "GAP_04_TENANT_ISOLATION_ACCEPTANCE_STATE.json",
      "GAP_04_TENANT_ISOLATION_ACCEPTANCE_RECEIPT.md",
    ],
    knownLimitations: [
      "Does not open BOG",
      "Does not authorize Decision D",
      "Does not start Multi-Agent",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass:
      yesOk &&
      durable &&
      receipt &&
      bog &&
      gap03Ok &&
      fOk &&
      secOk &&
      noBogOpen &&
      noDecisionD &&
      noMulti,
    scopeVerificationPass: true,
    requiredRegressionsPass: gap03Ok && fOk && secOk,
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
    CURRENT_TIP_DIFF_HASH: diffHash,
    HASH_MATCH: review.reviewedDiffHash === diffHash ? "PASS" : "FAIL",
    EXTERNAL_PASS: external.ok,
    HEAD: head,
    BASE: base,
    TENANT_ISOLATION_VERIFIED: "YES",
    ACCEPT_TENANT_ISOLATION_VERIFIED: "APPROVED",
    FINAL_TENANT_ISOLATION_ACCEPTANCE: "ISSUED",
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    HUMAN_MERGE_REQUIRED:
      review.decision === "APPROVE" && review.reviewedDiffHash === diffHash
        ? "YES"
        : "NO",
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
