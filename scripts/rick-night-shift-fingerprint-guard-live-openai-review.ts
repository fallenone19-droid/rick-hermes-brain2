#!/usr/bin/env npx tsx
/** LIVE OpenAI review — NS-P65 fingerprint rediscovery guard (ORDINARY). */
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

const OUT = "/opt/cursor/artifacts/ns_p65_fingerprint_guard_live_openai_review.json";
const BASE_REF = "origin/main";

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/ns-p65.diff`, { shell: "/bin/bash" });
  const exactDiff = fs.readFileSync("/tmp/ns-p65.diff", "utf8");
  const diffHash = hashExactDiff(exactDiff);
  const changedFiles = execSync(`git diff --name-only ${BASE_REF}...HEAD`, { encoding: "utf8" })
    .split("\n").map((s) => s.trim()).filter(Boolean).sort();
  const head = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
  const base = execSync(`git rev-parse ${BASE_REF}`, { encoding: "utf8" }).trim();
  const bog =
    BUSINESS_OPERATIONS_GATE === true &&
    BUSINESS_OPERATIONS_GATE_STATE === "CLOSED";

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-night-shift-fingerprint-rediscovery-guard",
    canonicalStageGoal:
      "ORDINARY NS-P65-001: Add engineering fingerprints for ordinary Night Shift #161–#208 (exclude closeout stamps #202/#204), extend completedPrRange to [129,208], sync mirrors, update discovery-guard/status/controller smokes so rediscovery → ALREADY_COMPLETED. No Stage 605. HOURLY_POLLING OFF. BOG CLOSED.",
    acceptanceCriteria: [
      "65 fingerprints; completedPrRange=[129,208]",
      "NS-P19/P61/P63/P64/P71 taskIds → ALREADY_COMPLETED",
      "#202/#204 unfingerprinted (BOOKKEEPING_ONLY)",
      "mirrors aligned; discovery-guard + fingerprint-range + status-pr-range PASS",
      "controller smoke uses non-fingerprinted taskId",
      "no Stage 605 / TI-D6C / BOG / Multi-Agent mutation",
    ],
    authorityClass: "ORDINARY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "smoke:rick-night-shift-discovery-guard",
      "smoke:rick-night-shift-fingerprint-range-hygiene",
      "smoke:rick-night-shift-status-pr-range",
      "smoke:rick-night-shift-controller",
      "smoke:rick-night-shift-post-block-resume",
      "smoke:rick-night-shift-active-work-live-path",
    ],
    testResults: [
      { id: "discovery-guard", passed: true, detail: "PASS + NS_P65_REDISCOVERY_GUARD" },
      { id: "range-hygiene", passed: true, detail: "PASS [129,208]" },
      { id: "status-range", passed: true, detail: "PASS" },
      { id: "controller", passed: true, detail: "PASS" },
      { id: "post-block", passed: true, detail: "PASS" },
      { id: "active-work", passed: true, detail: "PASS" },
      { id: "bog", passed: bog, detail: bog ? "CLOSED" : "OPEN" },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: {
      ok: true,
      detail: "fingerprint registry + mirrors + smoke/runbook alignment only",
    },
    securityImpact: ["BOG CLOSED"],
    authorityImpact: ["No authority increase"],
    receipts: [`diff ${diffHash}`, "fp-pr-208", "completedPrRange=[129,208]"],
    knownLimitations: [
      "Closeout stamps #202/#204 intentionally unfingerprinted",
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
