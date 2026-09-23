/**
 * Chat ↔ canonical permanent-agent registry connection tests.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { runMigrations, closeDb } from "../lib/db.js";
import {
  ensureCanonicalRegistryFile,
  listPermanentAgents,
  tryMultiAgentChatAnswer,
  readCanonicalAgentSnapshot,
  isHomeActivePermanentAgent,
} from "../lib/multi-agent.js";
import {
  buildContextSystem,
  chatConnectionStatus,
  RICK_CHAT_MODEL,
  RICK_CHAT_PROVIDER,
  CHAT_MESSAGE_GRANTS_SENSITIVE_AUTHORITY,
  CHAT_CAN_BYPASS_AUTHORITY,
} from "../lib/rick-chat.js";

function withTempRickRoot(fn) {
  const dir = mkdtempSync(path.join(tmpdir(), "cc-chat-reg-"));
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

function registryPath(rickRoot) {
  return path.join(rickRoot, ".hermes", "memory", "rick-multi-agent-registry.json");
}

function writeTinyRoster(rickRoot, agents) {
  const reg = {
    version: 1,
    registryId: "canonical_permanent_agent_registry",
    CANONICAL_AGENT_REGISTRY_COUNT: 1,
    PERMANENT_AGENT_COUNT: agents.length,
    agents,
    updatedAt: new Date().toISOString(),
  };
  writeFileSync(registryPath(rickRoot), `${JSON.stringify(reg, null, 2)}\n`, "utf8");
}

describe("control-center Chat ↔ canonical agent registry", () => {
  it("A: how many ai agents do u have — dynamic permanent + active", () => {
    withTempRickRoot(() => {
      ensureCanonicalRegistryFile();
      const snap = readCanonicalAgentSnapshot();
      assert.equal(snap.ok, true);
      const a = tryMultiAgentChatAnswer("how many ai agents do u have");
      assert.ok(a);
      assert.match(a, new RegExp(`${snap.permanentCount} permanent registered specialists`));
      assert.match(a, new RegExp(`${snap.activeCount} are active right now`));
      assert.match(a, new RegExp(`${snap.idleCount} are idle`));
    });
  });

  it("B: how many permanent agents do you have — dynamic permanent count", () => {
    withTempRickRoot(() => {
      ensureCanonicalRegistryFile();
      const snap = readCanonicalAgentSnapshot();
      const a = tryMultiAgentChatAnswer("how many permanent agents do you have");
      assert.ok(a);
      assert.match(a, new RegExp(`${snap.permanentCount} permanent registered specialists`));
      assert.doesNotMatch(a, /are active right now/);
    });
  });

  it("C: how many are active right now — dynamic active count", () => {
    withTempRickRoot(({ rickRoot }) => {
      ensureCanonicalRegistryFile();
      const reg = JSON.parse(readFileSync(registryPath(rickRoot), "utf8"));
      reg.agents[0].HEALTH_STATUS = "WORKING";
      reg.agents[0].DURABLE_STATE = "WORKING";
      writeFileSync(registryPath(rickRoot), `${JSON.stringify(reg, null, 2)}\n`, "utf8");
      const snap = readCanonicalAgentSnapshot();
      assert.equal(snap.activeCount, 1);
      const a = tryMultiAgentChatAnswer("how many are active right now");
      assert.ok(a);
      assert.match(
        a,
        new RegExp(`^${snap.activeCount} permanent specialists are active right now`),
      );
      assert.match(a, new RegExp(`of ${snap.permanentCount} registered`));
    });
  });

  it("D: how many are idle — dynamic idle count", () => {
    withTempRickRoot(() => {
      ensureCanonicalRegistryFile();
      const snap = readCanonicalAgentSnapshot();
      const a = tryMultiAgentChatAnswer("how many are idle");
      assert.ok(a);
      assert.match(
        a,
        new RegExp(`^${snap.idleCount} permanent specialists are idle right now`),
      );
    });
  });

  it("E: which agents do you have — canonical roster names", () => {
    withTempRickRoot(() => {
      ensureCanonicalRegistryFile();
      const agents = listPermanentAgents();
      const a = tryMultiAgentChatAnswer("which agents do you have");
      assert.ok(a);
      assert.match(a, /Canonical permanent specialist roster/);
      for (const name of ["Forge", "Guardian", "Navigator", "Archivist"]) {
        assert.match(a, new RegExp(name));
      }
      assert.equal(agents.length, readCanonicalAgentSnapshot().permanentCount);
      assert.doesNotMatch(a, /Rick Planner|Rick Research|Rick Developer/);
    });
  });

  it("F: chat-answer logic does not require hard-coded 32", () => {
    withTempRickRoot(({ rickRoot }) => {
      writeTinyRoster(rickRoot, [
        {
          DURABLE_AGENT_ID: "agent_alpha",
          DISPLAY_NAME: "Alpha",
          ROLE: "Test",
          SPECIALIST_ID: "alpha",
          DOMAIN: "test",
          DURABLE_STATE: "REGISTERED",
          HEALTH_STATUS: "HEALTHY",
        },
        {
          DURABLE_AGENT_ID: "agent_beta",
          DISPLAY_NAME: "Beta",
          ROLE: "Test",
          SPECIALIST_ID: "beta",
          DOMAIN: "test",
          DURABLE_STATE: "WORKING",
          HEALTH_STATUS: "WORKING",
        },
      ]);
      const snap = readCanonicalAgentSnapshot();
      assert.equal(snap.permanentCount, 2);
      assert.equal(snap.activeCount, 1);
      assert.equal(snap.idleCount, 1);
      const a = tryMultiAgentChatAnswer("how many ai agents do you have");
      assert.match(a, /2 permanent registered specialists/);
      assert.match(a, /1 are active right now and 1 are idle/);
      assert.doesNotMatch(a, /\b32\b/);
      const roster = tryMultiAgentChatAnswer("list your agents");
      assert.match(roster, /Alpha/);
      assert.match(roster, /Beta/);
      assert.doesNotMatch(roster, /Forge/);
    });
  });

  it("G: permanent-agent questions do not return disposable worker count", () => {
    withTempRickRoot(({ rickRoot }) => {
      ensureCanonicalRegistryFile();
      writeFileSync(
        path.join(rickRoot, ".hermes", "memory", "rick-multi-agent-collaboration.json"),
        `${JSON.stringify(
          {
            version: 1,
            storeId: "canonical_multi_agent_collaboration_store",
            runs: [],
            queueItems: [],
            receipts: [],
            workers: [
              { workerId: "w_disp_1", status: "RUNNING", parentSpecialist: "forge" },
              { workerId: "w_disp_2", status: "IDLE", parentSpecialist: "artist" },
              { workerId: "w_disp_3", status: "RUNNING", parentSpecialist: "scout" },
            ],
          },
          null,
          2,
        )}\n`,
        "utf8",
      );
      const snap = readCanonicalAgentSnapshot();
      const perm = tryMultiAgentChatAnswer("how many agents do you have");
      assert.ok(perm);
      assert.match(
        perm,
        new RegExp(`${snap.permanentCount} permanent registered specialists`),
      );
      assert.doesNotMatch(
        perm,
        /Temporary\/disposable workers currently in the collaboration store: 3/,
      );
      assert.doesNotMatch(perm, /\b3 permanent/);
      const disp = tryMultiAgentChatAnswer(
        "how many disposable subagents can you spawn",
      );
      assert.ok(disp);
      assert.match(
        disp,
        /Temporary\/disposable workers currently in the collaboration store: 3/,
      );
      assert.match(disp, /separate from permanent/);
    });
  });

  it("H: registry-unavailable path does not fabricate", () => {
    withTempRickRoot(({ rickRoot }) => {
      const hermes = path.join(rickRoot, ".hermes");
      rmSync(hermes, { recursive: true, force: true });
      writeFileSync(hermes, "not-a-directory\n", "utf8");
      const snap = readCanonicalAgentSnapshot();
      assert.equal(snap.ok, false);
      const a = tryMultiAgentChatAnswer("how many ai agents do u have");
      assert.match(a, /registry unavailable/i);
      assert.doesNotMatch(a, /\b32\b/);
      assert.doesNotMatch(a, /permanent registered specialists/);
      const ctx = buildContextSystem();
      assert.match(ctx, /Canonical agent registry: UNAVAILABLE/);
      assert.doesNotMatch(ctx, /PERMANENT_AGENT_COUNT=\d/);
    });
  });

  it("I: buildContextSystem includes canonical registry facts", () => {
    withTempRickRoot(() => {
      ensureCanonicalRegistryFile();
      const snap = readCanonicalAgentSnapshot();
      const ctx = buildContextSystem();
      assert.match(ctx, new RegExp(`PERMANENT_AGENT_COUNT=${snap.permanentCount}`));
      assert.match(ctx, new RegExp(`ACTIVE_AGENT_COUNT=${snap.activeCount}`));
      assert.match(ctx, new RegExp(`IDLE_AGENT_COUNT=${snap.idleCount}`));
      assert.match(ctx, /AGENT_ROSTER=/);
      assert.match(ctx, /Forge/);
      assert.match(ctx, /Disposable\/temporary workers are a separate/);
    });
  });

  it("J: existing chat/provider constants remain unchanged", () => {
    assert.equal(RICK_CHAT_MODEL, "glm-5.3");
    assert.equal(RICK_CHAT_PROVIDER, "ollama-cloud");
    assert.equal(CHAT_MESSAGE_GRANTS_SENSITIVE_AUTHORITY, false);
    assert.equal(CHAT_CAN_BYPASS_AUTHORITY, false);
    const conn = chatConnectionStatus();
    assert.ok(conn.status === "READY" || conn.status === "UNAVAILABLE");
    assert.ok(typeof isHomeActivePermanentAgent === "function");
  });
});
