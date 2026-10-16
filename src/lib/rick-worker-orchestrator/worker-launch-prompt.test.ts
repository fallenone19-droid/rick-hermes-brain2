import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildWorkerLaunchPrompt } from "./worker-launch-prompt";
import { WORKER_EXTERNAL_CONTENT_POLICY } from "../rick-security/worker-external-content-policy";
import { WORKER_LEAST_PRIVILEGE_POLICY } from "../rick-security/worker-least-privilege-policy";
import { WORKER_MCP_FIRST_POLICY } from "../rick-security/worker-mcp-first-policy";
import { WORKER_COST_CONTROL_POLICY } from "../rick-security/worker-cost-control-policy";
import { WORKER_COST_EFFICIENCY_POLICY } from "../rick-security/worker-cost-efficiency-policy";
import { WORKER_SECRETS_POLICY } from "../rick-security/worker-secrets-policy";
import { WORKER_RESEARCH_MARKETING_EXCELLENCE_POLICY } from "../rick-security/worker-research-marketing-excellence-policy";
import { WORKER_APPROVALS_POLICY } from "../rick-security/worker-approvals-policy";

describe("worker launch prompt", () => {
  it("includes external-content policy before task metadata", () => {
    const prompt = buildWorkerLaunchPrompt({
      title: "Harden prompt injection",
      roadmap_item: "rick-sec-prompt-injection",
      task_id: "rt_test",
    });
    const externalAt = prompt.indexOf(WORKER_EXTERNAL_CONTENT_POLICY);
    const leastAt = prompt.indexOf(WORKER_LEAST_PRIVILEGE_POLICY);
    const secretsAt = prompt.indexOf(WORKER_SECRETS_POLICY);
    const mcpAt = prompt.indexOf(WORKER_MCP_FIRST_POLICY);
    const costControlAt = prompt.indexOf(WORKER_COST_CONTROL_POLICY);
    const costEffAt = prompt.indexOf(WORKER_COST_EFFICIENCY_POLICY);
    const marketingAt = prompt.indexOf(WORKER_RESEARCH_MARKETING_EXCELLENCE_POLICY);
    const approvalsAt = prompt.indexOf(WORKER_APPROVALS_POLICY);
    const roadmapAt = prompt.indexOf("roadmap_item=rick-sec-prompt-injection");
    assert.ok(externalAt >= 0);
    assert.ok(leastAt > externalAt);
    assert.ok(secretsAt > leastAt);
    assert.ok(mcpAt > secretsAt);
    assert.ok(costControlAt > mcpAt);
    assert.ok(costEffAt > costControlAt);
    assert.ok(marketingAt > costEffAt);
    assert.ok(approvalsAt > marketingAt);
    assert.ok(roadmapAt > approvalsAt);
    assert.match(prompt, /## Files in this PR/);
    assert.match(prompt, /Protected paths:/);
  });
});
