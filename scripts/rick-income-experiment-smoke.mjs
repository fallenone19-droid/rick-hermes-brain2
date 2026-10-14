import assert from "node:assert/strict";
import { computeCheckOn, normalizeDecision } from "../control-center/lib/income-experiment-core.js";

assert.equal(computeCheckOn("2026-01-01", "video"), "2026-01-08");
assert.equal(computeCheckOn("2026-01-01", "listing"), "2026-01-15");
assert.equal(normalizeDecision("scale"), "scale");
try {
  normalizeDecision("pause");
  assert.fail("expected throw");
} catch {
  /* ok */
}
console.log("smoke:income-experiment-tracker PASS");
