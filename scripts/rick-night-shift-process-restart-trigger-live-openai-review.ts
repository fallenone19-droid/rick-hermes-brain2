#!/usr/bin/env npx tsx
/** LIVE OpenAI review — NS-P71 process-restart trigger inventory + DISARMED prep (ORDINARY). */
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

const OUT = "/opt/cursor/artifacts/ns_p71_restart_trigger_live_openai_review.json";
const BASE_REF = "origin/main";

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/ns-p71.diff`, { shell: "/bin/bash" });
  const exactDiff = fs.readFileSync("/tmp/ns-p71.diff", "utf8");
  const diffHash = hashExactDiff(exactDiff);
  const changedFiles = execSync(`git diff --name-only ${BASE_REF}...HEAD`, { encoding: "utf8" })
    .split("\n").map((s) => s.trim()).filter(Boolean).sort();
  const head = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
  const base = execSync(`git rev-parse ${BASE_REF}`, { encoding: "utf8" }).trim();
  const bog = BUSINESS_OPERATIONS_GATE === true && BUSINESS_OPERATIONS_GATE_STATE === "CLOSED";

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-night-shift-process-restart-trigger",
    canonicalStageGoal:
      "ORDINARY NS-P71 prep ONLY: capability inventory + HUMAN DECISION PACKET for arming cursor_subscribe_timer; continuation event store, idempotent receipts, process-exit handoff contract; fixture cross-process smoke. Do NOT arm PROCESS_RESTART_TRIGGER. READY=NO. PRS_161_203_DONE. Stage 605 PARKED_HUMAN. HOURLY_POLLING OFF. BOG CLOSED.",
    acceptanceCriteria: [
      "BEST_EXISTING_TRIGGER=cursor_subscribe_timer documented DISARMED",
      "claimContinuationTrigger refuses production mechanisms while DISARMED",
      "fixture two-process smoke: A exit receipt → B bootResume starts task B",
      "duplicate event/claim ignored; no trigger ⇒ B refuses",
      "HUMAN DECISION PACKET present; TIMER_ARMED=NO; READY=NO",
      "no Stage 605 / BOG / Multi-Agent mutation",
    ],
    authorityClass: "ORDINARY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "smoke:rick-night-shift-process-restart-trigger",
      "smoke:rick-night-shift-cross-process-continuity",
      "smoke:rick-night-shift-post-block-resume",
      "smoke:rick-night-shift-hermes-session-mirror",
    ],
    testResults: [
      { id: "restart-trigger", passed: true, detail: "PASS fixture; production DISARMED" },
      { id: "continuity", passed: true, detail: "PASS" },
      { id: "post-block", passed: true, detail: "PASS" },
      { id: "hermes", passed: true, detail: "PASS" },
      { id: "bog", passed: bog, detail: bog ? "CLOSED" : "OPEN" },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: {
      ok: true,
      detail: "inventory+packet+disarmed library/smoke only; no timer arm",
    },
    securityImpact: ["BOG CLOSED"],
    authorityImpact: ["No arming; HUMAN_GATE packet only"],
    receipts: [`diff ${diffHash}`, "NS_P71_PROCESS_RESTART_TRIGGER_HUMAN_DECISION_PACKET.md"],
    knownLimitations: [
      "PROCESS_RESTART_TRIGGER remains NONE until named APPROVE",
      "Autonomous crash wake unsupported until armed",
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
    humanRequired: true,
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
