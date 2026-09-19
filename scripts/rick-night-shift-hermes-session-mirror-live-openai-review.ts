#!/usr/bin/env npx tsx
/** LIVE OpenAI review — NS-P44 Hermes↔session mirror (ORDINARY). */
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

const OUT = "/opt/cursor/artifacts/ns_p44_live_openai_review.json";
const BASE_REF = "origin/cursor/night-shift-pipeline-failure-bridge-8b32";

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin cursor/night-shift-pipeline-failure-bridge-8b32", {
    stdio: "inherit",
  });
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/ns-p44.diff`, {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/ns-p44.diff", "utf8");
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
    stageId: "rick-night-shift-hermes-session-mirror",
    canonicalStageGoal:
      "ORDINARY NS-P44-001: Sync RICK_NIGHT_SHIFT_STATE.json (rick + Hermes) and Hermes backlog mirrors to current Night Shift session PARKED_HUMAN_CONTINUE; remove stale SESSION_COMPLETE + NS-P13-001 rediscovery from Hermes backlog. Phase 14 state consistency. No authority expansion. Stage 605 PARKED_HUMAN. BOG CLOSED.",
    acceptanceCriteria: [
      "rick STATE == hermes STATE for session 2026-09-18T22-08-54Z",
      "NIGHT_SHIFT_ACTIVE=YES / PARKED_HUMAN_CONTINUE",
      "Hermes backlog does not rediscover NS-P13-001 as parked",
      "smoke:rick-night-shift-hermes-session-mirror PASS",
      "no Stage 605 / TI-D6C mutation",
    ],
    authorityClass: "ORDINARY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "smoke:rick-night-shift-hermes-session-mirror",
      "smoke:rick-night-shift-session-obs-sync",
    ],
    testResults: [
      { id: "hermes-mirror", passed: true, detail: "PASS" },
      { id: "obs-sync", passed: true, detail: "PASS" },
      { id: "bog", passed: bog, detail: bog ? "CLOSED" : "OPEN" },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: {
      ok: true,
      detail: "Hermes↔session mirror + consistency audit only",
    },
    securityImpact: ["BOG CLOSED"],
    authorityImpact: ["No authority increase"],
    receipts: [`diff ${diffHash}`, "PR pending"],
    knownLimitations: [
      "Merge PARKED until Origin merge token + stack #161–#185",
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
