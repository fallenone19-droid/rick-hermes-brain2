/**
 * L-004: a merge needs a gate APPROVED BY MICHAEL. Behaviour of the second line of defence (assertPreMergeExactState, used by executeAuthorizedMerge before any merge
 * driver is called), the one log line the lesson counts, and the order of calls in executeAuthorizedMerge.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { applyDiscordDecision, assertPreMergeExactState, attachDiscordMessageId, createDurableHumanGate, createFixtureMergeDriver, executeAuthorizedMerge, loadHumanGate, type TestOnlyAuthorityInjection } from "./index";
import { createWakeConsumerMergeDriver } from "./approved-resume-merge";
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


// ---- the real entry points (temporary gate folder, counting merge driver, fake origin CLI) ----
const BASE = "c".repeat(40);
const channelBinding = { human_gate_channel_name: "#ricks-approvals" as const, human_gate_channel_id: "1555002829209600060", human_gate_channel_verified: true as const, live_gate_dispatch: "READY" as const, blocker: null };

function isolatedGateStore(): () => void {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "l004-gates-"));
  const keys = ["RICK_DISCORD_HUMAN_GATE_DIR", "RICK_DISCORD_HUMAN_GATE_DIR_EXCLUSIVE", "RICK_WAITING_TASKS_PATH"];
  const before = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  process.env.RICK_DISCORD_HUMAN_GATE_DIR = dir;
  process.env.RICK_DISCORD_HUMAN_GATE_DIR_EXCLUSIVE = "1";
  process.env.RICK_WAITING_TASKS_PATH = path.join(dir, "WAITING_TASKS.json");
  return () => {
    for (const k of keys) before[k] === undefined ? delete process.env[k] : (process.env[k] = before[k]);
    fs.rmSync(dir, { recursive: true, force: true });
  };
}

async function approvedGate(pr: number, approvedBy: string) {
  const g = await createDurableHumanGate({
    roadmap_item: `l004-${pr}`, stage_id: "stage_l004", task_id: `rt_l004_${pr}`, run_id: `run_l004_${pr}`, scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD", pr_number: pr, branch: `claude/l004-${pr}`,
    bound_head: head, bound_diff_sha256: "d".repeat(64), bound_base_ref: "main", bound_base_sha: BASE, supervisor_review_id: `sup_${pr}`, supervisor_verdict: "APPROVE", channelBinding,
  });
  await attachDiscordMessageId(g.gate_id, `1557${String(pr).padStart(15, "0")}`);
  await applyDiscordDecision(g.gate_id, "APPROVE", approvedBy);
  return g;
}

const mergeInput = (gateId: string, pr: number, driver: ReturnType<typeof createFixtureMergeDriver>) => ({
  gate_id: gateId, executionMode: "test" as const, repoDir: process.cwd(), pinnedAuthoritativeBaseSha: BASE,
  testOnly: { __rickTestOnlyAuthority: true, authoritative: { prNumber: pr, baseRef: "main", baseSha: BASE, remoteHead: head, source: "test-fixture" } } as TestOnlyAuthorityInjection,
  current: { currentPr: pr, currentRemoteHead: head, currentDiffSha256: "d".repeat(64), supervisorApprovedHead: head, supervisorApprovedDiffSha256: "d".repeat(64), supervisorVerdict: "APPROVE", requiredTestsPass: true, branchChangedAfterApproval: false, currentPrBaseRef: "main", pinnedPrBaseRef: "main", currentPrBaseSha: BASE, pinnedPrBaseSha: BASE },
  driver,
});

function countingDriver() {
  const inner = createFixtureMergeDriver();
  const calls: number[] = [];
  return { calls, driver: { ...inner, mergePr: async (o: Parameters<typeof inner.mergePr>[0]) => { calls.push(o.prNumber); return inner.mergePr(o); } } };
}

test("executeAuthorizedMerge, run for real: an APPROVED gate approved by anyone but Michael makes 0 merge calls, is refused with MERGE_REFUSED_APPROVED_BY and stays APPROVED (not stale)", async () => {
  const restore = isolatedGateStore();
  try {
    for (const [i, approvedBy] of ["rick", "cursor", ""].entries()) {
      const pr = 9100 + i;
      const g = await approvedGate(pr, approvedBy);
      assert.equal((await loadHumanGate(g.gate_id))!.status, "APPROVED", "the fixture is an APPROVED gate");
      const { calls, driver } = countingDriver();
      const result = await executeAuthorizedMerge(mergeInput(g.gate_id, pr, driver));
      assert.equal(result.ok, false, `approved_by=${JSON.stringify(approvedBy)}`);
      assert.equal(result.reason, "MERGE_REFUSED_APPROVED_BY");
      assert.equal(result.merge_attempted, false);
      assert.deepEqual(calls, [], "the merge driver was never called");
      assert.equal((await loadHumanGate(g.gate_id))!.status, "APPROVED", "a refusal does not mark the gate stale");
    }
  } finally {
    restore();
  }
});

test("control: a gate approved by Michael is not refused for the approver (it goes on to the remote checks, which decide what happens next)", async () => {
  const restore = isolatedGateStore();
  try {
    const g = await approvedGate(9200, "michael");
    const { calls, driver } = countingDriver();
    const result = await executeAuthorizedMerge(mergeInput(g.gate_id, 9200, driver));
    assert.notEqual(result.reason, "MERGE_REFUSED_APPROVED_BY", String(result.reason));
    assert.ok(calls.length <= 1, "at most the one merge call, for Michael's gate");
  } finally {
    restore();
  }
});

test("the refusal reaches the doctor's log: the real result's reason, through landLines and the lessons scan, is counted once as an L-004 repeat", async () => {
  const restore = isolatedGateStore();
  try {
    const g = await approvedGate(9300, "rick");
    const { driver } = countingDriver();
    const result = await executeAuthorizedMerge(mergeInput(g.gate_id, 9300, driver));
    const lines = landLines([{ ok: result.ok, gate_id: g.gate_id, pr_number: 9300, reason: result.reason }]).map((l) => `2026-12-01T00:00:00.000Z ${l}`);
    assert.equal(lines.length, 1);
    assert.equal(scanLogLines(lines, loadLessons(), {}).hits["L-004"]?.repeats ?? 0, 1);
  } finally {
    restore();
  }
});

test("the live merger's driver (createWakeConsumerMergeDriver), run with a fake origin CLI: a gate not approved by Michael is refused before `origin pr merge` is ever called", async () => {
  const restore = isolatedGateStore();
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "l004-origin-"));
  const beforeBin = process.env.RICK_ORIGIN_BIN;
  try {
    const log = path.join(work, "calls.log");
    const fake = path.join(work, "origin");
    fs.writeFileSync(fake, `#!/bin/bash\necho "$@" >> "${log}"\nif [ "$1 $2" = "pr view" ]; then echo '{"headSha":"${head}","status":"open","baseSha":"${BASE}"}'; fi\nexit 0\n`, { mode: 0o755 });
    process.env.RICK_ORIGIN_BIN = fake;
    const repo = path.join(work, "repo");
    fs.mkdirSync(repo);
    execFileSync("git", ["init", "-q"], { cwd: repo });
    const g = await approvedGate(9400, "rick");
    const outcome = await createWakeConsumerMergeDriver(repo).mergePr({ prNumber: 9400, expectedHead: head } as never);
    assert.equal(outcome.result, "FAILED");
    assert.match(String(outcome.detail), /MERGE_REFUSED_APPROVED_BY/);
    const calls = fs.existsSync(log) ? fs.readFileSync(log, "utf8") : "";
    assert.match(calls, /pr view/, "the fake CLI really was used");
    assert.doesNotMatch(calls, /pr merge/, "`origin pr merge` was never called");
    assert.equal((await loadHumanGate(g.gate_id))!.status, "APPROVED");
  } finally {
    if (beforeBin === undefined) delete process.env.RICK_ORIGIN_BIN;
    else process.env.RICK_ORIGIN_BIN = beforeBin;
    fs.rmSync(work, { recursive: true, force: true });
    restore();
  }
});
