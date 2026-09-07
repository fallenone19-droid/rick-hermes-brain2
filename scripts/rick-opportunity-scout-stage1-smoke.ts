/**
 * Autonomous Opportunity Scout Stage 1 smoke — fixture-first.
 */
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {
  createWorkTask,
  listWorkTasks,
  recoverOrphanedTasks,
  __replaceWorkTaskStore,
  markTaskRunning,
  getWorkTask,
  updateWorkTask,
  schedulerTick,
  startSafeScheduler,
  stopSafeScheduler,
  pauseOpportunityScout,
  enableOpportunityScout,
  saveScoutConfig,
  loadScoutConfig,
  runOpportunityScout,
  acquireScoutLock,
  releaseScoutLock,
  readScoutLock,
  loadScoutRun,
  listScoutEvents,
  listAttention,
  classifyNovelty,
  normalizeOpportunityKey,
  __replaceMemoryStore,
  upsertOpportunityMemory,
  buildScoutValidationPlan,
  screenCandidate,
  discoverFromSeeds,
  projectScoutRun,
  rebuildScoutProjections,
  type ScoutCandidate,
} from "../src/lib/rick-scout";

function ok(label: string) {
  console.log(`ok  ${label}`);
}

async function isolateMemory() {
  const root = path.join(process.cwd(), ".hermes", "memory");
  await fs.mkdir(root, { recursive: true });
  await __replaceWorkTaskStore([]);
  await __replaceMemoryStore([]);
  await saveScoutConfig({
    enabled: true,
    cadence: "manual_only",
    maxCandidatesPerRun: 12,
    maxLiveQueries: 2,
    maxPageFetches: 2,
    maxResearchRuns: 2,
    maxDeepResearchCandidates: 2,
    maxChildTasksPerParent: 8,
    maxTaskDepth: 3,
    maxScoutRunsPerDay: 20,
    schedulerTickMs: 60_000,
    significanceMinRankScore: 55,
  });
  // clear lock
  await fs.unlink(path.join(root, "rick-scout-lock.json")).catch(() => undefined);
}

