import assert from "node:assert/strict";
import test from "node:test";
import { SHARED_HANDOFF_PATH, WORKER_SHARED_FILES_RULE } from "./shared-files-rule";
import { buildWorkerLaunchPrompt } from "./worker-launch-prompt";

test("the rule names the handoff file and the one-line-per-script habit", () => {
  assert.ok(WORKER_SHARED_FILES_RULE.includes(SHARED_HANDOFF_PATH));
  assert.match(WORKER_SHARED_FILES_RULE, /do NOT edit/);
  assert.match(WORKER_SHARED_FILES_RULE, /its own single line/);
});

test("every worker launch prompt carries it", () => {
  const prompt = buildWorkerLaunchPrompt({ title: "Any task", roadmap_item: "income-anything", task_id: "rt_1" });
  assert.ok(prompt.includes("Shared files rule: do NOT edit"));
  const loop = buildWorkerLaunchPrompt({ title: "A loop task", roadmap_item: "loop-anything", task_id: "rt_2" });
  assert.ok(loop.includes("Shared files rule"), "loop tasks keep the handoff rule too");
});
