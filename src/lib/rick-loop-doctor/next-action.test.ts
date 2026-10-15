import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";
import { assessLoop, checkIdle, cursorOutOfCredits, parseRenewalDate, findOverdue, staleGateIsReplaced, GATE_RULES, JOB_RULES, TASK_RULES, whyNotStarting, type LoopContext } from "./next-action";

const made: string[] = [];
after(() => {
  for (const d of made) fs.rmSync(d, { recursive: true, force: true });
});

const now = new Date("2026-10-14T12:00:00Z");
const ago = (min: number) => new Date(now.getTime() - min * 60000).toISOString();
const ctx = (over: Partial<LoopContext> = {}): LoopContext => ({ nightShiftNow: false, cursorOutOfCredits: false, cursorRenewsOn: null, launchesToday: 0, dailyLaunchCap: 3, waitingGates: 0, waitingGateCap: 3, areaClash: false, launchProblem: null, ...over });
const task = (state: string, item = "demo", updated = ago(5)) => ({ task_id: `rt_${item}${state}`, roadmap_item: item, state, updated_at: updated });

test("every task, job and gate state has an owner and a next action", () => {
  for (const rules of [TASK_RULES, JOB_RULES, GATE_RULES]) {
    for (const [state, rule] of Object.entries(rules)) {
      assert.ok(rule.next.length > 5, state);
      assert.ok(["rick", "worker", "michael", "claude", "none"].includes(rule.owner), state);
      // a state someone is supposed to act on has a time limit
      if (rule.owner !== "none") assert.ok(rule.limitMinutes && rule.limitMinutes > 0, `${state} has no time limit`);
    }
  }
});

test("the rules cover the real state lists in the code", () => {
  const types = fs.readFileSync(path.join(process.cwd(), "src/lib/rick-worker-orchestrator/types.ts"), "utf8");
  const gates = fs.readFileSync(path.join(process.cwd(), "src/lib/rick-discord-human-gate/types.ts"), "utf8");
  const listed = (src: string, name: string) => [...src.slice(src.indexOf(`export type ${name}`)).split(";")[0].matchAll(/"([A-Z_]+)"/g)].map((m) => m[1]);
  assert.deepEqual(listed(types, "RoadmapTaskState").sort(), Object.keys(TASK_RULES).sort());
  assert.deepEqual(listed(types, "WorkerJobState").sort(), Object.keys(JOB_RULES).sort());
  assert.deepEqual(listed(gates, "HumanGateStatus").sort(), Object.keys(GATE_RULES).sort());
});

test("things past their limit are listed, worst first; an unknown state is reported as ownerless", () => {
  const o = findOverdue({
    now,
    tasks: [task("READY", "a", ago(40)), task("READY", "b", ago(10)), task("MYSTERY", "c")],
    jobs: [{ id: "j1", roadmap_item: "a", state: "RUNNING", started_at: ago(300) }],
    gates: [{ gate_id: "dhg_1", status: "PENDING", roadmap_item: "x", created_at: ago(60) }],
  });
  assert.deepEqual(o.map((x) => x.item).sort(), ["a", "a", "c"]);
  assert.match(o.find((x) => x.item === "c")!.next, /no rule exists/);
  assert.equal(o[0].state, "RUNNING", "300 min against a 120 min limit is worst");
});

