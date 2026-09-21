/**
 * Control Center — Multi-Agent System Completion Slice B tests.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { withTestServer, httpRequest, login } from "./helpers.js";
import { runMigrations, closeDb } from "../lib/db.js";
import {
  MULTI_AGENT_SYSTEM_COMPLETION,
  MULTI_AGENT_SLICE_B,
  CHAT_MULTI_AGENT_ACTION_BYPASSES_AUTHORITY,
  ensureCanonicalRegistryFile,
  tryMultiAgentChatAnswer,
  multiAgentStatusSummary,
  loadCollaborationStoreFile,
} from "../lib/multi-agent.js";

function withTempRickRoot(fn) {
  const dir = mkdtempSync(path.join(tmpdir(), "cc-ma-b-"));
  const rickRoot = path.join(dir, "rick");
  mkdirSync(path.join(rickRoot, ".hermes", "memory"), { recursive: true });
  const prevRick = process.env.RICK_REPO_ROOT;
  const prevRoot = process.env.RICK_ROOT;
  const prevData = process.env.CONTROL_CENTER_DATA_DIR;
  process.env.RICK_REPO_ROOT = rickRoot;
  process.env.RICK_ROOT = rickRoot;
  process.env.CONTROL_CENTER_DATA_DIR = dir;
  closeDb();
  runMigrations();
  try {
    return fn({ dir, rickRoot });
  } finally {
    closeDb();
    if (prevRick === undefined) delete process.env.RICK_REPO_ROOT;
    else process.env.RICK_REPO_ROOT = prevRick;
    if (prevRoot === undefined) delete process.env.RICK_ROOT;
    else process.env.RICK_ROOT = prevRoot;
    if (prevData === undefined) delete process.env.CONTROL_CENTER_DATA_DIR;
    else process.env.CONTROL_CENTER_DATA_DIR = prevData;
  }
}

function seedRun(rickRoot) {
  mkdirSync(path.join(rickRoot, ".hermes", "memory"), { recursive: true });
  const store = {
    version: 1,
    storeId: "canonical_multi_agent_collaboration_store",
    CANONICAL_COLLABORATION_STORE_COUNT: 1,
    MULTI_AGENT_SYSTEM_COMPLETION: "IN_PROGRESS",
    runs: [
      {
        RUN_ID: "run_test_software",
        PROJECT_ID: "proj_t",
        TASK_ID: "task_t",
        TENANT_ID: "tenant_demo",
        ORCHESTRATOR: "Rick",
        CHAIN_TYPE: "SOFTWARE",
        STATUS: "COMPLETE",
        CURRENT_OWNER: "rick",
        CURRENT_STEP: "rick_final",
        PARTICIPATING_AGENTS: ["navigator", "dispatcher", "forge", "inspector", "finisher"],
        WORKERS: [],
        AUTHORITY_CONTEXT: "NONE",
        APPROVAL_STATE: "NONE_REQUIRED",
        MODEL_ROUTING_RECEIPTS: ["mar_1"],
        TOOL_ROUTING_RECEIPTS: ["toolroute_1"],
        COLLABORATION_RECEIPTS: ["crec_1"],
        OUTPUT_ARTIFACTS: ["package_software"],
        BLOCKERS: [],
        ERRORS: [],
        FINAL_RESULT_STATE: "VERIFIED_PACKAGE",
        STEPS: [
          {
            step: "forge",
            agent: "forge",
            status: "VERIFIED",
            at: new Date().toISOString(),
            note: "fixture",
          },
        ],
      },
    ],
    queueItems: [],
    receipts: [
      {
        receiptId: "crec_1",
        runId: "run_test_software",
        taskId: "task_t",
        fromAgent: "dispatcher",
        toAgent: "forge",
        action: "step_forge",
        status: "VERIFIED",
        tenantId: "tenant_demo",
        authorityContext: "NONE",
        modelUsed: "fixture-model",
        toolsUsed: ["code_start"],
        containsSecrets: false,
        grantsAuthority: false,
      },
    ],
    workers: [],
  };
  writeFileSync(
    path.join(rickRoot, ".hermes/memory/rick-multi-agent-collaboration.json"),
    `${JSON.stringify(store, null, 2)}\n`,
  );
}

describe("control-center Multi-Agent Slice B", () => {
  it("keeps overall completion IN_PROGRESS and Slice B PASS flag", () => {
    assert.equal(MULTI_AGENT_SYSTEM_COMPLETION, "IN_PROGRESS");
    assert.equal(MULTI_AGENT_SLICE_B, "PASS");
    assert.equal(CHAT_MULTI_AGENT_ACTION_BYPASSES_AUTHORITY, false);
  });

  it("answers Slice B collaboration chat from durable state", () => {
    withTempRickRoot(({ rickRoot }) => {
      ensureCanonicalRegistryFile();
      seedRun(rickRoot);
      const a = tryMultiAgentChatAnswer("Show the software chain.");
      assert.match(a, /Software chain|SOFTWARE|run_test_software/i);
      const b = tryMultiAgentChatAnswer("What is the team working on?");
      assert.ok(b);
      assert.match(b, /active|Idle|specialists/i);
      const c = tryMultiAgentChatAnswer("Show receipts for this collaboration.");
      assert.match(c, /receipt/i);
      assert.doesNotMatch(c, /sk-[A-Za-z0-9]{10,}|OPENAI_API_KEY/);
    });
  });

  it("serves collaboration run detail with auth", async () => {
    await withTempRickRoot(async () => {
      await withTestServer(async ({ base, rickRoot }) => {
        seedRun(rickRoot);
        const { cookie } = await login(base);
        const headers = { cookie };
        const page = await httpRequest(base, "GET", "/multi-ai", { headers });
        assert.equal(page.status, 200);
        assert.match(page.body, /Slice B|IN_PROGRESS/);
        assert.match(page.body, /Collaboration runs/);
        assert.match(page.body, /run_test_software/);

        const detail = await httpRequest(
          base,
          "GET",
          "/multi-ai/runs/run_test_software",
          { headers },
        );
        assert.equal(detail.status, 200);
        assert.match(detail.body, /ORCHESTRATOR|Rick/);
        assert.match(detail.body, /SOFTWARE/);
        assert.match(detail.body, /crec_1/);
        assert.doesNotMatch(detail.body, /sk-[A-Za-z0-9]{10,}/);

        const mut = await httpRequest(base, "POST", "/multi-ai/runs/run_test_software", {
          headers,
        });
        assert.equal(mut.status, 405);

        // Read store from the server rick root (not parent env)
        const prev = process.env.RICK_ROOT;
        process.env.RICK_ROOT = rickRoot;
        try {
          const status = multiAgentStatusSummary();
          assert.equal(status.MULTI_AGENT_SYSTEM_COMPLETION, "IN_PROGRESS");
          assert.ok(status.COLLABORATION_RUNS >= 1);
          assert.equal(
            loadCollaborationStoreFile().storeId,
            "canonical_multi_agent_collaboration_store",
          );
        } finally {
          if (prev === undefined) delete process.env.RICK_ROOT;
          else process.env.RICK_ROOT = prev;
        }
      });
    });
  });
});
