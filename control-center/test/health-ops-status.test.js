/**
 * Poll status, log tail, and loop-doctor status stay on the allowlist.
 */
import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { readHealthOps } from "../lib/health-ops-status.js";
import { readLogTail, readLoopDoctorStatus, readPollStatus } from "../lib/poll-status.js";

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cc-health-ops-"));
  const home = path.join(root, "hermes");
  fs.mkdirSync(path.join(home, "rick-gates-ref-poll"), { recursive: true });
  fs.mkdirSync(path.join(home, "rick-gates-ref-poll-logs"), { recursive: true });
  fs.mkdirSync(path.join(home, "rick-loop-doctor"), { recursive: true });
  fs.mkdirSync(path.join(home, "rick-worker-jobs"), { recursive: true });
  fs.writeFileSync(path.join(home, "rick-gates-ref-poll-launch.cmd"), "@echo off\n");
  fs.writeFileSync(path.join(home, "rick-loop-doctor-launch.cmd"), "@echo off\n");
  return { root, home };
}

test("a recent heartbeat is fresh and a secret log line is dropped", () => {
  const { home } = fixture();
  const now = new Date("2026-10-11T12:00:00.000Z");
  fs.writeFileSync(
    path.join(home, "rick-gates-ref-poll", "HEARTBEAT.json"),
    JSON.stringify({ ok: true, at: "2026-10-11T11:58:30.000Z", token: "sk-pollsecret" }),
  );
  fs.writeFileSync(
    path.join(home, "rick-gates-ref-poll-logs", "LATEST.log"),
    "poll tick ok\nOLLAMA_API_KEY=sk-pollsecret\n",
  );
  fs.writeFileSync(
    path.join(home, "rick-loop-doctor", "state.json"),
    JSON.stringify({
      lastProgressAt: "2026-10-11T11:40:00.000Z",
      idleAlertOpen: false,
      cursorKey: "sk-doctorssecret",
    }),
  );
  fs.writeFileSync(
    path.join(home, "rick-loop-doctor", "LOG.txt"),
    "2026-10-11T11:40:00.000Z doctor pass\nBearer sk-doctorssecret\n",
  );
  fs.writeFileSync(
    path.join(home, "DISCORD_RICK_IDENTITY.json"),
    JSON.stringify({
      activationState: "ACTIVE_VERIFIED_CURRENT",
      botToken: "sk-discordsecret",
    }),
  );
  const env = { HERMES_HOME: home, LOCALAPPDATA: path.dirname(home) };
  const poll = readPollStatus(env, now);
  assert.equal(poll.fresh, true);
  assert.equal(poll.label.startsWith("FRESH"), true);
  const doctor = readLoopDoctorStatus(env);
  assert.equal(doctor.lastProgressAt, "2026-10-11T11:40:00.000Z");
  assert.equal(doctor.lastLine.includes("doctor pass"), true);
  assert.equal(doctor.lastLine.includes("sk-"), false);
  const tail = readLogTail(env);
  const dumped = JSON.stringify(tail);
  assert.match(dumped, /poll tick ok/);
  assert.match(dumped, /doctor pass/);
  assert.equal(dumped.includes("sk-"), false);
  assert.equal(dumped.includes("OLLAMA_API_KEY"), false);
  const ops = readHealthOps(env, now);
  assert.equal(ops.discord.plan.action, "NONE");
  assert.equal(JSON.stringify(ops.discord).includes("sk-"), false);
});

test("a stalled worker asks for reconcile and a stale poll asks for a probe", () => {
  const { home } = fixture();
  const now = new Date("2026-10-11T12:00:00.000Z");
  fs.writeFileSync(
    path.join(home, "rick-gates-ref-poll", "HEARTBEAT.json"),
    JSON.stringify({ ok: true, at: "2026-10-11T10:00:00.000Z" }),
  );
  fs.writeFileSync(
    path.join(home, "rick-worker-jobs", "job.json"),
    JSON.stringify({
      state: "RUNNING",
      started_at: "2026-10-11T09:00:00.000Z",
      title: "sk-workersecret",
    }),
  );
  const env = {
    HERMES_HOME: home,
    LOCALAPPDATA: path.dirname(home),
    RICK_WORKER_JOBS_DIR: path.join(home, "rick-worker-jobs"),
  };
  const ops = readHealthOps(env, now);
  assert.equal(ops.gatePoll.plan.action, "PROBE_ONCE");
  assert.equal(ops.gatePoll.plan.reason, "POLL_STALE");
  assert.equal(ops.workers.plan.action, "RECONCILE");
  assert.equal(ops.workers.label, "STALLED 1");
  assert.equal(JSON.stringify(ops.workers).includes("sk-"), false);
});