test("the one line says what Rick is doing, or what it waits on and why", () => {
  const run = assessLoop({ now, lastProgressAt: ago(1), ctx: ctx(), tasks: [task("RUNNING", "feature")], jobs: [{ id: "j", roadmap_item: "feature", state: "RUNNING", started_at: ago(20) }], gates: [] });
  assert.match(run.headline, /^Rick is doing feature \(a worker has been on it 20 min\)\.$/);
  const wait = assessLoop({ now, lastProgressAt: ago(1), ctx: ctx(), tasks: [], jobs: [], gates: [{ gate_id: "d", status: "PENDING", roadmap_item: "loop-x", created_at: ago(5) }] });
  assert.equal(wait.headline, "Rick is waiting on Michael because 1 approval is waiting: loop-x.");
  const limit = assessLoop({ now, lastProgressAt: ago(5), ctx: ctx({ launchesToday: 3 }), tasks: [task("READY"), task("READY", "two")], jobs: [], gates: [] });
  assert.match(limit.headline, /waiting to start 2 tasks because today's launch limit \(3\) is used up/);
  const none = assessLoop({ now, lastProgressAt: ago(5), ctx: ctx(), tasks: [task("DONE")], jobs: [], gates: [] });
  assert.equal(none.headline, "Rick has nothing queued.");
  const blocked = assessLoop({ now, lastProgressAt: ago(5), ctx: ctx(), tasks: [task("BLOCKED_DEPENDENCY")], jobs: [], gates: [] });
  assert.match(blocked.headline, /waiting on earlier tasks/);
});

test("every known reason a ready task does not start is named", () => {
  assert.match(whyNotStarting(ctx({ launchProblem: "Cursor spend limit" })), /launch failed: Cursor spend limit/);
  assert.match(whyNotStarting(ctx({ waitingGates: 3 })), /3 approvals are already waiting/);
  assert.match(whyNotStarting(ctx({ areaClash: true })), /same area/);
  assert.match(whyNotStarting(ctx({ nightShiftNow: true })), /night shift is on/);
  assert.match(whyNotStarting(ctx({ cursorOutOfCredits: true, cursorRenewsOn: "2026-10-15" })), /Cursor is out of credits until 2026-10-15/);
  assert.match(whyNotStarting(ctx({ cursorOutOfCredits: true })), /until the credits renew/);
  assert.equal(whyNotStarting(ctx()), "");
});

test("self-check: idle 30+ min with READY work is explained when a cause is known, unexplained when not", () => {
  const tasks = [task("READY")];
  assert.deepEqual(checkIdle({ tasks, jobs: [], lastProgressAt: ago(29), now, ctx: ctx() }), { idle: false });
  assert.deepEqual(checkIdle({ tasks, jobs: [{ id: "j", roadmap_item: "x", state: "RUNNING" }], lastProgressAt: ago(90), now, ctx: ctx() }), { idle: false });
  assert.deepEqual(checkIdle({ tasks: [task("DONE")], jobs: [], lastProgressAt: ago(90), now, ctx: ctx() }), { idle: false });
  const known = checkIdle({ tasks, jobs: [], lastProgressAt: ago(45), now, ctx: ctx({ launchProblem: "invalid model" }) });
  assert.equal(known.idle && known.explained, true);
  const unknown = checkIdle({ tasks, jobs: [], lastProgressAt: ago(45), now, ctx: ctx() });
  assert.equal(unknown.idle && !unknown.explained, true);
  const a = assessLoop({ now, lastProgressAt: ago(45), ctx: ctx(), tasks, jobs: [], gates: [] });
  assert.match(a.headline, /has not started for 45 min, and the cause is unknown/);
});

test("Health shows the one line and the overdue list", async () => {
  const { readNextAction } = await import("../../../control-center/lib/health-ops-status.js");
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "nextaction-"));
  made.push(home);
  assert.match(readNextAction({ HERMES_HOME: home } as never).headline, /not reported yet/);
  const a = assessLoop({ now, lastProgressAt: ago(5), ctx: ctx(), tasks: [task("READY", "slow", ago(50))], jobs: [], gates: [] });
  fs.mkdirSync(path.join(home, "rick-loop-doctor"), { recursive: true });
  fs.writeFileSync(path.join(home, "rick-loop-doctor", "next-action.json"), JSON.stringify({ assessment: a }));
  const n = readNextAction({ HERMES_HOME: home } as never);
  assert.match(n.headline, /^Rick is about to start 1 task/);
  assert.equal(n.overdue[0].item, "slow");
});

const job = (created: string, state: string, message = "", adapter = "cursor-cloud") => ({ worker_adapter: adapter, state, created_at: created, failure_metadata: message ? { error_message: message } : undefined });

test("Cursor out of credits is read from the latest launch failure, and a later start clears it", () => {
  assert.equal(cursorOutOfCredits([job("2026-10-14T10:00:00Z", "FAILED_RETRYABLE", "You have reached your hard limit")]), true);
  assert.equal(cursorOutOfCredits([job("2026-10-14T10:00:00Z", "FAILED_TERMINAL", "Your spend limit was reached")]), true);
  assert.equal(cursorOutOfCredits([job("2026-10-14T09:00:00Z", "FAILED_RETRYABLE", "hard limit"), job("2026-10-14T11:00:00Z", "RUNNING")]), false, "a later launch worked");
  assert.equal(cursorOutOfCredits([job("2026-10-14T10:00:00Z", "FAILED_RETRYABLE", "Model 'x' is not available or invalid.")]), false, "a model refusal is not a credit problem");
  assert.equal(cursorOutOfCredits([job("2026-10-14T10:00:00Z", "FAILED_RETRYABLE", "quota", "ollama-cloud")]), false, "only Cursor counts");
  assert.equal(cursorOutOfCredits([]), false);
  assert.equal(parseRenewalDate("2026-10-15"), "2026-10-15");
  assert.equal(parseRenewalDate("2026-10-15T00:00:00Z"), "2026-10-15");
  assert.equal(parseRenewalDate("soon"), null);
});

