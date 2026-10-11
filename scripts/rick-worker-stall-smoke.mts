import assert from "node:assert/strict";
import { jobIsStalled, WORKER_STALL_MS } from "../src/lib/rick-worker-orchestrator/scheduler";

const now = new Date("2026-10-11T11:00:00.000Z");
assert.equal(jobIsStalled({ started_at: "2026-10-11T10:00:00.000Z" }, now), false);
assert.equal(
  jobIsStalled({ started_at: new Date(now.getTime() - WORKER_STALL_MS - 1000).toISOString() }, now),
  true,
);
console.log("WORKER_STALL_SMOKE=PASS");
