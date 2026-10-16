import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { WORKER_MCP_FIRST_POLICY } from "./worker-mcp-first-policy";

describe("worker mcp-first policy", () => {
  it("cites MCP-first connector rule and roadmap scope", () => {
    assert.match(WORKER_MCP_FIRST_POLICY, /Model Context Protocol/);
    assert.match(WORKER_MCP_FIRST_POLICY, /Roadmap 1 connectors/);
    assert.match(WORKER_MCP_FIRST_POLICY, /Roadmap 2 items 8 and 12/);
    assert.match(WORKER_MCP_FIRST_POLICY, /rick-mcp-first-rule/);
  });
});
