import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { JOURNAL_FILE, landingVerifyStep } from "./step";
import { realGit, type GitReader } from "./verify";

const NOW = new Date("2026-10-27T22:00:00Z");
const fakeGit: GitReader = { commitExists: () => true, onMain: () => true, filesChanged: () => ["a.ts"], blob: (_s, f) => ({ ok: true, id: `b-${f}` }), filesBetween: () => ["a.ts"] };

function seed(hermes: string, id: string, pr: number, consumedAt: string, over: Record<string, unknown> = {}) {
  const w = (rel: string, body: unknown) => {
    fs.mkdirSync(path.dirname(path.join(hermes, rel)), { recursive: true });
    fs.writeFileSync(path.join(hermes, rel), typeof body === "string" ? body : JSON.stringify(body));
  };
  w(`rick-discord-human-gates/${id}.json`, { gate_id: id, status: "CONSUMED", approved_by: "michael", approved_at: "2026-10-27T10:00:00Z", consumed_at: consumedAt, execution_receipt_id: `exr_${pr}`, pr_number: pr, bound_head: `head${pr}`, changed_files: ["a.ts"], ...over });
  w(`rick-post-approve-auto-sync/paas_${pr}.json`, { kind: "post_approve_auto_sync_request_v1", gate_id: id, pr_number: pr, bound_head: `head${pr}`, merge_commit: `merge${pr}`, execution_receipt_id: `exr_${pr}` });
  const log = path.join(hermes, "rick-loop-doctor", "LOG.txt");
  fs.mkdirSync(path.dirname(log), { recursive: true });
  fs.appendFileSync(log, `2026-10-27T21:00:00Z Landed pull request ${pr} from gate ${id}.\n`);
}

test("each newly consumed gate gets one line and one journal row; checked ones and old ones are left alone; at most three a pass", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "landing-step-"));
  try {
    seed(dir, "dhg_01", 1, "2026-10-27T20:00:00Z");
    seed(dir, "dhg_02", 2, "2026-10-27T20:10:00Z");
    seed(dir, "dhg_03", 3, "2026-10-27T20:20:00Z");
    seed(dir, "dhg_04", 4, "2026-10-27T20:30:00Z");
    seed(dir, "dhg_old", 5, "2026-10-20T20:00:00Z");
    const first = landingVerifyStep({ hermesHome: dir, git: fakeGit, now: NOW });
    assert.equal(first.length, 3, "three a pass, oldest first");
    assert.match(first[0]!, /pull request 1: VERIFIED/);
    const second = landingVerifyStep({ hermesHome: dir, git: fakeGit, now: NOW });
    assert.equal(second.length, 1);
    assert.match(second[0]!, /pull request 4: VERIFIED/);
    assert.deepEqual(landingVerifyStep({ hermesHome: dir, git: fakeGit, now: NOW }), [], "nothing left: the gate from 7 days ago is not checked");
    const rows = fs.readFileSync(path.join(dir, JOURNAL_FILE), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    assert.deepEqual(rows.map((r) => [r.gateId, r.verdict]), [["dhg_01", "VERIFIED"], ["dhg_02", "VERIFIED"], ["dhg_03", "VERIFIED"], ["dhg_04", "VERIFIED"]]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a landing that does not match is said plainly, and is journaled once", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "landing-step-"));
  try {
    seed(dir, "dhg_01", 1, "2026-10-27T20:00:00Z");
    const lines = landingVerifyStep({ hermesHome: dir, git: { ...fakeGit, filesChanged: () => ["a.ts", "extra.ts"] }, now: NOW });
    assert.match(lines[0]!, /pull request 1: MISMATCH \(the landed files are the approved files/);
    assert.deepEqual(landingVerifyStep({ hermesHome: dir, git: fakeGit, now: NOW }), []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the doctor script says each landing check once (--landing-verify, real git, bare environment), and its normal pass calls the same step", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "landing-step-"));
  try {
    const repo = path.join(dir, "repo");
    const hermes = path.join(dir, "hermes");
    fs.mkdirSync(repo);
    const g = (...a: string[]) => execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", "-C", repo, ...a], { encoding: "utf8" }).trim();
    g("init", "-q", "-b", "main");
    fs.writeFileSync(path.join(repo, "a.ts"), "one\n");
    g("add", "-A");
    g("commit", "-qm", "base");
    const base = g("rev-parse", "HEAD");
    g("checkout", "-qb", "feature");
    fs.writeFileSync(path.join(repo, "a.ts"), "two\n");
    g("add", "-A");
    g("commit", "-qm", "work");
    const head = g("rev-parse", "HEAD");
    g("checkout", "-q", "main");
    g("merge", "--squash", "feature");
    g("commit", "-qm", "work (#7)");
    const merge = g("rev-parse", "HEAD");
    g("update-ref", "refs/remotes/origin/main", merge); // the doctor checks against origin/main
    const soon = new Date(Date.now() - 60_000).toISOString();
    seed(hermes, "dhg_07", 7, soon, { bound_head: head, bound_base_sha: base, changed_files: undefined, approval_carried_from: "dhg_0ab1" });
    fs.writeFileSync(path.join(hermes, "rick-post-approve-auto-sync", "paas_7.json"), JSON.stringify({ kind: "post_approve_auto_sync_request_v1", gate_id: "dhg_07", pr_number: 7, bound_head: head, merge_commit: merge, execution_receipt_id: "exr_7" }));
    fs.writeFileSync(path.join(hermes, "rick-discord-human-gates", "dhg_0ab1.json"), JSON.stringify({ gate_id: "dhg_0ab1", status: "STALE", approved_by: "michael", approved_at: "2026-10-27T09:00:00Z", pr_number: 7 }));
    fs.appendFileSync(path.join(hermes, "rick-loop-doctor", "LOG.txt"), "x\n");
    const log = path.join(hermes, "rick-loop-doctor", "LOG.txt");
    fs.writeFileSync(log, "2026-10-27T21:00:00Z Landed pull request 7 from gate dhg_07.\n");
    const script = path.join(__dirname, "../../../scripts/rick-loop-doctor.mts");
    const tsx = path.join(__dirname, "../../../node_modules/.bin/tsx");
    const run = () => spawnSync(tsx, [script, "--landing-verify"], { encoding: "utf8", env: { PATH: `/usr/bin:/bin:${path.dirname(process.execPath)}`, HOME: dir, HERMES_HOME: hermes, RICK_LOOP_DOCTOR_REPO: repo } as unknown as NodeJS.ProcessEnv });
    const first = run();
    assert.equal(first.status, 0, first.stderr);
    assert.match(first.stdout, /Landing check for pull request 7: VERIFIED \(\d+ checks\)\./, first.stdout);
    assert.doesNotMatch(run().stdout, /Landing check/, "each gate is checked once");
    const doctor = fs.readFileSync(script, "utf8");
    assert.match(doctor, /try \{\n    sayLandingChecks\(\);\n  \} catch/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
