import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { appendLandingRow, realGit, summaryLine, verifyLanding, verifyPullRequest, type Gate, type GitReader, type Receipt } from "./verify";

const gate = (over: Partial<Gate> = {}): Gate => ({ gate_id: "dhg_aa", status: "CONSUMED", approved_by: "michael", approved_at: "2026-10-27T20:32:00Z", consumed_at: "2026-10-27T20:35:00Z", execution_receipt_id: "exr_bb", pr_number: 904, bound_head: "head1", changed_files: ["a.ts", "b.ts"], ...over });
const receipt = (over: Partial<Receipt> = {}): Receipt => ({ kind: "authorized_merge_receipt_v1", gate_id: "dhg_aa", pr_number: 904, approved_head: "head1", merge_commit: "merge1", pr_merged: true, post_merge_result: "PASS", ...over });
const git = (over: Partial<GitReader> = {}): GitReader => ({ commitExists: () => true, onMain: () => true, filesChanged: () => ["a.ts", "b.ts"], blob: (_sha, f) => ({ ok: true, id: `blob-${f}` }), filesBetween: () => ["a.ts", "b.ts"], ...over });
const LOG = "2026-10-27T20:35:33.823Z Landed pull request 904 from gate dhg_aa.\n";
const run = (o: { gate?: Gate | null; receipt?: Receipt | null; git?: GitReader; logText?: string; allGates?: Gate[] } = {}) => verifyLanding({ gate: gate(), receipt: receipt(), git: git(), logText: LOG, ...o });
const failed = (v: ReturnType<typeof run>) => v.checks.filter((c) => !c.ok).map((c) => c.name);

test("a landing that matches the approval is VERIFIED", () => {
  const v = run();
  assert.equal(v.verdict, "VERIFIED", JSON.stringify(failed(v)));
  assert.equal(v.checks.length, 13, "a full merge receipt adds the merged-and-passed check");
});

test("each way a landing can differ from the approval is named", () => {
  assert.equal(run({ gate: gate({ status: "APPROVED" }) }).verdict, "NOT_CONSUMED");
  assert.equal(run({ gate: null }).verdict, "NOT_FOUND");
  assert.equal(run({ receipt: null }).verdict, "NOT_FOUND");
  assert.deepEqual(failed(run({ gate: gate({ approved_by: "someone" }) })), ["approved by Michael"]);
  assert.deepEqual(failed(run({ gate: gate({ approved_at: "2026-10-27T20:36:00Z" }) })), ["approval came before consumption"]);
  assert.deepEqual(failed(run({ receipt: receipt({ gate_id: "dhg_other" }) })), ["receipt is for this gate and pull request"]);
  assert.deepEqual(failed(run({ receipt: receipt({ approved_head: "head2" }) })), ["the record names the bound head"]);
  assert.deepEqual(failed(run({ receipt: receipt({ post_merge_result: "FAIL" }) })), ["receipt says merged and passed"]);
  assert.deepEqual(failed(run({ git: git({ onMain: () => false }) })), ["merge commit exists and is on main"]);
  assert.deepEqual(failed(run({ git: git({ filesChanged: () => ["a.ts", "b.ts", "secret.ts"] }) })), ["the landed files are the approved files"]);
  assert.deepEqual(failed(run({ git: git({ filesChanged: () => ["a.ts"] }) })), ["the landed files are the approved files"]);
  assert.deepEqual(failed(run({ git: git({ blob: (sha, f) => ({ ok: true, id: sha === "merge1" && f === "b.ts" ? "changed" : `blob-${f}` }) }) })), ["each landed file equals the approved file"]);
  assert.deepEqual(failed(run({ logText: "nothing here" })), ["the doctor log says it landed"]);
  assert.deepEqual(failed(run({ allGates: [gate(), gate({ gate_id: "dhg_dup" })] })), ["only one gate landed this pull request"]);
});

