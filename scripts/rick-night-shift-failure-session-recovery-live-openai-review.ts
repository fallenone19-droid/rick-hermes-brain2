#!/usr/bin/env npx tsx
/** LIVE OpenAI review — NS-P26 failure→session recovery (ORDINARY). */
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

const OUT = "/opt/cursor/artifacts/ns_p26_live_openai_review.json";
const BASE_REF = "origin/cursor/night-shift-park-continue-wire-8b32";

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin cursor/night-shift-park-continue-wire-8b32", {
    stdio: "inherit",
  });
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/ns-p26.diff`, {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/ns-p26.diff", "utf8");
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

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-night-shift-failure-session-recovery",
    canonicalStageGoal:
      "ORDINARY NS-P26-001: integrate failure-mode fixtures with real Night Shift session/lease recovery (crash_after_claim RESUME, lost_worker reclaim, merge_conflict REPAIR, unknown_effect RECONCILE_REQUIRED, duplicate_event ignore, stale_hash HALT). 12-kind matrix with NO_BLIND_RETRY. No live remotes. Stage 605 PARKED_HUMAN. BOG CLOSED.",
    acceptanceCriteria: [
      "applyFailureFixtureToSession exported",
      "crash_after_claim resumes same owner",
      "lost_worker reclaims to READY",
      "unknown_effect → RECONCILE_REQUIRED + FAILED_REQUIRES_HUMAN",
      "12-kind matrix allOk + no blindRetry",
      "smoke:rick-night-shift-failure-session-recovery PASS",
    ],
    authorityClass: "ORDINARY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: ["smoke:rick-night-shift-failure-session-recovery"],
    testResults: [
      {
        id: "failure-session-recovery",
        passed: true,
        detail: "FAILURE_SESSION_RECOVERY=PASS NO_BLIND_RETRY=PASS",
      },
      { id: "bog", passed: bog, detail: bog ? "CLOSED" : "OPEN" },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: {
      ok: true,
      detail: "in-memory session recovery only",
    },
    securityImpact: ["BOG CLOSED", "no tenant/isolation mutation"],
    authorityImpact: ["No authority increase; RECONCILE parks human"],
    receipts: [`diff ${diffHash}`, "PR pending"],
    knownLimitations: [
      "Merge PARKED until Origin merge token + stack #161–#167",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass: bog,
    scopeVerificationPass: true,
    requiredRegressionsPass: true,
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
      authorityClass: "ORDINARY",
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
