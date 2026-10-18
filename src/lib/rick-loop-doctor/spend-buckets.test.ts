import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { planDoctorPass } from "./decide";
import { BUCKET_ASK_PCT, BUCKET_STOP_PCT, UNROUTED_BUCKETS, READING_ASK_DAYS, READING_STOP_DAYS, bucketOfModel, estimatedSince, estimatedSinceByBucket, evaluateSpend, readSpendReading, runSpendBucketsStep, writeSpendBuckets, type SpendReading } from "./spend-buckets";

const reading: SpendReading = {
  as_of: "2026-10-18T00:14:00Z",
  free_credit: { total_usd: 50, left_usd: 9, expires: "2026-10-20T14:03:00Z" },
  pro_plus_pct: { cursor_models: 0, other_models: 0, grok_bot: 0 },
  on_demand: { used_usd: 0, limit_usd: 20 },
};
const at = (iso: string) => new Date(iso);
const days = (n: number) => new Date(Date.parse(reading.as_of) + n * 86_400_000);
const job = (iso: string, est: number | null, model = "gemini-4-argon", adapter = "cursor-cloud") => ({ worker_adapter: adapter, created_at: iso, started_at: iso, result_metadata: { cursor_model: model, cursor_est_cost_usd: est } });

describe("evaluateSpend", () => {
  it("Michael's reading: $41 real of $50, about $9 left, nothing stopped or asked, everything labelled an estimate", () => {
    const e = evaluateSpend({ reading, now: at("2026-10-18T06:00:00Z"), estimatedSinceUsd: 2 });
    assert.equal(e.realSpendUsdAtReading, 41);
    assert.equal(e.credit.leftEstUsd, 7);
    assert.equal(e.credit.exhausted, false);
    assert.equal(e.blocked, null);
    assert.equal(e.ask, null);
    assert.equal(e.label, "estimate");
    assert.match(e.summary, /Cursor Models 0%, Other Models 0%, Grok Bot 0%/);
  });
  it("the credit is used up by estimated launches since the reading, never below $0, and after it expires", () => {
    assert.equal(evaluateSpend({ reading, now: at("2026-10-18T06:00:00Z"), estimatedSinceUsd: 12 }).credit.exhausted, true);
    const gone = evaluateSpend({ reading, now: at("2026-10-20T14:04:00Z"), estimatedSinceUsd: 0 });
    assert.equal(gone.credit.exhausted, true);
    assert.match(gone.summary, /expired/);
  });
  it("an old reading does NOT stop Rick by itself until it is more than 10 days old; it asks after 7 days", () => {
    assert.equal(evaluateSpend({ reading, now: days(READING_ASK_DAYS - 0.5), estimatedSinceUsd: 0 }).ask, null);
    const ask = evaluateSpend({ reading, now: days(READING_ASK_DAYS + 0.5), estimatedSinceUsd: 0 });
    assert.equal(ask.ask?.code, "READING_OLD");
    assert.equal(ask.blocked, null, "asking is not stopping");
    assert.match(ask.summary, /NEEDS A FRESH READING/);
    const late = evaluateSpend({ reading, now: days(READING_STOP_DAYS - 0.5), estimatedSinceUsd: 0 });
    assert.equal(late.blocked, null, "9.5 days: still launching on the estimates");
    const stop = evaluateSpend({ reading, now: days(READING_STOP_DAYS + 0.5), estimatedSinceUsd: 0 });
    assert.equal(stop.blocked?.code, "READING_TOO_OLD");
    assert.equal(stop.ask, null, "a stop is not also an ask");
    // the credit being gone changes nothing about the age rule (the old daily pause is gone)
    const goneDay2 = evaluateSpend({ reading, now: at("2026-10-21T20:00:00Z"), estimatedSinceUsd: 0 });
    assert.equal(goneDay2.blocked, null);
  });
  it("a bucket asks above 70% and stops at 100% (a full bucket) (reading numbers, every bucket Rick still routes to); 70% itself does not ask", () => {
    for (const id of ["cursor_models", "grok_bot"] as const) {
      const at70 = evaluateSpend({ reading: { ...reading, pro_plus_pct: { [id]: BUCKET_ASK_PCT } }, now: at("2026-10-18T01:00:00Z"), estimatedSinceUsd: 0 });
      assert.equal(at70.ask, null, `${id} at exactly 70`);
      const at71 = evaluateSpend({ reading: { ...reading, pro_plus_pct: { [id]: BUCKET_ASK_PCT + 1 } }, now: at("2026-10-18T01:00:00Z"), estimatedSinceUsd: 0 });
      assert.equal(at71.ask?.code, "BUCKET_HIGH", id);
      assert.equal(at71.blocked, null);
      const below = evaluateSpend({ reading: { ...reading, pro_plus_pct: { [id]: BUCKET_STOP_PCT - 1 } }, now: at("2026-10-18T01:00:00Z"), estimatedSinceUsd: 0 });
      assert.equal(below.blocked, null, id);
      const full = evaluateSpend({ reading: { ...reading, pro_plus_pct: { [id]: BUCKET_STOP_PCT } }, now: at("2026-10-18T01:00:00Z"), estimatedSinceUsd: 0 });
      assert.equal(full.blocked?.code, "BUCKET_AT_STOP", id);
      assert.equal(full.ask, null);
    }
  });
  it("literal thresholds: a routed bucket (Cursor Models, Grok Bot) does not stop at 90, 99 or 99.9 and stops at exactly 100, whatever the constant says", () => {
    for (const id of ["cursor_models", "grok_bot"] as const) {
      for (const pct of [90, 99, 99.9]) assert.equal(evaluateSpend({ reading: { ...reading, pro_plus_pct: { [id]: pct } }, now: at("2026-10-18T01:00:00Z"), estimatedSinceUsd: 0 }).blocked, null, `${id} at ${pct}`);
      assert.equal(evaluateSpend({ reading: { ...reading, pro_plus_pct: { [id]: 100 } }, now: at("2026-10-18T01:00:00Z"), estimatedSinceUsd: 0 }).blocked?.code, "BUCKET_AT_STOP", `${id} at 100`);
      assert.equal(evaluateSpend({ reading: { ...reading, pro_plus_pct: { [id]: 70 } }, now: at("2026-10-18T01:00:00Z"), estimatedSinceUsd: 0 }).ask, null, `${id} at 70 does not ask`);
      assert.equal(evaluateSpend({ reading: { ...reading, pro_plus_pct: { [id]: 70.1 } }, now: at("2026-10-18T01:00:00Z"), estimatedSinceUsd: 0 }).ask?.code, "BUCKET_HIGH", `${id} at 70.1 asks`);
    }
    assert.equal(BUCKET_STOP_PCT, 100);
    assert.equal(BUCKET_ASK_PCT, 70);
  });
  it("launches since the reading move a bucket only once the free credit is used up, split by the model's bucket, when the allowance is known", () => {
    const r: SpendReading = { ...reading, free_credit: { total_usd: 50, left_usd: 9 }, pro_plus_pct: { cursor_models: 60, other_models: 0 }, pro_plus_allowance_usd: { cursor_models: 100, other_models: 100 } };
    // $9 credit left, $9 of launches since: all absorbed by the credit, the buckets do not move
    const absorbed = evaluateSpend({ reading: r, now: at("2026-10-18T06:00:00Z"), estimatedSinceUsd: 9, estimatedSinceByBucket: { cursor_models: 9 } });
    assert.equal(absorbed.buckets.find((b) => b.id === "cursor_models")?.pct, 60);
    // $9 credit, $19 of launches ($19 on Cursor Models): $10 overflow = 10 points of a $100 allowance -> 70%; one more dollar -> asks
    const over = evaluateSpend({ reading: r, now: at("2026-10-18T06:00:00Z"), estimatedSinceUsd: 20, estimatedSinceByBucket: { cursor_models: 20 } });
    assert.equal(over.buckets.find((b) => b.id === "cursor_models")?.pct, 71);
    assert.equal(over.ask?.code, "BUCKET_HIGH");
    assert.equal(over.buckets.find((b) => b.id === "cursor_models")?.readingPct, 60, "the dashboard figure is kept");
    const split = evaluateSpend({ reading: r, now: at("2026-10-18T06:00:00Z"), estimatedSinceUsd: 29, estimatedSinceByBucket: { cursor_models: 9, other_models: 20 } });
    assert.equal(split.buckets.find((b) => b.id === "other_models")?.pct, Math.round(((20 * (20 / 29)) / 100) * 1000) / 10);
    // estimated launches take it to 100 -> a stop (the work goes to the Claude queue)
    const stop = evaluateSpend({ reading: r, now: at("2026-10-18T06:00:00Z"), estimatedSinceUsd: 49, estimatedSinceByBucket: { cursor_models: 49 } });
    assert.equal(stop.buckets.find((b) => b.id === "cursor_models")?.pct, 100);
    assert.equal(stop.blocked?.code, "BUCKET_AT_STOP");
  });
  it("without a dollar allowance the estimate cannot move a bucket: the reading is used as it is", () => {
    const e = evaluateSpend({ reading: { ...reading, pro_plus_pct: { other_models: 50 } }, now: at("2026-10-18T06:00:00Z"), estimatedSinceUsd: 40, estimatedSinceByBucket: { other_models: 40 } });
    assert.equal(e.buckets.find((b) => b.id === "other_models")?.pct, 50);
  });
  it("any on-demand use stops Rick until Michael says OK, before the other rules", () => {
    const e = evaluateSpend({ reading: { ...reading, on_demand: { used_usd: 0.4, limit_usd: 20 }, pro_plus_pct: { cursor_models: 100 } }, now: at("2026-10-18T01:00:00Z"), estimatedSinceUsd: 0 });
    assert.equal(e.blocked?.code, "ON_DEMAND_IN_USE");
    assert.match(e.blocked?.reason ?? "", /\$0\.40 of \$20\.00/);
  });
});

