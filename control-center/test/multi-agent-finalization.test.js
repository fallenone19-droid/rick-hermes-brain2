/**
 * Control Center — Multi-Agent Finalization tests.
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
  MULTI_AGENT_SLICE_FINALIZATION,
  MULTI_AGENT_SYSTEM_COMPLETION_CANDIDATE,
  CONTROL_CENTER_ALL_32_AGENTS_VISIBLE,
  ensureCanonicalRegistryFile,
  tryMultiAgentChatAnswer,
  multiAgentStatusSummary,
  listPermanentAgents,
} from "../lib/multi-agent.js";

function withTempRickRoot(fn) {
  const dir = mkdtempSync(path.join(tmpdir(), "cc-ma-f-"));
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

describe("control-center multi-agent finalization", () => {
  it("exposes finalization flags and 32 agents", () => {
    withTempRickRoot(() => {
      assert.equal(MULTI_AGENT_SYSTEM_COMPLETION, "COMPLETE");
      assert.equal(MULTI_AGENT_SLICE_FINALIZATION, "PASS");
      assert.equal(MULTI_AGENT_SYSTEM_COMPLETION_CANDIDATE, "YES");
      assert.equal(CONTROL_CENTER_ALL_32_AGENTS_VISIBLE, true);
      ensureCanonicalRegistryFile();
      assert.equal(listPermanentAgents().length, 32);
      const s = multiAgentStatusSummary();
      assert.equal(s.CONTROL_CENTER_ALL_32_AGENTS_VISIBLE, true);
      assert.equal(s.MULTI_AGENT_SLICE_FINALIZATION, "PASS");
      assert.equal(s.MULTI_AGENT_SYSTEM_COMPLETION, "COMPLETE");
    });
  });

  it("chat answers readiness without inventing work", () => {
    withTempRickRoot(({ rickRoot }) => {
      ensureCanonicalRegistryFile();
      writeFileSync(
        path.join(rickRoot, ".hermes", "memory", "rick-multi-agent-readiness.json"),
        `${JSON.stringify({
          AGENT_READINESS_TOTAL: 32,
          AGENT_READINESS_PASS: 32,
          AGENT_READINESS_FAIL: 0,
          AGENT_READINESS_PARTIAL: 0,
          rows: [],
        })}\n`,
      );
      const a = tryMultiAgentChatAnswer("Which agents passed readiness?");
      assert.match(a, /PASS=32\/32/);
      const b = tryMultiAgentChatAnswer("What is the team doing now?");
      assert.match(b, /No active collaboration runs|Idle/i);
      const c = tryMultiAgentChatAnswer("multi-agent status");
      assert.match(c, /FINALIZATION=PASS/);
    });
  });

  it("GET /multi-ai shows finalization candidate and 32 agents", async () => {
    await withTempRickRoot(async ({ rickRoot }) => {
      ensureCanonicalRegistryFile();
      await withTestServer(async ({ base }) => {
        const { cookie } = await login(base);
        const page = await httpRequest(base, "GET", "/multi-ai", {
          headers: { cookie },
        });
        assert.equal(page.status, 200);
        // Plain English only (Phase 2): no readiness counters, auth badges or stage jargon.
        assert.match(page.body, /Rick&#39;s team of 32 specialists|Rick's team of 32 specialists/);
        assert.match(page.body, /Navigator/);
        assert.match(page.body, /Archivist/);
        assert.match(page.body, /Toolsmith/);
        assert.doesNotMatch(page.body, /Readiness|auth NONE|FINALIZATION|Role ≠ authority|fabricated|CONTROL_CENTER_ALL_32_AGENTS_VISIBLE/i);
      }, { rickRoot });
    });
  });
});
