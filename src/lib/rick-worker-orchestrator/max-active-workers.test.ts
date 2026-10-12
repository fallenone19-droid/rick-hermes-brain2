import assert from "node:assert/strict";
import test from "node:test";
import { effectiveMaxActiveWorkers, RICK_MAX_ACTIVE_WORKERS } from "./scheduler";

test("one worker at a time until Michael changes it", () => {
  assert.equal(RICK_MAX_ACTIVE_WORKERS, 1);
  assert.equal(effectiveMaxActiveWorkers(), 1);
});

test("a caller cannot raise the worker limit", () => {
  assert.equal(effectiveMaxActiveWorkers(2), 1);
  assert.equal(effectiveMaxActiveWorkers(8), 1);
  assert.equal(effectiveMaxActiveWorkers(0), 1);
});