test("the loop's post-approve record (merge commit only) is accepted, and git still decides", () => {
  const paas: Receipt = { kind: "post_approve_auto_sync_request_v1", gate_id: "dhg_aa", pr_number: 904, bound_head: "head1", merge_commit: "merge1" };
  assert.equal(run({ receipt: paas }).verdict, "VERIFIED");
  assert.equal(run({ receipt: paas, git: git({ onMain: () => false }) }).verdict, "MISMATCH");
});

test("git that cannot list the files, or a gate that lists none, never passes on nothing", () => {
  assert.ok(failed(run({ git: git({ filesChanged: () => null }) })).includes("git could list the landed files"));
  assert.equal(run({ git: git({ filesChanged: () => null }) }).verdict, "MISMATCH");
  assert.ok(failed(run({ gate: gate({ changed_files: [] }), git: git({ filesChanged: () => [], filesBetween: () => null }) })).includes("the approved files are known"));
});

test("a carried gate lists no files: they come from git, and its approval must trace to Michael's", () => {
  const carried = gate({ changed_files: undefined, bound_base_sha: "base1", approval_carried_from: "dhg_orig" });
  const orig = gate({ gate_id: "dhg_orig", status: "STALE" });
  const ok = run({ gate: carried, allGates: [carried, orig] });
  assert.equal(ok.verdict, "VERIFIED", JSON.stringify(failed(ok)));
  assert.ok(ok.checks.some((c) => /from git \(the gate lists none\)/.test(c.detail)));
  assert.deepEqual(failed(run({ gate: carried, allGates: [carried] })), ["a carried approval traces to Michael's approval"]);
  assert.deepEqual(failed(run({ gate: carried, allGates: [carried, { ...orig, approved_by: "someone" }] })), ["a carried approval traces to Michael's approval"]);
  assert.ok(failed(run({ gate: carried, allGates: [carried, orig], git: git({ filesBetween: () => ["a.ts"] }) })).includes("the landed files are the approved files"));
});

test("git that does not answer about a file is not 'identical'; a deleted file (absent on both sides) is", () => {
  const dead = git({ blob: () => ({ ok: false, id: null }) });
  assert.deepEqual(failed(run({ git: dead })), ["each landed file equals the approved file"]);
  const deleted = git({ blob: () => ({ ok: true, id: null }) });
  assert.equal(run({ git: deleted }).verdict, "VERIFIED");
});

