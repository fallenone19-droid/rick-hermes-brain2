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
