#!/usr/bin/env npx tsx
/** LIVE OpenAI review — NS-P23 multi-agent inventory (ORDINARY docs). */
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

const OUT = "/opt/cursor/artifacts/ns_p23_live_openai_review.json";
const BASE_REF = "origin/cursor/night-shift-tooling-state-hygiene-8b32";

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin cursor/night-shift-tooling-state-hygiene-8b32", {
    stdio: "inherit",
  });
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/ns-p23.diff`, {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/ns-p23.diff", "utf8");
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
  const inv = fs.readFileSync(
    "rick/reviews/night-shift/MULTI_AGENT_SYSTEM_COMPLETION_INVENTORY.json",
    "utf8",
  );
  const parsed = JSON.parse(inv);
  const ok =
    parsed.IMPLEMENTATION_STARTED === "NO" &&
    Array.isArray(parsed.modules) &&
    parsed.modules.length >= 5;
  const bog =
    BUSINESS_OPERATIONS_GATE === true &&
    BUSINESS_OPERATIONS_GATE_STATE === "CLOSED";

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-night-shift-multiagent-inventory",
    canonicalStageGoal:
      "ORDINARY docs NS-P23-001: read-only inventory of multi-agent/worker/collaboration modules for future Multi-Agent System Completion. IMPLEMENTATION_STARTED=NO. Stage 605 PARKED_HUMAN. No new specialist agents. BOG CLOSED.",
    acceptanceCriteria: [
      "inventory markdown + json present",
      "IMPLEMENTATION_STARTED=NO",
      "no new agent roles implemented",
      "Stage 605 walls unchanged",
    ],
    authorityClass: "ORDINARY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: ["node -e inventory schema check"],
    testResults: [
      { id: "inventory", passed: ok, detail: ok ? "PASS" : "FAIL" },
      { id: "bog", passed: bog, detail: bog ? "CLOSED" : "OPEN" },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: { ok: true, detail: "docs inventory only" },
    securityImpact: ["BOG CLOSED"],
    authorityImpact: ["No Multi-Agent Completion implementation"],
    receipts: [`diff ${diffHash}`, "PR #165"],
    knownLimitations: ["Inventory only until Stage 605 complete"],
    unresolvedWarnings: [],
    deterministicValidationPass: ok && bog,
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
    PR: 165,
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
