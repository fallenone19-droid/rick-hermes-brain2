import assert from "node:assert/strict";
import { chooseCursorWorkerModel } from "../src/lib/rick-worker-orchestrator/cursor-model.ts";

const cheap = chooseCursorWorkerModel({
  roadmapItem: "app-in-app-alerts",
  title: "Record phone alerts in the app",
  priorFailures: 0,
});
assert.equal(cheap.id, "composer-2.5");
assert.equal(cheap.reason, "default");
assert.equal(cheap.params?.[0]?.value, "false");

const core = chooseCursorWorkerModel({
  roadmapItem: "loop-dead-end-retry",
  title: "Stop retries",
  priorFailures: 0,
});
assert.equal(core.reason, "core-loop");
assert.notEqual(core.id, "composer-2.5");

const retry = chooseCursorWorkerModel({
  roadmapItem: "cc-health-fix-button",
  title: "Health button",
  priorFailures: 1,
});
assert.equal(retry.reason, "retry");
assert.equal(retry.id, core.id);

console.log("CURSOR_MODEL_SMOKE=PASS");