test("a missing gate or receipt says which one", () => {
  assert.match(summaryLine(9, run({ gate: null })), /NOT_FOUND \(gate found: no gate file/);
  assert.match(summaryLine(9, run({ receipt: null })), /NOT_FOUND \(receipt found: no merge receipt/);
});

test("the summary line says what failed in plain words", () => {
  assert.match(summaryLine(904, run()), /^Landing check for pull request 904: VERIFIED \(13 checks\)\.$/);
  assert.match(summaryLine(904, run({ logText: "" })), /MISMATCH \(the doctor log says it landed: looked for/);
});

test("on real files and a real git repo: a squash landing verifies, a tampered one does not, and the journal row is written", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "landing-"));
  try {
    const repo = path.join(dir, "repo");
    const hermes = path.join(dir, "hermes");
    fs.mkdirSync(repo);
    const g = (...a: string[]) => execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", "-C", repo, ...a], { encoding: "utf8" }).trim();
    g("init", "-q", "-b", "main");
    fs.writeFileSync(path.join(repo, "a.ts"), "one\n");
    g("add", "-A");
    g("commit", "-qm", "base");
    g("checkout", "-qb", "feature");
    fs.writeFileSync(path.join(repo, "a.ts"), "two\n");
    fs.writeFileSync(path.join(repo, "b.ts"), "new\n");
    g("add", "-A");
    g("commit", "-qm", "work");
    const head = g("rev-parse", "HEAD");
    g("checkout", "-q", "main");
    g("merge", "--squash", "feature");
    g("commit", "-qm", "work (#7)");
    const merge = g("rev-parse", "HEAD");
    const w = (rel: string, body: unknown) => {
      fs.mkdirSync(path.dirname(path.join(hermes, rel)), { recursive: true });
      fs.writeFileSync(path.join(hermes, rel), typeof body === "string" ? body : JSON.stringify(body));
    };
    w("rick-discord-human-gates/dhg_aa.json", gate({ pr_number: 7, bound_head: head, changed_files: ["a.ts", "b.ts"] }));
    w("rick-post-approve-auto-sync/paas_cc.json", { kind: "post_approve_auto_sync_request_v1", gate_id: "dhg_aa", pr_number: 7, bound_head: head, merge_commit: merge, execution_receipt_id: "exr_bb" });
    w("rick-loop-doctor/LOG.txt", "2026-10-27T20:35:33.823Z Landed pull request 7 from gate dhg_aa.\n");
    const v = verifyPullRequest({ hermesHome: hermes, pr: 7, git: realGit(repo, "main") });
    assert.equal(v.verdict, "VERIFIED", JSON.stringify(v.checks.filter((c) => !c.ok)));
    assert.equal(v.gateId, "dhg_aa");
    // a second commit changes a landed file after the landing's record: the landed commit itself is still checked, so tamper with the record instead
    w("rick-post-approve-auto-sync/paas_cc.json", { kind: "post_approve_auto_sync_request_v1", gate_id: "dhg_aa", pr_number: 7, bound_head: head, merge_commit: g("rev-parse", "HEAD~1"), execution_receipt_id: "exr_bb" });
    const bad = verifyPullRequest({ hermesHome: hermes, pr: 7, git: realGit(repo, "main") });
    assert.equal(bad.verdict, "MISMATCH");
    assert.match(summaryLine(7, bad), /the landed files are the approved files/);
    // same files, different content: a later commit rewrites a landed file, and it is offered as the landing
    fs.writeFileSync(path.join(repo, "a.ts"), "tampered\n");
    g("add", "-A");
    g("commit", "-qm", "tamper");
    w("rick-post-approve-auto-sync/paas_cc.json", { kind: "post_approve_auto_sync_request_v1", gate_id: "dhg_aa", pr_number: 7, bound_head: head, merge_commit: g("rev-parse", "HEAD"), execution_receipt_id: "exr_bb" });
    w("rick-discord-human-gates/dhg_aa.json", gate({ pr_number: 7, bound_head: head, changed_files: ["a.ts"] }));
    const changed = verifyPullRequest({ hermesHome: hermes, pr: 7, git: realGit(repo, "main") });
    assert.equal(changed.verdict, "MISMATCH");
    assert.match(summaryLine(7, changed), /each landed file equals the approved file: differs: a\.ts/);
    appendLandingRow(hermes, 7, v, new Date("2026-10-27T21:00:00Z"));
    const row = JSON.parse(fs.readFileSync(path.join(hermes, "rick-loop-doctor", "landing-verifier.jsonl"), "utf8").trim());
    assert.deepEqual([row.pr, row.verdict, row.policyVersion, row.failed], [7, "VERIFIED", "landing-v1", []]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a git that hangs is cut off at its time limit, and the answer is 'cannot tell', never a pass", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "landing-"));
  const oldPath = process.env.PATH;
  try {
    fs.writeFileSync(path.join(dir, "git"), "#!/bin/sh\nsleep 20\n", { mode: 0o755 });
    process.env.PATH = `${dir}:${oldPath}`;
    const t0 = Date.now();
    const slow = realGit("/nowhere", "main", 300);
    assert.equal(slow.commitExists("abc"), false);
    assert.equal(slow.onMain("abc"), false);
    assert.equal(slow.filesChanged("abc"), null);
    assert.ok(Date.now() - t0 < 5000, "three hung calls ended on their time limit");
  } finally {
    process.env.PATH = oldPath;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
