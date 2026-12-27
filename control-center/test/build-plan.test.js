/**
 * Plans and workers (lib/build-plan.js): a plan is created, updated, shown to a later message and finished; a worker runs
 * a scripted model with tools, is kept out of the plan/worker/deliver tools, stops when it repeats itself, and reports; the
 * workers tool waits, lists, returns a report and stops; a worker left running by a dead process is marked interrupted.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.CONTROL_CENTER_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "plan-data-"));
const { PLAN_TOOL, SPAWN_WORKER_TOOL, WORKERS_TOOL, WORKER_MAX_ROUNDS, getWorker, listPlans, markInterruptedWorkers, openPlansBlock, runPlanTool, runWorker, runWorkersTool, spawnWorker } = await import("../lib/build-plan.js");

test("plan: create, update with notes and an added step, open block for the next message, finish", () => {
  assert.match(runPlanTool({ action: "create", title: "x", steps: ["one"] }, "t"), /at least 2 steps/);
  const made = runPlanTool({ action: "create", title: "Tip app", request: "build me a tip app", folder: "/tmp/tip", steps: ["scaffold", "write tests", "page", "deliver"] }, "t");
  assert.match(made, /PLAN pl_[a-z0-9]+: Tip app — 0\/4 done — folder \/tmp\/tip\nbudget: 0 of 120 minutes, 0 of 400 tool steps, 0 of 5 stronger-model asks\n1\. \[ \] scaffold/);
  const id = /PLAN (pl_[a-z0-9]+)/.exec(made)[1];
  assert.match(runPlanTool({ action: "update", id, step: 1, status: "done", note: "npm init done" }, "t"), /1\. \[x\] scaffold — npm init done/);
  assert.match(runPlanTool({ action: "update", id, step: 2, status: "doing", add: "phone look" }, "t"), /2\. \[>\] write tests[\s\S]*5\. \[ \] phone look/);
  assert.match(runPlanTool({ action: "update", id, step: 9 }, "t"), /no step 9/);
  assert.match(runPlanTool({ action: "update", id, step: 1, status: "weird" }, "t"), /status must be/);
  assert.match(openPlansBlock("t"), /OPEN PLANS[\s\S]*Tip app — 1\/5 done/);
  assert.equal(openPlansBlock("other-tenant"), "", "plans are per tenant");
  assert.match(runPlanTool({ action: "show" }, "t"), /Tip app/, "show defaults to the newest open plan");
  assert.match(runPlanTool({ action: "list" }, "t"), /Tip app — 1\/5 done — open/);
  // the guard (2026-12-27): finishing a plan whose folder holds none of the files this message changed is refused
  const other = /PLAN (pl_[a-z0-9]+)/.exec(runPlanTool({ action: "create", title: "Lawn site", folder: "/tmp/lawn", steps: ["hero", "contact"] }, "t"))[1];
  const refused = runPlanTool({ action: "finish", id }, "t", ["/tmp/lawn/index.html", "/tmp/lawn/style.css"]);
  assert.match(refused, /^error: not finishing pl_[a-z0-9]+ \(Tip app\): its folder is \/tmp\/tip, but this message changed files only in \/tmp\/lawn\. The plan for this work is pl_[a-z0-9]+ \(Lawn site\): finish that one\./);
  assert.doesNotMatch(runPlanTool({ action: "show", id }, "t"), /FINISHED/, "still open");
  assert.match(runPlanTool({ action: "finish", id: other }, "t", ["/tmp/lawn/index.html"]), /FINISHED/, "the plan of the folder worked in finishes");
  assert.match(runPlanTool({ action: "finish", id }, "t", []), /FINISHED/, "a message that changed no file may finish any plan (talk-only wrap-up)");
  assert.equal(openPlansBlock("t"), "");
  assert.equal(listPlans("t").length, 2);
  assert.equal(PLAN_TOOL.function.name, "plan");
});

test("runWorker: scripted model uses tools, excluded tools are refused, a loop is stopped, the report is saved", async () => {
  const seen = [];
  let round = 0;
  const deps = {
    tools: () => [{ type: "function", function: { name: "write_file" } }],
    async call(messages, tools) {
      round++;
      assert.ok(tools, "tools offered");
      if (round === 1) return { content: "", calls: [{ id: "c1", type: "function", function: { name: "write_file", arguments: JSON.stringify({ path: "/tmp/x/a.js", content: "1" }) } }, { id: "c2", type: "function", function: { name: "deliver", arguments: "{}" } }] };
      return { content: `Wrote a.js. Saw ${messages.filter((m) => m.role === "tool").length} tool results.`, calls: [] };
    },
    async execute(name, args) { seen.push([name, args]); return "ok"; },
  };
  const rec = await runWorker({ id: "wk_test1", task: "write a.js", folder: "/tmp/x", tenantBindKey: "t" }, deps);
  assert.equal(rec.status, "done");
  assert.deepEqual(seen, [["write_file", { path: "/tmp/x/a.js", content: "1" }]], "deliver was not executed");
  assert.match(rec.steps[1].out, /a worker cannot use that tool/);
  assert.match(rec.result, /Wrote a\.js\. Saw 2 tool results/);
  assert.equal(getWorker("wk_test1").status, "done");
  // a model that repeats the same call forever is stopped
  let n = 0;
  const loopDeps = { tools: () => [], async call() { n++; return { content: "", calls: [{ id: `c${n}`, type: "function", function: { name: "read_file", arguments: '{"path":"/tmp/x/a.js"}' } }] }; }, async execute() { return "same"; } };
  const stuck = await runWorker({ id: "wk_test2", task: "loop", tenantBindKey: "t" }, loopDeps);
  assert.equal(stuck.status, "stuck");
  assert.ok(n < WORKER_MAX_ROUNDS);
  // a model that never answers hits the limit and is asked for a report with no tools
  let m = 0; let lastTools = "unset";
  const limitDeps = { tools: () => [{ x: 1 }], async call(_msgs, tools) { m++; lastTools = tools; return tools ? { content: "", calls: [{ id: `d${m}`, type: "function", function: { name: "read_file", arguments: `{"path":"/tmp/${m}"}` } }] } : { content: "final report", calls: [] }; }, async execute() { return "x"; } };
  const lim = await runWorker({ id: "wk_test3", task: "never", tenantBindKey: "t" }, limitDeps);
  assert.equal(lim.status, "done"); assert.equal(lim.result, "final report"); assert.equal(lastTools, undefined); assert.equal(m, WORKER_MAX_ROUNDS);
});

test("spawn_worker + workers: two run in parallel, wait collects both reports, status/result/stop work, short tasks are refused", async () => {
  assert.match(spawnWorker({ task: "short", tenantBindKey: "t" }), /task must say exactly/);
  const mk = (label, delay) => ({ tools: () => [], async call() { await new Promise((r) => setTimeout(r, delay)); return { content: `${label} done`, calls: [] }; }, async execute() { return ""; } });
  const s1 = spawnWorker({ task: "Build the API in /tmp/p: routes for list and add, with tests.", folder: "/tmp/p", tenantBindKey: "t" }, mk("api", 200));
  const s2 = spawnWorker({ task: "Build the page in /tmp/p that calls the API; look at it.", folder: "/tmp/p", tenantBindKey: "t" }, mk("page", 50));
  assert.match(s1, /WORKER STARTED: wk_/); assert.match(s2, /WORKER STARTED: wk_/);
  const id1 = /(wk_[a-z0-9]+)/.exec(s1)[1];
  assert.match(await runWorkersTool({ action: "status" }, "t"), new RegExp(`${id1} — running`));
  const waited = await runWorkersTool({ action: "wait", timeout_seconds: 30 }, "t");
  assert.match(waited, /All finished\./); assert.match(waited, /REPORT:\napi done/); assert.match(waited, /REPORT:\npage done/);
  assert.match(await runWorkersTool({ action: "result", id: id1 }, "t"), /api done/);
  assert.equal(await runWorkersTool({ action: "result", id: id1 }, "other"), "error: no such worker.");
  assert.match(await runWorkersTool({ action: "wait", id: "wk_nope" }, "t"), /No workers to wait for/);
  // wait with a timeout shorter than the worker: reports it still running
  const slow = spawnWorker({ task: "Slow task that takes a while to finish for the timeout test.", tenantBindKey: "t" }, mk("slow", 7000));
  const sid = /(wk_[a-z0-9]+)/.exec(slow)[1];
  const partial = await runWorkersTool({ action: "wait", id: sid, timeout_seconds: 1 }, "t");
  assert.match(partial, /Still running after 5s/);
  assert.match(await runWorkersTool({ action: "stop", id: sid }, "t"), /Stop asked/);
  await runWorkersTool({ action: "wait", id: sid, timeout_seconds: 10 }, "t");
  assert.equal(SPAWN_WORKER_TOOL.function.parameters.required[0], "task"); assert.equal(WORKERS_TOOL.function.name, "workers");
});

test("markInterruptedWorkers: a record left 'running' by a dead process is marked interrupted", () => {
  const dir = path.join(process.env.CONTROL_CENTER_DATA_DIR, "workers");
  fs.writeFileSync(path.join(dir, "wk_dead.json"), JSON.stringify({ id: "wk_dead", tenant: "t", task: "x", status: "running", started: "2026-01-01T00:00:00Z", steps: [] }));
  assert.equal(markInterruptedWorkers(), 1);
  assert.equal(getWorker("wk_dead").status, "interrupted");
  assert.match(getWorker("wk_dead").result, /server restarted/);
  assert.equal(markInterruptedWorkers(), 0);
});

test("review fixes: wrong plan id does not fall back, finish warns about open steps", () => {
  const made = runPlanTool({ action: "create", title: "Two", steps: ["a", "b", "c"] }, "t2");
  const id = /PLAN (pl_[a-z0-9]+)/.exec(made)[1];
  assert.match(runPlanTool({ action: "finish", id: "pl_doesnotexist" }, "t2"), /no plan pl_doesnotexist/);
  assert.match(openPlansBlock("t2"), /Two — 0\/3/, "still open");
  runPlanTool({ action: "update", id, step: 1, status: "done" }, "t2");
  assert.match(runPlanTool({ action: "finish", id }, "t2"), /WARNING: 2 steps are not marked done \(2, 3\)/);
  assert.equal(openPlansBlock("t2"), "");
});

test("review fixes: failing call marks failed and frees the slot; setup throw finalises; missing ids filled; alternating loop stopped; stop lands between tool calls", async () => {
  const { WORKER_MAX } = await import("../lib/build-plan.js");
  const failing = { tools: () => [], async call() { throw new Error("model error 502"); }, async execute() { return ""; } };
  const s = spawnWorker({ task: "A task long enough to be accepted by the spawner, which fails.", tenantBindKey: "t3" }, failing);
  const id = /(wk_[a-z0-9]+)/.exec(s)[1];
  const w = await runWorkersTool({ action: "wait", id, timeout_seconds: 10 }, "t3");
  assert.match(w, /failed: model error 502/);
  assert.equal(getWorker(id).status, "failed");
  // setup throw (tools() throws) → record finalised, slot freed
  const broken = { tools: () => { throw new Error("no tools"); }, async call() {}, async execute() {} };
  const s2 = spawnWorker({ task: "Another long enough task whose setup throws before round one.", tenantBindKey: "t3" }, broken);
  const id2 = /(wk_[a-z0-9]+)/.exec(s2)[1];
  await runWorkersTool({ action: "wait", id: id2, timeout_seconds: 5 }, "t3");
  assert.match(getWorker(id2).result, /failed before the first step: no tools/);
  assert.match(await runWorkersTool({ action: "status" }, "t3"), new RegExp(`${id2} — failed`));
  // cap is released: WORKER_MAX more can start
  const quick = { tools: () => [], async call() { return { content: "ok", calls: [] }; }, async execute() { return ""; } };
  for (let i = 0; i < WORKER_MAX; i++) assert.match(spawnWorker({ task: `Quick task number ${i} that is long enough to pass the check.`, tenantBindKey: "t3" }, quick), /WORKER STARTED/);
  await runWorkersTool({ action: "wait", timeout_seconds: 10 }, "t3");
  // tool calls without ids get ids; malformed entries are dropped
  let seenMsgs;
  const noIds = { tools: () => [], async call(m) { seenMsgs = m; return m.some((x) => x.role === "tool") ? { content: "done", calls: [] } : { content: "", calls: [{ function: { name: "read_file", arguments: "{}" } }, { nonsense: true }] }; }, async execute() { return "x"; } };
  const r = await runWorker({ id: "wk_noids", task: "t", tenantBindKey: "t3" }, noIds);
  assert.equal(r.status, "done");
  assert.equal(seenMsgs.find((x) => x.role === "tool").tool_call_id, "call_0_0");
  assert.equal(seenMsgs.find((x) => x.role === "assistant").tool_calls.length, 1);
  // alternating A,B,A,B… is caught
  let n = 0;
  const alt = { tools: () => [], async call() { n++; return { content: "", calls: [{ id: `c${n}`, function: { name: "read_file", arguments: n % 2 ? '{"a":1}' : '{"a":2}' } }] }; }, async execute() { return "same"; } };
  const stuck = await runWorker({ id: "wk_alt", task: "t", tenantBindKey: "t3" }, alt);
  assert.equal(stuck.status, "stuck"); assert.ok(n < 12, `rounds ${n}`);
  // stop between two tool calls of one round
  let started = 0;
  const two = { tools: () => [], async call(m) { return m.some((x) => x.role === "tool") ? { content: "r", calls: [] } : { content: "", calls: [{ id: "a", function: { name: "run_shell", arguments: "{}" } }, { id: "b", function: { name: "run_shell", arguments: "{}" } }] }; }, async execute() { started++; await runWorkersTool({ action: "stop" }, "t3"); return "ran"; } };
  const s3 = spawnWorker({ task: "Two tool calls in one round; stop is asked during the first one.", tenantBindKey: "t3" }, two);
  const id3 = /(wk_[a-z0-9]+)/.exec(s3)[1];
  await runWorkersTool({ action: "wait", id: id3, timeout_seconds: 10 }, "t3");
  const rec3 = getWorker(id3);
  assert.equal(started, 1, "second call not executed"); assert.match(rec3.steps[1].out, /asked to stop/); assert.equal(rec3.status, "stopped");
});

test("review fixes: wait/stop respect the tenant, timeout_seconds garbage is ignored, live workers of a live pid are not marked interrupted", async () => {
  const slow = { tools: () => [], async call() { await new Promise((r) => setTimeout(r, 1500)); return { content: "slow done", calls: [] }; }, async execute() { return ""; } };
  const s = spawnWorker({ task: "Tenant A's slow worker that another tenant must not see or stop.", tenantBindKey: "A" }, slow);
  const id = /(wk_[a-z0-9]+)/.exec(s)[1];
  assert.match(await runWorkersTool({ action: "stop", id }, "B"), /Nothing running/);
  assert.match(await runWorkersTool({ action: "wait", id, timeout_seconds: "abc" }, "B"), /No workers to wait for/);
  const dir = path.join(process.env.CONTROL_CENTER_DATA_DIR, "workers");
  fs.writeFileSync(path.join(dir, "wk_otherproc.json"), JSON.stringify({ id: "wk_otherproc", pid: process.pid, tenant: "A", status: "running", task: "x", started: "2026-01-01T00:00:00Z", steps: [] }));
  fs.writeFileSync(path.join(dir, "wk_deadproc.json"), JSON.stringify({ id: "wk_deadproc", pid: 999999, tenant: "A", status: "running", task: "x", started: "2026-01-01T00:00:00Z", steps: [] }));
  assert.equal(markInterruptedWorkers(), 1, "only the dead pid's record");
  assert.equal(getWorker("wk_otherproc").status, "running"); assert.equal(getWorker("wk_deadproc").status, "interrupted");
  assert.equal(getWorker(id).status, "running", "a live worker in this process is untouched");
  const w = await runWorkersTool({ action: "wait", id, timeout_seconds: 10 }, "A");
  assert.match(w, /slow done/);
});

test("compactMessages trims old tool outputs but keeps system, task and the newest turns", async () => {
  const { compactMessages } = await import("../lib/build-plan.js");
  const msgs = [{ role: "system", content: "sys" }, { role: "user", content: "TASK" }];
  for (let i = 0; i < 10; i++) { msgs.push({ role: "assistant", content: "", tool_calls: [{ id: `c${i}`, function: { name: "read_file", arguments: "{}" } }] }); msgs.push({ role: "tool", tool_call_id: `c${i}`, content: "x".repeat(5000) }); }
  const trimmed = compactMessages(msgs, 20_000);
  assert.ok(trimmed >= 6, `trimmed ${trimmed}`);
  assert.equal(msgs[1].content, "TASK"); assert.equal(msgs[msgs.length - 1].content.length, 5000, "newest kept");
  assert.match(msgs[3].content, /earlier output trimmed/);
  assert.equal(compactMessages(msgs, 10_000_000), 0);
});
