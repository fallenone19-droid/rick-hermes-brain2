import test from "node:test";
import assert from "node:assert/strict";
import { withTestServer, httpRequest, login } from "./helpers.js";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { VERIFIED_APPROVALS_CHANNEL_ID, PRODUCTION_MERGE_SCOPE } from "../lib/discord-gate-inbox.js";
import { readRightNowSources, firstVerdict, buildRightNow, plainTaskName, foldLocalJobs, dayIn, refresh3090Status, read3090Status, setRightNowCacheForTest, workerLabel } from "../lib/right-now.js";

process.env.RICK_RIGHT_NOW_3090 = "off"; // tests never ask the real rick-3090 (the fake runner below is passed in)
const PW = ["test", "password", "ok"].join("-"); // the test server's fixed sign-in
const NOW = new Date("2026-10-27T18:00:00Z");
const S3090 = {
  at: "2026-10-27T14:00:00-04:00",
  doing: { kind: "training", label: "Training an adapter", factory_waiting: true },
  today: { examples: 4719, with_reasoning: 3785, tool_use: { attempts: 3, passed: 2 } },
  gpu: { temp_c: 72, power_w: 279.7, power_limit_w: 280, util_pct: 100, vram_used_mib: 19727, vram_total_mib: 24576, mem_temp_c: null },
  training: { last: { name: "rick-brain-v1", kept: false, verdict: "DISCARD", case19: { base_mean: 68.37, adapter_mean: 68.87 }, code: { base_pass_rate: 77.3, adapter_pass_rate: 72.92 } }, running: { name: "train-r1", kind: "training", progress: "step 60 of 140" }, next: "Next round: daily." },
};
const src = (over = {}) => ({
  now: NOW,
  tasks: [
    { task_id: "rt_1", roadmap_item: "pilot-demo-site-bakery", title: "pilot-demo-site-bakery: one page demo site for Maple Street Bakery. Create files.", state: "RUNNING", active_worker_job_id: "wj_1" },
    { task_id: "rt_2", roadmap_item: "loop-x", title: "Fix the doctor line", state: "AWAITING_INSPECTION" },
    { task_id: "rt_3", roadmap_item: "other", title: "Not active", state: "READY" },
  ],
  jobs: [{ worker_job_id: "wj_1", task_id: "rt_1", state: "RUNNING", worker_adapter: "local-agent", started_at: "2026-10-27T17:15:00Z", result_metadata: { local_model: "gpt-oss-20b-q via Ollama on rick-3090" } }],
  doctorLog: Array.from({ length: 8 }, (_, i) => ({ at: `2026-10-27T17:0${i}:00Z`, text: `line ${i} about pilot-demo-site-bakery` })).concat([{ at: "2026-10-27T17:30:00Z", text: "unrelated" }]),
  localJobs: [
    { jobId: "wj_a", taskId: "rt_1", startedAt: "2026-10-27T15:00:00Z", status: "PR_OPENED" },
    { jobId: "wj_b", taskId: "rt_1", startedAt: "2026-10-27T15:10:00Z", status: "FAILED" },
    { jobId: "wj_c", taskId: "rt_1", startedAt: "2026-10-27T15:20:00Z", status: "WAITING" },
    { jobId: "wj_d", taskId: "rt_1", startedAt: "2026-10-26T15:20:00Z", status: "FAILED" },
    { jobId: "wj_e", taskId: "rt_1", startedAt: "2026-10-27T17:30:00Z", status: "RUNNING" },
  ],
  localResult: (id) => (id === "wj_a" ? { prNumber: 900 } : null),
  firstVerdictOf: (pr) => (pr === 900 ? "FAIL" : null),
  dailyCap: 6,
  timeZone: "America/New_York",
  claudeWaiting: 13,
  gates: [{ id: "dhg_1", prNumber: 904, what: "Inspector falls back to the login", createdAt: "2026-10-27T17:00:00Z", riskColor: "GREEN" }],
  ...over,
});

test("tasks: plain name, worker, model, how long, and the last five log lines about it", () => {
  const m = buildRightNow(src(), { data: S3090, ageSec: 4, error: null });
  assert.equal(m.tasks.length, 2);
  const t = m.tasks[0];
  assert.equal(t.name, "Pilot-demo-site-bakery: one page demo site for Maple Street Bakery.");
  assert.equal(t.worker, "local 3090");
  assert.match(t.model, /gpt-oss-20b-q/);
  assert.equal(t.running, "45m");
  assert.equal(t.log.length, 5);
  assert.match(t.log[4].text, /line 7/);
  assert.equal(m.tasks[1].state, "waiting for the Inspector");
  assert.equal(m.claudeCodeWaiting, 13);
});

