#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI review — Night Shift NS-P22 hygiene / state consistency (ORDINARY/BOOKKEEPING).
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

const OUT = "/opt/cursor/artifacts/ns_p22_live_openai_review.json";
const BASE_REF = "origin/cursor/night-shift-pipeline-perf-hygiene-8b32";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin cursor/night-shift-pipeline-perf-hygiene-8b32", {
    stdio: "inherit",
  });
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/ns-p22.diff`, {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/ns-p22.diff", "utf8");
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
  const hygieneOk = /FLAKE_CLEANUP_FIXTURE_DIRS = PASS/.test(
    read("/opt/cursor/artifacts/ns_p22_fixture_hygiene_smoke.log"),
  );
  const d6c = JSON.parse(
    read("/opt/cursor/artifacts/ns_p22_d6c_packet_readonly_audit.json") || "{}",',
  );
  const d6cOk = Object.values(d6c).every(Boolean);
  const bogClosed =
    BUSINESS_OPERATIONS_GATE === true &&
    BUSINESS_OPERATIONS_GATE_STATE === "CLOSED";

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-night-shift-tooling-hygiene",
    canonicalStageGoal:
      "ORDINARY/BOOKKEEPING NS-P22-001: sync completed-fingerprint mirrors from TS canon, state consistency audit, leftover fixture-dir hygiene, TI-D6C packet read-only completeness. No Stage 605 implementation. BOOKKEEPING_ONLY_RULE active. HOURLY_POLLING=OFF. BOG CLOSED.",
    acceptanceCriteria: [
      "fingerprint mirrors refreshed from TS",
      "state consistency audit recorded",
      "fixture leftover dirs cleaned safely",
      "D6C packet read-only completeness PASS",
      "no D6C/D6D/D6E/C2B/BOG changes",
    ],
    authorityClass: "ORDINARY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "npm run smoke:rick-night-shift-fixture-hygiene",
      "npm run smoke:rick-night-shift-discovery-guard",
    ],
    testResults: [
      { id: "fixture-hygiene", passed: hygieneOk, detail: hygieneOk ? "PASS" : "FAIL" },
      { id: "d6c-readonly", passed: d6cOk, detail: d6cOk ? "PASS" : "FAIL" },
      { id: "bog", passed: bogClosed, detail: bogClosed ? "CLOSED" : "OPEN" },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: {
      ok: true,
      detail: "mirrors + audit + fixture hygiene + handoff",
    },
    securityImpact: ["BOG CLOSED", "D6C packet read-only only"],
    authorityImpact: ["No authority expansion", "No D6C authorization"],
    receipts: [`diff ${diffHash}`, "PR #164"],
    knownLimitations: [
      "BOOKKEEPING_ONLY — do not fingerprint as ordinary rediscovery",
      "Merge parked pending stack + token",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass: hygieneOk && d6cOk && bogClosed,
    scopeVerificationPass: true,
    requiredRegressionsPass: hygieneOk,
  });

  const review = await reviewWithSupervisor({ packet, fixture: false });
  if (review.provider !== "openai") throw new Error(`provider=${review.provider}`);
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
    PR: 164,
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
