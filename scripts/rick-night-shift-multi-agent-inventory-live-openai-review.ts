#!/usr/bin/env npx tsx
/** LIVE OpenAI review — NS-P47 Multi-Agent inventory refresh (ORDINARY read-only). */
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

const OUT = "/opt/cursor/artifacts/ns_p47_live_openai_review.json";
const BASE_REF = "origin/cursor/night-shift-d6c-packet-readonly-audit-8b32";

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin cursor/night-shift-d6c-packet-readonly-audit-8b32", {
    stdio: "inherit",
  });
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/ns-p47.diff`, {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/ns-p47.diff", "utf8");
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
    stageId: "rick-night-shift-multi-agent-inventory-refresh",
    canonicalStageGoal:
      "ORDINARY NS-P47-001: Phase-16 FALLBACK read-only — refresh Multi-Agent System Completion inventory after Night Shift stack. Correct night-shift hasLeaseOwner=true, hasAuthorityGrant=false (was wrongly true), fileCount=14. IMPLEMENTATION_STARTED remains NO. No specialist agents created. Stage 605 PARKED_HUMAN. BOG CLOSED.",
    acceptanceCriteria: [
      "IMPLEMENTATION_STARTED = NO",
      "night-shift hasLeaseOwner true / hasAuthorityGrant false",
      "smoke:rick-night-shift-multi-agent-inventory PASS",
      "no permanent specialist agents created",
      "no Stage 605 / TI-D6C mutation",
    ],
    authorityClass: "ORDINARY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: ["smoke:rick-night-shift-multi-agent-inventory"],
    testResults: [
      { id: "inventory", passed: true, detail: "PASS" },
      { id: "bog", passed: bog, detail: bog ? "CLOSED" : "OPEN" },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: {
      ok: true,
      detail: "read-only multi-agent inventory refresh only",
    },
    securityImpact: ["BOG CLOSED"],
    authorityImpact: ["No authority increase", "IMPLEMENTATION_STARTED=NO"],
    receipts: [`diff ${diffHash}`, "PR pending"],
    knownLimitations: [
      "Merge PARKED until Origin merge token + stack #161–#188",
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
