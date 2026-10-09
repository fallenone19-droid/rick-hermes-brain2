import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { buildHomeGlance, classifyStatusKind } from "../lib/home-glance.js";
import { VERIFIED_APPROVALS_CHANNEL_ID } from "../lib/discord-gate-inbox.js";

test("status kinds map onto the home feed", () => {
  assert.equal(classifyStatusKind("healed"), "self-heal");
  assert.equal(classifyStatusKind("heal_failed"), "failure");
  assert.equal(classifyStatusKind("landed"), "land");
  assert.equal(classifyStatusKind("sync"), "sync");
});

test("glance uses gates and the status log", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-glance-"));
  const gates = path.join(dir, "gates");
  fs.mkdirSync(gates);
  const writeGate = (id, status) => {
    fs.writeFileSync(
      path.join(gates, `${id}.json`),
      JSON.stringify({
        gate_id: id,
        status,
        scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD",
        pr_number: 459,
        stage_id: "VAULT_NUMBERED_LAYOUT",
        task_id: "vault",
        human_gate_channel_id: VERIFIED_APPROVALS_CHANNEL_ID,
        human_gate_channel_verified: true,
        created_at: "2026-10-09T21:40:00.000Z",
      }),
    );
  };
  writeGate("dhg_aaaaaaaaaaaaaaaa", "PENDING");
  writeGate("dhg_bbbbbbbbbbbbbbbb", "CONSUMED");
  const events = path.join(dir, "events.jsonl");
  fs.writeFileSync(
    events,
    [
      JSON.stringify({
        at: "2026-10-09T21:00:00.000Z",
        kind: "failed",
        pr: "460",
        gate_id: "dhg_53feedca5d4881ea",
        detail: "ACTIVATE_FAILED",
        discord_state: "ACTIVE_VERIFIED_CURRENT",
      }),
      JSON.stringify({
        at: "2026-10-09T21:05:00.000Z",
        kind: "sync",
        detail: "sync finished",
      }),
    ].join("\n") + "\n",
  );
  const local = path.join(dir, "Local");
  fs.mkdirSync(path.join(local, "hermes", "control-center-keepalive"), { recursive: true });
  fs.writeFileSync(
    path.join(local, "hermes", "control-center-keepalive", "STATUS.json"),
    JSON.stringify({ listening: true, task: "RickControlCenterKeepalive", ollamaCredential: "PRESENT" }),
  );
  const glance = buildHomeGlance({
    RICK_DISCORD_GATE_INBOX_DIR: gates,
    RICK_STATUS_EVENTS_FILE: events,
    LOCALAPPDATA: local,
  });
  assert.match(glance.doing, /Waiting on you/);
  assert.equal(glance.roadmap, "VAULT_NUMBERED_LAYOUT");
  assert.equal(glance.task, "vault");
  assert.equal(glance.listener, "UP");
  assert.equal(glance.repairing, false);
  assert.match(glance.repairText, /Not repaired/);
  assert.equal(glance.landed.length, 1);
  const kinds = glance.feed.map((row) => row.kind);
  assert.ok(kinds.includes("failure"));
  assert.ok(kinds.includes("sync"));
  assert.ok(kinds.includes("gate"));
  assert.ok(kinds.includes("land"));
});
