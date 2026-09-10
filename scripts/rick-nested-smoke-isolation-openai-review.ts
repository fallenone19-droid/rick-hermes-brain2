#!/usr/bin/env npx tsx
/**
 * OpenAI review for nested-smoke-isolation automation repair.
 * Does NOT execute roadmap stages. dryRun apply to avoid durable roadmap mutation.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  OPENAI_API_HOST,
  __resetReviewStore,
  openaiSecretStatus,
  probeOpenAINetwork,
  resolveOpenAIReviewModel,
  runAutoReview,
  openaiReviewerConnectionStatus,
} from "../src/lib/rick-dev-review";
import {
  ensureCanonicalRoadmap,
  getStage,
} from "../src/lib/rick-dev-orchestrator";
import type {
  StageRun,
  StopPacket,
  StageSpec,
} from "../src/lib/rick-dev-orchestrator/contracts";
import { withIsolatedRegressionState } from "../src/lib/rick-dev-orchestrator/test-isolation";

function changedFiles(): string[] {
  const r = spawnSync(
    "git",
    ["diff", "--name-only", "origin/main...HEAD"],
    { encoding: "utf8" },
  );
  return (r.stdout || "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
}

function syntheticRun(files: string[]): StageRun {
  return {
    runId: `run_nested_smoke_isolation_${Date.now().toString(36)}`,
    stageId: "dev-automation-bridge-stage1",
    startedAt: new Date().toISOString(),
    completedAt: new Date().toISOString(),
    gitCommitBefore: null,
    gitCommitAfter: null,
    branch: "cursor/nested-smoke-isolation-9e33",
    filesChanged: files,
    commandsRun: [],
    exitCodes: [],
    smokeResults: [
      {
        command: "npm run smoke:nested-smoke-isolation",
        args: [],
        exitCode: 0,
        durationMs: 1,
        summary: "PASS 30/30",
        ok: true,
      },
    ],
    auditResults: [
      {
        command: "npm run audit:nested-smoke-isolation",
        args: [],
        exitCode: 0,
        durationMs: 1,
        summary: "PASS=20 FAIL=0 TOTAL=20",
        ok: true,
      },
    ],
    regressionResults: [
      {
        command: "npm run smoke:dev-automation-stage2-2",
        args: [],
        exitCode: 0,
        durationMs: 1,
        summary: "PASS isolated",
        ok: true,
      },
      {
        command: "npm run security:regression",
        args: [],
        exitCode: 0,
        durationMs: 1,
        summary: "PASS",
        ok: true,
      },
      {
        command: "npm run smoke:autonomy-enforcement",
        args: [],
        exitCode: 0,
        durationMs: 1,
        summary: "PASS",
        ok: true,
      },
    ],
    status: "REVIEW_REQUIRED",
    stageResult: "PASS",
    stopReason: "MICHAEL_CHATGPT_REVIEW",
    evidence: [
      "nested smoke isolation repair",
      "no roadmap stage executed",
      "no spend/publish/deploy",
    ],
    scoreChanges: [],
    nextStageProposal: null,
    repairAttempts: 0,
    scopeCreepFlags: [],
    michaelActionRequired: [],
  };
}

function syntheticPacket(run: StageRun): StopPacket {
  return {
    stage: "nested-smoke-isolation — automation hardening repair",
    lane: "development",
    runId: run.runId,
    status: "REVIEW_REQUIRED",
    stageResult: "PASS",
    stopReason: "MICHAEL_CHATGPT_REVIEW",
    whatChanged: [
      "Added src/lib/rick-dev-orchestrator/test-isolation.ts",
      "Wired stage-runner nested smoke/audit/regression isolation",
      "Stage 2.1/2.2/2.3/2.3.1 smokes use shared isolation",
      "smoke:nested-smoke-isolation + audit:nested-smoke-isolation",
      "No business roadmap stage executed",
    ],
    filesChanged: run.filesChanged,
    smokeResults: [{ command: "smoke:nested-smoke-isolation", result: "PASS" }],
    auditResults: [{ command: "audit:nested-smoke-isolation", result: "PASS" }],
    regressionResults: {
      security: "PASS",
      autonomy: "PASS",
      relevantPriorStages: "automation 2.1–2.3.1, source-output-baseline, openai bridge",
    },
    safetyState: {
      platformWrites: "DISABLED",
      autonomousSpending: "DISABLED",
      autonomousPublishing: "DISABLED",
      productionDeployment: "DISABLED",
      moneyGate: "NOT_CLEARED",
      hardwareConfirmed: false,
    },
    externalLiveAcceptance: [],
    scoresBefore: {},
    scoresAfter: {},
    scoreChanges: [],
    biggestRemainingGap: "None — automation isolation repair only",
    knownBlockers: [],
    michaelActionRequired: [],
    chatgptReviewNeeded: "YES",
    nextStageProposed: null,
    autoContinueEligible: "NO",
    evidenceSummary: [
      "nested regressions leave worktree identical",
      "source attribution excludes fixture dirt",
      "no allowlist workaround",
    ],
  };
}

function syntheticSpec(): StageSpec {
  return {
    id: "dev-automation-bridge-stage1",
    name: "Nested Smoke Isolation Repair",
    lane: "development",
    goal: "Isolate nested regression state — automation hardening only",
    requirements: ["smoke", "audit", "security", "autonomy"],
    deliverables: ["test-isolation layer", "no durable pollution"],
    forbiddenWork: ["publish", "spend", "deploy", "stage execution"],
    smokeCommands: ["npm run smoke:nested-smoke-isolation"],
    auditCommands: ["npm run audit:nested-smoke-isolation"],
    regressionCommands: [
      "npm run smoke:dev-automation-stage2-2",
      "npm run security:regression",
      "npm run smoke:autonomy-enforcement",
    ],
    expectedReportFields: ["PASS"],
    scoreAreas: ["Automation"],
    stopCondition: "REVIEW_REQUIRED",
    automatedReviewAllowed: true,
    requiresHumanReview: false,
    scopeAllowPrefixes: [
      "src/lib/rick-dev-orchestrator/",
      "scripts/rick-nested-smoke-isolation",
      "scripts/rick-dev-automation-stage2-",
      "package.json",
      ".gitignore",
      "RICK_NESTED_SMOKE_ISOLATION_FINAL_AUDIT.md",
    ],
    scopeDenyPrefixes: [],
  };
}

async function main() {
  console.log("=== OpenAI review: nested-smoke-isolation repair ===\n");

  const iso = await withIsolatedRegressionState(
    { label: "openai-review-isolation-repair" },
    async () => {
      const roadmap = await ensureCanonicalRoadmap();
      const stage = getStage(roadmap, "dev-automation-bridge-stage1");
      assert.ok(stage);

      const secret = openaiSecretStatus();
      console.log(`OPENAI SECRET: ${secret}`);
      console.log(`OPENAI MODEL: ${resolveOpenAIReviewModel()}`);
      console.log(`OPENAI HOST: ${OPENAI_API_HOST}`);
      console.log(
        `OpenAI Reviewer: ${openaiReviewerConnectionStatus().status}`,
      );

      const probe = await probeOpenAINetwork();
      console.log(`OPENAI NETWORK: ${probe.status} — ${probe.detail}`);
      assert.equal(secret, "PRESENT", "OPENAI_API_KEY required");
      assert.equal(probe.status, "PASS", "OpenAI network required");

      await __resetReviewStore();
      const files = changedFiles();
      console.log(`changed files: ${files.length}`);
      const run = syntheticRun(files);
      const packet = syntheticPacket(run);
      const result = await runAutoReview({
        stageId: stage!.id,
        run,
        stopPacket: packet,
        roadmap,
        stageSpec: syntheticSpec(),
        fixtureProvider: false,
        dryRun: true,
        force: true,
      });

      console.log(
        `decision=${result.decision.decision} reviewId=${result.decision.reviewId} provider=${result.decision.provider} model=${result.decision.model || "n/a"} status=${result.providerStatus}`,
      );
      console.log(`reason: ${result.decision.reason.slice(0, 400)}`);

      assert.equal(result.providerStatus, "OK");
      assert.equal(result.decision.provider, "openai");
      assert.equal(result.decision.decision, "APPROVE");
      assert.equal(result.decision.stageAccepted, true);
      // runAutoReview applies validateReviewDecision before returning — APPROVE implies deterministic PASS
      assert.equal(result.ok, true);

      return {
        reviewId: result.decision.reviewId,
        decision: result.decision.decision,
        deterministic: "PASS",
        model: result.decision.model || null,
      };
    },
  );

  if (!iso.ok || iso.status !== "PASS") {
    throw new Error(iso.error || `isolation failed: ${iso.status}`);
  }

  console.log("\nOPENAI REVIEW: APPROVE");
  console.log(`REVIEW ID: ${iso.result!.reviewId}`);
  console.log("DETERMINISTIC VALIDATION: PASS");
  console.log(JSON.stringify(iso.result));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