test("rick-3090: what it does, examples today, the GPU numbers; memory temperature stays empty when it is not readable", () => {
  const m = buildRightNow(src(), { data: S3090, ageSec: 4, error: null });
  assert.equal(m.rick3090.reachable, true);
  assert.equal(m.rick3090.doingKind, "training");
  assert.equal(m.rick3090.examplesToday, 4719);
  assert.deepEqual(m.rick3090.toolUseToday, { attempts: 3, passed: 2 });
  assert.equal(m.rick3090.gpu.tempC, 72);
  assert.equal(m.rick3090.gpu.vramUsedGb, 19.3);
  assert.equal(m.rick3090.gpu.vramTotalGb, 24);
  assert.equal(m.rick3090.gpu.memTempC, null);
  assert.equal(m.training.last.name, "rick-brain-v1");
  assert.equal(m.training.last.kept, false);
  assert.equal(m.training.running.progress, "step 60 of 140");
});

test("when rick-3090 does not answer the panel says so and everything else still shows", () => {
  const m = buildRightNow(src(), { data: null, ageSec: null, error: "rick-3090 did not answer" });
  assert.equal(m.rick3090.reachable, false);
  assert.equal(m.rick3090.problem, "rick-3090 did not answer");
  assert.equal(m.rick3090.gpu, null);
  assert.equal(m.training, null);
  assert.equal(m.tasks.length, 2);
});

test("pilot: today's local jobs only, waiting jobs are not launches, first-try counts the Inspector's first answer", () => {
  const m = buildRightNow(src(), { data: S3090, ageSec: 1, error: null });
  assert.equal(m.pilot.launchesToday, 3, "the running job counts, the waiting one and yesterday's do not");
  assert.equal(m.pilot.dailyCap, 6);
  assert.equal(m.pilot.opened, 1);
  assert.equal(m.pilot.failedOwnChecks, 1);
  assert.equal(m.pilot.firstTryChecked, 1);
  assert.equal(m.pilot.firstTryPassed, 0);
  assert.equal(m.pilot.jobs.length, 3);
});

test("waiting on Michael comes from the gate list it is given", () => {
  const m = buildRightNow(src(), { data: S3090, ageSec: 1, error: null });
  assert.deepEqual(m.waitingOnMichael.map((g) => [g.id, g.pr, g.since]), [["dhg_1", 904, "2026-10-27T17:00:00Z"]]);
  assert.deepEqual(buildRightNow(src({ gates: [] })).waitingOnMichael, []);
});

test("helpers: plain names, worker labels, folded job rows, the day in a time zone", () => {
  assert.equal(plainTaskName({ title: "x".repeat(300) }).length, 108);
  assert.equal(workerLabel("claude-code"), "Claude Code");
  assert.equal(workerLabel("cursor-cloud"), "Cursor");
  const rows = foldLocalJobs('{"jobId":"a","taskId":"t","startedAt":"2026-10-27T10:00:00Z","status":"RUNNING"}\nnot json\n{"jobId":"a","taskId":"t","startedAt":"2026-10-27T10:00:00Z","status":"FAILED"}\n');
  assert.deepEqual(rows.map((r) => r.status), ["FAILED"]);
  assert.equal(dayIn("2026-10-28T02:00:00Z", "America/New_York"), "2026-10-27");
});

test("the rick-3090 reading: one ssh command, cached, never waited for; an old or failed reading counts as lost", () => {
  let calls = 0;
  let seen = null;
  const run = (cmd, args, _o, cb) => { calls += 1; seen = [cmd, ...args]; cb(null, JSON.stringify(S3090)); };
  setRightNowCacheForTest(null, null, 0);
  delete process.env.RICK_RIGHT_NOW_3090;
  refresh3090Status({ run, nowMs: 1_000_000 });
  assert.equal(calls, 1);
  assert.deepEqual(seen.slice(-3), ["rick-3090", "/srv/rick-ai/status/rick_status.py", "--once"]);
  assert.ok(seen.includes("BatchMode=yes"));
  refresh3090Status({ run, nowMs: Date.now() });
  assert.equal(calls, 1, "a fresh reading is not asked for again");
  assert.equal(read3090Status(Date.now() + 1000).data.doing.kind, "training");
  assert.equal(read3090Status(Date.now() + 200_000).data, null, "older than two minutes is lost");
  setRightNowCacheForTest(null, null, 0);
  refresh3090Status({ run: (c, a, o, cb) => cb(new Error("no route")), nowMs: 5_000_000 });
  assert.equal(read3090Status().error, "rick-3090 did not answer");
  process.env.RICK_RIGHT_NOW_3090 = "off";
});

test("the phone endpoint needs a sign-in and returns the model", async () => {
  setRightNowCacheForTest(S3090, null, Date.now());
  await withTestServer(async ({ base }) => {
    assert.equal((await httpRequest(base, "GET", "/api/app/v1/right-now")).status, 401);
    const login = await httpRequest(base, "POST", "/api/app/v1/login", { headers: { "content-type": "application/json" }, body: { password: PW } });
    const r = await httpRequest(base, "GET", "/api/app/v1/right-now", { headers: { authorization: `Bearer ${login.json.token}` } });
    assert.equal(r.status, 200);
    assert.equal(r.json.ok, true);
    assert.ok(Array.isArray(r.json.tasks) && Array.isArray(r.json.waitingOnMichael));
    assert.ok(r.json.rick3090 && r.json.pilot);
  });
});

