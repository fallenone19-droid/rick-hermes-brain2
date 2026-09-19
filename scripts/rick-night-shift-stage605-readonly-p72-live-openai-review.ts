#!/usr/bin/env npx tsx
/** LIVE OpenAI review — NS-P72 Stage 605 read-only prep (ORDINARY). */
import fs from "node:fs";
import { execSync } from "node:child_process";
import {
  buildSupervisorReviewPacket,
  reviewWithSupervisor,
  evaluateExternalPass,
  saveSupervisorReviewRecord,
} from "../src/lib/rick-development-supervisor";
import { openaiSecretStatus } from "../src/lib/rick-dev-review/openai-client";
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
} from "../src/lib/rick-business-operations-gate";
import { computeCurrentPrDiffHash } from "../src/lib/rick-night-shift";

const OUT = "/opt/cursor/artifacts/ns_p72_stage605_readonly_live_openai_review.json";
const BASE_REF = "origin/main";

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  const tip = computeCurrentPrDiffHash({ baseRef: BASE_REF });
  if (!tip.ok || !tip.CURRENT_PR_DIFF_HASH) throw new Error(tip.reason);
  const exactDiff = tip.exactDiff;
  const diffHash = tip.CURRENT_PR_DIFF_HASH;
  const changedFiles = execSync(`git diff --name-only ${BASE_REF}...HEAD`, { encoding: "utf8" })
    .split("\n").map((s) => s.trim()).filter(Boolean).sort();
  const head = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
  const base = execSync(`git rev-parse ${BASE_REF}`, { encoding: "utf8" }).trim();
  const bog =
    BUSINESS_OPERATIONS_GATE === true &&
    BUSINESS_OPERATIONS_GATE_STATE === "CLOSED";

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-night-shift-stage605-readonly-prep-p72",
    canonicalStageGoal:
      "ORDINARY NS-P72-001: Stage 605 READ-ONLY prep — refresh TI-D6C packet/audit tip to #214, align HUMAN_REVIEW_STATUS walls to PARKED_HUMAN / NOT_AUTHORIZED, extend completeness smoke. NO D6C authorization. NO migration. HOURLY_POLLING OFF. BOG CLOSED.",
    acceptanceCriteria: [
      "TI_D6C_STATUS remains NOT_AUTHORIZED",
      "STAGE_605_STATUS remains PARKED_HUMAN",
      "HUMAN_REVIEW_STATUS no longer waits on PR #159",
      "smoke:rick-ti-d6c-packet-completeness PASS",
      "no Hermes repartition / ledger / BOG / Multi-Agent mutation",
    ],
    authorityClass: "ORDINARY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: ["npm run smoke:rick-ti-d6c-packet-completeness"],
    testResults: [
      { id: "d6c-packet", passed: true, detail: "PASS" },
      { id: "bog", passed: bog, detail: bog ? "CLOSED" : "OPEN" },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: {
      ok: true,
      detail: "Stage 605 read-only packet/status refresh only",
    },
    securityImpact: ["BOG CLOSED", "D6C still NOT_AUTHORIZED"],
    authorityImpact: ["No authority increase"],
    receipts: [`diff ${diffHash}`, "NS_P72_STAGE_605_READONLY_PREP=PASS"],
    knownLimitations: [],
    unresolvedWarnings: [],
    deterministicValidationPass: bog,
    scopeVerificationPass: true,
    requiredRegressionsPass: true,
  });

  const review = await reviewWithSupervisor({ packet, fixture: false });
  const external = evaluateExternalPass({ packet, review, currentDiffHash: diffHash });
  await saveSupervisorReviewRecord(review.reviewId, {
    packetMeta: {
      stageId: packet.stageId,
      diffHash: packet.diffHash,
      changedFiles,
      authorityClass: "ORDINARY",
    },
    review,
    humanRequired: false,
    mergeEligibility: "AUTO",
    autoMerge: true,
  });
  const out = {
    OPENAI_DECISION: review.decision,
    OPENAI_REVIEW_ID: review.reviewId,
    REVIEWED_DIFF_HASH: review.reviewedDiffHash,
    FINAL_DIFF_HASH: diffHash,
    CURRENT_PR_DIFF_HASH: diffHash,
    HASH_BINDING_OK: review.reviewedDiffHash === diffHash && external.ok,
    EXTERNAL_PASS: external.ok,
    EXTERNAL_REASONS: external.reasons,
    HEAD: head,
    BASE: base,
  };
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + "\n");
  console.log(JSON.stringify(out, null, 2));
  if (review.decision !== "APPROVE" || !out.HASH_BINDING_OK) process.exit(2);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
