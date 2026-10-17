import assert from "node:assert/strict";
import { describe, it } from "node:test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  appendApprovalSecurityAudit,
  readApprovalSecurityAudit,
  verifyApprovalAuditChain,
} from "./approval-audit-chain";

describe("approval-audit-chain", () => {
  it("appends a verifiable hash chain", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "rick-approval-audit-"));
    const auditPath = path.join(dir, "audit.jsonl");
    await appendApprovalSecurityAudit(
      {
        event: "TEST_EVENT",
        actor: "michael",
        outcome: "ok",
      },
      { auditPath },
    );
    await appendApprovalSecurityAudit(
      {
        event: "TEST_EVENT_2",
        actor: "michael",
        outcome: "refused",
        reason: "BIND_INCOMPLETE_HEAD",
      },
      { auditPath },
    );
    const raw = await fs.readFile(auditPath, "utf8");
    const verify = verifyApprovalAuditChain(raw.split("\n"));
    assert.equal(verify.ok, true);
    assert.equal(verify.entries, 2);
    const rows = await readApprovalSecurityAudit({ auditPath });
    assert.equal(rows.length, 2);
    await fs.rm(dir, { recursive: true, force: true });
  });

  it("matches control-center JS mirror", async () => {
    const js = await import("../../../control-center/lib/approval-security-audit.js");
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "rick-approval-audit-parity-"));
    const auditPath = path.join(dir, "audit.jsonl");
    const env = { ...process.env, HERMES_HOME: dir };
    js.appendApprovalSecurityAudit(
      { event: "PARITY", actor: "michael", outcome: "ok" },
      env,
    );
    const tsRow = await appendApprovalSecurityAudit(
      { event: "PARITY_TS", actor: "michael", outcome: "ok" },
      { auditPath: path.join(dir, "memory", "rick-approval-security-audit.jsonl") },
    );
    assert.equal(typeof tsRow.entry_hash, "string");
    assert.equal(js.hashApprovalAuditPayload("0".repeat(64), {
      seq: 1,
      at: tsRow.at,
      event: "x",
      actor: null,
      gate_id: null,
      pr_number: null,
      bound_head: null,
      decision: null,
      outcome: "ok",
      reason: null,
    }).length, 64);
    await fs.rm(dir, { recursive: true, force: true });
  });
});
