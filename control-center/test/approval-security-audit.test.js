import assert from "node:assert/strict";
import { describe, it } from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  appendApprovalSecurityAudit,
  verifyApprovalAuditChain,
  approvalSecurityAuditPath,
} from "../lib/approval-security-audit.js";
import { approvalSecurityAuditSectionHtml } from "../lib/approval-security-view.js";

describe("approval-security-audit", () => {
  it("writes a verifiable chain under HERMES_HOME", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-approval-audit-"));
    const env = { ...process.env, HERMES_HOME: dir };
    appendApprovalSecurityAudit(
      { event: "TEST", actor: "michael", decision: "APPROVE", outcome: "ok" },
      env,
    );
    const file = path.join(dir, "memory", "rick-approval-security-audit.jsonl");
    const raw = fs.readFileSync(file, "utf8");
    const verify = verifyApprovalAuditChain(raw.split("\n"));
    assert.equal(verify.ok, true);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("detects entry_hash tamper after two rows", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-approval-audit-tamper-"));
    const env = { ...process.env, HERMES_HOME: dir };
    appendApprovalSecurityAudit({ event: "A", actor: "owner", outcome: "ok" }, env);
    appendApprovalSecurityAudit({ event: "B", actor: "owner", outcome: "ok" }, env);
    const file = approvalSecurityAuditPath(env);
    const lines = fs.readFileSync(file, "utf8").split("\n").filter((l) => l.trim());
    const row0 = JSON.parse(lines[0]);
    row0.decision = "TAMPERED";
    lines[0] = JSON.stringify(row0);
    fs.writeFileSync(file, `${lines.join("\n")}\n`, "utf8");
    const verify = verifyApprovalAuditChain(fs.readFileSync(file, "utf8").split("\n"));
    assert.equal(verify.ok, false);
    assert.equal(verify.detail, "entry_hash_tamper");
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("renders Chain broken for invalid_json_line without throwing", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-approval-audit-bad-"));
    const env = { ...process.env, HERMES_HOME: dir };
    appendApprovalSecurityAudit({ event: "OK", actor: "owner", outcome: "ok" }, env);
    const file = approvalSecurityAuditPath(env);
    fs.appendFileSync(file, "not-json{{{}\n", "utf8");
    const html = approvalSecurityAuditSectionHtml(env);
    assert.match(html, /Chain broken: invalid_json_line/);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("refuses append when tail line is corrupt", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-approval-audit-corrupt-tail-"));
    const env = { ...process.env, HERMES_HOME: dir };
    const file = approvalSecurityAuditPath(env);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, "broken-line\n", "utf8");
    const out = appendApprovalSecurityAudit({ event: "X", outcome: "ok" }, env);
    assert.equal(out.refused, true);
    assert.equal(out.reason, "AUDIT_CHAIN_CORRUPT");
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
