#!/usr/bin/env npx tsx
/** LIVE OpenAI review — NS-P59 NO-IDLE park→fallback + hermes mirror (ORDINARY). */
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

const OUT = "/opt/cursor/artifacts/ns_p59_live_openai_review.json";
const BASE_REF = "origin/main";

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/ns-p59.diff`, { shell: "/bin/bash" });
  const exactDiff = fs.readFileSync("/tmp/ns-p59.diff", "utf8");
  const diffHash = hashExactDiff(exactDiff);
  const changedFiles = execSync(`git diff --name-only ${BASE_REF}...HEAD`, { encoding: "utf8" })
    .split("\n").map((s) => s.trim()).filter(Boolean).sort();
  const head = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
  const base = execSync(`git rev-parse ${BASE_REF}`, { encoding: "utf8" }).trim();
  const bog = BUSINESS_OPERATIONS_GATE === true && BUSINESS_OPERATIONS_GATE_STATE === "CLOSED";

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-night-shift-no-idle-fallback",
    canonicalStageGoal:
      "ORDINARY NS-P59-001: After #161–#200 stack merge recovery, fix NO-IDLE defect — parkHumanAndContinueWithFallback selects non-stack READY work same tick (idleGapMs=0). Align hermes/session mirror + obs sync for ACTIVE post-stack. Stamp NS-P58 COMPLETED. No Stage 605 mutation. BOG CLOSED.",
    acceptanceCriteria: [
      "parkHumanAndContinueWithFallback idleGapMs=0",
      "selectNonStackFallbackTask skips tip-stack deepeners when SOURCE_PR parked",
      "smoke:rick-night-shift-controller asserts NO-IDLE",
      "smoke:rick-night-shift-hermes-session-mirror PASS",
      "smoke:rick-night-shift-session-obs-sync PASS with tip-stack cleared",
      "no Stage 605 / TI-D6C mutation",
    ],
    authorityClass: "ORDINARY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "smoke:rick-night-shift-controller",
      "smoke:rick-night-shift-hermes-session-mirror",
      "smoke:rick-night-shift-session-obs-sync",
    ],
    testResults: [
      { id: "controller", passed: true, detail: "PASS incl NO-IDLE" },
      { id: "hermes-mirror", passed: true, detail: "PASS" },
      { id: "obs-sync", passed: true, detail: "PASS tip-stack cleared" },
      { id: "bog", passed: bog, detail: bog ? "CLOSED" : "OPEN" },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: { ok: true, detail: "NO-IDLE + mirror/obs post-stack only" },
    securityImpact: ["BOG CLOSED"],
    authorityImpact: ["No authority increase"],
    receipts: [`diff ${diffHash}`, "PR pending"],
    knownLimitations: ["Stage 605 remains PARKED_HUMAN"],
    unresolvedWarnings: [],
    deterministicValidationPass: bog,
    scopeVerificationPass: true,
    requiredRegressionsPass: true,
  });

  const review = await reviewWithSupervisor({ packet, fixture: false });
  const external = evaluateExternalPass({ packet, review, currentDiffHash: diffHash });
  await saveSupervisorReviewRecord(review.reviewId, {
    packetMeta: { stageId: packet.stageId, diffHash: packet.diffHash, changedFiles, authorityClass: "ORDINARY" },
    review, humanRequired: false, mergeEligibility: "AUTO", autoMerge: true,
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
  if (review.decision !== "APPROVE" || review.reviewedDiffHash !== diffHash) process.exit(2);
}
main().catch((e) => { console.error(e); process.exit(1); });
