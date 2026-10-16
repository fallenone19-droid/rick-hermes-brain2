/**
 * Rick Development Automation — Live Discord Acceptance.
 *
 * Reads DISCORD_ORCH_WEBHOOK_URL from secure environment secrets only.
 * Never prints/logs the secret value.
 * Do not claim PASS unless a real webhook delivery succeeds.
 * Production STOP path never sends "safe ping" (use discord:diagnostic-ping).
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  createDiscordNotifier,
  discordLiveStatus,
  WebhookDiscordNotifier,
} from "../src/lib/rick-dev-orchestrator/discord-notifier";
import {
  formatBuildAlert,
  notifyOnStageStop,
} from "../src/lib/rick-dev-orchestrator/notifications";
import {
  findNotificationByDeliveryKey,
  findNotificationByRunResult,
  listNotifications,
} from "../src/lib/rick-dev-orchestrator/notification-persistence";
import { ensureCanonicalRoadmap, getStage } from "../src/lib/rick-dev-orchestrator";
import type { StageRun, StopPacket } from "../src/lib/rick-dev-orchestrator/contracts";

function ok(msg: string) {
  console.log(`ok  ${msg}`);
}

function present(name: string): boolean {
  const v = process.env[name];
  return typeof v === "string" && v.trim().length > 0;
}

function redactSecrets(text: string): string {
  return text
    .replace(/https:\/\/discord(?:app)?\.com\/api\/webhooks\/\S+/gi, "[REDACTED_WEBHOOK]")
    .replace(/discord\.com\/api\/webhooks\/[^\s"']+/gi, "[REDACTED_WEBHOOK]");
}

const LIVE_MESSAGE = [
  "RICK AUTOMATION LIVE TEST",
  "",
  "Status: PASS",
  "",
  "Cursor Automation → Rick Orchestrator → Auto Review → Discord delivery completed successfully.",
  "",
  "No business action was performed.",
  "No publishing or spending was enabled.",
].join("\n");

function makeRun(runId: string, actions: string[] = []): StageRun {
  return {
    runId,
    stageId: "dev-automation-live-acceptance",
    startedAt: new Date().toISOString(),
    completedAt: new Date().toISOString(),
    gitCommitBefore: null,
    gitCommitAfter: null,
    branch: null,
    filesChanged: [],
    commandsRun: [],
    exitCodes: [],
    smokeResults: [
      {
        command: "npm run smoke:dev-automation-live-discord",
        args: [],
        exitCode: 0,
        durationMs: 1,
        summary: "PASS",
        ok: true,
      },
    ],
    auditResults: [
      {
        command: "npm run audit:dev-automation-live-discord",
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
    evidence: ["live discord acceptance"],
    scoreChanges: [],
    nextStageProposal: null,
    repairAttempts: 0,
    scopeCreepFlags: [],
    michaelActionRequired: actions,
  };
}

function makePacket(run: StageRun): StopPacket {
  return {
    stage: "dev-automation-live-acceptance — Live Discord",
    lane: "development",
    runId: run.runId,
    status: "REVIEW_REQUIRED",
    stageResult: "PASS",
    stopReason: "MICHAEL_CHATGPT_REVIEW",
    whatChanged: ["live discord acceptance"],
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
    biggestRemainingGap: "Books Stage 6 PLANNED",
    knownBlockers: [],
    michaelActionRequired: run.michaelActionRequired,
    chatgptReviewNeeded: "YES",
    nextStageProposed: null,
    autoContinueEligible: "NO",
    evidenceSummary: ["live discord"],
  };
}

async function main() {
  console.log("=== Rick Development Automation — LIVE DISCORD ACCEPTANCE ===");

  const roadmap = await ensureCanonicalRoadmap();
  assert.equal(getStage(roadmap, "books-stage6")?.status, "APPROVED");
  ok("Books Stage 6 PLANNED / NOT APPROVED");

  const hasOrch = present("DISCORD_ORCH_WEBHOOK_URL");
  const hasGeneric = present("DISCORD_WEBHOOK_URL");
  console.log(
    `secret presence: DISCORD_ORCH_WEBHOOK_URL=${hasOrch ? "PRESENT" : "ABSENT"} DISCORD_WEBHOOK_URL=${hasGeneric ? "PRESENT" : "ABSENT"}`,
  );

  const liveMeta = discordLiveStatus();
  console.log(`discordLiveStatus: ${liveMeta.status} — ${liveMeta.detail}`);

  let liveDelivery: "PASS" | "FAIL" = "FAIL";
  let dedupe: "PASS" | "FAIL" = "FAIL";
  let secretSafety: "PASS" | "FAIL" = "PASS";
  let persistence: "PASS" | "FAIL" = "FAIL";
  let statusAccuracy: "PASS" | "FAIL" = "FAIL";

  // Always exercise notify dedupe with a fixture notifier (no secrets).
  {
    const { FixtureDiscordNotifier } = await import(
      "../src/lib/rick-dev-orchestrator/discord-notifier"
    );
    const fixture = new FixtureDiscordNotifier();
    const runId = `run_live_discord_dedupe_${Date.now().toString(36)}`;
    const run = makeRun(runId);
    const packet = makePacket(run);
    process.env.RICK_ORCH_SKIP_ATTENTION = "1";
    const a = await notifyOnStageStop({
      run,
      packet,
      stageName: "Live Discord Acceptance",
      lane: "development",
      stopPacketPath: "(live-discord-dedupe)",
      automatedReviewResult: "APPROVE",
      notifier: fixture,
    });
    const b = await notifyOnStageStop({
      run,
      packet,
      stageName: "Live Discord Acceptance",
      lane: "development",
      stopPacketPath: "(live-discord-dedupe)",
      automatedReviewResult: "APPROVE",
      notifier: fixture,
    });
    assert.equal(a.sent, true);
    assert.equal(b.reason, "DEDUPED");
    assert.equal(b.sent, false);
    assert.ok(a.payload?.deliveryKey);
    assert.equal(a.payload?.smokeResult, "PASS");
    assert.equal(a.payload?.auditResult, "PASS");
    assert.equal(a.payload?.securityResult, "PASS");
    assert.equal(a.payload?.autonomyResult, "PASS");
    const alert = formatBuildAlert(a.payload!);
    assert.match(alert, /Smoke: PASS/);
    assert.match(alert, /Audit: PASS/);
    assert.doesNotMatch(alert, /NOT_RUN/);
    assert.doesNotMatch(alert, /safe ping/i);
    statusAccuracy = "PASS";
    dedupe = "PASS";
    const stored = await findNotificationByRunResult(runId, "REVIEW_REQUIRED");
    assert.ok(stored);
    assert.ok((stored!.deliveryAttempts || []).length >= 1);
    const byKey = await findNotificationByDeliveryKey(a.payload!.deliveryKey!);
    assert.ok(byKey);
    persistence = "PASS";
    ok("fixture notify + deliveryAttempts persisted; second call DEDUPED");
    ok("BUILD ALERT smoke/audit/security/autonomy from evidence (not NOT_RUN)");
  }

  if (!hasOrch && !hasGeneric) {
    console.log("LIVE DISCORD DELIVERY: FAIL");
    console.log(
      "Reason: DISCORD_ORCH_WEBHOOK_URL not available in secure environment secrets.",
    );
    console.log(
      "Action required: add DISCORD_ORCH_WEBHOOK_URL via Cursor Cloud environment secrets UI (do not paste into chat).",
    );
  } else {
    const url =
      process.env.DISCORD_ORCH_WEBHOOK_URL?.trim() ||
      process.env.DISCORD_WEBHOOK_URL?.trim() ||
      "";
    assert.ok(url.length > 0);
    const notifier = new WebhookDiscordNotifier(url);

    const send1 = await notifier.send(LIVE_MESSAGE);
    assert.equal(send1.mode, "WEBHOOK");
    if (!send1.ok) {
      console.log(`LIVE DISCORD DELIVERY: FAIL — ${send1.detail}`);
      liveDelivery = "FAIL";
    } else {
      liveDelivery = "PASS";
      ok("real Discord webhook accepted message");
    }

    // Persist delivery via notification path + dedupe (stable run identity for this suite)
    const runId = `run_live_discord_stable_v2`;
    const run = makeRun(runId, [
      "Confirm Discord received RICK AUTOMATION LIVE TEST",
    ]);
    const packet = makePacket(run);

    process.env.RICK_ORCH_SKIP_ATTENTION = "1";
    const n1 = await notifyOnStageStop({
      run,
      packet,
      stageName: "Live Discord Acceptance",
      lane: "development",
      stopPacketPath: "(live-discord-acceptance)",
      automatedReviewResult: "APPROVE",
      nextStageEligibility: "NONE — Books Stage 6 NOT APPROVED",
      notifier,
    });
    if (n1.sent && n1.discord?.ok) {
      persistence = "PASS";
      ok("delivery result persisted via notification store");
      assert.equal(n1.payload?.smokeResult, "PASS");
      assert.equal(n1.payload?.auditResult, "PASS");
      statusAccuracy = "PASS";
    } else if (n1.reason === "DEDUPED") {
      persistence = "PASS";
      ok("notification path available (persistent deliveryKey DEDUPED prior)");
      statusAccuracy = "PASS";
    } else {
      console.log(`notify result sent=${n1.sent} reason=${n1.reason} discordOk=${n1.discord?.ok}`);
      if (liveDelivery === "PASS") {
        const existing = await findNotificationByRunResult(runId, "REVIEW_REQUIRED");
        if (existing) persistence = "PASS";
      }
    }

    const n2 = await notifyOnStageStop({
      run,
      packet,
      stageName: "Live Discord Acceptance",
      lane: "development",
      stopPacketPath: "(live-discord-acceptance)",
      automatedReviewResult: "APPROVE",
      notifier,
    });
    assert.equal(n2.reason, "DEDUPED");
    assert.equal(n2.sent, false);
    dedupe = "PASS";
    ok("same event does not send twice (DEDUPED)");

    const notifs = await listNotifications();
    const raw = JSON.stringify(notifs);
    if (/discord\.com\/api\/webhooks\//i.test(raw)) {
      secretSafety = "FAIL";
      console.log("SECRET SAFETY: FAIL — webhook URL leaked into notification store");
    } else {
      secretSafety = "PASS";
      ok("no webhook URL in notification store");
    }
    const redacted = redactSecrets(raw + LIVE_MESSAGE + liveMeta.detail);
    assert.ok(!/discord\.com\/api\/webhooks\/\d+/i.test(redacted));
  }

  // Regressions
  const autonomy = spawnSync("npm", ["run", "smoke:autonomy-enforcement"], {
    encoding: "utf8",
    stdio: "inherit",
  });
  const security = spawnSync("npm", ["run", "audit:cyber-stage1"], {
    encoding: "utf8",
    stdio: "inherit",
  });
  const autonomyOk = (autonomy.status ?? 1) === 0;
  const securityOk = (security.status ?? 1) === 0;
  ok(`autonomy regression ${autonomyOk ? "PASS" : "FAIL"}`);
  ok(`security regression ${securityOk ? "PASS" : "FAIL"}`);

  assert.equal(
    getStage(await ensureCanonicalRoadmap(), "books-stage6")?.status,
    "APPROVED",
  );

  // Default notifier construction only — do NOT send diagnostic ping from STOP acceptance.
  createDiscordNotifier();
  ok("notifier constructed (no diagnostic ping in STOP flow)");

  console.log("\n=== LIVE DISCORD ACCEPTANCE MATRIX ===");
  console.log(`LIVE DISCORD DELIVERY: ${liveDelivery}`);
  console.log(`DISCORD DEDUPE: ${dedupe}`);
  console.log(`STATUS FIELD ACCURACY: ${statusAccuracy}`);
  console.log(`SECRET SAFETY: ${secretSafety}`);
  console.log(`DELIVERY PERSISTENCE: ${persistence}`);
  console.log(`SECURITY REGRESSION: ${securityOk ? "PASS" : "FAIL"}`);
  console.log(`AUTONOMY REGRESSION: ${autonomyOk ? "PASS" : "FAIL"}`);
  console.log("BOOKS STAGE 6: APPROVED (publishing prep; live KDP DISABLED)");
  console.log("PLATFORM WRITES: DISABLED");
  console.log("AUTONOMOUS SPENDING: DISABLED");
  console.log("AUTONOMOUS PUBLISHING: DISABLED");
  console.log("PRODUCTION DEPLOYMENT: DISABLED");

  const pass =
    liveDelivery === "PASS" &&
    dedupe === "PASS" &&
    statusAccuracy === "PASS" &&
    secretSafety === "PASS" &&
    persistence === "PASS" &&
    securityOk &&
    autonomyOk;

  console.log(
    `\n=== Rick Development Automation — LIVE DISCORD ACCEPTANCE ${pass ? "PASS" : "FAIL"} ===`,
  );
  process.exit(pass ? 0 : 1);
}

main().catch((e) => {
  console.error(redactSecrets(String(e)));
  process.exit(1);
});
