import test from "node:test";
import assert from "node:assert/strict";
import { readPcStats, warmPcStats } from "../lib/pc-stats.js";

test("reading PC stats never waits: it returns at once with no reading and no error yet", () => {
  const t0 = Date.now();
  warmPcStats({ ...process.env, RICK_CC_PC_PROBE: "0" });
  const s = readPcStats({ ...process.env, RICK_CC_PC_PROBE: "0" });
  assert.ok(Date.now() - t0 < 200);
  assert.equal(s.memory, null);
  assert.equal(s.gpu, null);
});
