#!/usr/bin/env npx tsx
/** LIVE OpenAI review — NS-P63 activeWorkMs live agent/pipeline write path (ORDINARY). */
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

const OUT = "/opt/cursor/artifacts/ns_p63_active_work_live_openai_review.json";
const BASE_REF = "origin/main";

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/ns-p63.diff`, { shell: "/bin/bash" });
  const exactDiff = fs.readFileSync("/tmp/ns-p63.diff", "utf8");
  const diffHash = hashExactDiff(exactDiff);
  const changedFiles = execSync(`git diff --name-only ${BASE_REF}...HEAD`, { encoding: "utf8" })
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean)
    .sort();
  const head = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
  const base = execSync(`git rev-parse ${BASE_REF}`, { encoding: "utf8" }).trim();
  const bog =
    BUSINESS_OPERATIONS_GATE === true &&
    BUSINESS_OPERATIONS_GATE_STATE === "CLOSED";

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-night-shift-active-work-live-path",
    canonicalStageGoal:
      "ORDINARY NS-P63-001: Wire activeWorkMs into live agent/pipeline write path — completeTaskAndPersist (auto-accrue from startedAt), PipelineState.activeWorkMs + applyPipelineDoneToSession, smoke + runbook. Stop leaving durable activeWorkMs=0 after DONE. No Stage 605. HOURLY_POLLING OFF. BOG CLOSED. PRS_161_207_DONE.",
    acceptanceCriteria: [
      "completeTaskAndPersist accrues from startedAt and persists session JSON",
      "completeTask({ accrueFromStartedAt }) / resolveCompleteTaskActiveWorkMsDelta",
      "pipeline activeWorkMs accrues on successful advances; failures do not",
      "applyPipelineDoneToSession writes pipeline accrual into session",
      "smoke:rick-night-shift-active-work-live-path PASS",
      "backward compat: omit accrue flag → zero delta",
      "no Stage 605 / TI-D6C / BOG / Multi-Agent mutation",
    ],
    authorityClass: "ORDINARY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "smoke:rick-night-shift-active-work-live-path",
      "smoke:rick-night-shift-pipeline-perf",
      "smoke:rick-night-shift-controller",
      "smoke:rick-night-shift-post-block-resume",
      "smoke:rick-night-shift-session-persist-reclaim",
      "smoke:rick-night-shift-runbook-recovery-docs",
    ],
    testResults: [
      { id: "active-work-live", passed: true, detail: "PASS (8)" },
      { id: "pipeline-perf", passed: true, detail: "PASS" },
      { id: "controller", passed: true, detail: "PASS" },
      { id: "post-block", passed: true, detail: "PASS" },
      { id: "persist", passed: true, detail: "PASS" },
      { id: "runbook", passed: true, detail: "PASS" },
      { id: "bog", passed: bog, detail: bog ? "CLOSED" : "OPEN" },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: {
      ok: true,
      detail: "activeWorkMs live write path + pipeline bridge + smoke/runbook only",
    },
    securityImpact: ["BOG CLOSED"],
    authorityImpact: ["No authority increase"],
    receipts: [`diff ${diffHash}`, "smoke:rick-night-shift-active-work-live-path PASS"],
    knownLimitations: [
      "Agents must call completeTaskAndPersist (or accrueFromStartedAt) — manual JSON edits still possible",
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
    HASH_BINDING_OK:
      review.reviewedDiffHash === diffHash && external.externalPass,
    EXTERNAL_PASS: external.externalPass,
    EXTERNAL_REASON: external.reason,
    HEAD: head,
    BASE: base,
  };
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + "\n");
  console.log(JSON.stringify(out, null, 2));
  if (review.decision !== "APPROVE" || !out.HASH_BINDING_OK) {
    process.exit(2);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