test("11 ready tasks with Cursor out of credits gives a calm line and no unexplained-idle alert", () => {
  const tasks = Array.from({ length: 11 }, (_, i) => task("READY", `t${i}`));
  const a = assessLoop({ now, lastProgressAt: ago(300), tasks, jobs: [], gates: [], ctx: ctx({ cursorOutOfCredits: true, cursorRenewsOn: "2026-10-15" }) });
  assert.equal(a.headline, "Rick is waiting to start 11 tasks because Cursor is out of credits until 2026-10-15.");
  assert.equal(a.idle.idle && a.idle.explained, true, "known cause: the doctor logs it once and sends no phone alert");
  const day = assessLoop({ now, lastProgressAt: ago(300), tasks, jobs: [], gates: [], ctx: ctx({ launchesToday: 3 }) });
  assert.match(day.headline, /today's launch limit \(3\) is used up/);
  const night = assessLoop({ now, lastProgressAt: ago(300), tasks, jobs: [], gates: [], ctx: ctx({ nightShiftNow: true }) });
  assert.equal(night.idle.idle && night.idle.explained, true);
});

test("the 60-minute idle alert stays quiet when a known cause explains it (source check)", () => {
  const text = fs.readFileSync(path.join(process.cwd(), "scripts", "rick-loop-doctor.mts"), "utf8");
  const at = text.indexOf('action.kind === "alert_idle"');
  const body = text.slice(at, at + 900);
  assert.match(body, /knownIdleCause/);
  assert.ok(body.indexOf("knownIdleCause") < body.indexOf("phone("), "the calm check runs before any phone alert");
});

test("old stale gates are history and are not reported as overdue", () => {
  const o = findOverdue({ now, tasks: [], jobs: [], gates: [{ gate_id: "dhg_old", status: "STALE", roadmap_item: "old", stale_at: ago(5000) }, { gate_id: "dhg_new", status: "STALE", roadmap_item: "new", stale_at: ago(90) }] });
  assert.deepEqual(o.map((x) => x.item), ["new"]);
});

test("a stale gate that was re-gated and landed is history, not overdue (loop-ramp-safety, PR 566)", () => {
  const stale = { gate_id: "dhg_old", status: "STALE", roadmap_item: "loop-ramp-safety", pr_number: 566, created_at: ago(300), stale_at: ago(240) };
  const landed = { gate_id: "dhg_new", status: "CONSUMED", roadmap_item: "loop-ramp-safety", pr_number: 566, created_at: ago(280) };
  assert.equal(staleGateIsReplaced(stale, [stale, landed]), true);
  assert.deepEqual(findOverdue({ now, tasks: [], jobs: [], gates: [stale, landed] }).map((x) => x.id), []);
  // alone, or next to a gate for a different PR, it is still overdue
  assert.equal(staleGateIsReplaced(stale, [stale]), false);
  assert.deepEqual(findOverdue({ now, tasks: [], jobs: [], gates: [stale] }).map((x) => x.id), ["dhg_old"]);
  assert.deepEqual(findOverdue({ now, tasks: [], jobs: [], gates: [stale, { ...landed, pr_number: 567, roadmap_item: "something-else" }] }).map((x) => x.id), ["dhg_old"]);
  // the same roadmap item redone on a new pull request (580 redone as 581) also replaces it
  assert.equal(staleGateIsReplaced({ ...stale, pr_number: 580 }, [{ ...stale, pr_number: 580 }, { ...landed, pr_number: 581 }]), true);
  assert.equal(staleGateIsReplaced({ ...stale, pr_number: 580 }, [{ ...stale, pr_number: 580 }, { ...landed, pr_number: 581, roadmap_item: "other" }]), false);
  assert.equal(staleGateIsReplaced({ ...stale, pr_number: 580, roadmap_item: "loop-roadmap-number-clarity" }, [{ ...stale, pr_number: 580, roadmap_item: "loop-roadmap-number-clarity" }, { ...landed, pr_number: 581, roadmap_item: "loop-roadmap-number-clarity-2" }]), true);
  // a newer gate that is itself stale or denied does not hide it
  assert.equal(staleGateIsReplaced(stale, [stale, { ...landed, status: "STALE" }]), false);
  assert.equal(staleGateIsReplaced(stale, [stale, { ...landed, status: "DENIED" }]), false);
});

test("old finished jobs and ready work waiting for a known reason are not overdue", () => {
  const jobs = [{ id: "j1", roadmap_item: "old", state: "SUCCEEDED", updated_at: ago(5000) }, { id: "j2", roadmap_item: "live", state: "RUNNING", started_at: ago(300) }];
  const o = findOverdue({ now, tasks: [task("READY", "r", ago(900))], jobs, gates: [], knownWaitReason: "Cursor is out of credits" });
  assert.deepEqual(o.map((x) => x.item), ["live"]);
  assert.deepEqual(findOverdue({ now, tasks: [task("READY", "r", ago(900))], jobs: [], gates: [] }).map((x) => x.item), ["r"], "with no known reason it is overdue");
});

test("a finished job whose task is DONE or whose pull request already has a gate is not 'past its time limit'", () => {
  const jobs = [
    { id: "j1", roadmap_item: "app-update-check-proof", state: "SUCCEEDED", updated_at: ago(266) },
    { id: "j2", roadmap_item: "real-market-data", state: "SUCCEEDED", updated_at: ago(246) },
    { id: "j3", roadmap_item: "never-gated", state: "SUCCEEDED", updated_at: ago(100) },
  ];
  const tasks = [task("DONE", "app-update-check-proof"), task("RUNNING", "real-market-data"), task("RUNNING", "never-gated")];
  const gates = [{ gate_id: "dhg_1", status: "CONSUMED", roadmap_item: "real-market-data", created_at: ago(300) }];
  assert.deepEqual(findOverdue({ now, tasks, jobs, gates }).map((x) => x.item), ["never-gated"], "only the job nobody handled is overdue");
});
