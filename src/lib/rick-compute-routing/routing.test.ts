import assert from "node:assert/strict";
import test from "node:test";
import { budgetState, routeLogLine, routeRequest, shareSummary, type RouteRequest } from "./routing";

const base: RouteRequest = { taskType: "routine", promptTokens: 2000, localContextWindow: 32000, localAvailable: true };

test("volume work stays local", () => {
  const d = routeRequest({ ...base, taskType: "bulk" });
  assert.deepEqual([d.provider, d.reason, d.escalated, d.cloudReview], ["local", "LOCAL_DEFAULT", false, false]);
});

test("(1) task type: loop changes and security go to Claude, big refactors and code to Cursor", () => {
  assert.equal(routeRequest({ ...base, taskType: "loop_change" }).provider, "claude");
  assert.equal(routeRequest({ ...base, taskType: "security" }).provider, "claude");
  assert.equal(routeRequest({ ...base, taskType: "refactor" }).provider, "cursor");
  assert.equal(routeRequest({ ...base, taskType: "code" }).reason, "CODE_TO_CURSOR");
  assert.equal(routeRequest({ ...base, taskType: "research", promptTokens: 40000 }).provider, "claude", "too big for local, research goes to Claude");
});

test("(2) size: more than 80% of the local window goes to the cloud", () => {
  assert.equal(routeRequest({ ...base, promptTokens: 25600 }).provider, "local");
  const d = routeRequest({ ...base, promptTokens: 25601 });
  assert.deepEqual([d.provider, d.reason, d.escalated], ["claude", "TOO_BIG_FOR_LOCAL", true]);
});

test("(3) confidence and (4) failures: low score retries once in the cloud, two failures go to the cloud", () => {
  assert.equal(routeRequest({ ...base, localScore: 0.59 }).reason, "LOW_CONFIDENCE");
  assert.equal(routeRequest({ ...base, localScore: 0.6 }).provider, "local");
  assert.equal(routeRequest({ ...base, priorLocalFailures: 1 }).provider, "local");
  assert.equal(routeRequest({ ...base, priorLocalFailures: 2 }).reason, "TWO_LOCAL_FAILURES");
});

test("(5) stakes: local drafts, a cloud model reviews before it reaches Michael", () => {
  const d = routeRequest({ ...base, highStakes: true });
  assert.deepEqual([d.provider, d.cloudReview, d.needsMichael], ["local", true, false]);
});

test("no local model yet (before the 3090 PC): everything uses today's cloud setup", () => {
  assert.equal(routeRequest({ ...base, localAvailable: false }).provider, "claude");
  assert.equal(routeRequest({ ...base, localAvailable: false, taskType: "code" }).provider, "cursor");
  assert.equal(routeRequest({ ...base, localAvailable: false }).reason, "NO_LOCAL");
});

test("budget: warns at 80%, and a used-up cap stops cloud escalation and asks Michael", () => {
  assert.deepEqual(budgetState(70, 100), { state: "ok", pct: 70 });
  assert.deepEqual(budgetState(80, 100), { state: "warn", pct: 80 });
  assert.deepEqual(budgetState(100, 100), { state: "capped", pct: 100 });
  assert.deepEqual(budgetState(5, 0), { state: "ok", pct: 0 });
  const capped = { cloudSpentUsd: 100, cloudCapUsd: 100 };
  const d = routeRequest({ ...base, taskType: "security", ...capped });
  assert.deepEqual([d.provider, d.reason, d.needsMichael, d.escalated], ["none", "BUDGET_CAPPED", true, false]);
  const held = routeRequest({ ...base, highStakes: true, ...capped });
  assert.deepEqual([held.provider, held.cloudReview, held.needsMichael], ["local", false, true]);
  assert.equal(routeRequest({ ...base, ...capped }).provider, "local", "ordinary local work is unaffected by the cap");
});

test("log line and share summary say which provider and why", () => {
  const req = { ...base, taskType: "security" as const };
  const d = routeRequest(req);
  assert.match(routeLogLine(req, d, new Date("2026-10-16T12:00:00Z")), /^2026-10-16T12:00:00.000Z security -> claude \(TASK_TYPE\): security goes straight to Claude$/);
  const s = shareSummary([
    ...Array.from({ length: 9 }, () => ({ at: "x", taskType: "bulk" as const, provider: "local" as const, reason: "LOCAL_DEFAULT" as const })),
    { at: "x", taskType: "security" as const, provider: "claude" as const, reason: "TASK_TYPE" as const },
    { at: "x", taskType: "bulk" as const, provider: "none" as const, reason: "BUDGET_CAPPED" as const },
  ]);
  assert.deepEqual(s, { total: 10, localPct: 90, cloudPct: 10, reasons: { TASK_TYPE: 1 } });
  assert.deepEqual(shareSummary([]), { total: 0, localPct: 0, cloudPct: 0, reasons: {} });
});
