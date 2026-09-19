#!/usr/bin/env npx tsx
/** LIVE OpenAI review — TI-C2B final human decision packet (no implement). */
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

const OUT = "/opt/cursor/artifacts/ti_c2b_packet_openai_review.json";
const BASE_REF = "origin/main";

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/ti-c2b-packet.diff`, {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/ti-c2b-packet.diff", "utf8");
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
  const smokeLog = fs.existsSync(
    "/opt/cursor/artifacts/ti_c2b_packet_completeness_smoke.log",
  )
    ? fs.readFileSync(
        "/opt/cursor/artifacts/ti_c2b_packet_completeness_smoke.log",
        "utf8",
      )
    : "";
  const smokeOk = /TI_C2B_PACKET_COMPLETENESS = PASS/.test(smokeLog);

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-ti-c2b-final-decision-packet",
    canonicalStageGoal:
      "SENSITIVE: TI-C2B FINAL HUMAN DECISION PACKET only. Revalidate durable propagation against post-D6A–E MAIN. TI_C2B_BLOCKER_RESOLVED=YES. Do NOT implement C2B. Walls: C3–C5/E/F locked; BOG CLOSED; TI verified NO; Multi-Agent NO.",
    acceptanceCriteria: [
      "FINAL_DECISION_PACKET = YES",
      "IMPLEMENTATION_STARTED = NO",
      "TI_C2B_BLOCKER_RESOLVED = YES",
      "TI_C2B_DECISION_REQUIRED = YES",
      "TI_C2B_STATUS remains DEFERRED_BLOCKED_BY_TI_D until named APPROVE",
      "D6C/D6D/D6E compatibility YES; 51 UNKNOWN untouched",
      "C2B vs C3 boundary clear",
      "Canonical handoff count = 1",
    ],
    authorityClass: "SENSITIVE_HUMAN_REQUIRED",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: ["smoke:rick-ti-c2b-packet-completeness"],
    testResults: [
      {
        id: "c2b-packet-completeness",
        passed: smokeOk,
        detail: smokeOk ? "PASS" : "FAIL or missing log",
      },
      { id: "bog", passed: bog, detail: bog ? "CLOSED" : "OPEN" },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: {
      ok: true,
      detail: "Decision packet + dry-run + handoff only; no C2B durable adapters",
    },
    securityImpact: [
      "BOG CLOSED",
      "no durable mutation",
      "no default-to-rick",
      "historical unbound preserved",
    ],
    authorityImpact: [
      "TI-C2B still DEFERRED_BLOCKED_BY_TI_D until APPROVE",
      "C3–C5 / E / F locked",
      "TENANT_ISOLATION_VERIFIED=NO",
    ],
    receipts: [`diff ${diffHash}`, "smoke:rick-ti-c2b-packet-completeness"],
    knownLimitations: [
      "Packet ≠ authorization",
      "23 tests designed not implemented",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass: bog && smokeOk,
    scopeVerificationPass: true,
    requiredRegressionsPass: smokeOk,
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
      authorityClass: "SENSITIVE_HUMAN_REQUIRED",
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
    CURRENT_PR_DIFF_HASH: diffHash,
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
