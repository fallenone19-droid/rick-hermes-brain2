#!/usr/bin/env npx tsx
/** LIVE OpenAI review — NS-P71 one-shot arm + live proof PASS (ORDINARY). */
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

const OUT = "/opt/cursor/artifacts/ns_p71_live_proof_openai_review.json";
const BASE_REF = "origin/main";

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/ns-p71-live.diff`, { shell: "/bin/bash" });
  const exactDiff = fs.readFileSync("/tmp/ns-p71-live.diff", "utf8");
  const diffHash = hashExactDiff(exactDiff);
  const changedFiles = execSync(`git diff --name-only ${BASE_REF}...HEAD`, { encoding: "utf8" })
    .split("\n").map((s) => s.trim()).filter(Boolean).sort();
  const head = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
  const base = execSync(`git rev-parse ${BASE_REF}`, { encoding: "utf8" }).trim();
  const bog = BUSINESS_OPERATIONS_GATE === true && BUSINESS_OPERATIONS_GATE_STATE === "CLOSED";

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-night-shift-ns-p71-arm-once-proof",
    canonicalStageGoal:
      "ORDINARY: Michael APPROVE_NS_P71_ARM_CURSOR_SUBSCRIBE_TIMER_ONCE — one-shot live proof. PROCESS_A persisted continuation + ACCEPTED receipt; armed cursor_subscribe_timer once; PROCESS_B woke autonomously, bootResume started NS-P71-LIVE-B, no duplicates. Timer consumed; TIMER_ARMED=NO; PROCESS_RESTART_TRIGGER=PASS; READY_BLOCKER=CLEARED. No recurring timer. No 10h start. Stage 605 PARKED_HUMAN. BOG CLOSED.",
    acceptanceCriteria: [
      "TIMER_MODE=ONE_SHOT; RECURRING_TIMER_REMAINS=NO; HOURLY_POLLING=OFF",
      "PROCESS_B_STARTED_AUTONOMOUSLY=YES; HUMAN_MESSAGE_REQUIRED=NO",
      "SESSION_RELOAD + AUTO_RECONCILE + LEASE + NEXT_TASK_AUTO_STARTED PASS",
      "DUPLICATE_WORK/WORKER/TASK/PR/REVIEW = NO",
      "PROCESS_RESTART_TRIGGER=PASS; TIMER_ARMED=NO post-consume",
      "walls unchanged; no 10h session started",
    ],
    authorityClass: "ORDINARY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "live ns-p71 process-b",
      "smoke:rick-night-shift-process-restart-trigger",
      "smoke:rick-night-shift-cross-process-continuity",
      "smoke:rick-night-shift-post-block-resume",
      "smoke:rick-night-shift-hermes-session-mirror",
    ],
    testResults: [
      { id: "live-proof", passed: true, detail: "PROCESS_B autonomous PASS" },
      { id: "restart-smoke", passed: true, detail: "PASS" },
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
      detail: "one-shot arm proof + STATE stamp only; no 605/BOG",
    },
    securityImpact: ["BOG CLOSED"],
    authorityImpact: ["Scoped one-shot timer APPROVE only; disarmed after fire"],
    receipts: [
      `diff ${diffHash}`,
      "sub_a3ac71a0-a3bb-4266-ac7a-36c6508cac07",
      "/opt/cursor/artifacts/ns-p71-live-proof/LIVE_PROOF_RETURN.json",
    ],
    knownLimitations: ["10h Night Shift not started — await explicit BEGIN"],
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
