import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildWorkerLaunchPrompt } from "./worker-launch-prompt";
import { WORKER_EXTERNAL_CONTENT_POLICY } from "../rick-security/worker-external-content-policy";

describe("worker launch prompt", () => {
  it("includes external-content policy before task metadata", () => {
    const prompt = buildWorkerLaunchPrompt({
      title: "Harden prompt injection",
      roadmap_item: "rick-sec-prompt-injection",
      task_id: "rt_test",
    });
    const policyAt = prompt.indexOf(WORKER_EXTERNAL_CONTENT_POLICY);
    const roadmapAt = prompt.indexOf("roadmap_item=rick-sec-prompt-injection");
    assert.ok(policyAt >= 0);
    assert.ok(roadmapAt > policyAt);
    assert.match(prompt, /## Files in this PR/);
    assert.match(prompt, /Protected paths:/);
  });
});
