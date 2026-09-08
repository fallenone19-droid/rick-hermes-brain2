/**
 * Development Orchestrator Notifications Stage 2 — Discord delivery smoke.
 * Fixture delivery PASS by default. Live Discord = NOT VERIFIED unless webhook set.
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  notifyOnStageStop,
  formatBuildAlert,
  listNotifications,
  FixtureDiscordNotifier,
  createDiscordNotifier,
  discordLiveStatus,
} from "../src/lib/rick-dev-orchestrator";
import type { StageRun, StopPacket } from "../src/lib/rick-dev-orchestrator/contracts";

function ok(label: string) {
  console.log(`ok  ${label}`);
}

function baseRun(): StageRun {
  return {
    runId: "run_notif_stage2_1",
    stageId: "dev-automation-bridge-stage1",
    startedAt: new Date().toISOString(),
    completedAt: new Date().toISOString(),
    gitCommitBefore: null,
    gitCommitAfter: null,
    branch: "cursor/dev-automation-bridge-stage1-7ebb",
    filesChanged: [],
    commandsRun: [],
    exitCodes: [],
    smokeResults: [
      {
        command: "fixture:smoke",
        args: [],
        exitCode: 0,
        durationMs: 1,
        summary: "PASS",
        ok: true,
      },
    ],
    auditResults: [
      {
        command: "fixture:audit",
        args: [],
        exitCode: 0,
        durationMs: 1,
        summary: "PASS",
        ok: true,
      },
    ],
    regressionResults: [
      {
        command: "npm run audit:cyber-stage1",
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
    evidence: [],
    scoreChanges: [],
    nextStageProposal: null,
    repairAttempts: 0,
    scopeCreepFlags: [],
    michaelActionRequired: ["Paste STOP PACKET to ChatGPT"],
  };
}

function packet(run: StageRun): StopPacket {
  return {
    stage: "Rick Development Automation Bridge Stage 1",
    lane: "development",
    runId: run.runId,
    status: "REVIEW_REQUIRED",
    stageResult: "PASS",
    stopReason: "MICHAEL_CHATGPT_REVIEW",
    whatChanged: ["notifications stage 2"],
    filesChanged: [],
    smokeResults: [{ command: "fixture:smoke", result: "PASS" }],
    auditResults: [{ command: "fixture:audit", result: "PASS" }],
    regressionResults: {
      security: "PASS",
      autonomy: "PASS",
      relevantPriorStages: "books-stage4",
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
    biggestRemainingGap: "n/a",
    knownBlockers: [],
    michaelActionRequired: ["Paste STOP PACKET to ChatGPT"],
    chatgptReviewNeeded: "YES",
    nextStageProposed: null,
    autoContinueEligible: "NO",
    evidenceSummary: [],
  };
}

async function main() {
  console.log("=== Dev Orchestrator Notifications Stage 2 smoke ===\n");

  const mem = mkdtempSync(path.join(tmpdir(), "rick-orch-notif2-"));
  process.env.RICK_ORCH_MEMORY_DIR = mem;
  process.env.RICK_ORCH_SKIP_ATTENTION = "1";
  // Force fixture for deterministic smoke (do not use live webhook in CI)
  process.env.RICK_ORCH_DISCORD_MODE = "fixture";
  delete process.env.DISCORD_WEBHOOK_URL;
  delete process.env.DISCORD_ORCH_WEBHOOK_URL;

  const fixture = new FixtureDiscordNotifier();
  const run = baseRun();
  const p = packet(run);
  const stopPath = path.join(mem, "stage2-STOP.md");

  const payloadPreview = {
    stage: p.stage,
    result: "REVIEW_REQUIRED" as const,
    stopReason: p.stopReason,
    smokeResult: "PASS" as const,
    auditResult: "PASS" as const,
    securityResult: "PASS" as const,
    autonomyResult: "PASS" as const,
    chatgptReviewNeeded: true,
    stopPacketPath: stopPath,
    stageRunId: run.runId,
    notifiedAt: new Date().toISOString(),
    automatedReviewResult: "PENDING",
    humanActionRequired: true,
    branch: run.branch,
    lane: "development",
    stageResult: "PASS",
    nextStageEligibility: "autoContinue=NO; next=none",
  };
  const alert = formatBuildAlert(payloadPreview);
  assert.match(alert, /RICK BUILD ALERT/);
  assert.match(alert, /Stage:/);
  assert.match(alert, /Result:/);
  assert.match(alert, /Status: REVIEW_REQUIRED/);
  assert.match(alert, /Smoke: PASS/);
  assert.match(alert, /Audit: PASS/);
  assert.match(alert, /Security: PASS/);
  assert.match(alert, /Autonomy: PASS/);
  assert.match(alert, /Automated review:/);
  assert.match(alert, /Human action required: YES/);
  assert.match(alert, /Next stage eligibility:/);
  assert.match(alert, /STOP packet:/);
  ok("formatBuildAlert shape");

  const testMsg = "RICK AUTOMATION TEST — fixture only (not live Discord)";
  const testSend = await fixture.send(testMsg);
  assert.equal(testSend.ok, true);
  assert.equal(testSend.mode, "FIXTURE");
  assert.ok(fixture.sent.includes(testMsg));
  ok("fixture test message PASS");

  const res = await notifyOnStageStop({
    run,
    packet: p,
    stageName: p.stage,
    lane: "development",
    stopPacketPath: stopPath,
    automatedReviewResult: "PENDING",
    notifier: fixture,
  });
  assert.equal(res.sent, true);
  assert.ok(res.discord);
  assert.equal(res.discord!.mode, "FIXTURE");
  assert.equal(res.discord!.ok, true);
  assert.ok(fixture.sent.some((m) => m.includes("RICK BUILD ALERT")));
  ok("notifyOnStageStop Discord fixture delivery PASS");

  const all = await listNotifications();
  assert.equal(all.length, 1);
  assert.ok(all[0].deliveryAttempts?.length);
  assert.equal(all[0].deliveryAttempts![0].mode, "FIXTURE");
  assert.equal(all[0].deliveryAttempts![0].ok, true);
  ok("deliveryAttempts persisted");

  // Bot-token-only path reports GATEWAY_UNAVAILABLE (no fake live PASS)
  delete process.env.RICK_ORCH_DISCORD_MODE;
  process.env.DISCORD_BOT_TOKEN = "redacted-test-token-not-real";
  const gatewayNotifier = createDiscordNotifier();
  const gateway = await gatewayNotifier.send("should not deliver");
  assert.equal(gateway.ok, false);
  assert.equal(gateway.mode, "GATEWAY_UNAVAILABLE");
  delete process.env.DISCORD_BOT_TOKEN;
  process.env.RICK_ORCH_DISCORD_MODE = "fixture";
  ok("bot-token-only → GATEWAY_UNAVAILABLE (not fake PASS)");

  const live = discordLiveStatus();
  const webhookConfigured = Boolean(
    process.env.DISCORD_WEBHOOK_URL || process.env.DISCORD_ORCH_WEBHOOK_URL,
  );
  // After we deleted webhook env and forced fixture earlier — live not verified
  assert.equal(webhookConfigured, false);
  console.log(`\nDiscord live status: FIXTURE (default)`);
  console.log(
    `Live Discord: NOT VERIFIED (no DISCORD_WEBHOOK_URL / DISCORD_ORCH_WEBHOOK_URL)`,
  );
  console.log(`discordLiveStatus: ${live.status} — ${live.detail}`);
  ok("live Discord NOT VERIFIED without webhook");

  const storeFile = path.join(mem, "rick-dev-orchestrator-notifications.json");
  assert.ok(existsSync(storeFile));
  const raw = readFileSync(storeFile, "utf8");
  assert.ok(!raw.includes("redacted-test-token"));
  assert.ok(!raw.includes("webhook"));
  ok("no secrets in notification store");

  try {
    rmSync(mem, { recursive: true, force: true });
  } catch {
    /* */
  }

  console.log("\n=== Dev Orchestrator Notifications Stage 2 smoke PASS ===");
  console.log("FIXTURE delivery: PASS");
  console.log("Live Discord: NOT VERIFIED");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
