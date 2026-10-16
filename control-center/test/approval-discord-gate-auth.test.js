import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { decideDiscordGate, VERIFIED_APPROVALS_CHANNEL_ID } from "../lib/discord-gate-inbox.js";
import { approverActorFromCcSession } from "../lib/approval-security-integrity.js";
import { readApprovalSecurityAudit } from "../lib/approval-security-audit.js";

const head = "a".repeat(40);
const base = "b".repeat(40);
const diff = "c".repeat(64);

test("POST flow refuses missing session identity with audit refused row", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-gate-auth-"));
  const env = { ...process.env, HERMES_HOME: dir, RICK_DISCORD_GATE_INBOX_DIR: path.join(dir, "gates") };
  fs.mkdirSync(env.RICK_DISCORD_GATE_INBOX_DIR, { recursive: true });
  const gate = {
    gate_id: "dhg_aabbccddeeff1122",
    status: "PENDING",
    scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD",
    pr_number: 1,
    bound_head: head,
    bound_base_sha: base,
    bound_diff_sha256: diff,
    human_gate_channel_id: VERIFIED_APPROVALS_CHANNEL_ID,
    human_gate_channel_verified: true,
    created_at: "2026-10-09T21:20:00.000Z",
  };
  fs.writeFileSync(path.join(env.RICK_DISCORD_GATE_INBOX_DIR, `${gate.gate_id}.json`), JSON.stringify(gate));

  assert.equal(approverActorFromCcSession(null), null);
  const result = decideDiscordGate({
    gateId: gate.gate_id,
    decision: "APPROVE",
    actor: approverActorFromCcSession(null),
    env,
  });
  assert.equal(result.ok, false);
  assert.equal(result.reason, "APPROVER_NOT_VERIFIED");
  const rows = readApprovalSecurityAudit({ env });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].outcome, "refused");
  assert.equal(rows[0].reason, "APPROVER_NOT_VERIFIED");

  const ownerSession = { sub: "owner", sid: "s_test" };
  assert.equal(approverActorFromCcSession(ownerSession), "owner");
  const ok = decideDiscordGate({
    gateId: gate.gate_id,
    decision: "APPROVE",
    actor: approverActorFromCcSession(ownerSession),
    env,
  });
  assert.equal(ok.ok, true);
  const written = JSON.parse(
    fs.readFileSync(path.join(env.RICK_DISCORD_GATE_INBOX_DIR, `${gate.gate_id}.json`), "utf8"),
  );
  assert.equal(written.approved_by, "michael");

  fs.rmSync(dir, { recursive: true, force: true });
});