test("the real readers, on fixture files: ledger, local jobs, results, Inspector files, gate files, doctor log", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "right-now-"));
  try {
    const w = (rel, body) => {
      mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      writeFileSync(path.join(dir, rel), typeof body === "string" ? body : JSON.stringify(body));
    };
    w("tasks.json", { schemaVersion: 1, kind: "roadmap_task_ledger_v1", tasks: [{ task_id: "rt_1", roadmap_item: "pilot-demo-site-x", title: "Pilot demo site X. More.", state: "RUNNING", priority: 1, active_worker_job_id: "wj_1" }] });
    w("jobs/wj_1.json", { worker_job_id: "wj_1", task_id: "rt_1", state: "RUNNING", worker_adapter: "local-agent", started_at: "2026-10-27T17:15:00Z", created_at: "2026-10-27T17:15:00Z", result_metadata: { local_model: "gpt-oss-20b-q" } });
    w("RICK_LOCAL_WORKERS.json", { enabled: true, dailyCap: 6 });
    w("rick-local-workers/jobs.jsonl", '{"jobId":"wj_a","taskId":"rt_1","startedAt":"2026-10-27T15:00:00.000Z","status":"RUNNING"}\n{"jobId":"wj_a","taskId":"rt_1","startedAt":"2026-10-27T15:00:00.000Z","at":"2026-10-27T15:01:00.000Z","status":"PR_OPENED"}\n');
    w("rick-local-workers/results/wj_a.json", { prNumber: 900 });
    w("rick-inspections/pr-900.json", { latest: { verdict: "PASS" }, history: [{ verdict: "FAIL" }, { verdict: "PASS" }] });
    w("rick-inspections/pr-901.json", { latest: { verdict: "PASS" }, history: Array.from({ length: 10 }, () => ({ verdict: "FAIL" })) });
    w("rick-loop-doctor/LOG.txt", "2026-10-27T17:20:00.000Z Rick is doing pilot-demo-site-x (a worker has been on it 5 min).\n2026-10-27T17:21:00.000Z unrelated line\n");
    w("rick-loop-doctor/for-claude-code.json", { tasks: [{ task_id: "a" }, { task_id: "b" }] });
    w("gates/dhg_abc123.json", { gate_id: "dhg_abc123", status: "PENDING", pr_number: 904, roadmap_item: "loop-x", branch: "claude/x", created_at: "2026-10-27T17:00:00.000Z", human_gate_channel_id: VERIFIED_APPROVALS_CHANNEL_ID, human_gate_channel_verified: true, scope: PRODUCTION_MERGE_SCOPE });
    w("gates/dhg_def456.json", { gate_id: "dhg_def456", status: "CONSUMED", pr_number: 903 });
    const env = { HERMES_HOME: dir, RICK_ROADMAP_TASKS_PATH: path.join(dir, "tasks.json"), RICK_WORKER_JOBS_DIR: path.join(dir, "jobs"), RICK_DISCORD_HUMAN_GATE_DIR: path.join(dir, "gates"), RICK_BRAIN_LEDGER: path.join(dir, "none") };
    const src = readRightNowSources(env, new Date("2026-10-27T18:00:00Z"));
    const m = buildRightNow(src, { data: null, ageSec: null, error: "off" });
    assert.equal(m.tasks.length, 1);
    assert.equal(m.tasks[0].worker, "local 3090");
    assert.equal(m.tasks[0].model, "gpt-oss-20b-q");
    assert.deepEqual(m.tasks[0].log.map((l) => l.at), ["2026-10-27T17:20:00.000Z"], "only lines about this task");
    assert.equal(m.claudeCodeWaiting, 2);
    assert.equal(m.pilot.dailyCap, 6, "no dailyCap in the file: the local-worker default");
    assert.equal(m.pilot.opened, 1);
    assert.equal(m.pilot.firstTryChecked, 1);
    assert.equal(m.pilot.firstTryPassed, 0, "the Inspector's FIRST answer was FAIL, the later PASS does not count");
    assert.deepEqual(m.waitingOnMichael.map((g) => [g.id, g.pr, g.since]), [["dhg_abc123", 904, "2026-10-27T17:00:00.000Z"]]);
    assert.equal(firstVerdict(path.join(dir, "rick-inspections", "pr-901.json")), null, "a full history no longer holds the first answer");
    assert.equal(firstVerdict(path.join(dir, "rick-inspections", "pr-none.json")), null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the signed-in endpoint answers, and needs a sign-in; the ssh read can be switched off", async () => {
  setRightNowCacheForTest(S3090, null, Date.now());
  await withTestServer(async ({ base }) => {
    assert.notEqual((await httpRequest(base, "GET", "/api/right-now")).status, 200);
    const { cookie } = await login(base);
    const r = await httpRequest(base, "GET", "/api/right-now", { headers: { cookie } });
    assert.equal(r.status, 200);
    assert.equal(r.json.ok, true);
    assert.ok(Array.isArray(r.json.tasks) && r.json.pilot);
  });
  let calls = 0;
  setRightNowCacheForTest(null, null, 0);
  refresh3090Status({ run: () => { calls += 1; }, nowMs: 9_000_000 }); // RICK_RIGHT_NOW_3090 is "off" at the top of this file
  assert.equal(calls, 0);
});