describe("Other Models used up (Michael 2026-10-18 5:35 PM ET): nothing is routed there, so it does not stop Rick; on-demand stops Rick only when it grows past what Michael saw", () => {
  const spent: SpendReading = { ...reading, pro_plus_pct: { cursor_models: 1, other_models: 100, grok_bot: 0 }, on_demand: { used_usd: 0.07, limit_usd: 20, accepted_usd: 0.07 } };
  it("Other Models at 100% neither blocks nor asks, and its number is still shown", () => {
    const e = evaluateSpend({ reading: spent, now: new Date("2026-10-18T22:00:00Z"), estimatedSinceUsd: 0 });
    assert.equal(e.blocked, null);
    assert.equal(e.ask, null);
    assert.equal(e.buckets.find((b) => b.id === "other_models")?.pct, 100);
    assert.match(e.summary, /Other Models 100%/);
    assert.ok(UNROUTED_BUCKETS.has("other_models") && !UNROUTED_BUCKETS.has("cursor_models") && !UNROUTED_BUCKETS.has("grok_bot"));
  });
  it("Cursor Models still stops at 100% while Other Models is full", () => {
    const e = evaluateSpend({ reading: { ...spent, pro_plus_pct: { cursor_models: 100, other_models: 100 } }, now: new Date("2026-10-18T22:00:00Z"), estimatedSinceUsd: 0 });
    assert.equal(e.blocked?.code, "BUCKET_AT_STOP");
    assert.match(e.blocked?.reason ?? "", /Cursor Models/);
  });
  it("on-demand at the accepted amount does not stop Rick; one cent above it does; with nothing accepted any use stops (as before)", () => {
    const at = (used: number, accepted?: number) => evaluateSpend({ reading: { ...spent, on_demand: { used_usd: used, limit_usd: 20, ...(accepted == null ? {} : { accepted_usd: accepted }) } }, now: new Date("2026-10-18T22:00:00Z"), estimatedSinceUsd: 0 }).blocked?.code ?? null;
    assert.equal(at(0.07, 0.07), null);
    assert.equal(at(0.08, 0.07), "ON_DEMAND_IN_USE");
    assert.equal(at(0.01), "ON_DEMAND_IN_USE");
    assert.equal(at(0, undefined), null);
  });
});

