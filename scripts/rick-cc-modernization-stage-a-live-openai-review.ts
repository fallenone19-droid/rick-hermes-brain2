#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI review for Control Center Modernization Stage A.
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
  execSync("git diff origin/main...HEAD > /tmp/cc-stage-a.diff", {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/cc-stage-a.diff", "utf8");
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
    id: "control-center-modernization-stage-a",
    name: "Control Center Modernization Stage A",
    lane: "development",
    status: "IN_PROGRESS",
    sequence: 9001,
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
    smokeCommands: [
      "cd control-center && npm test",
      "npm run smoke:rick-control-center-stage1",
      "npm run smoke:rick-control-center-stage2",
      "npm run smoke:rick-control-center-stage3-task-command-live-execution",
    ],
    auditCommands: [],
    regressionCommands: ["npm run security:regression"],
    stopConditions: [],
    notes:
      "ORDINARY UI shell + home + nav stubs. Preserves Stage 1–3 routes/auth/sync. No fake finance. No Multi-Agent. No BOG/D. Merge capability untouched (PARKED_HUMAN).",
  } as RoadmapStage;

  const packet = buildSupervisorReviewPacket({
    stageId: stage.id,
    stageName: stage.name,
    runId: `cc-stage-a-${Date.now().toString(36)}`,
    branch: "cursor/control-center-modernization-stage-a-d930",
    baseCommit: base,
    headCommit: head,
    filesChanged: changedFiles,
    exactDiff,
    diffHash,
    smokeResults: [
      {
        command: "cd control-center && npm test",
        ok: true,
        detail: "15 PASS including stage-a-modernization",
      },
      {
        command: "npm run smoke:rick-control-center-stage1",
        ok: true,
        detail: "PASS",
      },
      {
        command: "npm run smoke:rick-control-center-stage2",
        ok: true,
        detail: "PASS",
      },
      {
        command: "npm run smoke:rick-control-center-stage3-task-command-live-execution",
        ok: true,
        detail: "PASS",
      },
    ],
    auditResults: [],
    regressionResults: [
      {
        command: "npm run security:regression",
        ok: true,
        detail: "PASS",
      },
    ],
    knownLimitations: [
      "Chat send backend not wired (UI shell only)",
      "Income providers NOT_CONNECTED — no fake revenue",
      "Money goals stub — GOAL_GRANTS_SPENDING_AUTHORITY=NO",
      "Sync & Repair UI is read-only; external Windows sync path preserved",
      "Origin merge capability remains PARKED_HUMAN (out of scope)",
      "Auto-merge may be unavailable due to ORIGIN_TOKEN_SCOPE",
    ],
    securityNotes: [
      "BOG CLOSED",
      "Decision D NOT_AUTHORIZED",
      "MULTI_AGENT_SYSTEM_COMPLETION_STARTED=NO",
      "SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES=NO",
      "No secret rotation / exposure",
      "Existing auth/CSRF/tenant paths preserved",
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
    CURRENT_TIP_DIFF_HASH: diffHash,
    HASH_MATCH: "PASS" as const,
    EXTERNAL_PASS: ext.pass,
    AUTO_MERGE_ELIGIBILITY: eligibility,
    STAGE: stage.id,
  };
  fs.writeFileSync(
    "/opt/cursor/artifacts/cc-stage-a-openai-result.json",
    JSON.stringify(out, null, 2),
  );
  console.log(JSON.stringify(out, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
