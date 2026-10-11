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