describe("the helpers", () => {
  it("buckets by model: Composer, Auto and Grok 4.7 are Cursor Models, Grok Bot its own, the rest Other Models", () => {
    for (const m of ["composer-2.5", "default", "grok-4.7", "grok-4.6"]) assert.equal(bucketOfModel(m), "cursor_models", m);
    assert.equal(bucketOfModel("grok-bot"), "grok_bot");
    for (const m of ["gemini-4-argon", "gpt-5.6-sol", "claude-opus-5-5", "claude-sonnet-5-5", undefined, null]) assert.equal(bucketOfModel(m as string), "other_models", String(m));
  });
  it("estimatedSince counts only Cursor launches at or after the reading, flat price when no estimate; by bucket the same", () => {
    const jobs = [job("2026-10-18T00:20:00Z", 5.94), job("2026-10-17T23:00:00Z", 4), job("2026-10-18T01:00:00Z", null, "composer-2.5"), job("2026-10-18T02:00:00Z", 3, "gemini-4-argon", "claude-code")];
    assert.equal(estimatedSince(jobs, reading.as_of), 6.44);
    assert.deepEqual(estimatedSinceByBucket(jobs, reading.as_of), { cursor_models: 0.5, other_models: 5.94, grok_bot: 0 });
  });
  it("the reading file: missing or broken means no bucket gating; a good one parses; the status file is written", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spend-"));
    try {
      assert.equal(readSpendReading(dir), null);
      fs.writeFileSync(path.join(dir, "RICK_CURSOR_SPEND.json"), "{not json");
      assert.equal(readSpendReading(dir), null);
      fs.writeFileSync(path.join(dir, "RICK_CURSOR_SPEND.json"), JSON.stringify(reading));
      const r = readSpendReading(dir);
      assert.equal(r?.free_credit?.left_usd, 9);
      writeSpendBuckets(dir, evaluateSpend({ reading: r!, now: at("2026-10-18T01:00:00Z"), estimatedSinceUsd: 0 }), at("2026-10-18T01:00:00Z"));
      const out = JSON.parse(fs.readFileSync(path.join(dir, "rick-spend", "BUCKETS.json"), "utf8"));
      assert.equal(out.label, "estimate");
      assert.equal(out.realSpendUsdAtReading, 41);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("the planner obeys the stop but not the ask", () => {
  const base = { now: new Date("2026-10-18T06:00:00Z"), jobs: [], runnableTaskCount: 3, waitingGateCount: 0, launchesToday: 0, lastProgressAt: null, idleAlertOpen: false, heals: [] };
  it("a stop launches nothing; an ask (7 days old, bucket at 75%) still launches", () => {
    assert.ok(planDoctorPass({ ...base }).some((a) => a.kind === "launch_next"));
    const hot = evaluateSpend({ reading: { ...reading, pro_plus_pct: { cursor_models: 100 } }, now: base.now, estimatedSinceUsd: 0 });
    assert.ok(!planDoctorPass({ ...base, spendBucketsBlocked: `Cursor spend: ${hot.blocked!.reason}` }).some((a) => a.kind === "launch_next"));
    const warm = evaluateSpend({ reading: { ...reading, pro_plus_pct: { cursor_models: 75 } }, now: base.now, estimatedSinceUsd: 0 });
    assert.ok(warm.ask && !warm.blocked);
    assert.ok(planDoctorPass({ ...base, spendBucketsBlocked: warm.blocked ? "x" : null }).some((a) => a.kind === "launch_next"));
  });
});

describe("the doctor's spend step", () => {
  const now = new Date("2026-10-18T06:00:00Z");
  const withReading = (r: object) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spend-step-"));
    fs.writeFileSync(path.join(dir, "RICK_CURSOR_SPEND.json"), JSON.stringify(r));
    return dir;
  };
  const run = (dir: string, nowAt = now, infraAlerted: Record<string, boolean> = {}, jobs: Parameters<typeof runSpendBucketsStep>[0]["jobs"] = []) => runSpendBucketsStep({ hermesHome: dir, now: nowAt, jobs, infraAlerted });
  it("no reading: no stop, one plain line, nothing written", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spend-step-"));
    try {
      const s = run(dir);
      assert.equal(s.blocked, null);
      assert.match(s.lines[0], /none yet/);
      assert.equal(fs.existsSync(path.join(dir, "rick-spend")), false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
  it("a healthy reading: a summary line, BUCKETS.json written, no stop, no alert, no notice", () => {
    const dir = withReading(reading);
    try {
      const s = run(dir);
      assert.deepEqual([s.blocked, s.alert, s.notice], [null, null, null]);
      assert.match(s.lines[0], /free credit about \$9\.00 left/);
      assert.ok(fs.existsSync(path.join(dir, "rick-spend", "BUCKETS.json")));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
  it("a full bucket (100%) stops launches and alerts ONCE; a newer reading forgets the old alert", () => {
    const dir = withReading({ ...reading, pro_plus_pct: { cursor_models: 100 } });
    try {
      const first = run(dir);
      assert.match(first.blocked ?? "", /^Cursor spend: Cursor Models is estimated at 100%/);
      assert.match(first.alert ?? "", /launches stopped/);
      assert.equal(first.notice, null);
      const second = run(dir, new Date(now.getTime() + 300_000), first.infraAlerted);
      assert.ok(second.blocked, "still stopped");
      assert.equal(second.alert, null, "no second alert for the same reading");
      fs.writeFileSync(path.join(dir, "RICK_CURSOR_SPEND.json"), JSON.stringify({ ...reading, as_of: "2026-10-18T05:00:00Z", pro_plus_pct: { cursor_models: 100 } }));
      assert.match(run(dir, now, second.infraAlerted).alert ?? "", /launches stopped/, "a new reading that is still stopped alerts again");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
  it("a bucket above 70% and a reading over 7 days old each send ONE app notice and never stop launches", () => {
    const dir = withReading({ ...reading, pro_plus_pct: { cursor_models: 75 } });
    try {
      const warm = run(dir);
      assert.equal(warm.blocked, null);
      assert.equal(warm.alert, null);
      assert.match(warm.notice ?? "", /^Rick: Cursor Models is estimated at 75% .* fresh Cursor dashboard reading\.$/);
      assert.equal(run(dir, now, warm.infraAlerted).notice, null, "once");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    const dir2 = withReading(reading);
    try {
      const old = run(dir2, days(8));
      assert.equal(old.blocked, null);
      assert.match(old.notice ?? "", /reading is 8 days old/);
      assert.match(run(dir2, days(11)).blocked ?? "", /11 days old/);
    } finally {
      fs.rmSync(dir2, { recursive: true, force: true });
    }
  });
  it("estimated launches since the reading come off the credit and can move a bucket (allowance known)", () => {
    const dir = withReading({ ...reading, pro_plus_pct: { cursor_models: 60 }, pro_plus_allowance_usd: { cursor_models: 50 } });
    try {
      const jobs = [job("2026-10-18T01:00:00Z", 5.94), job("2026-10-18T02:00:00Z", 20, "grok-4.6")];
      const s = run(dir, now, {}, jobs);
      assert.match(s.lines[0], /free credit used up/);
      // 25.94 estimated since, $9 credit absorbs part: overflow 16.94 of 25.94; the $20 Grok launch is Cursor Models: 20 x 16.94/25.94 = $13.06 / $50 = +26.1 points -> 86.1% (high: it asks, no stop yet)
      assert.equal(s.blocked, null);
      assert.match(s.notice ?? "", /Cursor Models is estimated at 86\.1%/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
