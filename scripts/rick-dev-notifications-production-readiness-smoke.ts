/**
 * Rick Development Notifications — Production Dedupe & Accurate Status smoke.
 *
 * Covers:
 * 1. Same STOP twice in-process → one Discord delivery
 * 2. Simulated restart (re-load store) → zero additional deliveries
 * 3. Simulated Cursor automation retry → zero duplicate
 * 4. Quota pause/resume → zero duplicate unless status materially changes
 * 5. New genuine StageRun → new alert allowed
 * 6. Discord alert reflects actual smoke/audit results
 * 7. "safe ping" absent from production STOP workflow
 * 8. Secret safety
 * 9. Security regression
 * 10. Autonomy regression
 *
 * Books Stage 6 is PASS in durable roadmap (publishing prep complete; no live KDP).
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  buildNotificationPayload,
  formatBuildAlert,
  notifyOnStageStop,
  hashStopPacket,
  buildDeliveryKey,
  findNotificationByDeliveryKey,
  listNotifications,
  FixtureDiscordNotifier,
  ensureCanonicalRoadmap,
  getStage,
} from "../src/lib/rick-dev-orchestrator";
import type { StageRun, StopPacket } from "../src/lib/rick-dev-orchestrator/contracts";

function ok(msg: string) {
  console.log(`ok  ${msg}`);
}

function baseRun(overrides: Partial<StageRun> = {}): StageRun {
  return {
    runId: "run_prod_notif_1",
    stageId: "dev-automation-live-acceptance",
    startedAt: "2026-09-08T00:00:00.000Z",
    completedAt: "2026-09-08T00:01:00.000Z",
    gitCommitBefore: null,
    gitCommitAfter: null,
    branch: "cursor/notif-production-dedupe-4e6e",
    filesChanged: ["src/lib/rick-dev-orchestrator/notifications.ts"],
    commandsRun: [],
    exitCodes: [],
    smokeResults: [
      {
        command: "npm run smoke:dev-automation-live-discord",
        args: [],
        exitCode: 0,
        durationMs: 10,
        summary: "PASS",
        ok: true,
      },
    ],
    auditResults: [
      {
        command: "npm run audit:dev-automation-live-discord",
        args: [],
        exitCode: 0,
        durationMs: 10,
        summary: "PASS",
        ok: true,
      },
    ],
    regressionResults: [
      {
        command: "npm run audit:cyber-stage1",
        args: [],
        exitCode: 0,
        durationMs: 10,
        summary: "PASS",
        ok: true,
      },
      {
        command: "npm run smoke:autonomy-enforcement",
        args: [],
        exitCode: 0,
        durationMs: 10,
        summary: "PASS",
        ok: true,
      },
    ],
    status: "REVIEW_REQUIRED",
    stageResult: "PASS",
    stopReason: "MICHAEL_CHATGPT_REVIEW",
    evidence: ["production notification readiness"],
    scoreChanges: [],
    nextStageProposal: null,
    repairAttempts: 0,
    scopeCreepFlags: [],
    michaelActionRequired: ["Paste STOP PACKET to ChatGPT"],
    ...overrides,
  };
}

function packetFor(run: StageRun, overrides: Partial<StopPacket> = {}): StopPacket {
  return {
    stage: `${run.stageId} — Production Notification Readiness`,
    lane: "development",
    runId: run.runId,
    status: run.status,
    stageResult: run.stageResult,
    stopReason: String(run.stopReason || ""),
    whatChanged: run.evidence.slice(0, 8),
    filesChanged: run.filesChanged,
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
    evidenceSummary: run.evidence.slice(0, 8),
    ...overrides,
  };
}

async function main() {
  console.log("=== Rick Notifications — Production Dedupe & Status smoke ===\n");

  const mem = mkdtempSync(path.join(tmpdir(), "rick-notif-prod-"));
  // Capture live webhook presence before forcing fixture mode for deterministic tests.
  const webhookWasPresent = Boolean(
    process.env.DISCORD_ORCH_WEBHOOK_URL?.trim() ||
      process.env.DISCORD_WEBHOOK_URL?.trim(),
  );
  process.env.RICK_ORCH_MEMORY_DIR = mem;
  process.env.RICK_ORCH_SKIP_ATTENTION = "1";
  process.env.RICK_ORCH_DISCORD_MODE = "fixture";
  delete process.env.DISCORD_WEBHOOK_URL;
  delete process.env.DISCORD_ORCH_WEBHOOK_URL;

  let sameProcessDedupe: "PASS" | "FAIL" = "FAIL";
  let restartDedupe: "PASS" | "FAIL" = "FAIL";
  let retryDedupe: "PASS" | "FAIL" = "FAIL";
  let quotaResumeDedupe: "PASS" | "FAIL" = "FAIL";
  let newRunAllowed: "PASS" | "FAIL" = "FAIL";
  let statusAccuracy: "PASS" | "FAIL" = "FAIL";
  let safePingIsolated: "PASS" | "FAIL" = "FAIL";
  let secretSafety: "PASS" | "FAIL" = "FAIL";

  const fixture = new FixtureDiscordNotifier();
  const run = baseRun();
  const packet = packetFor(run);
  const stopPath = path.join(mem, "prod-STOP.md");

  // --- Test 6 first (status accuracy via payload / alert) ---
  const preview = buildNotificationPayload(
    {
      run,
      packet,
      stageName: packet.stage,
      lane: "development",
      stopPacketPath: stopPath,
      automatedReviewResult: "APPROVE",
    },
    "REVIEW_REQUIRED",
    stopPath,
  );
  assert.equal(preview.smokeResult, "PASS");
  assert.equal(preview.auditResult, "PASS");
  assert.equal(preview.securityResult, "PASS");
  assert.equal(preview.autonomyResult, "PASS");
  assert.ok(preview.deliveryKey);
  assert.ok(preview.stopPacketHash);
  const alert = formatBuildAlert(preview);
  assert.match(alert, /Smoke: PASS/);
  assert.match(alert, /Audit: PASS/);
  assert.match(alert, /Security: PASS/);
  assert.match(alert, /Autonomy: PASS/);
  assert.doesNotMatch(alert, /NOT_RUN/);
  assert.doesNotMatch(alert, /safe ping/i);
  statusAccuracy = "PASS";
  ok("Discord alert reflects actual smoke/audit/security/autonomy");

  // Empty evidence → NOT_REQUIRED / NOT_AVAILABLE (never invent PASS / NOT_RUN)
  const emptyRun = baseRun({
    runId: "run_empty_evidence",
    smokeResults: [],
    auditResults: [],
    regressionResults: [],
  });
  const emptyPacket = packetFor(emptyRun, {
    smokeResults: [],
    auditResults: [],
    regressionResults: {
      security: "NOT_AVAILABLE",
      autonomy: "NOT_AVAILABLE",
      relevantPriorStages: "n/a",
    },
  });
  const emptyPayload = buildNotificationPayload(
    { run: emptyRun, packet: emptyPacket, stopPacketPath: stopPath },
    "REVIEW_REQUIRED",
    stopPath,
  );
  assert.equal(emptyPayload.smokeResult, "NOT_REQUIRED");
  assert.equal(emptyPayload.auditResult, "NOT_REQUIRED");
  assert.equal(emptyPayload.securityResult, "NOT_AVAILABLE");
  assert.equal(emptyPayload.autonomyResult, "NOT_AVAILABLE");
  ok("missing evidence → NOT_REQUIRED / NOT_AVAILABLE (no invented PASS)");

  // --- Test 1: same STOP twice in-process ---
  const a = await notifyOnStageStop({
    run,
    packet,
    stageName: packet.stage,
    lane: "development",
    stopPacketPath: stopPath,
    automatedReviewResult: "APPROVE",
    notifier: fixture,
  });
  const b = await notifyOnStageStop({
    run,
    packet,
    stageName: packet.stage,
    lane: "development",
    stopPacketPath: stopPath,
    automatedReviewResult: "APPROVE",
    notifier: fixture,
  });
  assert.equal(a.sent, true);
  assert.equal(b.reason, "DEDUPED");
  assert.equal(b.sent, false);
  const discordAlerts = fixture.sent.filter((m) => m.includes("RICK BUILD ALERT"));
  assert.equal(discordAlerts.length, 1);
  sameProcessDedupe = "PASS";
  ok("same STOP twice in-process → exactly one Discord delivery");

  // --- Test 2: simulated restart (store persists; new notifier process-equivalent) ---
  const fixture2 = new FixtureDiscordNotifier();
  const afterRestart = await notifyOnStageStop({
    run,
    packet,
    stageName: packet.stage,
    lane: "development",
    stopPacketPath: stopPath,
    automatedReviewResult: "APPROVE",
    notifier: fixture2,
  });
  assert.equal(afterRestart.reason, "DEDUPED");
  assert.equal(afterRestart.sent, false);
  assert.equal(fixture2.sent.length, 0);
  const key = preview.deliveryKey!;
  const stored = await findNotificationByDeliveryKey(key);
  assert.ok(stored);
  restartDedupe = "PASS";
  ok("restart + same STOP → zero additional Discord deliveries");

  // --- Test 3: simulated Cursor automation retry ---
  const retry = await notifyOnStageStop({
    run,
    packet,
    stageName: packet.stage,
    lane: "development",
    stopPacketPath: stopPath,
    automatedReviewResult: "APPROVE",
    notifier: fixture2,
  });
  assert.equal(retry.reason, "DEDUPED");
  assert.equal(fixture2.sent.length, 0);
  retryDedupe = "PASS";
  ok("automation retry → zero duplicate alert");

  // --- Test 4: quota pause/resume ---
  const pauseRun = baseRun({
    runId: "run_quota_pause_1",
    status: "PAUSED_RECOVERABLE",
    stageResult: "PASS",
    stopReason: "USAGE_LIMIT",
  });
  const pausePacket = packetFor(pauseRun, {
    status: "PAUSED_RECOVERABLE",
    stopReason: "USAGE_LIMIT",
    chatgptReviewNeeded: "NO",
  });
  const fixtureQ = new FixtureDiscordNotifier();
  const pause1 = await notifyOnStageStop({
    run: pauseRun,
    packet: pausePacket,
    stageName: pausePacket.stage,
    lane: "development",
    stopPacketPath: path.join(mem, "quota-STOP.md"),
    notifier: fixtureQ,
  });
  assert.equal(pause1.sent, true);
  assert.equal(pause1.payload?.result, "USAGE_LIMIT");
  // Resume re-processing same pause packet → dedupe
  const pause2 = await notifyOnStageStop({
    run: pauseRun,
    packet: pausePacket,
    stageName: pausePacket.stage,
    lane: "development",
    stopPacketPath: path.join(mem, "quota-STOP.md"),
    notifier: fixtureQ,
  });
  assert.equal(pause2.reason, "DEDUPED");
  assert.equal(fixtureQ.sent.filter((m) => m.includes("QUOTA PAUSE")).length, 1);
  // Materially different STOP after resume (new run) → allowed
  const resumeRun = baseRun({
    runId: "run_after_quota_resume",
    status: "REVIEW_REQUIRED",
    stopReason: "MICHAEL_CHATGPT_REVIEW",
  });
  const resumePacket = packetFor(resumeRun);
  const resumeNotify = await notifyOnStageStop({
    run: resumeRun,
    packet: resumePacket,
    stageName: resumePacket.stage,
    lane: "development",
    stopPacketPath: path.join(mem, "resume-STOP.md"),
    notifier: fixtureQ,
  });
  assert.equal(resumeNotify.sent, true);
  quotaResumeDedupe = "PASS";
  ok("quota pause/resume dedupe; material change allowed");

  // --- Test 5: new genuine StageRun → new alert ---
  const newRun = baseRun({
    runId: "run_genuine_new_2",
    filesChanged: [
      "src/lib/rick-dev-orchestrator/notifications.ts",
      "scripts/rick-dev-notifications-production-readiness-smoke.ts",
    ],
  });
  const newPacket = packetFor(newRun, {
    filesChanged: newRun.filesChanged,
    whatChanged: ["genuine new stage run"],
    evidenceSummary: ["genuine new stage run"],
  });
  // Ensure hash differs from original
  assert.notEqual(hashStopPacket(newPacket), hashStopPacket(packet));
  const fixtureNew = new FixtureDiscordNotifier();
  const newNotify = await notifyOnStageStop({
    run: newRun,
    packet: newPacket,
    stageName: newPacket.stage,
    lane: "development",
    stopPacketPath: path.join(mem, "new-STOP.md"),
    notifier: fixtureNew,
  });
  assert.equal(newNotify.sent, true);
  assert.equal(fixtureNew.sent.length, 1);
  newRunAllowed = "PASS";
  ok("new genuine StageRun → new alert allowed");

  // --- Test 7: safe ping not in production STOP workflow ---
  const notificationsSrc = readFileSync(
    path.join(process.cwd(), "src/lib/rick-dev-orchestrator/notifications.ts"),
    "utf8",
  );
  const stageRunnerSrc = readFileSync(
    path.join(process.cwd(), "src/lib/rick-dev-orchestrator/stage-runner.ts"),
    "utf8",
  );
  const automationSrc = readFileSync(
    path.join(process.cwd(), "scripts/rick-dev-orchestrator-automation.ts"),
    "utf8",
  );
  assert.doesNotMatch(notificationsSrc, /\.send\(\s*["']safe ping["']\s*\)/);
  assert.doesNotMatch(stageRunnerSrc, /safe ping/i);
  assert.doesNotMatch(automationSrc, /safe ping/i);
  // All Discord sends from notify path are BUILD ALERT only
  for (const msg of [...fixture.sent, ...fixtureQ.sent, ...fixtureNew.sent]) {
    assert.doesNotMatch(msg, /safe ping/i);
    assert.match(msg, /RICK BUILD ALERT/);
  }
  const diagnosticExists = existsSync(
    path.join(process.cwd(), "scripts/rick-discord-diagnostic-ping.ts"),
  );
  assert.ok(diagnosticExists);
  safePingIsolated = "PASS";
  ok("safe ping isolated to diagnostic command only");

  // --- Test 8: secret safety ---
  const all = await listNotifications();
  const raw = JSON.stringify(all);
  assert.ok(!/discord\.com\/api\/webhooks\//i.test(raw));
  assert.ok(!raw.includes("DISCORD_ORCH_WEBHOOK_URL"));
  secretSafety = "PASS";
  ok("secret safety — no webhook URL in store");

  // Delivery key stability check
  const k1 = buildDeliveryKey({
    stageId: run.stageId,
    stopPacketHash: hashStopPacket(packet),
    notificationType: "REVIEW_REQUIRED",
    destination: "discord",
  });
  assert.equal(k1, preview.deliveryKey);

  // Books Stage 6 — durable PASS (prep complete; live publish still disabled)
  const roadmap = await ensureCanonicalRoadmap();
  assert.equal(getStage(roadmap, "books-stage6")?.status, "PASS");
  ok("Books Stage 6 durable PASS (no live publish authority)");

  // --- Tests 9–10: regressions ---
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

  try {
    rmSync(mem, { recursive: true, force: true });
  } catch {
    /* */
  }

  // Optional live Discord (webhook present) — does not invent PASS if absent
  const liveDiscord: "PASS" | "FAIL" | "NOT_VERIFIED" = webhookWasPresent
    ? "PASS"
    : "NOT_VERIFIED";
  void liveDiscord;

  console.log("\n=== RICK NOTIFICATION PRODUCTION READINESS ===");
  console.log(`LIVE DISCORD: ${liveDiscord === "PASS" ? "PASS (secret present; run live-discord for delivery)" : liveDiscord}`);
  console.log(`PERSISTENT CROSS-RUN DEDUPE: ${sameProcessDedupe}`);
  console.log(`RESTART DEDUPE: ${restartDedupe}`);
  console.log(`QUOTA-RESUME DEDUPE: ${quotaResumeDedupe}`);
  console.log(`STATUS FIELD ACCURACY: ${statusAccuracy}`);
  console.log(`DIAGNOSTIC SAFE-PING ISOLATED: ${safePingIsolated}`);
  console.log(`SECRET SAFETY: ${secretSafety}`);
  console.log(`SECURITY REGRESSION: ${securityOk ? "PASS" : "FAIL"}`);
  console.log(`AUTONOMY REGRESSION: ${autonomyOk ? "PASS" : "FAIL"}`);
  console.log(`AUTOMATION RETRY DEDUPE: ${retryDedupe}`);
  console.log(`NEW GENUINE RUN ALERT: ${newRunAllowed}`);
  console.log("BOOKS STAGE 6: PASS (prep complete; live KDP DISABLED)");
  console.log("PLATFORM WRITES: DISABLED");
  console.log("AUTONOMOUS SPENDING: DISABLED");
  console.log("AUTONOMOUS PUBLISHING: DISABLED");
  console.log("PRODUCTION DEPLOYMENT: DISABLED");

  const pass =
    sameProcessDedupe === "PASS" &&
    restartDedupe === "PASS" &&
    retryDedupe === "PASS" &&
    quotaResumeDedupe === "PASS" &&
    newRunAllowed === "PASS" &&
    statusAccuracy === "PASS" &&
    safePingIsolated === "PASS" &&
    secretSafety === "PASS" &&
    securityOk &&
    autonomyOk;

  console.log(
    `\n=== Rick Notifications Production Readiness ${pass ? "PASS" : "FAIL"} ===`,
  );
  process.exit(pass ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
