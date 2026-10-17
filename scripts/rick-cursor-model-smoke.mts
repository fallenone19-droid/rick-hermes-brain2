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

// Loop tasks no longer start on a premium model (they go to Claude, not Cursor); first tries stay cheap.
const core = chooseCursorWorkerModel({ roadmapItem: "loop-dead-end-retry", title: "Stop retries", priorFailures: 0 });
assert.equal(core.id, "composer-2.5");

// Routing by job type is OFF unless the switch file says enabled: first tries stay cheap.
const retry = chooseCursorWorkerModel({ roadmapItem: "cc-health-fix-button", title: "Health button", priorFailures: 1, qualityRedos: 1 });
assert.equal(retry.id, "composer-2.5");
// ON: a building task goes to the strongest coding model, one tier up on a 2nd try.
const on = chooseCursorWorkerModel({ roadmapItem: "cc-health-fix-button", title: "Add a button to the Health page in the Command Center", priorFailures: 0, routing: { enabled: true } });
assert.equal(on.jobType, "code_build");
assert.equal(on.id, "gemini-4-argon");

console.log("CURSOR_MODEL_SMOKE=PASS");
