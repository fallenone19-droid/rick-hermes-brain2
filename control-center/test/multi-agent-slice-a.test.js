/**
 * Control Center — Multi-Agent System Completion Slice A tests.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { withTestServer, httpRequest, login } from "./helpers.js";
import { runMigrations, closeDb } from "../lib/db.js";
import { NAV_GROUPS } from "../lib/nav.js";
import {
  MULTI_AGENT_SYSTEM_COMPLETION_STARTED,
  MULTI_AGENT_SYSTEM_COMPLETION,
  CANONICAL_AGENT_REGISTRY_COUNT,
  MULTI_AI_RUNTIME_DUPLICATED,
  DUPLICATE_AGENT_RUNTIME_CREATED,
  CHAT_MULTI_AGENT_ACTION_BYPASSES_AUTHORITY,
  HOURLY_UNATTENDED_POLLING,
  ensureCanonicalRegistryFile,
  listPermanentAgents,
  getPermanentAgent,
  tryMultiAgentChatAnswer,
  multiAgentStatusSummary,
} from "../lib/multi-agent.js";
import { CHAT_MULTI_AGENT_ACTION_BYPASSES_AUTHORITY as CHAT_REEXPORT } from "../lib/rick-chat.js";

function withTempRickRoot(fn) {
  const dir = mkdtempSync(path.join(tmpdir(), "cc-ma-a-"));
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

describe("control-center Multi-Agent Slice A", () => {
  it("holds Slice A safety constants", () => {
    assert.equal(MULTI_AGENT_SYSTEM_COMPLETION_STARTED, true);
    assert.equal(MULTI_AGENT_SYSTEM_COMPLETION, "COMPLETE");
    assert.equal(CANONICAL_AGENT_REGISTRY_COUNT, 1);
    assert.equal(MULTI_AI_RUNTIME_DUPLICATED, false);
    assert.equal(DUPLICATE_AGENT_RUNTIME_CREATED, false);
    assert.equal(CHAT_MULTI_AGENT_ACTION_BYPASSES_AUTHORITY, false);
    assert.equal(CHAT_REEXPORT, false);
    assert.equal(HOURLY_UNATTENDED_POLLING, "OFF");
    assert.ok(
      NAV_GROUPS.some((g) =>
        g.items.some((i) => i.href === "/multi-ai" && i.locked !== true),
      ),
    );
  });

  it("builds one canonical registry with locked roster", () => {
    withTempRickRoot(() => {
      const reg = ensureCanonicalRegistryFile();
      assert.equal(reg.registryId, "canonical_permanent_agent_registry");
      assert.equal(reg.CANONICAL_AGENT_REGISTRY_COUNT, 1);
      const agents = listPermanentAgents();
      assert.equal(agents.length, 32);
      assert.ok(getPermanentAgent("forge"));
      assert.ok(getPermanentAgent("guardian"));
      assert.ok(getPermanentAgent("archivist"));
      assert.ok(getPermanentAgent("toolmaster"));
      const status = multiAgentStatusSummary();
      assert.equal(status.MULTI_AGENT_SYSTEM_COMPLETION, "COMPLETE");
      assert.equal(status.PERMANENT_AGENT_COUNT, 32);
    });
  });

  it("answers multi-agent chat without granting authority", () => {
    withTempRickRoot(() => {
      ensureCanonicalRegistryFile();
      const a = tryMultiAgentChatAnswer("What is Forge doing?");
      assert.ok(a && /Forge/i.test(a));
      assert.match(a, /Authority=NONE/);
      const b = tryMultiAgentChatAnswer("Which agent owns video editing?");
      assert.match(b, /Editor/);
      const c = tryMultiAgentChatAnswer("Does anyone need my approval?");
      assert.match(c, /Guardian|BOG|Decision D/i);
    });
  });

  it("serves /multi-ai unlocked with auth and agent detail", async () => {
    await withTempRickRoot(async () => {
      ensureCanonicalRegistryFile();
      await withTestServer(async ({ base }) => {
        const anon = await httpRequest(base, "GET", "/multi-ai");
        assert.ok(anon.status === 302 || anon.status === 401 || /login/i.test(anon.body));

        const { cookie } = await login(base);
        const headers = { cookie };
        const page = await httpRequest(base, "GET", "/multi-ai", { headers });
        assert.equal(page.status, 200);
        assert.match(page.body, /COMPLETE — Finalization postmerge PASS/);
        assert.match(page.body, /MULTI_AGENT_SYSTEM_COMPLETION_STARTED<\/th><td>YES/);
        assert.match(page.body, /MULTI_AGENT_SYSTEM_COMPLETION<\/th><td>COMPLETE/);
        assert.match(page.body, /Forge/);
        assert.doesNotMatch(page.body, /LOCKED \/ NOT STARTED/);

        const detail = await httpRequest(base, "GET", "/multi-ai/agents/forge", {
          headers,
        });
        assert.equal(detail.status, 200);
        assert.match(detail.body, /agent_forge/);
        assert.match(detail.body, /NONE/);
      });
    });
  });
});
