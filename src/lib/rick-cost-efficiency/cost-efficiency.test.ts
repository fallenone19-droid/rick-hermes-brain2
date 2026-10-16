import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { syncLedgerFromRealRecords } from "./from-records";
import { after, describe, it } from "node:test";
import { appendFinishedProductCost, readLedgerLines } from "./ledger";
import { buildMonthlyReport } from "./monthly-report";
import { recommendStepModel } from "./model-step";
import {
  classifyNightBatch,
  classifyPipelineReuse,
  promptCacheAdvice,
  suggestFreeTools,
} from "./practices";

describe("rick-cost-efficiency", () => {
  it("prefers local cheapest model unless premium requested", () => {
    const local = recommendStepModel({
      step: "draft listing copy",
      intentKind: "brainstorm",
    });
    assert.equal(local.location, "local");
    assert.equal(local.premiumEscalation, false);

    const premium = recommendStepModel({
      step: "craft polish",
      intentKind: "plan",
      premiumRequested: true,
      mode: "cloud",
    });
    assert.equal(premium.premiumEscalation, true);
  });

  it("classifies night batch and pipeline reuse", () => {
    assert.equal(classifyNightBatch("nightly bulk render").eligible, true);
    assert.equal(classifyPipelineReuse({ task: "one-off script" }).reusable, false);
    assert.equal(
      promptCacheAdvice({ staticPrefixChars: 500, variableTailChars: 80 }).shouldCache,
      true,
    );
    assert.ok(suggestFreeTools("transcode video clip").includes("ffmpeg"));
  });

  const hermes = fs.mkdtempSync(path.join(os.tmpdir(), "rick-ce-test-"));
  after(() => {
    fs.rmSync(hermes, { recursive: true, force: true });
  });

  it("ledger + monthly proposals", () => {
    appendFinishedProductCost(hermes, {
      productId: "p1",
      productKind: "etsy-listing",
      title: "Planner",
      units: 1,
      estimatedUsd: null,
      breakdown: {
        apiUsd: null,
        platformFeesUsd: 0.2,
        humanMinutes: 15,
        notes: "fixture",
      },
      modelSteps: [
        {
          step: "copy",
          model: "glm-5.3",
          location: "cloud",
          costTier: "medium",
          premiumRequested: false,
        },
      ],
      pipelineId: null,
      oneOffScript: true,
      usedFreeTools: ["svg"],
      promptCacheReuse: false,
      scheduledNightBatch: false,
    });

    const lines = readLedgerLines(hermes);
    assert.equal(lines.length, 1);

    const month = new Date().toISOString().slice(0, 7);
    const report = buildMonthlyReport({ hermesHome: hermes, month });
    assert.ok(report.proposals.some((p) => p.id === "promote-one-offs-to-pipelines"));
    assert.ok(report.proposals.some((p) => p.id === "track-finished-product-usd"));
  });

  it("fills the ledger from real worker job records and inspections, adds nothing twice, and keeps unknowns null", () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "rick-ce-real-"));
    const jobs = path.join(home, "jobs");
    fs.mkdirSync(jobs);
    const job = (id: string, state: string) => ({ worker_job_id: id, roadmap_item: "income-x", state, started_at: "2026-10-16T01:00:00.000Z", finished_at: "2026-10-16T01:12:30.000Z", result_metadata: { cursor_model: "composer-2.5", pr_number: 630 } });
    fs.writeFileSync(path.join(jobs, "a.json"), JSON.stringify(job("wj_a", "SUCCEEDED")));
    fs.writeFileSync(path.join(jobs, "b.json"), JSON.stringify({ ...job("wj_b", "CANCELLED"), finished_at: "2026-10-16T01:30:00.000Z" }));
    fs.mkdirSync(path.join(home, "rick-inspections"));
    fs.writeFileSync(path.join(home, "rick-inspections", "usage.jsonl"), `${JSON.stringify({ pr: 630, model: "claude-opus", tokensIn: 1000, tokensOut: 500, costUsd: 0.42, inspectedAt: "2026-10-16T02:00:00.000Z", verdict: "PASS", grade: "B" })}\n`);
    const first = syncLedgerFromRealRecords({ hermesHome: home, jobsDir: jobs });
    assert.deepEqual(first, { workerLinesAdded: 2, inspectorLinesAdded: 1, alreadyRecorded: 0 });
    assert.equal(syncLedgerFromRealRecords({ hermesHome: home, jobsDir: jobs }).workerLinesAdded, 0);
    const lines = readLedgerLines(home);
    const w = lines.find((l) => l.source === "worker_job")!;
    assert.equal(w.workerMinutes, 12.5);
    assert.equal(w.modelSteps[0].model, "composer-2.5");
    assert.equal(w.modelSteps[0].costTier, null, "no tier is guessed");
    assert.equal(w.oneOffScript, null);
    assert.equal(w.promptCacheReuse, null);
    assert.equal(w.estimatedUsd, null);
    const report = buildMonthlyReport({ hermesHome: home, month: "2026-10" });
    assert.deepEqual(report.realTotals, { workerRuns: 2, workerMinutes: 42.5, failedOrCancelledRuns: 1, failedOrCancelledMinutes: 30, inspections: 1, inspectorUsdListPrice: 0.42, inspectorTokens: 1500 });
    // real proposals come from real records: the cancelled run shows up with its minutes
    const waste = report.proposals.find((p) => p.id === "failed-or-cancelled-worker-runs")!;
    assert.match(waste.detail, /1 of 2 worker runs did not succeed \(1 CANCELLED\).*30 minutes/);
    // unrecorded flags raise no savings proposals
    assert.ok(!report.proposals.some((p) => ["promote-one-offs-to-pipelines", "prompt-cache-prefix", "night-batch-heavy", "track-finished-product-usd"].includes(p.id)));
  });

  it("the step-model recommender is labelled advice only", () => {
    assert.equal(recommendStepModel({ step: "copy", intentKind: "status" }).advisoryOnly, true);
  });
});
