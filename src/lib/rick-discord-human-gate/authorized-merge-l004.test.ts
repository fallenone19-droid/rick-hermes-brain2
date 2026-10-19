/**
 * L-004: a merge needs a gate APPROVED BY MICHAEL. Behaviour of the second line of defence (assertPreMergeExactState, used by executeAuthorizedMerge before any merge
 * driver is called), the one log line the lesson counts, and the order of calls in executeAuthorizedMerge.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { assertPreMergeExactState } from "./authorized-merge";
import { michaelMergeGuard } from "./merge-guard";
import { landLines } from "../rick-loop-doctor/land-approved";
import { loadLessons, scanLogLines } from "../rick-lessons/lessons";

const head = "a".repeat(40);
const gate = (o: Record<string, unknown>) => ({ gate_id: "dhg_x", status: "APPROVED", approved_by: "michael", pr_number: 7, bound_head: head, bound_base_sha: "b".repeat(40), bound_diff_sha256: "c".repeat(64), consumed_at: null, execution_receipt_id: null, ...o }) as never;
const current = { currentRemoteHead: head } as never;


test("an APPROVED gate that was not approved by Michael is refused before any merge, with the same reason as the live merger's guard", () => {
  for (const approved_by of [null, "", "rick", "cursor", "someone"]) {
    const result = assertPreMergeExactState(gate({ approved_by }), current);
    assert.equal(result.ok, false, String(approved_by));
    assert.equal(!result.ok && result.reason, "MERGE_REFUSED_APPROVED_BY", String(approved_by));
    const live = michaelMergeGuard(gate({ approved_by }), head);
    assert.equal(!live.ok && live.reason, "MERGE_REFUSED_APPROVED_BY", `the live guard says the same for ${approved_by}`);
  }
});

test("Michael's gate is not refused for the approver (spelling and spaces do not matter); other refusals are unchanged and are not L-004", () => {
  for (const approved_by of ["michael", "Michael", " MICHAEL "]) {
    const result = assertPreMergeExactState(gate({ approved_by }), current);
    assert.notEqual(!result.ok && result.reason, "MERGE_REFUSED_APPROVED_BY", approved_by);
  }
  const stale = assertPreMergeExactState(gate({ status: "STALE", approved_by: null }), current);
  assert.equal(!stale.ok && stale.reason, "HUMAN_GATE_STATUS_STALE", "status is checked first and is not an L-004 event");
  const consumed = assertPreMergeExactState(gate({ consumed_at: "2026-10-19T00:00:00Z" }), current);
  assert.equal(!consumed.ok && consumed.reason, "HUMAN_GATE_ALREADY_CONSUMED");
});

test("the real chain: a refusal becomes the doctor's log line and the shipped L-004 signature counts it once; other refusals and landings are not counted", () => {
  const lessons = loadLessons();
  const stamp = "2026-12-01T00:00:00.000Z"; // after the lesson's fixed_at, so a match counts as a repeat
  const refusal = (g: Parameters<typeof michaelMergeGuard>[0]) => { const r = michaelMergeGuard(g, head); return { ok: false, gate_id: "dhg_x", pr_number: 7, reason: r.ok ? "OK" : r.reason }; };
  const repeats = (attempts: Parameters<typeof landLines>[0]) => scanLogLines(landLines(attempts).map((l) => `${stamp} ${l}`), lessons, {}).hits["L-004"]?.repeats ?? 0;
  assert.equal(repeats([refusal(gate({ approved_by: null }))]), 1, "approved by nobody: the mistake");
  assert.equal(repeats([refusal(gate({ approved_by: "rick" }))]), 1, "approved by someone else: the mistake");
  assert.equal(repeats([refusal(gate({ status: "STALE", approved_by: null }))]), 0, "a stale gate refused: the guard working");
  assert.equal(repeats([refusal(gate({ status: "PENDING", approved_by: null }))]), 0);
  assert.equal(repeats([{ ok: false, gate_id: "dhg_y", pr_number: 786, reason: "SUPERSEDED_WITHOUT_EXECUTION" }]), 0);
  assert.equal(repeats([{ ok: true, gate_id: "dhg_z", pr_number: 803 }]), 0, "a landing");
  assert.deepEqual(landLines([{ ok: false, gate_id: "", pr_number: null, reason: "MISSING_GATE_ID" }]), [], "no gate id: no line, as before");
});

test("executeAuthorizedMerge asks assertPreMergeExactState and returns on a refusal BEFORE it calls the merge driver", () => {
  const text = fs.readFileSync(path.resolve(__dirname, "authorized-merge.ts"), "utf8");
  const start = text.indexOf("export async function executeAuthorizedMerge(");
  const body = text.slice(start);
  const pre = body.indexOf("assertPreMergeExactState(gate, input.current)");
  const refuse = body.indexOf("if (!pre.ok)", pre);
  const merge = body.indexOf("input.driver.mergePr(");
  assert.ok(start > 0 && pre > 0 && refuse > pre && merge > refuse, `order: check ${pre}, refusal ${refuse}, merge ${merge}`);
  assert.match(body.slice(refuse, merge), /return /, "a refusal returns before the merge");
});
