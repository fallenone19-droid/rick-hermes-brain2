#!/usr/bin/env npx tsx
/**
 * NS-P54: durable Night Shift discovery-guard perf baseline + soft regression gate.
 * Phase 9 — measurement only; no spending / no provider policy change.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  capturePerfBaseline,
  comparePerfBaseline,
  type NightShiftPerfBaseline,
} from "../src/lib/rick-night-shift";

const BASELINE_PATH =
  "rick/reviews/night-shift/NIGHT_SHIFT_PERF_BASELINE.json";

assert.ok(fs.existsSync(BASELINE_PATH), "missing durable perf baseline");
const prior = JSON.parse(
  fs.readFileSync(BASELINE_PATH, "utf8"),
) as NightShiftPerfBaseline;
assert.equal(prior.schema, "rick.night-shift.perf-baseline.v1");
assert.ok(prior.fingerprintCount >= 19);
assert.ok(prior.discoveryGuard.avgMs < 5);
assert.ok(prior.taskIdIndex.speedup > 1);
console.log(
  `ok  baseline loaded avgMs=${prior.discoveryGuard.avgMs.toFixed(4)} speedup=${prior.taskIdIndex.speedup.toFixed(1)}x`,
);

const current = capturePerfBaseline({
  discoveryIterations: 1500,
  indexIterations: 3000,
});
assert.ok(current.discoveryGuard.avgMs < 5, `current avgMs ${current.discoveryGuard.avgMs}`);
assert.ok(current.taskIdIndex.speedup > 1, `current speedup ${current.taskIdIndex.speedup}`);
console.log(
  `ok  current sample avgMs=${current.discoveryGuard.avgMs.toFixed(4)} speedup=${current.taskIdIndex.speedup.toFixed(1)}x`,
);

const cmp = comparePerfBaseline(current, prior, {
  maxAvgMsMultiplier: 25,
  minSpeedup: 1,
});
assert.equal(cmp.ok, true, cmp.reasons.join("; "));
console.log("ok  soft regression gate vs durable baseline");

// Self-compare must always pass
assert.equal(comparePerfBaseline(current, current).ok, true);
console.log("ok  self-compare identity");

console.log("\n=== night-shift perf baseline smoke PASS ===");
console.log(
  JSON.stringify(
    {
      priorAvgMs: prior.discoveryGuard.avgMs,
      currentAvgMs: current.discoveryGuard.avgMs,
      priorSpeedup: prior.taskIdIndex.speedup,
      currentSpeedup: current.taskIdIndex.speedup,
    },
    null,
    2,
  ),
);
