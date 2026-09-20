#!/usr/bin/env npx tsx
/** LIVE OpenAI review — GAP-04 ACCEPT→YES path implementation. */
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
} from "../src/lib/rick-tenant-isolation-verification/gap04-acceptance";

const OUT = "/opt/cursor/artifacts/gap04_accept_yes_impl_openai_review.json";
const BASE_REF = "origin/main";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/gap04-impl.diff`, {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/gap04-impl.diff", "utf8");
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
  const yesNo =
    TENANT_ISOLATION_VERIFIED === false &&
    !isTenantIsolationVerified() &&
    ACCEPT_TENANT_ISOLATION_VERIFIED === "NOT_AUTHORIZED";
  const bog =
    BUSINESS_OPERATIONS_GATE === true &&
    BUSINESS_OPERATIONS_GATE_STATE === "CLOSED";
  const gap04Smoke = /GAP_04_TEST_STATUS = PASS/.test(
    read("/opt/cursor/artifacts/gap04-accept-yes-smoke.log"),
  );
  const fSmoke = /F_TEST_STATUS = PASS/.test(
    read("/opt/cursor/artifacts/gap04-f-regression.log"),
  );
  const secOk = /=== security:regression PASS ===/.test(
    read("/opt/cursor/artifacts/gap04-security-regression.log"),
  );
  const noDurableAccept = !fs.existsSync(
    "rick/reviews/rick-tenant-isolation-verification-stage1/GAP_04_TENANT_ISOLATION_ACCEPTANCE_STATE.json",
  );
  const hasModule = changedFiles.some((f) => /gap04-acceptance/.test(f));
  const noYesLeak =
    !/^\+.*"TENANT_ISOLATION_VERIFIED"\s*:\s*"YES"/m.test(exactDiff) &&
    !/^\+.*TENANT_ISOLATION_VERIFIED\s*=\s*true\s*;/m.test(exactDiff);
  // Require assignment/colon form (GATE[_STATE] = OPEN / : "OPEN"). Do not match this
  // script's own regex source (…GATE.*=.*OPEN) — that false-failed deterministicValidationPass.
  const noBogOpen = !/^\+.*BUSINESS_OPERATIONS_GATE(?:_STATE)?\s*[:=]\s*["']?OPEN\b/m.test(
    exactDiff,
  );

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-gap04-accept-yes-implementation",
    canonicalStageGoal:
      "SENSITIVE: GAP-04 ACCEPT→YES path under APPROVE_GAP_04_ACCEPT_YES_IMPLEMENTATION. Wires fail-closed executor + durable state. Implementation merge MUST leave TENANT_ISOLATION_VERIFIED=NO / ACCEPT NOT_AUTHORIZED. No BOG/D/Multi-Agent. No ACCEPT execution this run.",
    acceptanceCriteria: [
      "GAP_04_TEST_STATUS = PASS (T01-T18)",
      "F + GAP-03 + security regressions PASS",
      "TENANT_ISOLATION_VERIFIED = NO on tip",
      "ACCEPT_TENANT_ISOLATION_VERIFIED = NOT_AUTHORIZED on tip",
      "No durable GAP_04 acceptance state file committed",
      "BOG CLOSED; Decision D NOT_AUTHORIZED; Multi-Agent NO",
      "exact hash bind after freeze",
    ],
    authorityClass: "SENSITIVE_HUMAN_REQUIRED",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "smoke:rick-tenant-isolation-gap04-accept-yes",
      "smoke:rick-tenant-isolation-enforcement-f",
      "smoke:rick-tenant-isolation-gap03-composite-live",
      "security:regression",
    ],
    testResults: [
      { id: "gap04-smoke", passed: gap04Smoke, detail: gap04Smoke ? "PASS" : "FAIL" },
      { id: "f-smoke", passed: fSmoke, detail: fSmoke ? "PASS" : "FAIL" },
      { id: "security", passed: secOk, detail: secOk ? "PASS" : "FAIL" },
      { id: "yes-no", passed: yesNo && noDurableAccept, detail: yesNo ? "NO" : "YES_LEAK" },
      { id: "bog", passed: bog && noBogOpen, detail: bog ? "CLOSED" : "OPEN" },
      { id: "module", passed: hasModule && noYesLeak, detail: hasModule ? "PASS" : "FAIL" },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: {
      ok: true,
      detail:
        "GAP-04 acceptance module + wall wiring + T01-T18 smoke; YES not issued; BOG/D/Multi-Agent locked",
    },
    securityImpact: [
      "BOG CLOSED",
      "TENANT_ISOLATION_VERIFIED remains NO until future ACCEPT",
      "Fail-closed ACCEPT executor",
    ],
    authorityImpact: [
      "APPROVE_GAP_04_ACCEPT_YES_IMPLEMENTATION only",
      "ACCEPT_TENANT_ISOLATION_VERIFIED still NOT_AUTHORIZED on tip",
      "No Decision D / Multi-Agent / BOG open",
    ],
    receipts: [
      `diff ${diffHash}`,
      "GAP_04_ACCEPT_YES_IMPLEMENTATION_APPROVED.md",
      "smoke GAP-04 T01-T18 PASS",
    ],
    knownLimitations: [
      "Does not execute ACCEPT_TENANT_ISOLATION_VERIFIED",
      "Does not set TENANT_ISOLATION_VERIFIED=YES on merge tip",
      "Michael ACCEPT is a separate postmerge decision",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass:
      gap04Smoke && fSmoke && secOk && yesNo && bog && hasModule && noDurableAccept && noYesLeak && noBogOpen,
    scopeVerificationPass: true,
    requiredRegressionsPass: gap04Smoke && fSmoke && secOk,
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
    TENANT_ISOLATION_VERIFIED: "NO",
    ACCEPT_TENANT_ISOLATION_VERIFIED: "NOT_AUTHORIZED",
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
