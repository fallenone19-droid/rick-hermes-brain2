import assert from "node:assert/strict";
import test from "node:test";
import { WORKER_HYBRID_COMPUTE_RULE, WORKER_LICENSE_RULE } from "./standing-rules";
import { buildWorkerLaunchPrompt } from "./worker-launch-prompt";

test("the license rule names the allowed and the refused licenses", () => {
  assert.match(WORKER_LICENSE_RULE, /MIT, Apache-2\.0, BSD/);
  assert.match(WORKER_LICENSE_RULE, /GPL, LGPL or AGPL/);
  assert.match(WORKER_LICENSE_RULE, /unknown license is not allowed/);
  assert.match(WORKER_HYBRID_COMPUTE_RULE, /local first/);
  assert.match(WORKER_HYBRID_COMPUTE_RULE, /Max 5x/);
});

test("every worker launch prompt carries both rules, loop tasks included", () => {
  for (const item of ["income-anything", "loop-anything"]) {
    const prompt = buildWorkerLaunchPrompt({ title: "Any task", roadmap_item: item, task_id: "rt_1" });
    assert.ok(prompt.includes("Open-source license rule"), item);
    assert.ok(prompt.includes("Hybrid compute rule"), item);
  }
});
