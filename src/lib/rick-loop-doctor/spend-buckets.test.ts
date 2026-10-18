import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { bucketOfModel, estimatedSince, evaluateSpend, runSpendBucketsStep, readSpendReading, writeSpendBuckets, BUCKET_STOP_PCT, READING_MAX_AGE_HOURS, type SpendReading } from "./spend-buckets";

const reading: SpendReading = {
  as_of: "2026-10-18T00:18:00Z",
  free_credit: { total_usd: 50, left_usd: 9, expires: "2026-10-20T14:03:00Z" },
  pro_plus_pct: { cursor_models: 0, other_models: 0, grok_bot: 0 },
  on_demand: { used_usd: 0, limit_usd: 20 },
};
const at = (iso: string) => new Date(iso);

describe("evaluateSpend", () => {
  it("Michael's reading: $41 real of $50, about $9 left, nothing blocked, everything labelled an estimate", () => {
    const e = evaluateSpend({ reading, now: at("2026-10-18T06:00:00Z"), estimatedSinceUsd: 2 });
    assert.equal(e.realSpendUsdAtReading, 41);
    assert.equal(e.credit.leftEstUsd, 7);
    assert.equal(e.credit.exhausted, false);
    assert.equal(e.blocked, null);
    assert.equal(e.label, "estimate");
    assert.match(e.summary, /estimate/);
    assert.match(e.summary, /Cursor Models 0%, Other Models 0%, Grok Bot 0%/);
  });
  it("the credit is used up by estimated launches since the reading, never below $0", () => {
    const e = evaluateSpend({ reading, now: at("2026-10-18T06:00:00Z"), estimatedSinceUsd: 12 });
    assert.equal(e.credit.leftEstUsd, 0);
    assert.equal(e.credit.exhausted, true);
  });
  it("the credit counts as gone after it expires (Oct 20 10:03 AM ET)", () => {
    const e = evaluateSpend({ reading, now: at("2026-10-20T14:04:00Z"), estimatedSinceUsd: 0 });
    assert.equal(e.credit.exhausted, true);
    assert.match(e.summary, /expired/);
  });
  it("stops at 90% of ANY bucket, and not at 89%", () => {
    for (const id of ["cursor_models", "other_models", "grok_bot"] as const) {
      const hot = evaluateSpend({ reading: { ...reading, pro_plus_pct: { ...reading.pro_plus_pct, [id]: BUCKET_STOP_PCT } }, now: at("2026-10-18T01:00:00Z"), estimatedSinceUsd: 0 });
      assert.equal(hot.blocked?.code, "BUCKET_AT_STOP", id);
      const ok = evaluateSpend({ reading: { ...reading, pro_plus_pct: { ...reading.pro_plus_pct, [id]: BUCKET_STOP_PCT - 1 } }, now: at("2026-10-18T01:00:00Z"), estimatedSinceUsd: 0 });
      assert.equal(ok.blocked, null, id);
    }
  });
  it("any on-demand use stops Rick until Michael says OK", () => {
    const e = evaluateSpend({ reading: { ...reading, on_demand: { used_usd: 0.4, limit_usd: 20 } }, now: at("2026-10-18T01:00:00Z"), estimatedSinceUsd: 0 });
    assert.equal(e.blocked?.code, "ON_DEMAND_IN_USE");
    assert.match(e.blocked?.reason ?? "", /\$0\.40 of \$20\.00/);
  });
  it("once the credit is gone a reading older than a day is not trusted; while credit remains an old reading is fine", () => {
    const gone = evaluateSpend({ reading, now: at(`2026-10-20T15:00:00Z`), estimatedSinceUsd: 0 });
    assert.equal(gone.blocked?.code, "READING_TOO_OLD");
    assert.ok(gone.ageHours > READING_MAX_AGE_HOURS);
    const fresh = evaluateSpend({ reading: { ...reading, as_of: "2026-10-20T14:30:00Z" }, now: at("2026-10-20T15:00:00Z"), estimatedSinceUsd: 0 });
    assert.equal(fresh.blocked, null, "a fresh reading after expiry with buckets at 0% may launch");
    const withCredit = evaluateSpend({ reading, now: at("2026-10-19T20:00:00Z"), estimatedSinceUsd: 0 });
    assert.equal(withCredit.blocked, null, "credit left: an old reading does not stop launches");
  });
  it("the order: on-demand first, then a hot bucket, then an old reading", () => {
    const both = evaluateSpend({ reading: { ...reading, on_demand: { used_usd: 1, limit_usd: 20 }, pro_plus_pct: { cursor_models: 95 } }, now: at("2026-10-18T01:00:00Z"), estimatedSinceUsd: 0 });
    assert.equal(both.blocked?.code, "ON_DEMAND_IN_USE");
  });
});

