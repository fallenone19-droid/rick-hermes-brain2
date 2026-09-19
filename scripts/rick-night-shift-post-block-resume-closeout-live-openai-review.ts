#!/usr/bin/env npx tsx
/** LIVE OpenAI review — NS-P61 postmerge closeout bookkeeping (ORDINARY). */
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

const OUT = "/opt/cursor/artifacts/ns_p61_closeout_live_openai_review.json";
const BASE_REF = "origin/main";

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/ns-p61-closeout.diff`, { shell: "/bin/bash" });
  const exactDiff = fs.readFileSync("/tmp/ns-p61-closeout.diff", "utf8");
  const diffHash = hashExactDiff(exactDiff);
  const changedFiles = execSync(`git diff --name-only ${BASE_REF}...HEAD`, { encoding: "utf8" })
    .split("\n").map((s) => s.trim()).filter(Boolean).sort();
  const head = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
  const base = execSync(`git rev-parse ${BASE_REF}`, { encoding: "utf8" }).trim();
  const bog = BUSINESS_OPERATIONS_GATE === true && BUSINESS_OPERATIONS_GATE_STATE === "CLOSED";

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-night-shift-post-block-resume-closeout",
    canonicalStageGoal:
      "ORDINARY bookkeeping after NS-P61 / PR #203 merge: stamp NS-P61 COMPLETED, POST_BLOCK_RESUME_DEFECT_STATUS=FIXED, fp-pr-203 receipt fields, tip cleared (STOP before next 10h). Soften hermes/obs smokes to allow tip-cleared ACTIVE only when FIXED. No Stage 605 mutation. BOG CLOSED. Do not fingerprint this closeout PR.",
    acceptanceCriteria: [
      "POST_BLOCK_RESUME_DEFECT_STATUS=FIXED",
      "NS_P61_001_STATUS=COMPLETED + PR203_COMPLETION_FINGERPRINT=fp-pr-203",
      "CURRENT_TASK_ID null with tip-stack cleared",
      "smoke hermes + obs + post-block-resume + controller PASS",
      "no Stage 605 / TI-D6C mutation",
    ],
    authorityClass: "ORDINARY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "smoke:rick-night-shift-post-block-resume",
      "smoke:rick-night-shift-controller",
      "smoke:rick-night-shift-hermes-session-mirror",
      "smoke:rick-night-shift-session-obs-sync",
    ],
    testResults: [
      { id: "post-block", passed: true, detail: "PASS 13" },
      { id: "controller", passed: true, detail: "PASS 36" },
      { id: "hermes", passed: true, detail: "PASS tip cleared FIXED" },
      { id: "obs", passed: true, detail: "PASS tip cleared FIXED" },
      { id: "bog", passed: bog, detail: bog ? "CLOSED" : "OPEN" },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: { ok: true, detail: "post-#203 bookkeeping + smoke tip-clear only" },
    securityImpact: ["BOG CLOSED"],
    authorityImpact: ["No authority increase"],
    receipts: [`diff ${diffHash}`, "fp-pr-203 for #203 already merged"],
    knownLimitations: ["Stage 605 remains PARKED_HUMAN", "no new 10h session started"],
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
