/**
 * Approval decisions fail CLOSED when the audit log is corrupt, the WHOLE log is checked (not just the last line), and the real HTTP
 * routes record the authenticated session actor ("owner"), never a hard-coded name. Found by the Inspector on PR 723 (grade C).
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { decideDiscordGate, VERIFIED_APPROVALS_CHANNEL_ID } from "../lib/discord-gate-inbox.js";
import { appendApprovalSecurityAudit, approvalSecurityAuditPath, readApprovalSecurityAudit } from "../lib/approval-security-audit.js";
import { cookieHeader, extractCsrf, httpRequest, login, withTestServer } from "./helpers.js";

const GATE_ID = "dhg_aabbccddeeff1122";
const gateJson = () => ({
  gate_id: GATE_ID,
  status: "PENDING",
  scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD",
  pr_number: 1,
  bound_head: "a".repeat(40),
  bound_base_sha: "b".repeat(40),
  bound_diff_sha256: "c".repeat(64),
  human_gate_channel_id: VERIFIED_APPROVALS_CHANNEL_ID,
  human_gate_channel_verified: true,
  created_at: "2026-10-09T21:20:00.000Z",
});

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-failclosed-"));
  const gates = path.join(dir, "gates");
  fs.mkdirSync(gates, { recursive: true });
  const env = { ...process.env, HERMES_HOME: dir, RICK_DISCORD_GATE_INBOX_DIR: gates, RICK_CC_WAKE_SPAWN: "0" };
  fs.writeFileSync(path.join(gates, `${GATE_ID}.json`), JSON.stringify(gateJson()));
  const gateFile = path.join(gates, `${GATE_ID}.json`);
  const status = () => JSON.parse(fs.readFileSync(gateFile, "utf8"));
  const audit = approvalSecurityAuditPath(env);
  return { dir, env, gates, status, audit, done: () => fs.rmSync(dir, { recursive: true, force: true }) };
}
const seed = (env, n) => {
  for (let i = 0; i < n; i++) assert.ok(!appendApprovalSecurityAudit({ event: "SEED", actor: "owner", outcome: "ok", reason: String(i) }, env).refused);
};
const lines = (file) => fs.readFileSync(file, "utf8").split("\n").filter(Boolean);

test("corrupt last line: APPROVE and DENY are refused and the gate on disk stays PENDING", () => {
  for (const decision of ["APPROVE", "DENY"]) {
    const f = fixture();
    seed(f.env, 2);
    fs.appendFileSync(f.audit, "{not json\n");
    const r = decideDiscordGate({ gateId: GATE_ID, decision, actor: "owner", env: f.env });
    assert.equal(r.ok, false);
    assert.equal(r.reason, "AUDIT_CHAIN_CORRUPT");
    assert.equal(f.status().status, "PENDING", `${decision}: the gate must not change`);
    assert.equal(f.status().approved_by, undefined);
    f.done();
  }
});

test("corrupt line in the MIDDLE: the append is refused and the file is unchanged", () => {
  const f = fixture();
  seed(f.env, 3);
  const all = lines(f.audit);
  all[1] = "this is not json";
  fs.writeFileSync(f.audit, `${all.join("\n")}\n`);
  const before = fs.readFileSync(f.audit, "utf8");
  const r = appendApprovalSecurityAudit({ event: "X", actor: "owner", outcome: "ok" }, f.env);
  assert.equal(r.refused, true);
  assert.equal(r.reason, "AUDIT_CHAIN_CORRUPT");
  assert.equal(fs.readFileSync(f.audit, "utf8"), before);
  const d = decideDiscordGate({ gateId: GATE_ID, decision: "APPROVE", actor: "owner", env: f.env });
  assert.equal(d.reason, "AUDIT_CHAIN_CORRUPT");
  assert.equal(f.status().status, "PENDING");
  f.done();
});

test("a tampered middle row (valid JSON, wrong hash) and a deleted row (sequence gap) are refused too", () => {
  const f = fixture();
  seed(f.env, 3);
  const all = lines(f.audit);
  const row = JSON.parse(all[1]);
  row.actor = "someone-else";
  const tampered = [...all];
  tampered[1] = JSON.stringify(row);
  fs.writeFileSync(f.audit, `${tampered.join("\n")}\n`);
  assert.equal(appendApprovalSecurityAudit({ event: "X", actor: "owner", outcome: "ok" }, f.env).reason, "AUDIT_CHAIN_CORRUPT");
  fs.writeFileSync(f.audit, `${[all[0], all[2]].join("\n")}\n`);
  assert.equal(appendApprovalSecurityAudit({ event: "X", actor: "owner", outcome: "ok" }, f.env).reason, "AUDIT_CHAIN_CORRUPT");
  f.done();
});

test("a healthy log: the audit row is written and the gate is approved by michael (the decision still works)", () => {
  const f = fixture();
  seed(f.env, 2);
  const r = decideDiscordGate({ gateId: GATE_ID, decision: "APPROVE", actor: "owner", env: f.env });
  assert.equal(r.ok, true);
  assert.equal(f.status().status, "APPROVED");
  assert.equal(f.status().approved_by, "michael");
  const rows = readApprovalSecurityAudit({ env: f.env });
  assert.equal(rows.at(-1).decision, "APPROVE");
  assert.equal(rows.at(-1).actor, "owner");
  f.done();
});

test("narrowing RICK_HUMAN_GATE_APPROVER_IDS narrows who can approve (no hard-coded owner/michael shortcut)", () => {
  const f = fixture();
  const r = decideDiscordGate({ gateId: GATE_ID, decision: "APPROVE", actor: "owner", env: { ...f.env, RICK_HUMAN_GATE_APPROVER_IDS: "someone-else" } });
  assert.equal(r.ok, false);
  assert.equal(r.reason, "APPROVER_NOT_VERIFIED");
  assert.equal(f.status().status, "PENDING");
  f.done();
});

test("REAL ROUTE POST /approvals/discord-gate: the audit row's actor is the session ('owner'); a corrupt log refuses and the gate stays PENDING", async () => {
  const f = fixture();
  seed(f.env, 1);
  try {
    await withTestServer(
      async ({ base }) => {
        const { cookie } = await login(base);
        const page = await httpRequest(base, "GET", "/approvals", { headers: { cookie } });
        const csrf = extractCsrf(page.body);
        assert.ok(csrf, "the approvals page has a csrf token");
        const post = (decision) =>
          httpRequest(base, "POST", "/approvals/discord-gate", {
            headers: { cookie, "content-type": "application/x-www-form-urlencoded" },
            body: `csrf=${encodeURIComponent(csrf)}&gate_id=${GATE_ID}&decision=${decision}`,
          });
        // Corrupt middle line first: refused, nothing changes.
        const good = fs.readFileSync(f.audit, "utf8");
        fs.writeFileSync(f.audit, `not json\n${good}`);
        const refused = await post("APPROVE");
        assert.match(refused.body, /AUDIT_CHAIN_CORRUPT/);
        assert.equal(f.status().status, "PENDING");
        // Healthy log: approved, and the recorded actor is the authenticated session, never a hard-coded name.
        fs.writeFileSync(f.audit, good);
        const ok = await post("APPROVE");
        assert.equal(ok.status, 200);
        assert.equal(f.status().status, "APPROVED");
        const last = readApprovalSecurityAudit({ env: f.env }).at(-1);
        assert.equal(last.event, "DISCORD_GATE_DECISION");
        assert.equal(last.actor, "owner");
      },
      { serverEnv: { HERMES_HOME: f.dir, RICK_DISCORD_GATE_INBOX_DIR: f.gates, RICK_CC_WAKE_SPAWN: "0" } },
    );
  } finally {
    f.done();
  }
});

test("REAL ROUTE POST /api/app/v1/approvals/<gate> (the phone app): session actor 'owner'; a corrupt log answers 400 and the gate stays PENDING", async () => {
  const f = fixture();
  seed(f.env, 1);
  try {
    await withTestServer(
      async ({ base }) => {
        const loginRes = await httpRequest(base, "POST", "/api/app/v1/login", { headers: { "content-type": "application/json" }, body: { password: "test-password-ok" } });
        const auth = { authorization: `Bearer ${loginRes.json.token}`, "content-type": "application/json" };
        const good = fs.readFileSync(f.audit, "utf8");
        fs.writeFileSync(f.audit, `${good}garbage-line\n`);
        const refused = await httpRequest(base, "POST", `/api/app/v1/approvals/${GATE_ID}`, { headers: auth, body: { decision: "APPROVE" } });
        assert.equal(refused.status, 400);
        assert.equal(f.status().status, "PENDING");
        fs.writeFileSync(f.audit, good);
        const ok = await httpRequest(base, "POST", `/api/app/v1/approvals/${GATE_ID}`, { headers: auth, body: { decision: "APPROVE" } });
        assert.equal(ok.status, 200);
        assert.equal(f.status().status, "APPROVED");
        assert.equal(readApprovalSecurityAudit({ env: f.env }).at(-1).actor, "owner");
      },
      { serverEnv: { HERMES_HOME: f.dir, RICK_DISCORD_GATE_INBOX_DIR: f.gates, RICK_CC_WAKE_SPAWN: "0" } },
    );
  } finally {
    f.done();
  }
});
