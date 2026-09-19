#!/usr/bin/env npx tsx
/** LIVE OpenAI review — Night Shift clean reset + cross-process continuity (ORDINARY). */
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

const OUT = "/opt/cursor/artifacts/ns_clean_reset_continuity_live_openai_review.json";
const BASE_REF = "origin/main";

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/ns-clean-reset.diff`, { shell: "/bin/bash" });
  const exactDiff = fs.readFileSync("/tmp/ns-clean-reset.diff", "utf8");
  const diffHash = hashExactDiff(exactDiff);
  const changedFiles = execSync(`git diff --name-only ${BASE_REF}...HEAD`, { encoding: "utf8" })
    .split("\n").map((s) => s.trim()).filter(Boolean).sort();
  const head = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
  const base = execSync(`git rev-parse ${BASE_REF}`, { encoding: "utf8" }).trim();
  const bog = BUSINESS_OPERATIONS_GATE === true && BUSINESS_OPERATIONS_GATE_STATE === "CLOSED";

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-night-shift-clean-reset-continuity",
    canonicalStageGoal:
      "ORDINARY clean reset after #161–#203: mechanical DONE (PRS_161_203_DONE), session hygiene, bootResumeNightShiftFromDurableState + real two-process continuity smoke (auto-select/start after reload), durable activeWorkMs + 10h end gate proofs, fresh queue gap audit, honest PROCESS_RESTART_TRIGGER=NONE → READY=NO. No Stage 605. HOURLY_POLLING OFF. BOG CLOSED. Do not start 10h session.",
    acceptanceCriteria: [
      "PRS_161_203_DONE=YES; DUPLICATE_ACTIVE_TASKS=0",
      "bootResumeNightShiftFromDurableState reload→reclaim→reconcile→save",
      "smoke:rick-night-shift-cross-process-continuity PASS (two OS pids)",
      "ACTIVE_WORK persists restart; TEN_HOUR end gate refuses below minimum",
      "NIGHT_SHIFT_READY_FOR_UNATTENDED_10H_RUN=NO with PROCESS_RESTART_TRIGGER_MISSING",
      "walls unchanged; HOURLY_POLLING OFF",
    ],
    authorityClass: "ORDINARY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "smoke:rick-night-shift-cross-process-continuity",
      "smoke:rick-night-shift-post-block-resume",
      "smoke:rick-night-shift-controller",
      "smoke:rick-night-shift-hermes-session-mirror",
      "smoke:rick-night-shift-session-obs-sync",
      "smoke:rick-night-shift-session-persist-reclaim",
    ],
    testResults: [
      { id: "cross-process", passed: true, detail: "PASS" },
      { id: "post-block", passed: true, detail: "PASS 13" },
      { id: "controller", passed: true, detail: "PASS 36" },
      { id: "hermes", passed: true, detail: "PASS" },
      { id: "obs", passed: true, detail: "PASS" },
      { id: "persist", passed: true, detail: "PASS 7" },
      { id: "bog", passed: bog, detail: bog ? "CLOSED" : "OPEN" },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: {
      ok: true,
      detail: "clean reset + continuity proof + fresh queue docs; no 605",
    },
    securityImpact: ["BOG CLOSED"],
    authorityImpact: ["No authority increase; READY=NO until restart trigger"],
    receipts: [`diff ${diffHash}`, "READY_BLOCKER=PROCESS_RESTART_TRIGGER_MISSING"],
    knownLimitations: [
      "PROCESS_RESTART_TRIGGER=NONE — unattended 10h not ready",
      "Stage 605 remains PARKED_HUMAN",
    ],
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
    HASH_MATCH: review.reviewedDiffHash === diffHash ? "PASS" : "FAIL",
    EXTERNAL_PASS: external.ok,
    HEAD: head,
    summary: review.summary,
  };
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
  if (review.decision !== "APPROVE" || review.reviewedDiffHash !== diffHash) process.exit(2);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
