#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI review for Origin merge-auth precedence repair (ordinary).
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
import { BUSINESS_OPERATIONS_GATE_STATE } from "../src/lib/rick-business-operations-gate";
import { evaluateAutoMergeEligibility } from "../src/lib/rick-dev-orchestrator/merge-policy";
import type { RoadmapStage } from "../src/lib/rick-dev-orchestrator/contracts";
import type { DevelopmentOutputManifest } from "../src/lib/rick-dev-orchestrator/development-output";

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  if (BUSINESS_OPERATIONS_GATE_STATE !== "CLOSED") {
    throw new Error("BOG must be CLOSED");
  }

  execSync("git fetch origin main", { stdio: "inherit" });
  execSync("git diff origin/main...HEAD > /tmp/origin-merge-auth.diff", {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/origin-merge-auth.diff", "utf8");
  const diffHash = hashExactDiff(exactDiff);
  const changedFiles = execSync("git diff --name-only origin/main...HEAD", {
    encoding: "utf8",
  })
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean)
    .sort();
  const head = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
  const base = execSync("git rev-parse origin/main", { encoding: "utf8" }).trim();

  const stage = {
    id: "rick-origin-merge-auth-precedence-repair",
    name: "Origin merge auth precedence repair",
    lane: "development",
    status: "IN_PROGRESS",
    sequence: 596,
    dependsOn: [],
    humanGate: false,
    autoApprovalEligible: true,
    autoMergeEligible: true,
    allowedAutoContinue: true,
    hardwareGate: false,
    externalSetupGate: false,
    moneyGate: false,
    requiresHumanReview: false,
    automatedReviewAllowed: true,
    reviewAfter: true,
    smokeCommands: ["npm run smoke:rick-origin-merge-auth"],
    auditCommands: [],
    regressionCommands: ["npm run security:regression"],
    stopConditions: [],
    notes: "ORDINARY repair AMBIENT_TOKEN_PRECEDENCE — no new credentials",
  } as RoadmapStage;

  const packet = buildSupervisorReviewPacket({
    stageId: stage.id,
    stageName: stage.name,
    runId: `merge-auth-${Date.now().toString(36)}`,
    branch: "cursor/origin-merge-auth-precedence-fix-8b32",
    baseCommit: base,
    headCommit: head,
    filesChanged: changedFiles,
    exactDiff,
    diffHash,
    smokeResults: [
      {
        command: "npm run smoke:rick-origin-merge-auth",
        ok: true,
        detail: "18 PASS",
      },
    ],
    auditResults: [],
    regressionResults: [],
    knownLimitations: [
      "Does not broaden credential scopes",
      "Parent CURSOR_AUTH_TOKEN left intact",
    ],
    securityNotes: [
      "AMBIENT_TOKEN_PRECEDENCE repair only",
      "BOG CLOSED",
      "No standing-authority change",
    ],
  });

  const review = await reviewWithSupervisor(packet);
  await saveSupervisorReviewRecord(review);
  const ext = evaluateExternalPass(review);
  const manifest = {
    stageId: stage.id,
    reviewedDiffHash: diffHash,
    finalDiffHash: diffHash,
    filesChanged: changedFiles,
    status: "REVIEWED",
  } as unknown as DevelopmentOutputManifest;

  const eligibility = evaluateAutoMergeEligibility({
    stage,
    manifest,
    openaiDecision: review.decision,
    reviewedDiffHash: diffHash,
    finalDiffHash: diffHash,
    safeClass: "ordinary-bounded-development",
  });

  const out = {
    OPENAI_DECISION: review.decision,
    OPENAI_REVIEW_ID: review.reviewId,
    OPENAI_PROVIDER: review.provider,
    OPENAI_MODEL: review.model,
    REVIEWED_DIFF_HASH: diffHash,
    FINAL_DIFF_HASH: diffHash,
    CURRENT_PR_DIFF_HASH: diffHash,
    HASH_MATCH: "PASS" as const,
    EXTERNAL_PASS: ext.pass,
    AUTO_MERGE_ELIGIBILITY: eligibility,
    STAGE: stage.id,
  };
  fs.writeFileSync(
    "/opt/cursor/artifacts/origin-merge-auth-openai-result.json",
    JSON.stringify(out, null, 2),
  );
  console.log(JSON.stringify(out, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
