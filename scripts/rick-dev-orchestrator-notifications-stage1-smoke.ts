/**
 * Development Orchestrator Notifications Stage 1 — smoke.
 * Uses temp RICK_ORCH_MEMORY_DIR. Does not touch .hermes/development/ runs.
 * Adapted to contracts StageRun (runId/stageId/status).
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  shouldNotify,
  notifyOnStageStop,
  formatNotificationMessage,
  listNotifications,
  NOTIFY_STOP_RESULTS,
  FixtureDiscordNotifier,
} from "../src/lib/rick-dev-orchestrator";
import type { StageRun, StopPacket } from "../src/lib/rick-dev-orchestrator/contracts";
import type { NotifyStopResult } from "../src/lib/rick-dev-orchestrator/notification-types";

function ok(label: string) {
  console.log(`ok  ${label}`);
}

function emptyCommands(okCmd = true) {
  return [
    {
      command: "fixture:cmd",
      args: [],
      exitCode: okCmd ? 0 : 1,
      durationMs: 1,
      summary: okCmd ? "PASS" : "FAIL",
      ok: okCmd,
    },
  ];
}

function baseRun(
  partial: Partial<StageRun> & Pick<StageRun, "runId" | "stageId" | "status">,
): StageRun {
  return {
    startedAt: new Date().toISOString(),
    completedAt: new Date().toISOString(),
    gitCommitBefore: null,
    gitCommitAfter: null,
    branch: "cursor/dev-automation-bridge-stage1-7ebb",
    filesChanged: [],
    commandsRun: [],
    exitCodes: [],
    smokeResults: emptyCommands(true),
    auditResults: emptyCommands(true),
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
    stageResult: null,
    stopReason: null,
    evidence: [],
    scoreChanges: [],
    nextStageProposal: null,
    repairAttempts: 0,
    scopeCreepFlags: [],
    michaelActionRequired: [],
    ...partial,
  };
}

function packetFor(
  run: StageRun,
  status: StageRun["status"],
  stopReason: string,
): StopPacket {
  return {
    stage: run.stageId,
    lane: "development",
    runId: run.runId,
    status,
    stageResult: run.stageResult,
    stopReason,
    whatChanged: [],
    filesChanged: [],
    smokeResults: run.smokeResults.map((r) => ({
      command: r.command,
      result: r.ok ? "PASS" : "FAIL",
    })),
    auditResults: run.auditResults.map((r) => ({
      command: r.command,
      result: r.ok ? "PASS" : "FAIL",
    })),
    regressionResults: {
      security: "PASS",
      autonomy: "PASS",
      relevantPriorStages: "n/a",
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
    michaelActionRequired: run.michaelActionRequired.length
      ? run.michaelActionRequired
      : ["NONE"],
    chatgptReviewNeeded:
      status === "REVIEW_REQUIRED" ? "YES" : "NO",
    nextStageProposed: null,
    autoContinueEligible: "NO",
    evidenceSummary: [],
  };
}

async function main() {
  console.log("=== Dev Orchestrator Notifications Stage 1 smoke ===\n");

  const mem = mkdtempSync(path.join(tmpdir(), "rick-orch-notif-"));
  process.env.RICK_ORCH_MEMORY_DIR = mem;
  process.env.RICK_ORCH_SKIP_ATTENTION = "1";
  process.env.RICK_ORCH_DISCORD_MODE = "fixture";

  const fixture = new FixtureDiscordNotifier();

  // Silent while RUNNING
  const running = baseRun({
    runId: "run_books_test_1",
    stageId: "books-stage-x",
    status: "RUNNING",
    completedAt: null,
  });
  assert.equal(shouldNotify(running).notify, false);
  assert.equal(shouldNotify(running).reason, "SILENT_RUNNING");
  const rRunning = await notifyOnStageStop({
    run: running,
    stageName: "Books Stage X",
    lane: "books",
    notifier: fixture,
  });
  assert.equal(rRunning.sent, false);
  assert.equal(rRunning.silent, true);
  assert.equal((await listNotifications()).length, 0);
  ok("silent while RUNNING");

  // Silent on ordinary PASS
  const pass = baseRun({
    runId: "run_books_test_2",
    stageId: "books-stage-x",
    status: "PASS",
    stageResult: "PASS",
    stopReason: "ONE_STAGE_DEFAULT",
  });
  assert.equal(shouldNotify(pass).reason, "SILENT_NON_STOP");
  assert.equal(
    (
      await notifyOnStageStop({
        run: pass,
        packet: packetFor(pass, "PASS", "ONE_STAGE_DEFAULT"),
        stageName: "Books Stage X",
        lane: "books",
        notifier: fixture,
      })
    ).sent,
    false,
  );
  ok("silent on PASS (non-stop)");

  const stopCases: Array<{
    result: NotifyStopResult;
    status: StageRun["status"];
    stopReason: string;
    michael?: string[];
  }> = [
    {
      result: "REVIEW_REQUIRED",
      status: "REVIEW_REQUIRED",
      stopReason: "MICHAEL_CHATGPT_REVIEW",
    },
    { result: "FAIL", status: "FAIL", stopReason: "SMOKE_FAILED" },
    { result: "BLOCKED", status: "BLOCKED", stopReason: "STAGE_NOT_APPROVED" },
    {
      result: "EXTERNAL_SETUP_REQUIRED",
      status: "BLOCKED",
      stopReason: "EXTERNAL_SETUP_REQUIRED",
    },
    {
      result: "MONEY_GATE",
      status: "BLOCKED",
      stopReason: "INFRASTRUCTURE_MONEY_GATE_NOT_CLEARED",
    },
    {
      result: "HARDWARE_GATE",
      status: "BLOCKED",
      stopReason: "HARDWARE_NOT_CONFIRMED",
    },
    {
      result: "HUMAN_ACTION_REQUIRED",
      status: "PASS",
      stopReason: "ONE_STAGE_DEFAULT",
      michael: ["Approve next stage in ChatGPT"],
    },
  ];

  for (const c of stopCases) {
    assert.ok(
      (NOTIFY_STOP_RESULTS as readonly string[]).includes(c.result),
      c.result,
    );
    const run = baseRun({
      runId: `run_stop_${c.result}`,
      stageId: `stage-${c.result.toLowerCase()}`,
      status: c.status,
      stageResult: c.status === "FAIL" ? "FAIL" : c.status === "BLOCKED" ? "BLOCKED" : "PASS",
      stopReason: c.stopReason as StageRun["stopReason"],
      smokeResults: emptyCommands(c.result !== "FAIL"),
      michaelActionRequired: c.michael || [],
    });
    const packet = packetFor(run, c.status, c.stopReason);
    if (c.michael) packet.michaelActionRequired = c.michael;
    const stopPath = path.join(mem, `${c.result}-STOP.md`);
    const res = await notifyOnStageStop({
      run,
      packet,
      stageName: `Stage ${c.result}`,
      lane: "development",
      stopPacketPath: stopPath,
      notifier: fixture,
    });
    assert.equal(res.sent, true, c.result);
    assert.ok(res.payload);
    assert.equal(res.payload!.stage, `Stage ${c.result}`);
    assert.equal(res.payload!.result, c.result);
    assert.equal(res.payload!.stopReason, c.stopReason);
    assert.equal(res.payload!.smokeResult, c.result === "FAIL" ? "FAIL" : "PASS");
    assert.equal(res.payload!.auditResult, "PASS");
    assert.equal(res.payload!.securityResult, "PASS");
    assert.equal(res.payload!.autonomyResult, "PASS");
    assert.equal(typeof res.payload!.chatgptReviewNeeded, "boolean");
    assert.equal(res.payload!.stopPacketPath, stopPath);
    const msg = formatNotificationMessage(res.payload!);
    assert.match(msg, /stage:/);
    assert.match(msg, /result:/);
    assert.match(msg, /stop reason:/);
    assert.match(msg, /smoke:/);
    assert.match(msg, /audit:/);
    assert.match(msg, /security:/);
    assert.match(msg, /autonomy:/);
    assert.match(msg, /ChatGPT review needed:/);
    assert.match(msg, /STOP packet:/);

    const again = await notifyOnStageStop({
      run,
      packet,
      stageName: `Stage ${c.result}`,
      lane: "development",
      stopPacketPath: stopPath,
      notifier: fixture,
    });
    assert.equal(again.reason, "DEDUPED");
    assert.equal(again.sent, false);
  }
  ok("all STOP results notify with full payload + dedupe");

  const all = await listNotifications();
  assert.equal(all.length, stopCases.length);
  ok(`inbox has ${all.length} notifications`);

  const storeFile = path.join(mem, "rick-dev-orchestrator-notifications.json");
  assert.ok(existsSync(storeFile));
  const raw = readFileSync(storeFile, "utf8");
  assert.ok(!raw.includes("ya29."));
  assert.ok(!raw.includes("client_secret"));
  assert.ok(!raw.includes("DISCORD_BOT_TOKEN"));
  ok("isolated memory store; no secret leakage markers");

  try {
    rmSync(mem, { recursive: true, force: true });
  } catch {
    /* */
  }

  console.log("\n=== Dev Orchestrator Notifications Stage 1 smoke PASS ===");
  console.log("INTEGRATED: books-stage4 base (contracts StageRun)");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