test("a .NET heartbeat stamp stays fresh and a failed poll log wins", () => {
  const { root, home } = fixture();
  const now = new Date("2026-10-11T12:00:00.000Z");
  fs.writeFileSync(
    path.join(home, "rick-gates-ref-poll", "HEARTBEAT.json"),
    JSON.stringify({ ok: true, at: "2026-10-11T11:58:30.1234567Z" }),
  );
  const log = path.join(home, "rick-gates-ref-poll-logs", "LATEST.log");
  fs.writeFileSync(log, "tick\nRICK_GATES_REF_POLL=FAIL\nAPI_KEY=sk-pollsecret\n");
  const env = { HERMES_HOME: home, LOCALAPPDATA: path.dirname(home) };
  const failed = readPollStatus(env, now);
  assert.equal(failed.fresh, false);
  assert.equal(failed.ok, false);
  assert.equal(failed.label.startsWith("FAIL "), true);
  assert.equal(failed.label.includes("sk-"), false);
  const ops = readHealthOps(env, now);
  assert.equal(ops.gatePoll.plan.action, "PROBE_ONCE");
  assert.equal(ops.gatePoll.plan.reason, "POLL_STALE");

  fs.utimesSync(log, new Date("2026-10-11T10:00:00.000Z"), new Date("2026-10-11T10:00:00.000Z"));
  const fresh = readPollStatus(env, now);
  assert.equal(fresh.fresh, true);
  assert.equal(fresh.label, "FRESH 2026-10-11T11:58:30.123Z");

  const outside = path.join(root, "outside.log");
  fs.writeFileSync(outside, "sk-outsidesecret\n");
  fs.rmSync(log);
  fs.symlinkSync(outside, log);
  const tail = readLogTail(env);
  assert.equal(JSON.stringify(tail).includes("sk-"), false);
  assert.equal(JSON.stringify(tail).includes("outsidesecret"), false);
});

test("the log tail drops a cut-off first line and repeated doctor lines", () => {
  const { home } = fixture();
  const filler = `${"a".repeat(70 * 1024)}\nreal poll line\n`;
  fs.writeFileSync(path.join(home, "rick-gates-ref-poll-logs", "LATEST.log"), filler);
  fs.writeFileSync(
    path.join(home, "rick-loop-doctor", "LOG.txt"),
    "doctor pass\nBearer sk-doctorssecret\n",
  );
  fs.writeFileSync(
    path.join(home, "rick-loop-doctor", "LATEST.log"),
    "doctor pass\nwrapper line\n",
  );
  const env = { HERMES_HOME: home };
  const dumped = JSON.stringify(readLogTail(env));
  assert.match(dumped, /real poll line/);
  assert.equal(dumped.includes("aaaa"), false);
  assert.match(dumped, /doctor pass/);
  assert.match(dumped, /wrapper line/);
  assert.equal(dumped.split("doctor pass").length - 1, 1);
  assert.equal(dumped.includes("sk-"), false);
});

test("health log styles are one closed block in inner.css", () => {
  const css = fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), "../public/inner.css"), "utf8");
  const start = css.indexOf(".inner .health-log {");
  const close = css.indexOf("\n}", start);
  assert.ok(start > 0);
  assert.ok(close > start);
  assert.ok(css.slice(start, close).split("{").length === 2, "the block must not swallow the next rule");
});

test("Health leads with one line: what Rick is doing or waiting on, and what is past its time limit", async () => {
  const { renderHealthOpsHtml } = await import("../lib/health-ops-status.js");
  const html = renderHealthOpsHtml(
    {
      nextAction: {
        headline: "Rick is waiting on Michael because 1 approval is waiting: loop-x.",
        overdue: [{ item: "slow <b>task</b>", state: "READY", minutes: 50, limitMinutes: 30, owner: "rick", next: "start a worker on it" }],
      },
      lessons: { label: "24 lessons known; 0 came back after their fix", repeats: [] },
    },
    "csrf",
  );
  assert.match(html, /data-health-next-action="1"><strong>Rick is waiting on Michael because 1 approval is waiting: loop-x\./);
  assert.match(html, /data-health-overdue="1"/);
  assert.match(html, /slow &lt;b&gt;task&lt;\/b&gt; has been READY for 50 min \(limit 30\)/);
  assert.match(html, /data-health-lessons="1">24 lessons known/);
  assert.ok(html.indexOf("What Rick is doing") < html.indexOf("Fixes"), "the one line comes first");
});
