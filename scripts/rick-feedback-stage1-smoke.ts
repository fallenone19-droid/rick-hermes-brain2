/**
 * Feedback Loops Stage 1 smoke — expected vs actual learning.
 * No money / publish / marketplace APIs.
 */
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {
  __resetFeedbackStore,
  captureExpectationFromValidation,
  compareExpectationToOutcome,
  createExpectation,
  getExpectation,
  getOutcome,
  ingestOutcome,
  processFeedback,
  listFeedbackEvents,
  listConfidenceChanges,
  listKillRecommendations,
  listRevisitRecommendations,
  listExpectationMisses,
  listFeedbackAttention,
  getOpportunityFeedbackHistory,
  shouldBlockScoutPromotion,
  scoutFeedbackCaution,
  queueBoundedResearchRefresh,
  formatStrategyFeedbackBrief,
  FUTURE_PLATFORM_ADAPTER_IDS,
  resolveOutcomeAdapter,
  MANUAL_OUTCOME_ADAPTER,
} from "../src/lib/rick-feedback";
import { listWorkTasks as scoutListWorkTasks } from "../src/lib/rick-scout/work-tasks";

function ok(label: string) {
  console.log(`ok  ${label}`);
}

async function sleep(ms: number) {
  await new Promise((r) => setTimeout(r, ms));
}

