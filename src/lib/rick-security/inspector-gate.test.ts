/**
 * Michael, 2026-12-22: the PR gate is the Inspector. A gate approved by "inspector" lands like one approved by Michael; anyone
 * else is still refused; RICK_HUMAN_PR_GATE=1 restores the human step. And the Inspector's own approval writes the gate file
 * the way the app does, only from PENDING, never past its expiry.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { INSPECTOR_APPROVER, inspectorDecides, isMergeApprover, michaelMergeGuard } from "./gate-bind";
import { assertPreMergeExactState } from "../rick-discord-human-gate/authorized-merge";
import { approveGateAsInspector } from "../rick-discord-human-gate/inspector-approve";

const head = "a".repeat(40);
const gate = (o: Record<string, unknown> = {}) => ({
  gate_id: "dhg_1",
  status: "APPROVED",
  approved_by: INSPECTOR_APPROVER,
  bound_head: head,
  pr_number: 7,
  bound_base_sha: "b".repeat(40),
  bound_diff_sha256: "c".repeat(64),
  ...o,
});

test("who may approve: michael and inspector pass, anyone else and nobody are refused", () => {
  for (const ok of ["michael", "Michael", "inspector", " INSPECTOR "]) assert.equal(isMergeApprover(ok), true, ok);
  for (const bad of [null, undefined, "", "rick", "cursor", "someone", "model", "owner"]) assert.equal(isMergeApprover(bad), false, String(bad));
});

test("the live merge guard lands an Inspector-approved gate at the bound head and still refuses other approvers", () => {
  assert.deepEqual(michaelMergeGuard(gate(), head), { ok: true });
  assert.equal(michaelMergeGuard(gate({ approved_by: "rick" }), head).ok, false);
  assert.equal(michaelMergeGuard(gate({ approved_by: null }), head).ok, false);
  assert.equal(michaelMergeGuard(gate({ status: "PENDING", approved_by: null }), head).ok, false);
  assert.equal(michaelMergeGuard(gate(), "d".repeat(40)).ok, false, "a different head is still refused");
});

test("the pre-merge exact-state check accepts the Inspector as approver (the L-004 refusal is for anyone else)", () => {
  const current = { prNumber: 7, head, baseSha: "b".repeat(40), diffSha256: "c".repeat(64) } as never;
  const r = assertPreMergeExactState(gate() as never, current);
  assert.notEqual(!r.ok && r.reason, "MERGE_REFUSED_APPROVED_BY");
  const bad = assertPreMergeExactState(gate({ approved_by: "someone" }) as never, current);
  assert.equal(!bad.ok && bad.reason, "MERGE_REFUSED_APPROVED_BY");
});

test("inspectorDecides: on by default, off with RICK_HUMAN_PR_GATE=1", () => {
  assert.equal(inspectorDecides({}), true);
  assert.equal(inspectorDecides({ RICK_HUMAN_PR_GATE: "1" }), false);
  assert.equal(inspectorDecides({ RICK_HUMAN_PR_GATE: "0" }), true);
});

test("approveGateAsInspector writes APPROVED by inspector with the grade, only from PENDING, not past expiry, never for a bad id", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "insp-gate-"));
  try {
    const write = (id: string, g: Record<string, unknown>) => fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify(g));
    write("dhg_ab", { gate_id: "dhg_ab", status: "PENDING", approved_by: null, expires_at: null });
    const r = approveGateAsInspector(dir, "dhg_ab", { grade: "B", supervisorOutcome: "ESCALATE_OUT_OF_SCOPE: a stray file" });
    assert.equal(r.ok, true);
    const g = JSON.parse(fs.readFileSync(path.join(dir, "dhg_ab.json"), "utf8"));
    assert.equal(g.status, "APPROVED");
    assert.equal(g.approved_by, "inspector");
    assert.equal(g.inspector_grade, "B");
    assert.match(g.approved_at, /^\d{4}-/);
    assert.match(g.approval_note, /Supervisor said: ESCALATE_OUT_OF_SCOPE/);
    const again = approveGateAsInspector(dir, "dhg_ab", { grade: "B" });
    assert.equal(again.ok && again.already, true);
    write("dhg_cd", { gate_id: "dhg_cd", status: "DENIED" });
    assert.deepEqual(approveGateAsInspector(dir, "dhg_cd"), { ok: false, reason: "GATE_STATUS_DENIED" });
    write("dhg_ef", { gate_id: "dhg_ef", status: "PENDING", expires_at: "2000-01-01T00:00:00.000Z" });
    assert.deepEqual(approveGateAsInspector(dir, "dhg_ef"), { ok: false, reason: "GATE_EXPIRED" });
    assert.deepEqual(approveGateAsInspector(dir, "dhg_ff"), { ok: false, reason: "GATE_FILE_MISSING" });
    assert.deepEqual(approveGateAsInspector(dir, "../etc/passwd"), { ok: false, reason: "GATE_ID_INVALID" });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
