#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI review — Night Shift NS-P21-001 pipeline/perf/runbook (ORDINARY).
 */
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

const OUT = "/opt/cursor/artifacts/ns_p21_live_openai_review.json";
const BASE_REF = "origin/cursor/night-shift-hash-obs-hardening-8b32";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin cursor/night-shift-hash-obs-hardening-8b32", {
    stdio: "inherit",
  });
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/ns-p21.diff`, {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/ns-p21.diff", "utf8");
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
  const smoke = read("/opt/cursor/artifacts/ns_p21_pipeline_perf_smoke.log");
  const ok =
    /PIPELINE_RELIABILITY = PASS/.test(smoke) &&
    /PERFORMANCE_PASS = PASS/.test(smoke);
  const bogClosed =
    BUSINESS_OPERATIONS_GATE === true &&
    BUSINESS_OPERATIONS_GATE_STATE === "CLOSED";

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-night-shift-pipeline-perf",
    canonicalStageGoal:
      "ORDINARY NS-P21-001: ordinary auto-merge pipeline failure transitions, discovery-guard performance measurements + taskId index helper, implementation-accurate Night Shift runbook. Stacked on #162. HOURLY_POLLING=OFF. Stage 605 PARKED_HUMAN. BOG CLOSED. No authority expansion.",
    acceptanceCriteria: [
      "pipeline happy path → DONE",
      "test/REVISE/hash/merge failure transitions",
      "sensitive class never auto-merges",
      "discovery perf measured",
      "runbook reflects implementation",
    ],
    authorityClass: "ORDINARY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: ["npm run smoke:rick-night-shift-pipeline-perf"],
    testResults: [
      { id: "pipeline-perf", passed: ok, detail: ok ? "PASS" : "FAIL" },
      { id: "bog", passed: bogClosed, detail: bogClosed ? "CLOSED" : "OPEN" },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: {
      ok: true,
      detail: "pipeline + perf + runbook + handoff ledger",
    },
    securityImpact: ["BOG CLOSED"],
    authorityImpact: ["No authority expansion"],
    receipts: [`diff ${diffHash}`, "PR #163"],
    knownLimitations: ["Merge parked pending #161/#162 + Origin token scope"],
    unresolvedWarnings: [],
    deterministicValidationPass: ok && bogClosed,
    scopeVerificationPass: true,
    requiredRegressionsPass: ok,
  });

  const review = await reviewWithSupervisor({ packet, fixture: false });
  if (review.provider !== "openai") {
    throw new Error(`provider=${review.provider}`);
  }
  const external = evaluateExternalPass({
    packet,
    review,
    currentDiffHash: diffHash,
  });
  await saveSupervisorReviewRecord(review.reviewId, {
    packetMeta: {
      stageId: packet.stageId,
      diffHash: packet.diffHash,
      changedFiles: packet.changedFiles,
      authorityClass: packet.authorityClass,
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
    BASE: base,
    PR: 163,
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
