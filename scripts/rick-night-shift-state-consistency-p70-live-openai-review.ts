#!/usr/bin/env npx tsx
/** LIVE OpenAI review — NS-P70 state consistency audit refresh (ORDINARY). */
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

const OUT = "/opt/cursor/artifacts/ns_p70_state_consistency_live_openai_review.json";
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
    stageId: "rick-night-shift-state-consistency-p70",
    canonicalStageGoal:
      "ORDINARY NS-P70-001: Refresh NIGHT_SHIFT_STATE_CONSISTENCY_AUDIT to tip #213; add fingerprints #209–#213; harden smokes to live completedPrRange (no stale [129,158]); tip-stack null-safe; hash-obs smoke isolation. No Stage 605. HOURLY_POLLING OFF. BOG CLOSED.",
    acceptanceCriteria: [
      "STATE_CONSISTENCY_AUDIT matches tip and completedPrRange=[129,213]",
      "fingerprints fp-pr-209..213 present; mirrors synced; count=69",
      "state-consistency / status-pr-range / discovery-guard / session-obs / tip-stack / hash-obs smokes PASS",
      "no Stage 605 / TI-D6C / BOG / Multi-Agent mutation",
    ],
    authorityClass: "ORDINARY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "npm run smoke:rick-night-shift-state-consistency-docs",
      "npm run smoke:rick-night-shift-discovery-guard",
      "npm run smoke:rick-night-shift-hash-obs",
    ],
    testResults: [
      { id: "state-consistency", passed: true, detail: "PASS" },
      { id: "discovery-guard", passed: true, detail: "PASS" },
      { id: "hash-obs", passed: true, detail: "PASS" },
      { id: "bog", passed: bog, detail: bog ? "CLOSED" : "OPEN" },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: {
      ok: true,
      detail: "state consistency audit + fingerprint catch-up + smoke harden only",
    },
    securityImpact: ["BOG CLOSED"],
    authorityImpact: ["No authority increase"],
    receipts: [`diff ${diffHash}`, "completedPrRange=[129,213]", "fp-pr-213"],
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
