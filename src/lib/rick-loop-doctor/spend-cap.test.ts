import assert from "node:assert/strict";
import { test } from "node:test";
import { creditPeriodStart, monthlySpendStatus, resolveSpendPeriod, spendCapLine } from "./spend-cap";
import { planDoctorPass } from "./decide";

const job = (created_at: string, adapter = "cursor-cloud") => ({ worker_adapter: adapter, created_at, started_at: created_at });
const now = new Date("2026-10-16T16:00:00.000Z");

test("credit period starts at the latest monthly step of the renewal date", () => {
  assert.equal(creditPeriodStart(now, "2026-10-15").toISOString(), "2026-10-15T00:00:00.000Z");
  assert.equal(creditPeriodStart(now, "2026-09-20").toISOString(), "2026-09-20T00:00:00.000Z");
  assert.equal(creditPeriodStart(now, "2026-10-20").toISOString(), "2026-09-20T00:00:00.000Z");
  assert.equal(creditPeriodStart(now, null).toISOString(), "2026-10-01T00:00:00.000Z");
});

test("only cursor launches inside the period count, and the cap stops at the cap", () => {
  const jobs = [job("2026-10-14T10:00:00Z"), job("2026-10-15T10:00:00Z"), job("2026-10-16T10:00:00Z"), job("2026-10-16T11:00:00Z", "claude-code"), { worker_adapter: "cursor-cloud", created_at: "2026-10-16T12:00:00Z" }];
  const s = monthlySpendStatus({ jobs, now, renewsOn: "2026-10-15", capUsd: 1, costPerLaunchUsd: 0.5 });
  assert.equal(s.launches, 2);
  assert.equal(s.estimatedUsd, 1);
  assert.equal(s.reached, true);
  assert.match(spendCapLine(s), /estimated cap is retired/, "the estimate is still counted, but it never stops a launch (retired 2026-10-18)");
  assert.equal(monthlySpendStatus({ jobs, now, renewsOn: "2026-10-15", capUsd: 1.01, costPerLaunchUsd: 0.5 }).reached, false);
});

const base = { now, jobs: [], runnableTaskCount: 3, waitingGateCount: 0, launchesToday: 0, lastProgressAt: null, idleAlertOpen: false, heals: [] };

test("the planner launches nothing once the spend cap is reached", () => {
  assert.ok(planDoctorPass({ ...base }).some((a) => a.kind === "launch_next"));
  assert.ok(!planDoctorPass({ ...base, spendCapReached: true }).some((a) => a.kind === "launch_next"));
});

const special = { start: "2026-10-15T00:00:00.000Z", end: "2026-10-20T14:03:00.000Z", capUsd: 45 };

test("the one-off period has its own cap, then the plan cap applies from its end and its launches stop counting", () => {
  const cfg = { renewsOn: "2026-11-15", specialPeriod: special };
  assert.deepEqual(resolveSpendPeriod(new Date("2026-10-17T12:00:00Z"), cfg, 20).capUsd, 45);
  const after = resolveSpendPeriod(new Date("2026-10-21T12:00:00Z"), cfg, 20);
  assert.equal(after.capUsd, 20);
  assert.equal(after.start.toISOString(), "2026-10-20T14:03:00.000Z");
  assert.equal(resolveSpendPeriod(new Date("2026-11-16T12:00:00Z"), cfg, 20).start.toISOString(), "2026-11-15T00:00:00.000Z");
  const jobs = [job("2026-10-16T10:00:00Z"), job("2026-10-18T10:00:00Z"), job("2026-10-21T10:00:00Z")];
  const inSpecial = monthlySpendStatus({ jobs: jobs.slice(0, 2), now: new Date("2026-10-19T00:00:00Z"), renewsOn: "2026-11-15", capUsd: 20, costPerLaunchUsd: 0.5, specialPeriod: special });
  assert.equal(inSpecial.capUsd, 45);
  assert.equal(inSpecial.launches, 2);
  const later = monthlySpendStatus({ jobs, now: new Date("2026-10-22T00:00:00Z"), renewsOn: "2026-11-15", capUsd: 20, costPerLaunchUsd: 0.5, specialPeriod: special });
  assert.equal(later.launches, 1);
  assert.equal(later.capUsd, 20);
});