async function main() {
  console.log("=== Feedback Loops Stage 1 smoke ===\n");
  await __resetFeedbackStore();

  // 92 — expectation before result
  const expMet = await captureExpectationFromValidation({
    opportunityId: "opp_fb_met",
    opportunityTitle: "Signup funnel",
    metricName: "signups",
    successThreshold: 10,
    confidence: "MEDIUM",
    rationale: "Landing page CTA should convert cold traffic",
    whatWouldChangeMind: "Conversion below 2% after 100 visitors",
    evidenceRefs: ["research:landing_v1"],
  });
  await sleep(5);
  const { outcome: outMet } = await ingestOutcome({
    expectationId: expMet.id,
    opportunityId: "opp_fb_met",
    metricName: "signups",
    actualValue: 12,
    source: "SYSTEM_RESULT",
    sampleSize: 80,
    idempotencyKey: "out_met_1",
  });
  assert(Date.parse(expMet.createdAt) <= Date.parse(outMet.observedAt));
  const frozen = await getExpectation(expMet.id);
  assert.equal(frozen?.frozen, true);
  assert.equal(frozen?.successThreshold, 10);
  ok("92. expectation before result (anti-hindsight)");

  // 93 — MET
  const rMet = await processFeedback({
    expectationId: expMet.id,
    outcomeId: outMet.id,
    opportunityTitle: "Signup funnel",
  });
  assert.equal(rMet.evaluation.result, "MET");
  ok("93. MET (>=10 signups, actual 12)");

  // 94 — EXCEEDED (range)
  const expEx = await createExpectation({
    opportunityId: "opp_fb_ex",
    createdBy: "rick",
    metricName: "sales",
    expectedRange: { min: 10, max: 20 },
    successThreshold: 10,
    evidenceRefs: [],
    confidence: "MEDIUM",
  });
  await sleep(5);
  const { outcome: outEx } = await ingestOutcome({
    expectationId: expEx.id,
    opportunityId: "opp_fb_ex",
    metricName: "sales",
    actualValue: 31,
    source: "SYSTEM_RESULT",
    sampleSize: 50,
    idempotencyKey: "out_ex_1",
  });
  const rEx = await processFeedback({
    expectationId: expEx.id,
    outcomeId: outEx.id,
  });
  assert.equal(rEx.evaluation.result, "EXCEEDED");
  assert.equal(rEx.action, "PROMOTION_RECOMMENDED");
  ok("94. EXCEEDED (range 10–20, actual 31)");

  // 95 — MISSED conversion
  const expMiss = await captureExpectationFromValidation({
    opportunityId: "opp_fb_miss",
    metricName: "conversion",
    successThreshold: 4,
    unit: "%",
    confidence: "MEDIUM",
  });
  await sleep(5);
  const { outcome: outMiss } = await ingestOutcome({
    expectationId: expMiss.id,
    opportunityId: "opp_fb_miss",
    metricName: "conversion",
    actualValue: 1,
    actualUnit: "%",
    source: "SYSTEM_RESULT",
    sampleSize: 200,
    visitors: 200,
    conversions: 2,
    idempotencyKey: "out_miss_1",
  });
  const rMiss = await processFeedback({
    expectationId: expMiss.id,
    outcomeId: outMiss.id,
    skipResearchRefresh: true,
  });
  assert.equal(rMiss.evaluation.result, "MISSED");
  ok("95. MISSED (conversion >=4%, actual 1%)");

  // 96 — INCONCLUSIVE sample
  const expInc = await captureExpectationFromValidation({
    opportunityId: "opp_fb_inc",
    metricName: "conversion",
    successThreshold: 4,
    unit: "%",
  });
  await sleep(5);
  const { outcome: outInc } = await ingestOutcome({
    expectationId: expInc.id,
    opportunityId: "opp_fb_inc",
    metricName: "conversion",
    actualValue: 50,
    actualUnit: "%",
    source: "MANUAL_INPUT",
    visitors: 2,
    conversions: 1,
    sampleSize: 2,
    limitations: ["tiny sample"],
    idempotencyKey: "out_inc_1",
  });
  const cmpInc = compareExpectationToOutcome(expInc, outInc);
  assert.equal(cmpInc.result, "INCONCLUSIVE");
  assert(cmpInc.flags.includes("LOW_SAMPLE_SIZE"));
  const rInc = await processFeedback({
    expectationId: expInc.id,
    outcomeId: outInc.id,
  });
  assert.equal(rInc.evaluation.result, "INCONCLUSIVE");
  ok("96. INCONCLUSIVE + LOW_SAMPLE_SIZE");

  // 97 — INCOMPARABLE
  const expIncmp = await captureExpectationFromValidation({
    opportunityId: "opp_fb_incmp",
    metricName: "signups",
    successThreshold: 100,
  });
  await sleep(5);
  const { outcome: outIncmp } = await ingestOutcome({
    expectationId: expIncmp.id,
    opportunityId: "opp_fb_incmp",
    metricName: "revenue",
    actualValue: 500,
    actualUnit: "USD",
    source: "MANUAL_INPUT",
    idempotencyKey: "out_incmp_1",
  });
  const rIncmp = await processFeedback({
    expectationId: expIncmp.id,
    outcomeId: outIncmp.id,
  });
  assert.equal(rIncmp.evaluation.result, "INCOMPARABLE");
  ok("97. INCOMPARABLE (signups vs revenue)");

  // 98 — CONFIDENCE UP
  assert.equal(rEx.confidenceChange?.change, "CONFIDENCE_UP");
  ok("98. CONFIDENCE_UP on exceeded");

  // 99 / 111 — CONFIDENCE DOWN + history MEDIUM → HIGH → LOW
  const oppHist = "opp_fb_hist";
  // Seed MEDIUM via moderate MET, then EXCEEDED → HIGH, then repeated MISSED → LOW
  const eSeed = await captureExpectationFromValidation({
    opportunityId: oppHist,
    metricName: "signups",
    successThreshold: 10,
    confidence: "MEDIUM",
  });
  await sleep(5);
  const { outcome: oSeed } = await ingestOutcome({
    expectationId: eSeed.id,
    opportunityId: oppHist,
    metricName: "signups",
    actualValue: 11,
    source: "SYSTEM_RESULT",
    sampleSize: 50,
    idempotencyKey: "hist_seed",
  });
  const rSeed = await processFeedback({
    expectationId: eSeed.id,
    outcomeId: oSeed.id,
    skipResearchRefresh: true,
  });
  assert.equal(rSeed.evaluation.result, "MET");
  // MET (MODERATE) sets UNKNOWN→MEDIUM or holds MEDIUM
  assert(
    rSeed.profile.currentConfidence === "MEDIUM" ||
      rSeed.profile.currentConfidence === "UNKNOWN",
  );

  const eUp = await captureExpectationFromValidation({
    opportunityId: oppHist,
    metricName: "sales",
    successThreshold: 5,
    confidence: "MEDIUM",
  });
  await sleep(5);
  const { outcome: oUp } = await ingestOutcome({
    expectationId: eUp.id,
    opportunityId: oppHist,
    metricName: "sales",
    actualValue: 40,
    source: "SYSTEM_RESULT",
    sampleSize: 60,
    idempotencyKey: "hist_up",
  });
  const rUp = await processFeedback({
    expectationId: eUp.id,
    outcomeId: oUp.id,
    skipResearchRefresh: true,
  });
  assert.equal(rUp.confidenceChange?.change, "CONFIDENCE_UP");
  assert.equal(rUp.profile.currentConfidence, "HIGH");

  const e1 = await captureExpectationFromValidation({
    opportunityId: oppHist,
    metricName: "signups",
    successThreshold: 20,
  });
  await sleep(5);
  const { outcome: oDown1 } = await ingestOutcome({
    expectationId: e1.id,
    opportunityId: oppHist,
    metricName: "signups",
    actualValue: 2,
    source: "SYSTEM_RESULT",
    sampleSize: 100,
    idempotencyKey: "hist_down1",
  });
  const rDown1 = await processFeedback({
    expectationId: e1.id,
    outcomeId: oDown1.id,
    skipResearchRefresh: true,
  });
  assert.equal(rDown1.confidenceChange?.change, "CONFIDENCE_DOWN");

  const e2 = await captureExpectationFromValidation({
    opportunityId: oppHist,
    metricName: "signups",
    successThreshold: 20,
  });
  await sleep(5);
  const { outcome: oDown2 } = await ingestOutcome({
    expectationId: e2.id,
    opportunityId: oppHist,
    metricName: "signups",
    actualValue: 1,
    source: "SYSTEM_RESULT",
    sampleSize: 100,
    idempotencyKey: "hist_down2",
  });
  const rDown2 = await processFeedback({
    expectationId: e2.id,
    outcomeId: oDown2.id,
    skipResearchRefresh: true,
  });
  assert.equal(rDown2.confidenceChange?.change, "CONFIDENCE_DOWN");
  assert.equal(rDown2.profile.currentConfidence, "LOW");
  ok("99. CONFIDENCE_DOWN on repeated miss");
  ok("111. confidence history preserved (MEDIUM→HIGH→LOW)");

  // 100 — NO CHANGE on inconclusive
  assert(
    !rInc.confidenceChange || rInc.confidenceChange.change === "NO_CHANGE",
  );
  ok("100. NO_CHANGE on inconclusive");

  // 101 — KILL_RECOMMENDED
  const expKill = await captureExpectationFromValidation({
    opportunityId: "opp_fb_kill",
    metricName: "conversion",
    successThreshold: 5,
    failureThreshold: "kill if below threshold",
    killCriteria: ["conversion below success threshold after adequate sample"],
    confidence: "MEDIUM",
  });
  await sleep(5);
  const { outcome: outKill } = await ingestOutcome({
    expectationId: expKill.id,
    opportunityId: "opp_fb_kill",
    metricName: "conversion",
    actualValue: 0.5,
    source: "SYSTEM_RESULT",
    sampleSize: 150,
    visitors: 150,
    idempotencyKey: "out_kill_1",
  });
  const rKill = await processFeedback({
    expectationId: expKill.id,
    outcomeId: outKill.id,
    skipResearchRefresh: true,
  });
  assert.equal(rKill.action, "KILL_RECOMMENDED");
  assert(/DISABLED/.test(rKill.text));
  assert(/NOT executed|recommend only/i.test(rKill.text));
  const kills = await listKillRecommendations();
  assert(kills.some((k) => k.opportunityId === "opp_fb_kill"));
  ok("101. KILL_RECOMMENDED (no external shutdown)");

  // 102 — REVISIT
  const expRev = await captureExpectationFromValidation({
    opportunityId: "opp_fb_revisit",
    metricName: "signups",
    successThreshold: 10,
  });
  await sleep(5);
  const { outcome: outRev } = await ingestOutcome({
    expectationId: expRev.id,
    opportunityId: "opp_fb_revisit",
    metricName: "signups",
    actualValue: 15,
    source: "RESEARCH_EVIDENCE",
    sampleSize: 40,
    idempotencyKey: "out_rev_1",
  });
  const rRev = await processFeedback({
    expectationId: expRev.id,
    outcomeId: outRev.id,
    revisitSignal: true,
  });
  assert.equal(rRev.action, "REVISIT_RECOMMENDED");
  const revisits = await listRevisitRecommendations();
  assert(revisits.some((r) => r.opportunityId === "opp_fb_revisit"));
  ok("102. REVISIT_RECOMMENDED");

  // 103 — Trend disagreement preserved
  const expTrend = await captureExpectationFromValidation({
    opportunityId: "opp_fb_trend",
    metricName: "sales",
    successThreshold: 20,
  });
  await sleep(5);
  const { outcome: outTrend } = await ingestOutcome({
    expectationId: expTrend.id,
    opportunityId: "opp_fb_trend",
    metricName: "sales",
    actualValue: 3,
    source: "SYSTEM_RESULT",
    sampleSize: 80,
    idempotencyKey: "out_trend_1",
  });
  const rTrend = await processFeedback({
    expectationId: expTrend.id,
    outcomeId: outTrend.id,
    trendDirection: "RISING",
    skipResearchRefresh: true,
  });
  assert.equal(rTrend.evaluation.result, "MISSED");
  assert(/RISING/.test(rTrend.profile.validationResultSummary ?? ""));
  assert(/preserved/i.test(rTrend.profile.validationResultSummary ?? ""));
  ok("103. trend RISING + validation WEAK/MISSED both preserved");

  // 104 — EXECUTION_FAILURE
  const expExec = await captureExpectationFromValidation({
    opportunityId: "opp_fb_exec",
    metricName: "signups",
    successThreshold: 10,
  });
  await sleep(5);
  const { outcome: outExec } = await ingestOutcome({
    expectationId: expExec.id,
    opportunityId: "opp_fb_exec",
    metricName: "signups",
    actualValue: 0,
    source: "SYSTEM_RESULT",
    failureClass: "EXECUTION_FAILURE",
    limitations: ["landing page never loaded"],
    idempotencyKey: "out_exec_1",
  });
  const rExec = await processFeedback({
    expectationId: expExec.id,
    outcomeId: outExec.id,
  });
  assert.equal(rExec.evaluation.failureClass, "EXECUTION_FAILURE");
  assert.equal(rExec.evaluation.result, "INCONCLUSIVE");
  assert.notEqual(rExec.profile.validationStatus, "FAILED_VALIDATION");
  ok("104. EXECUTION_FAILURE ≠ market failure");

  // 105 — DATA_FAILURE
  const expData = await captureExpectationFromValidation({
    opportunityId: "opp_fb_data",
    metricName: "conversion",
    successThreshold: 4,
  });
  await sleep(5);
  const { outcome: outData } = await ingestOutcome({
    expectationId: expData.id,
    opportunityId: "opp_fb_data",
    metricName: "conversion",
    source: "UNKNOWN",
    failureClass: "DATA_FAILURE",
    limitations: ["analytics missing"],
    idempotencyKey: "out_data_1",
  });
  const rData = await processFeedback({
    expectationId: expData.id,
    outcomeId: outData.id,
  });
  assert.equal(rData.evaluation.failureClass, "DATA_FAILURE");
  assert.equal(rData.evaluation.result, "INCONCLUSIVE");
  ok("105. DATA_FAILURE → INCONCLUSIVE");

  // 106 — Research refresh
  const expRef = await captureExpectationFromValidation({
    opportunityId: "opp_fb_refresh",
    metricName: "demand_score",
    successThreshold: 50,
  });
  await sleep(5);
  const { outcome: outRef } = await ingestOutcome({
    expectationId: expRef.id,
    opportunityId: "opp_fb_refresh",
    metricName: "demand_score",
    actualValue: 5,
    source: "SYSTEM_RESULT",
    sampleSize: 40,
    idempotencyKey: "out_ref_1",
  });
  const rRef = await processFeedback({
    expectationId: expRef.id,
    outcomeId: outRef.id,
  });
  assert.equal(rRef.researchRefreshQueued || rRef.action.includes("REFRESH") || rRef.action === "DEMOTION_RECOMMENDED" || rRef.action === "RESEARCH_REFRESH_RECOMMENDED", true);
  ok("106. research refresh path on contradiction");

  // 107 — Refresh loop guard
  const again = await queueBoundedResearchRefresh({
    opportunityId: "opp_fb_refresh",
    reason: "same contradiction again",
    kind: "RESEARCH",
  });
  assert.equal(again.queued, false);
  assert(/cooldown|limit/i.test(again.message));
  ok("107. refresh loop guard (cooldown/limit)");

  // 108 — Scout uses failure history
  const caution = await scoutFeedbackCaution("opp_fb_kill");
  assert.equal(caution.blockBlindPromote, true);
  const block = await shouldBlockScoutPromotion("opp_fb_kill");
  assert.equal(block.block, true);
  ok("108. Scout blocks blind re-promote after failures");

  // 109 — New evidence reopens
  const reopen = await shouldBlockScoutPromotion("opp_fb_kill", {
    hasMeaningfulNewEvidence: true,
  });
  assert.equal(reopen.block, false);
  ok("109. meaningful new evidence may reopen");

  // 110 — MANUAL_INPUT
  assert.equal(outInc.source, "MANUAL_INPUT");
  const adapter = resolveOutcomeAdapter("manual");
  assert.equal(adapter?.source, "MANUAL_INPUT");
  assert.equal(MANUAL_OUTCOME_ADAPTER.source, "MANUAL_INPUT");
  assert(FUTURE_PLATFORM_ADAPTER_IDS.includes("etsy"));
  assert.equal(resolveOutcomeAdapter("etsy"), null);
  ok("110. MANUAL_INPUT preserved; marketplace adapters not implemented");

  // History already covered in 99/111 — verify records remain
  const hist = await getOpportunityFeedbackHistory(oppHist);
  assert(hist.profile?.confidenceHistory.length);
  const confs = await listConfidenceChanges({ opportunityId: oppHist });
  assert(confs.length >= 2);
  ok("111b. confidence change records queryable");

  // 112 — revenue / profit UNKNOWN
  const { outcome: outRevProfit } = await ingestOutcome({
    opportunityId: "opp_fb_money",
    metricName: "revenue",
    actualValue: 140,
    revenue: 140,
    source: "MANUAL_INPUT",
    idempotencyKey: "out_profit_1",
  });
  assert.equal(outRevProfit.revenue, 140);
  assert.equal(outRevProfit.profit, "UNKNOWN");
  ok("112. revenue known, profit UNKNOWN when cost missing");

  // 113 / 114 — no autospend / autopublish
  assert(/REAL MONEY ACTIONS: DISABLED/.test(rKill.text));
  assert(/AUTONOMOUS PUBLISHING: DISABLED/.test(rKill.text));
  const brief = formatStrategyFeedbackBrief(rKill.profile);
  assert(/DISABLED/.test(brief));
  ok("113–114. no autospend / no autopublish (recommend only)");

  // 115 — Persistence
  const reloaded = await getExpectation(expMet.id);
  const outReloaded = await getOutcome(outMet.id);
  assert(reloaded);
  assert(outReloaded);
  const storePath = path.join(
    process.cwd(),
    ".hermes",
    "memory",
    "feedback",
    "store.json",
  );
  const raw = await fs.readFile(storePath, "utf8");
  assert(/opp_fb_met/.test(raw));
  ok("115. persistence survives reload");

  // 116 — Idempotency
  const dup = await processFeedback({
    expectationId: expMet.id,
    outcomeId: outMet.id,
  });
  assert(/Idempotent|already evaluated/i.test(dup.text));
  assert.equal(dup.events.length, 0);
  const { duplicate } = await ingestOutcome({
    expectationId: expMet.id,
    opportunityId: "opp_fb_met",
    metricName: "signups",
    actualValue: 12,
    source: "SYSTEM_RESULT",
    idempotencyKey: "out_met_1",
  });
  assert.equal(duplicate, true);
  ok("116. idempotent re-process / outcome key");

  // 117 — Control Deck events
  const events = await listFeedbackEvents(200);
  assert(events.some((e) => e.kind === "EXPECTATION_CREATED"));
  assert(events.some((e) => e.kind === "OUTCOME_RECORDED"));
  assert(events.some((e) => e.kind === "EXPECTATION_MET"));
  assert(events.some((e) => e.kind === "KILL_RECOMMENDED"));
  ok("117. Control Deck feedback events emitted");

  // 118 — Attention queue
  const attn = await listFeedbackAttention();
  assert(
    attn.some((a) => /KILL_RECOMMENDED|VALIDATION_FAILED|INCONCLUSIVE/i.test(a.title)),
  );
  const misses = await listExpectationMisses();
  assert(misses.length >= 1);
  ok("118. attention queue + misses read model");

  // Work tasks exist from refresh
  const tasks = await scoutListWorkTasks({});
  assert(Array.isArray(tasks));

  console.log("\n=== Feedback Loops Stage 1 smoke: PASS ===\n");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
