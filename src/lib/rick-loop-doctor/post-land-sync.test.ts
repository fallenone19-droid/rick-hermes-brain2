import assert from "node:assert/strict";
import test from "node:test";
import { POST_LAND_SYNC_STUCK_MS, postLandSyncStep } from "./post-land-sync";

const now = new Date("2026-10-12T20:00:00Z");

test("a queued land starts the sync", () => {
  const step = postLandSyncStep({ request_id: "paas_1", pr_number: 534, status: "QUEUED" }, now, {});
  assert.deepEqual(step, { kind: "start", requestId: "paas_1" });
});

test("no queue, a passed sync, or a fresh running sync does nothing", () => {
  assert.equal(postLandSyncStep(null, now, {}).kind, "none");
  assert.equal(postLandSyncStep({ request_id: "paas_1", status: "PASS" }, now, {}).kind, "none");
  const fresh = new Date(now.getTime() - 60_000).toISOString();
  assert.equal(postLandSyncStep({ request_id: "paas_1", status: "RUNNING", drain_started_at: fresh }, now, {}).kind, "none");
});

test("a failed sync alerts once", () => {
  const req = { request_id: "paas_1", pr_number: 534, status: "FAIL", drain_detail: "CANONICAL_SYNC_FAILED exit=1" };
  const step = postLandSyncStep(req, now, {});
  assert.equal(step.kind, "alert");
  if (step.kind !== "alert") return;
  assert.match(step.message, /PR 534 landed, but the PC did not install it \(CANONICAL_SYNC_FAILED exit=1\)/);
  assert.equal(postLandSyncStep(req, now, { [step.alertKey]: true }).kind, "none");
});

test("a timed-out or stuck sync alerts", () => {
  assert.equal(postLandSyncStep({ request_id: "paas_1", status: "TIMEOUT" }, now, {}).kind, "alert");
  const old = new Date(now.getTime() - POST_LAND_SYNC_STUCK_MS - 1000).toISOString();
  assert.equal(postLandSyncStep({ request_id: "paas_1", status: "RUNNING", drain_started_at: old }, now, {}).kind, "alert");
});

test("installed commit equals the landed merge: no urgent alarm, only a note", () => {
  const merge = "c4515df768ff4e0a7f0d0d46c4bf64e10a6268e3";
  for (const status of ["TIMEOUT", "FAIL"]) {
    const req = { request_id: "paas_1", pr_number: 536, status, merge_commit: merge, drain_detail: "killed after 25 min" };
    const step = postLandSyncStep(req, now, {}, `${merge.toUpperCase()}\n`);
    assert.equal(step.kind, "note");
    if (step.kind !== "note") return;
    assert.match(step.message, /PR 536: install OK, a later step was slow/);
    assert.doesNotMatch(step.message, /did not install/);
  }
  const old = new Date(now.getTime() - POST_LAND_SYNC_STUCK_MS - 1000).toISOString();
  const stuck = { request_id: "paas_2", status: "RUNNING", drain_started_at: old, merge_commit: merge };
  assert.equal(postLandSyncStep(stuck, now, {}, merge).kind, "note");
});

test("installed commit differs or is unknown: the urgent alarm stays", () => {
  const merge = "c4515df768ff4e0a7f0d0d46c4bf64e10a6268e3";
  const req = { request_id: "paas_1", pr_number: 536, status: "TIMEOUT", merge_commit: merge };
  assert.equal(postLandSyncStep(req, now, {}, "a01786f189d60c03bcdbda88035b70b571ee84de").kind, "alert");
  assert.equal(postLandSyncStep(req, now, {}, "").kind, "alert");
  assert.equal(postLandSyncStep(req, now, {}, null).kind, "alert");
  assert.equal(postLandSyncStep({ ...req, merge_commit: null }, now, {}, merge).kind, "alert");
});

test("a note is logged once", () => {
  const merge = "c4515df768ff4e0a7f0d0d46c4bf64e10a6268e3";
  const req = { request_id: "paas_1", status: "TIMEOUT", merge_commit: merge };
  const step = postLandSyncStep(req, now, {}, merge);
  assert.equal(step.kind, "note");
  if (step.kind !== "note") return;
  assert.equal(postLandSyncStep(req, now, { [step.alertKey]: true }, merge).kind, "none");
});

test("a failed install shows the exact error lines and the log path, not only the exit code", () => {
  const req = {
    request_id: "paas_9",
    pr_number: 560,
    status: "FAIL",
    drain_detail: "CANONICAL_SYNC_FAILED exit=1",
    drain_error: "INSTRUCTION_SCRIPT_NOT_INSTALLED=rick-income-experiment-check.mts | ERROR: BLOCKED - INSTRUCTION_SCRIPT_NOT_INSTALLED",
    drain_log: "C:\\hermes\\drain-logs\\drain-1.out.txt",
  };
  const step = postLandSyncStep(req, now, {});
  assert.equal(step.kind, "alert");
  if (step.kind !== "alert") return;
  assert.match(step.message, /CANONICAL_SYNC_FAILED exit=1/);
  assert.match(step.message, /Exact error: INSTRUCTION_SCRIPT_NOT_INSTALLED=rick-income-experiment-check\.mts/);
  assert.match(step.message, /Log: C:\\hermes\\drain-logs\\drain-1\.out\.txt/);
});
