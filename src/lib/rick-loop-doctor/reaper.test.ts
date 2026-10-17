import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { AWAITING_INSPECTION_CAP, planDoctorPass, runDisposition, type DoctorJob } from "./decide";
import { addAwaiting, planAwaiting, readAwaiting, removeAwaiting } from "./awaiting-inspection";
import { inspectInBackground } from "../rick-inspector/background";
import { createWorkerJob, WORKER_JOB_MAX_MINUTES } from "../rick-worker-orchestrator/worker-job-store";

const made: string[] = [];
const tmp = (p: string) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), p));
  made.push(d);
  return d;
};
after(() => made.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

const now = new Date("2026-10-17T12:00:00.000Z");
const iso = (minAgo: number) => new Date(now.getTime() - minAgo * 60_000).toISOString();
const job = (o: Partial<DoctorJob> = {}): DoctorJob => ({ id: "j", taskId: "rt_j", roadmapItem: "j", startedAt: iso(10), createdAt: iso(10), doctorRetries: 0, runStatus: "RUNNING", prNumber: null, prAlreadyGated: false, ...o });
const base = { now, runnableTaskCount: 3, waitingGateCount: 0, launchesToday: 0, lastProgressAt: null, idleAlertOpen: false, heals: [] };

describe("the reaper: deadlines on the job record, enforced from outside", () => {
  it("a job with NO start time is aged from its creation (before, ageMs(null) was 0 and no age rule could ever fire)", () => {
    assert.deepEqual(runDisposition(job({ startedAt: null, neverBound: false, createdAt: iso(200), lastProgressAt: iso(150) }), now), { fail: true, reason: "JOB_OVER_120_MIN" });
  });
  it("the deadline on the record fires, whatever the run status says", () => {
    const d = job({ deadlineAt: iso(1), lastProgressAt: iso(5), startedAt: iso(100), createdAt: iso(100) });
    assert.deepEqual(runDisposition(d, now), { fail: true, reason: "JOB_OVER_DEADLINE" });
    assert.deepEqual(runDisposition({ ...d, runStatus: "UNKNOWN" }, now), { fail: true, reason: "JOB_OVER_DEADLINE" });
    assert.deepEqual(runDisposition({ ...d, deadlineAt: new Date(now.getTime() + 60_000).toISOString() }, now), { wait: true });
  });
  it("idle clock: no branch and no pull request an hour in is reaped; real progress resets it; a finished job with a PR is never reaped", () => {
    assert.deepEqual(runDisposition(job({ startedAt: iso(70), createdAt: iso(70) }), now), { fail: true, reason: "JOB_NO_PROGRESS" });
    assert.deepEqual(runDisposition(job({ startedAt: iso(70), createdAt: iso(70), lastProgressAt: iso(30) }), now), { wait: true });
    assert.equal("publish" in runDisposition(job({ startedAt: iso(900), createdAt: iso(900), runStatus: "FINISHED", prNumber: 723 }), now), true);
  });
  it("reaping comes FIRST in the plan, before gates and before a launch", () => {
    const stuck = job({ id: "s", taskId: "rt_s", roadmapItem: "s", deadlineAt: iso(1) });
    const fin = job({ id: "f", taskId: "rt_f", roadmapItem: "f", runStatus: "FINISHED", prNumber: 5 });
    const kinds = planDoctorPass({ ...base, jobs: [fin, stuck], heals: [{ key: "h", line: "x" }] }).map((a) => a.kind);
    assert.equal(kinds[0], "fail_job");
    assert.ok(kinds.indexOf("fail_job") < kinds.indexOf("publish_gate"));
    assert.ok(kinds.indexOf("fail_job") < kinds.indexOf("heal"));
  });
  it("a new job always carries a deadline on its record (no job without a deadline)", async () => {
    const dir = tmp("jobs-");
    process.env.RICK_WORKER_JOBS_DIR = dir;
    try {
      const j = await createWorkerJob({ task_id: "rt_x", roadmap_item: "x", worker_adapter: "a", worker_provider: "p", idempotency_key: "k1" });
      assert.ok(j.deadline_at, "deadline_at is written when the job is created");
      assert.equal(Date.parse(j.deadline_at!) - Date.parse(j.created_at), WORKER_JOB_MAX_MINUTES * 60_000);
      assert.equal(JSON.parse(fs.readFileSync(path.join(dir, `${j.worker_job_id}.json`), "utf8")).deadline_at, j.deadline_at);
    } finally {
      delete process.env.RICK_WORKER_JOBS_DIR;
    }
  });
});

describe("waiting for the Inspector is not running", () => {
  it("is durable, idempotent per pull request, and removable", () => {
    const h = tmp("aw-");
    assert.equal(addAwaiting(h, { pr: 723, branch: "b", roadmapItem: "r", taskId: "t", jobId: "j" }, now), true);
    assert.equal(addAwaiting(h, { pr: 723, branch: "b", roadmapItem: "r", taskId: "t", jobId: "j2" }, now), false);
    assert.equal(readAwaiting(h).length, 1);
    assert.equal(removeAwaiting(h, 723), true);
    assert.equal(readAwaiting(h).length, 0);
  });
  it("a waiting pull request with a gate is dropped; one waiting over 24 hours is flagged once, never failed", () => {
    const e = (pr: number, minAgo: number, alerted = false) => ({ pr, branch: "b", roadmapItem: "r", taskId: "t", jobId: "j", since: iso(minAgo), overdueAlerted: alerted });
    const p = planAwaiting([e(1, 10), e(2, 60 * 25), e(3, 60 * 26, true), e(4, 5)], new Set([4]), now);
    assert.deepEqual(p.drop.map((x) => x.pr), [4]);
    assert.deepEqual(p.overdue.map((x) => x.pr), [2]);
    assert.deepEqual(p.retry.map((x) => x.pr), [1, 2, 3]);
  });
  it("up to the cap, waiting pull requests do not stop a launch; at the cap launches pause with a plain reason", () => {
    const ok = planDoctorPass({ ...base, jobs: [], awaitingInspectionCount: AWAITING_INSPECTION_CAP - 1 });
    assert.ok(ok.some((a) => a.kind === "launch_next"));
    const paused = planDoctorPass({ ...base, jobs: [], awaitingInspectionCount: AWAITING_INSPECTION_CAP });
    assert.ok(!paused.some((a) => a.kind === "launch_next"));
    assert.match(String((paused.find((a) => a.kind === "no_launch") as { reason: string }).reason), /paused for inspection capacity/);
  });
});

describe("the background Inspector is owned by its process group and limited to 20 minutes", () => {
  it("an inspection over its limit is killed (the whole group) and replaced", async () => {
    const h = tmp("bgk-");
    const repo = tmp("bgk-repo-");
    const sh = (...a: string[]) => execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...a], { cwd: repo, encoding: "utf8" }).trim();
    sh("init", "-q", "-b", "main", ".");
    fs.writeFileSync(path.join(repo, "a.ts"), "x\n");
    sh("add", "-A");
    sh("commit", "-qm", "c");
    const head = sh("rev-parse", "HEAD");
    const { patchIdOf } = await import("../rick-inspector/pass-cache");
    const child = spawn("sleep", ["60"], { detached: true, stdio: "ignore" });
    child.unref();
    const dir = path.join(h, "rick-inspections", "jobs");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "pr-960.lock.json"), JSON.stringify({ pid: child.pid, startedAt: iso(25), patchId: patchIdOf(repo, head) }));
    let spawned = 0;
    const d = await inspectInBackground({ hermesHome: h, repoDir: repo, headSha: head, pr: 960, branch: "b", roadmapItem: "x", taskText: "t", prDescription: "d", changedFiles: ["a.ts"], redosSoFar: 0, now, spawnJob: () => { spawned += 1; return 4242; } });
    assert.equal(spawned, 1);
    assert.equal(d.kind, "queued");
    await new Promise((r) => setTimeout(r, 200));
    assert.throws(() => process.kill(child.pid!, 0), "the over-limit process is gone");
  });
});
