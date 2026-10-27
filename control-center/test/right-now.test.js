import test from "node:test";
import assert from "node:assert/strict";
import { withTestServer, httpRequest } from "./helpers.js";
import { buildRightNow, plainTaskName, foldLocalJobs, dayIn, refresh3090Status, read3090Status, setRightNowCacheForTest, workerLabel } from "../lib/right-now.js";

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
  ],
  localResult: (id) => (id === "wj_a" ? { prNumber: 900 } : null),
  firstVerdictOf: (pr) => (pr === 900 ? "FAIL" : null),
  dailyCap: 6,
  timeZone: "America/New_York",
  claudeWaiting: 13,
  gates: [{ id: "dhg_1", prNumber: 904, what: "Inspector falls back to the login", header: { createdAt: "2026-10-27T17:00:00Z" }, riskColor: "GREEN" }],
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
  assert.equal(m.pilot.launchesToday, 2);
  assert.equal(m.pilot.dailyCap, 6);
  assert.equal(m.pilot.opened, 1);
  assert.equal(m.pilot.failedOwnChecks, 1);
  assert.equal(m.pilot.firstTryChecked, 1);
  assert.equal(m.pilot.firstTryPassed, 0);
  assert.equal(m.pilot.jobs.length, 2);
});

test("waiting on Michael comes from the gate list it is given", () => {
  const m = buildRightNow(src(), { data: S3090, ageSec: 1, error: null });
  assert.deepEqual(m.waitingOnMichael.map((g) => [g.id, g.pr]), [["dhg_1", 904]]);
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
