import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { planDoctorPass, type DoctorJob } from "./decide";
import { LOCAL_PRACTICE_REDO_LIMIT, redoLimitFor } from "../rick-inspector/send-back";

const now = new Date("2026-10-27T20:00:00.000Z");
const iso = (minAgo: number) => new Date(now.getTime() - minAgo * 60_000).toISOString();
const job = (o: Partial<DoctorJob> = {}): DoctorJob => ({ id: "j", taskId: "rt_j", roadmapItem: "j", startedAt: iso(200), createdAt: iso(200), deadlineAt: iso(1), doctorRetries: 0, runStatus: "RUNNING", prNumber: null, prAlreadyGated: false, ...o });
const base = { now, runnableTaskCount: 3, waitingGateCount: 0, launchesToday: 0, lastProgressAt: null, idleAlertOpen: false, heals: [] };
const failOf = (j: DoctorJob) => planDoctorPass({ ...base, jobs: [j] }).find((a) => a.kind === "fail_job") as { retry: boolean } | undefined;

test("an ordinary job is retried once and then skipped; a local practice job is always retried (never skipped, never escalated)", () => {
  assert.equal(failOf(job({ doctorRetries: 0 }))?.retry, true);
  assert.equal(failOf(job({ doctorRetries: 1 }))?.retry, false, "other lanes: the second failure is final");
  assert.equal(failOf(job({ doctorRetries: 5, localPractice: true }))?.retry, true, "a local practice job fails again tomorrow, for free");
  assert.equal(failOf(job({ doctorRetries: 1, localPractice: false }))?.retry, false);
});

test("a local practice task is sent back after an Inspector fail as often as it fails; others keep the limit", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "practice-"));
  try {
    assert.equal(redoLimitFor(home, true), LOCAL_PRACTICE_REDO_LIMIT);
    assert.ok(redoLimitFor(home, false) <= 2, "the normal limit is 1 or 2");
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("the doctor marks local-agent jobs as practice and sends local-routed tasks back without a limit", () => {
  const src = fs.readFileSync(path.join(__dirname, "../../../scripts/rick-loop-doctor.mts"), "utf8");
  assert.match(src, /localPractice: job\.worker_adapter === "local-agent",/);
  assert.match(src, /sendBackWithLimit\(inspectedTask\.task_id, notes, hermes, \{ localPractice: localRouting\(inspectedTask, hermes\) === "local" \}\)/);
});
