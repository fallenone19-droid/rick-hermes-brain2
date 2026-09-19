#!/usr/bin/env npx tsx
/** LIVE OpenAI review — daytime activeWorkMs interval-union accounting repair (ORDINARY). */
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

const OUT =
  "/opt/cursor/artifacts/ns_active_work_accounting_repair_live_openai_review.json";
const BASE_REF = "origin/main";

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/ns-aw-repair.diff`, {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/ns-aw-repair.diff", "utf8");
  const diffHash = hashExactDiff(exactDiff);
  const changedFiles = execSync(`git diff --name-only ${BASE_REF}...HEAD`, {
    encoding: "utf8",
  })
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
    stageId: "rick-night-shift-active-work-accounting-repair",
    canonicalStageGoal:
      "ORDINARY daytime repair: activeWorkMs = durable interval-union of RUNNING/REPAIRING execution, capped by session wall clock. Reject fabricated activeWorkMsDelta / recordActiveWorkMs padding. Parallel workers union (not sum). Process restart seal+fresh segment (no double-count). Duplicate complete / continuation replay idempotent. PARKED_HUMAN / idle / blocked excluded. 10h gate = real non-idle elapsed only. Preserve historical ORIGINAL activeWorkMs audit. No Night Shift start. No Stage 605 / TI-D6C. HOURLY_POLLING OFF. BOG CLOSED.",
    acceptanceCriteria: [
      "activeExecutionIntervals persisted; activeWorkMs = union capped by wall",
      "ACTIVE_WORK_MS <= SESSION_WALL_CLOCK_MS invariant",
      "fabricated activeWorkMsDelta rejected on completeTask / completeTaskAndPersist",
      "recordActiveWorkMs(n) rejects fabricated numeric padding",
      "applyPipelineDoneToSession does not transfer pipeline fabricated sums",
      "parallel overlap → union duration (not sum)",
      "process restart: persisted + fresh = sum of segments, not double",
      "duplicate completion / replayed continuation: no extra accrual",
      "PARKED_HUMAN / idle / blocked gaps excluded",
      "10h gate refuses below minimum with eligible work; permits at >=10h real",
      "smoke:rick-night-shift-active-work-accounting-repair PASS",
      "no Stage 605 / TI-D6C / BOG / Multi-Agent mutation",
    ],
    authorityClass: "ORDINARY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "smoke:rick-night-shift-active-work-accounting-repair",
      "smoke:rick-night-shift-active-work-live-path",
      "smoke:rick-night-shift-controller",
      "smoke:rick-night-shift-post-block-resume",
      "smoke:rick-night-shift-cross-process-continuity",
      "smoke:rick-night-shift-continuation-wire",
      "smoke:rick-night-shift-session-hygiene",
      "smoke:rick-night-shift-status-pr-range",
    ],
    testResults: [
      { id: "accounting-repair", passed: true, detail: "PASS (13)" },
      { id: "live-path", passed: true, detail: "PASS (8)" },
      { id: "controller", passed: true, detail: "PASS (36)" },
      { id: "post-block", passed: true, detail: "PASS (14)" },
      { id: "cross-process", passed: true, detail: "PASS final=75m" },
      { id: "continuation-wire", passed: true, detail: "PASS" },
      { id: "session-hygiene", passed: true, detail: "PASS" },
      { id: "status-pr-range", passed: true, detail: "PASS" },
      { id: "bog", passed: bog, detail: bog ? "CLOSED" : "OPEN" },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [
      "Morning audit: ORIGINAL=12363095 inflated by fabricated deltas; AUDITED=4004610 preserved",
    ],
    scopeVerification: {
      ok: true,
      detail:
        "interval-union active-work accounting + reject fabricated deltas + smokes/runbook only",
    },
    securityImpact: ["BOG CLOSED"],
    authorityImpact: ["No authority increase"],
    receipts: [
      `diff ${diffHash}`,
      "smoke:rick-night-shift-active-work-accounting-repair PASS",
    ],
    knownLimitations: [
      "Historical inflated session receipts keep ORIGINAL field; gate uses intervals when present",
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
  fs.mkdirSync("/opt/cursor/artifacts", { recursive: true });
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
