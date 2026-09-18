#!/usr/bin/env npx tsx
/**
 * NS-P51: fingerprint completedPrRange must cover max fingerprint PR;
 * consequence registry hygiene locks (key===name, no stale vault_write/trend_run,
 * worker allowlists non-UNKNOWN).
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  COMPLETED_FINGERPRINT_REGISTRY,
} from "../src/lib/rick-night-shift/completed-fingerprints";
import {
  getToolConsequenceDescriptor,
  TOOL_CONSEQUENCE_REGISTRY,
} from "../src/lib/rick-autonomy/consequence";
import { DEFAULT_WORKERS } from "../src/lib/rick-workers/registry";

const prs = COMPLETED_FINGERPRINT_REGISTRY.fingerprints
  .map((f) => f.pr)
  .filter((p): p is number => typeof p === "number");
assert.ok(prs.length >= 19, `expected ≥19 fingerprints, got ${prs.length}`);
const maxPr = Math.max(...prs);
const minPr = Math.min(...prs);
const [rangeLo, rangeHi] = COMPLETED_FINGERPRINT_REGISTRY.completedPrRange;
assert.equal(
  rangeLo,
  minPr,
  `completedPrRange[0] should be min fingerprint PR (${minPr})`,
);
assert.equal(
  rangeHi,
  maxPr,
  `completedPrRange[1] should be max fingerprint PR (${maxPr}), was ${rangeHi}`,
);
console.log(`ok  completedPrRange=[${rangeLo},${rangeHi}] covers fingerprints`);

for (const path of [
  "rick/reviews/night-shift/NIGHT_SHIFT_COMPLETED_FINGERPRINTS.mirror.json",
  ".hermes/development/night-shift/NIGHT_SHIFT_COMPLETED_FINGERPRINTS.json",
]) {
  const mir = JSON.parse(fs.readFileSync(path, "utf8"));
  assert.deepEqual(
    mir.completedPrRange,
    COMPLETED_FINGERPRINT_REGISTRY.completedPrRange,
    `${path} completedPrRange must match registry`,
  );
  assert.equal(
    mir.fingerprints.length,
    COMPLETED_FINGERPRINT_REGISTRY.fingerprints.length,
    `${path} fingerprint count`,
  );
  console.log(`ok  ${path} mirror aligned`);
}

for (const [k, v] of Object.entries(TOOL_CONSEQUENCE_REGISTRY)) {
  assert.equal(k, v.name, `registry key/name mismatch: ${k} vs ${v.name}`);
}
assert.equal("vault_write" in TOOL_CONSEQUENCE_REGISTRY, false);
assert.equal("trend_run" in TOOL_CONSEQUENCE_REGISTRY, false);
assert.ok("vault_propose_write" in TOOL_CONSEQUENCE_REGISTRY);
assert.ok("trend_analyze" in TOOL_CONSEQUENCE_REGISTRY);
console.log("ok  consequence registry keys/names + no stale vault_write/trend_run");

for (const w of DEFAULT_WORKERS) {
  for (const t of w.allowedTools) {
    const d = getToolConsequenceDescriptor(t);
    assert.notEqual(
      d.consequence,
      "UNKNOWN",
      `${w.id} allowlist tool ${t} must not be UNKNOWN`,
    );
  }
}
console.log("ok  DEFAULT_WORKERS.allowedTools all classified");

console.log("\n=== fingerprint range + consequence hygiene PASS ===");