describe("the helpers", () => {
  it("buckets by model: Composer and Auto are Cursor Models, Grok Bot its own, the rest Other Models", () => {
    assert.equal(bucketOfModel("composer-2.5"), "cursor_models");
    assert.equal(bucketOfModel("default"), "cursor_models");
    assert.equal(bucketOfModel("grok-bot"), "grok_bot");
    assert.equal(bucketOfModel("gemini-4-argon"), "other_models");
    assert.equal(bucketOfModel("grok-4.7"), "other_models");
    assert.equal(bucketOfModel(undefined), "other_models");
  });
  it("estimatedSince counts only Cursor launches at or after the reading, flat price when no estimate", () => {
    const j = (at: string, est: number | null, adapter = "cursor-cloud") => ({ worker_adapter: adapter, created_at: at, started_at: at, result_metadata: est == null ? null : { cursor_est_cost_usd: est } });
    const jobs = [j("2026-10-18T00:03:00Z", 5.94), j("2026-10-17T23:00:00Z", 4), j("2026-10-18T01:00:00Z", null), j("2026-10-18T02:00:00Z", 3, "claude-code")];
    assert.equal(estimatedSince(jobs, "2026-10-18T00:00:00Z"), 6.44);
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

import { planDoctorPass } from "./decide";

describe("the planner obeys the bucket stop", () => {
  const base = { now: new Date("2026-10-18T06:00:00Z"), jobs: [], runnableTaskCount: 3, waitingGateCount: 0, launchesToday: 0, lastProgressAt: null, idleAlertOpen: false, heals: [] };
  it("a bucket at 90% (or on-demand in use) launches nothing; with the readings fine it launches", () => {
    assert.ok(planDoctorPass({ ...base }).some((a) => a.kind === "launch_next"));
    const hot = evaluateSpend({ reading: { ...reading, pro_plus_pct: { other_models: 91 } }, now: base.now, estimatedSinceUsd: 0 });
    assert.ok(hot.blocked);
    assert.ok(!planDoctorPass({ ...base, spendBucketsBlocked: `Cursor spend: ${hot.blocked!.reason}` }).some((a) => a.kind === "launch_next"));
    const fine = evaluateSpend({ reading, now: base.now, estimatedSinceUsd: 0 });
    assert.ok(planDoctorPass({ ...base, spendBucketsBlocked: fine.blocked ? "x" : null }).some((a) => a.kind === "launch_next"));
  });
});

describe("the doctor's spend step", () => {
  const now = new Date("2026-10-18T06:00:00Z");
  const withReading = (r: object) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spend-step-"));
    fs.writeFileSync(path.join(dir, "RICK_CURSOR_SPEND.json"), JSON.stringify(r));
    return dir;
  };
  it("no reading: no stop, one plain line, nothing written", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spend-step-"));
    try {
      const s = runSpendBucketsStep({ hermesHome: dir, now, jobs: [], infraAlerted: {} });
      assert.equal(s.blocked, null);
      assert.match(s.lines[0], /none yet/);
      assert.equal(fs.existsSync(path.join(dir, "rick-spend")), false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
  it("a healthy reading: a summary line, BUCKETS.json written, no stop, no alert", () => {
    const dir = withReading(reading);
    try {
      const s = runSpendBucketsStep({ hermesHome: dir, now, jobs: [], infraAlerted: {} });
      assert.equal(s.blocked, null);
      assert.equal(s.alert, null);
      assert.match(s.lines[0], /free credit about \$9\.00 left/);
      assert.ok(fs.existsSync(path.join(dir, "rick-spend", "BUCKETS.json")));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
  it("a bucket at 90% stops launches and alerts ONCE; a newer reading forgets the old alert", () => {
    const dir = withReading({ ...reading, pro_plus_pct: { other_models: 90 } });
    try {
      const first = runSpendBucketsStep({ hermesHome: dir, now, jobs: [], infraAlerted: {} });
      assert.match(first.blocked ?? "", /^Cursor spend: Other Models is at 90%/);
      assert.match(first.alert ?? "", /launches stopped/);
      const second = runSpendBucketsStep({ hermesHome: dir, now: new Date(now.getTime() + 300_000), jobs: [], infraAlerted: first.infraAlerted });
      assert.ok(second.blocked, "still stopped");
      assert.equal(second.alert, null, "no second alert for the same reading");
      fs.writeFileSync(path.join(dir, "RICK_CURSOR_SPEND.json"), JSON.stringify({ ...reading, as_of: "2026-10-18T05:00:00Z", pro_plus_pct: { other_models: 95 } }));
      const third = runSpendBucketsStep({ hermesHome: dir, now, jobs: [], infraAlerted: second.infraAlerted });
      assert.match(third.alert ?? "", /launches stopped/, "a new reading that is still stopped alerts again");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
  it("estimated launches since the reading come off the credit", () => {
    const dir = withReading(reading);
    try {
      const jobs = [{ worker_adapter: "cursor-cloud", created_at: "2026-10-18T01:00:00Z", started_at: "2026-10-18T01:00:01Z", result_metadata: { cursor_est_cost_usd: 5.94 } }];
      const s = runSpendBucketsStep({ hermesHome: dir, now, jobs, infraAlerted: {} });
      assert.match(s.lines[0], /free credit about \$3\.06 left/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
