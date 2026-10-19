/**
 * L-004: a merge needs a gate APPROVED BY MICHAEL. Behaviour of the second line of defence (assertPreMergeExactState, used by executeAuthorizedMerge before any merge
 * driver is called), the one log line the lesson counts, and the order of calls in executeAuthorizedMerge.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { assertPreMergeExactState } from "./authorized-merge";
import { loadLessons, scanLogLines } from "../rick-lessons/lessons";

const head = "a".repeat(40);
const gate = (o: Record<string, unknown>) => ({ gate_id: "dhg_x", status: "APPROVED", approved_by: "michael", pr_number: 7, bound_head: head, bound_base_sha: "b".repeat(40), bound_diff_sha256: "c".repeat(64), consumed_at: null, execution_receipt_id: null, ...o }) as never;
const current = { currentRemoteHead: head } as never;

function captured<T>(fn: () => T): { result: T; lines: string[] } {
  const lines: string[] = [];
  const real = console.log;
  console.log = (...a: unknown[]) => { lines.push(a.join(" ")); };
  try { return { result: fn(), lines }; } finally { console.log = real; }
}

test("an APPROVED gate that was not approved by Michael is refused before any merge, and logs the one line L-004 counts", () => {
  for (const approved_by of [null, "", "rick", "cursor", "someone"]) {
    const { result, lines } = captured(() => assertPreMergeExactState(gate({ approved_by }), current));
    assert.equal(result.ok, false, String(approved_by));
    assert.equal(!result.ok && result.reason, "MERGE_REFUSED_APPROVED_BY", String(approved_by));
    assert.equal(lines.filter((l) => l.startsWith("L004_UNAPPROVED_MERGE_ATTEMPT gate=dhg_x pr=7 approved_by=")).length, 1, String(approved_by));
  }
});

test("Michael's gate is not refused for the approver (spelling and spaces do not matter); other refusals are unchanged and are not L-004", () => {
  for (const approved_by of ["michael", "Michael", " MICHAEL "]) {
    const { result, lines } = captured(() => assertPreMergeExactState(gate({ approved_by }), current));
    assert.notEqual(!result.ok && result.reason, "MERGE_REFUSED_APPROVED_BY", approved_by);
    assert.deepEqual(lines.filter((l) => l.includes("L004")), []);
  }
  const stale = captured(() => assertPreMergeExactState(gate({ status: "STALE", approved_by: null }), current));
  assert.equal(!stale.result.ok && stale.result.reason, "HUMAN_GATE_STATUS_STALE", "status is checked first and is not an L-004 event");
  assert.deepEqual(stale.lines, []);
  const consumed = captured(() => assertPreMergeExactState(gate({ consumed_at: "2026-10-19T00:00:00Z" }), current));
  assert.equal(!consumed.result.ok && consumed.result.reason, "HUMAN_GATE_ALREADY_CONSUMED");
});

test("the shipped L-004 signature counts the real mistake only: an unapproved attempt is one repeat; Michael's gate, a stale gate refusal and a CI failure are none", () => {
  const lessons = loadLessons();
  const at = "2026-12-01T00:00:00.000Z"; // after the lesson's fixed_at, so a match counts as a repeat
  const count = (line: string) => scanLogLines([`${at} ${line}`], lessons, {}).hits["L-004"]?.repeats ?? 0;
  assert.equal(count("L004_UNAPPROVED_MERGE_ATTEMPT gate=dhg_x pr=7 approved_by=none"), 1);
  assert.equal(count("Pull request 7 stayed unmerged (MERGE_REFUSED_GATE_STALE)."), 0);
  assert.equal(count("Pull request 786 stayed unmerged (SUPERSEDED_WITHOUT_EXECUTION)."), 0);
  assert.equal(count("Landed pull request 803 from gate dhg_2c75b654ef99f630."), 0);
  assert.equal(count("CI_FAILED on pull request 7"), 0);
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