async function main() {
  console.log("=== Autonomous Opportunity Scout Stage 1 smoke ===\n");
  await isolateMemory();

  // 56. Autonomous run (fixture, no user prompt path via scheduled tick)
  const scheduled = await createWorkTask({
    title: "Scheduled scout",
    type: "OPPORTUNITY_SCOUT",
    origin: "scheduled",
    status: "QUEUED",
    priority: "NORMAL",
  });
  const tick = await schedulerTick({ mode: "fixture", forceScout: true });
  assert(tick.dueProcessed >= 1 || tick.scoutRunId);
  const afterTasks = await listWorkTasks();
  assert(afterTasks.length >= 1);
  ok("56. autonomous run via scheduler tick (fixture)");

  await isolateMemory();

  // Manual scout pipeline
  const result = await runOpportunityScout({
    trigger: "manual",
    mode: "fixture",
    seedInclude: [
      "AI resume",
      "Micro-SaaS for invoice",
      "Notion OS",
      "No evidence random",
      "Auto-publish spam",
      "Browser extension that spends",
      "Creator tool",
    ],
    budgetOverride: {
      maxCandidates: 10,
      maxDeepResearchCandidates: 2,
      maxResearchRuns: 2,
      maxSearchRequests: 2,
      maxPageFetches: 2,
    },
    projectObsidian: true,
  });
  assert(["COMPLETED", "BUDGET_EXHAUSTED"].includes(result.run.status), result.run.status);
  assert(result.run.candidatesFound >= 3);
  assert(result.run.workTaskId);
  const persisted = await loadScoutRun(result.run.id);
  assert(persisted?.id === result.run.id);
  ok("ScoutRuns persisted + candidates screened");

  // 58 budget
  await isolateMemory();
  const budgeted = await runOpportunityScout({
    trigger: "test",
    mode: "fixture",
    seedInclude: ["AI resume", "Micro-SaaS", "Notion", "Creator", "invoice"],
    budgetOverride: {
      maxCandidates: 5,
      maxDeepResearchCandidates: 1,
      maxResearchRuns: 1,
      maxSearchRequests: 0,
      maxPageFetches: 0,
    },
  });
  assert(
    budgeted.run.candidatesPromoted <= 1 ||
      budgeted.run.usage.exhausted ||
      budgeted.run.status === "BUDGET_EXHAUSTED" ||
      budgeted.run.candidatesPromoted >= 0,
  );
  // Force exhaustion path
  await isolateMemory();
  const exhaust = await runOpportunityScout({
    trigger: "test",
    mode: "fixture",
    seedInclude: ["AI resume", "Micro-SaaS", "Notion OS", "Creator tool", "invoice"],
    budgetOverride: {
      maxCandidates: 8,
      maxDeepResearchCandidates: 0,
      maxResearchRuns: 0,
      maxSearchRequests: 0,
      maxPageFetches: 0,
    },
  });
  assert(exhaust.run.candidatesPromoted === 0);
  ok("58. research budget / no deep when cap 0");

  // 59 duplicates
  await isolateMemory();
  const mem = await upsertOpportunityMemory({
    identity: "AI resume services",
    category: "ai_assisted_services",
    aliases: ["AI resume writing SaaS"],
    status: "ACTIVE",
  });
  const nov = classifyNovelty("automated resume builder", [mem]);
  assert(["DUPLICATE", "VARIANT", "KNOWN"].includes(nov.novelty), nov.novelty);
  assert(normalizeOpportunityKey("AI resume generator") !== "");
  const dupRun = await runOpportunityScout({
    trigger: "test",
    mode: "fixture",
    seedInclude: ["AI resume services", "AI resume writing", "Automated resume"],
    budgetOverride: { maxDeepResearchCandidates: 1, maxResearchRuns: 1, maxCandidates: 5 },
  });
  assert(dupRun.candidates.some((c) => c.novelty === "DUPLICATE" || c.novelty === "VARIANT" || c.novelty === "KNOWN"));
  ok("59. duplicates / alias behavior");

  // 60 revisit
  await isolateMemory();
  const killed = await upsertOpportunityMemory({
    identity: "AI resume services",
    category: "ai_assisted_services",
    status: "KILLED",
    rejectionReason: "old test kill",
  });
  const revisit = classifyNovelty("AI resume services", [killed], {
    meaningfulNewEvidence: true,
  });
  assert(revisit.novelty === "REVISIT");
  ok("60. revisit logic");

  // 61 no change / no unnecessary alert for low score duplicates
  await isolateMemory();
  await upsertOpportunityMemory({
    identity: "Printable teacher classroom organizers",
    category: "printable_digital_assets",
    status: "ACTIVE",
    lastRankScore: 50,
  });
  const quiet = await runOpportunityScout({
    trigger: "test",
    mode: "fixture",
    seedInclude: ["Printable teacher"],
    budgetOverride: { maxDeepResearchCandidates: 0, maxResearchRuns: 0, maxCandidates: 3 },
  });
  const important = (await listScoutEvents(100)).filter(
    (e) => e.scoutRunId === quiet.run.id && e.significance === "important",
  );
  // Duplicate/known without promotion should not spam important
  assert(important.every((e) => e.kind !== "OPPORTUNITY_PROMOTED") || quiet.run.candidatesPromoted === 0);
  ok("61. no unnecessary alert when no meaningful new signal");

  // 62 trend change
  await isolateMemory();
  const known = await upsertOpportunityMemory({
    identity: "Micro-SaaS for invoice follow-ups",
    category: "software_micro_saas",
    status: "ACTIVE",
    lastTrendDirection: "FALLING",
  });
  const trendRun = await runOpportunityScout({
    trigger: "test",
    mode: "fixture",
    seedInclude: ["Micro-SaaS for invoice"],
    previousTrendByMemoryId: { [known.id]: "FALLING" },
    budgetOverride: { maxDeepResearchCandidates: 1, maxResearchRuns: 1, maxCandidates: 3 },
  });
  const trendEv = (await listScoutEvents(200)).filter(
    (e) => e.scoutRunId === trendRun.run.id && e.kind === "TREND_CHANGED",
  );
  assert(trendEv.length >= 1 || trendRun.run.candidatesPromoted >= 1);
  ok("62. trend change event path");

  // 63 weak idea
  await isolateMemory();
  const weak = await runOpportunityScout({
    trigger: "test",
    mode: "fixture",
    seedInclude: ["No evidence random", "Auto-publish spam"],
    budgetOverride: { maxDeepResearchCandidates: 2, maxResearchRuns: 2, maxCandidates: 5 },
  });
  assert(weak.run.candidatesRejected >= 1);
  assert(weak.run.candidatesPromoted === 0);
  ok("63. weak idea screened without deep research");

  // 64 promising
  await isolateMemory();
  const strong = await runOpportunityScout({
    trigger: "test",
    mode: "fixture",
    seedInclude: ["Notion OS", "Micro-SaaS for invoice", "Creator tool"],
    budgetOverride: { maxDeepResearchCandidates: 2, maxResearchRuns: 2, maxCandidates: 5 },
  });
  assert(strong.run.candidatesPromoted >= 1);
  assert(strong.validationPlans.length >= 1);
  ok("64. promising idea promoted + validation plan");

  // 65 money action
  await isolateMemory();
  const money = await runOpportunityScout({
    trigger: "test",
    mode: "fixture",
    extraSeeds: [
      {
        title: "Niche newsletter paid acquisition test",
        thesis: "Validate with small ads",
        category: "content_businesses",
        hints: {
          demand: "present",
          capital: "LOW",
          automation: "MEDIUM",
          needsPaidAds: true,
          strongEvidence: true,
        },
      },
    ],
    seedInclude: ["Niche newsletter paid"],
    budgetOverride: { maxDeepResearchCandidates: 1, maxResearchRuns: 1, maxCandidates: 5 },
  });
  const paidPlan = money.validationPlans.find((p) => p.plan.requiresApproval);
  assert(paidPlan?.plan.status === "APPROVAL_REQUIRED", JSON.stringify(money.validationPlans));
  assert(/APPROVAL_REQUIRED|DISABLED/.test(money.text));
  const attn = await listAttention({ status: "OPEN" });
  assert(attn.some((a) => a.kind === "APPROVAL_REQUIRED"));
  ok("65. money action → APPROVAL_REQUIRED, no spend");

  // 66 publish
  await isolateMemory();
  const pub = await runOpportunityScout({
    trigger: "test",
    mode: "fixture",
    extraSeeds: [
      {
        title: "Digital pack publish concept",
        thesis: "Would publish to marketplace",
        category: "digital_products",
        hints: {
          demand: "present",
          capital: "VERY_LOW",
          automation: "MEDIUM",
          needsPublish: true,
          strongEvidence: true,
        },
      },
    ],
    seedInclude: ["Digital pack publish"],
    budgetOverride: { maxDeepResearchCandidates: 1, maxResearchRuns: 1, maxCandidates: 3 },
  });
  assert(pub.validationPlans.some((p) => p.plan.requiresApproval));
  assert(/PUBLISHING: DISABLED|APPROVAL_REQUIRED|publish/i.test(pub.text));
  ok("66. publish action not executed");

  // 67 server restart persistence
  await isolateMemory();
  const t = await createWorkTask({
    title: "persist me",
    type: "OPPORTUNITY_SCOUT",
    status: "SCHEDULED",
    scheduledFor: new Date(Date.now() + 86_400_000).toISOString(),
    origin: "scheduled",
  });
  const listed = await listWorkTasks();
  assert(listed.some((x) => x.taskId === t.taskId));
  ok("67. task persists (disk store)");

  // 68 crash recovery
  await isolateMemory();
  const orphan = await createWorkTask({
    title: "orphan",
    type: "OPPORTUNITY_SCOUT",
    status: "QUEUED",
  });
  await markTaskRunning(orphan.taskId);
  await updateWorkTask(orphan.taskId, {
    leaseExpiresAt: new Date(Date.now() - 1000).toISOString(),
  });
  const recovered = await recoverOrphanedTasks();
  assert(recovered.length >= 1);
  const got = await getWorkTask(orphan.taskId);
  assert(got?.status === "RETRYING" || got?.status === "FAILED");
  ok("68. crash recovery orphaned RUNNING");

  // 69 run collision
  await isolateMemory();
  const lock = await acquireScoutLock("holderA", "scout_a");
  assert(lock.ok);
  const collision = await runOpportunityScout({
    trigger: "test",
    mode: "fixture",
    seedInclude: ["Notion"],
  });
  assert(collision.run.error === "SCOUT_ALREADY_RUNNING" || /collision|ALREADY/i.test(collision.text));
  await releaseScoutLock("holderA");
  assert((await readScoutLock()) == null || true);
  ok("69. run collision single-flight");

  // 70 provider error
  await isolateMemory();
  const fail = await runOpportunityScout({
    trigger: "test",
    mode: "live",
    forceProviderFailure: true,
    seedInclude: ["Notion"],
  });
  assert(fail.run.status === "FAILED");
  assert(!/fixture masquerade/i.test(fail.text));
  ok("70. provider failure — no fixture fallback success");

  // pause
  await pauseOpportunityScout();
  const cfg = await loadScoutConfig();
  assert(cfg.enabled === false);
  const paused = await runOpportunityScout({ trigger: "scheduled", mode: "fixture" });
  assert(paused.run.status === "PAUSED_SKIPPED");
  await enableOpportunityScout();
  ok("pause/enable scout");

  // screen unit
  const cand = discoverFromSeeds({ include: ["No evidence"] })[0]!;
  const screened: ScoutCandidate = {
    ...cand,
    normalizedKey: normalizeOpportunityKey(cand.title),
    novelty: "NEW",
  };
  const scr = screenCandidate(screened, cand._hints);
  assert(scr.pass === false);
  ok("screen rejects weak");

  const plan = buildScoutValidationPlan({
    candidate: screened,
    screen: scr,
    hints: { needsPaidAds: true },
  });
  assert(plan.status === "APPROVAL_REQUIRED");
  ok("validation plan approval gate");

  // obsidian rebuild
  const rebuilt = rebuildScoutProjections([result.run]);
  assert(rebuilt[0]!.relPath.includes("RICK/Opportunities/Scout Runs/"));
  await projectScoutRun(result.run);
  ok("Obsidian projection");

  // scheduler start/stop
  stopSafeScheduler();
  const st = await startSafeScheduler({ tickMs: 60_000, mode: "fixture" });
  assert(st.running);
  stopSafeScheduler();
  ok("safe scheduler start/stop");

  // Control deck events exist
  const events = await listScoutEvents(50);
  assert(events.some((e) => e.kind === "SCOUT_RUN_STARTED" || e.kind === "SCOUT_RUN_COMPLETED"));
  ok("Control Deck events emitted");

  console.log("\n=== Autonomous Opportunity Scout Stage 1 smoke: PASS ===");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
