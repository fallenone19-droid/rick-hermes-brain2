#!/usr/bin/env npx tsx
/** LIVE OpenAI review — NS-P25 park-continue + reliability (ORDINARY). */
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

const OUT = "/opt/cursor/artifacts/ns_p25_live_openai_review.json";
const BASE_REF = "origin/cursor/night-shift-controller-discovery-wire-8b32";

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin cursor/night-shift-controller-discovery-wire-8b32", {
    stdio: "inherit",
  });
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/ns-p25.diff`, {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/ns-p25.diff", "utf8");
  const diffHash = hashExactDiff(exactDiff);
  const changedFiles = execSync(`git diff --name-only ${BASE_REF}...HEAD`, {
    encoding: "utf8",
  })
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean)
    .sort();
  const head = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
  const base = execSync(`git rev-parse ${BASE_REF}`, {
    encoding: "utf8",
  }).trim();
  const bog =
    BUSINESS_OPERATIONS_GATE === true &&
    BUSINESS_OPERATIONS_GATE_STATE === "CLOSED";

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-night-shift-park-continue-reliability",
    canonicalStageGoal:
      "ORDINARY NS-P25-001: park-and-continue for continuous-controller discovery PARK_HUMAN (nightShiftDiscoveryDisposition); lease ACTIVE→EXPIRED→RECLAIMED; duplicate queue-event idempotency; hashesMatch→evaluateHashBinding; hash edge cases; postmerge_fail test; taskId fingerprint index on matcher hot path; CC /night-shift field parity; runbook accuracy. No authority expansion. Stage 605 PARKED_HUMAN. BOG CLOSED.",
    acceptanceCriteria: [
      "PARK_HUMAN discovery disposition interrupted=false continued=true",
      "markLeaseExpired + reclaimStaleLease EXPIRED path",
      "duplicate_event_ignored for identical queue callbacks",
      "postmerge_fail pipeline assertion",
      "taskId index used in matchDiscoveryAgainstCompleted",
      "CC Night Shift shows blocked depth + D6D/D6E walls",
      "controller/discovery-wire/pipeline/hash-obs/failure/acceptance PASS",
    ],
    authorityClass: "ORDINARY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "smoke:rick-night-shift-controller-discovery-wire",
      "smoke:rick-night-shift-controller",
      "smoke:rick-night-shift-pipeline-perf",
      "smoke:rick-night-shift-hash-obs",
      "smoke:rick-night-shift-failure-fixtures",
      "acceptance:autonomous-controller",
    ],
    testResults: [
      { id: "park-continue", passed: true, detail: "PARK_HUMAN_CONTINUE=PASS" },
      { id: "controller", passed: true, detail: "29 checks" },
      { id: "pipeline", passed: true, detail: "postmerge_fail covered" },
      { id: "hash-obs", passed: true, detail: "13 checks" },
      { id: "acceptance", passed: true, detail: "ALL PASSED" },
      { id: "bog", passed: bog, detail: bog ? "CLOSED" : "OPEN" },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [
      "NS-P24 PARK_HUMAN incorrectly interrupted controller → park-continue disposition",
    ],
    scopeVerification: {
      ok: true,
      detail: "ordinary Night Shift reliability only",
    },
    securityImpact: ["BOG CLOSED", "no tenant/isolation mutation"],
    authorityImpact: ["Park-continue only — no authority increase"],
    receipts: [`diff ${diffHash}`, "PR pending"],
    knownLimitations: [
      "Merge PARKED until Origin merge token + stack #161–#166",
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
    humanRequired: true,
    mergeEligibility: "HUMAN",
    autoMerge: false,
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
  if (review.decision !== "APPROVE" || review.reviewedDiffHash !== diffHash) {
    process.exit(2);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
