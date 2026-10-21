import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { mayPrepare, pickCulprit, prepareRevert, prOfSubject, readLandings, readSignals, runAutoRevertStep, revertBody, type Landing, type Runner, type Signal } from "./auto-revert";

const now = new Date("2026-10-19T12:00:00Z");
const ago = (m: number) => new Date(now.getTime() - m * 60_000).toISOString();
const landings: Landing[] = [
  { sha: "c3", subject: "Revert pull request 801 (#803)", landedAt: ago(5), files: ["scripts/rick-loop-doctor.mts"] },
  { sha: "c2", subject: "Break the doctor (#802)", landedAt: ago(20), files: ["scripts/rick-loop-doctor.mts", "src/lib/x.ts"] },
  { sha: "c1", subject: "Add alerts (#801)", landedAt: ago(50), files: ["control-center/lib/app-api.js"] },
  { sha: "c0", subject: "Old work (#700)", landedAt: ago(500), files: ["scripts/rick-loop-doctor.mts"] },
];
const sig = (o: Partial<Signal>): Signal => ({ kind: "fail-streak", detail: "", at: ago(3), ...o });

test("the pull request number comes from the squash subject", () => {
  assert.equal(prOfSubject("URGENT: routing (#803)"), 803);
  assert.equal(prOfSubject("no number"), null);
  assert.equal(prOfSubject("Fix (#12) and more"), null);
});

test("culprit rules: syntax picks the newest landing that changed a bad file; fail-streak the newest real landing; a revert commit and old landings are never picked; a stale signal picks nothing", () => {
  assert.equal(pickCulprit({ signal: sig({ kind: "syntax", files: ["scripts/rick-loop-doctor.mts"] }), landings, now })?.pr, 802, "the revert commit c3 is skipped; c2 touched the file");
  assert.equal(pickCulprit({ signal: sig({ kind: "syntax", files: ["control-center/lib/app-api.js"] }), landings, now })?.pr, 801);
  assert.equal(pickCulprit({ signal: sig({ kind: "syntax", files: ["somewhere/else.ts"] }), landings, now }), null, "no landing touched it");
  assert.equal(pickCulprit({ signal: sig({}), landings, now })?.pr, 802, "newest real landing");
  assert.equal(pickCulprit({ signal: sig({}), landings: landings.slice(3), now }), null, "only an old landing: outside the 2-hour window");
  assert.equal(pickCulprit({ signal: sig({ at: ago(61) }), landings, now }), null, "signal older than 60 minutes");
  assert.equal(pickCulprit({ signal: sig({ at: "garbage" }), landings, now }), null);
  const asked = pickCulprit({ signal: sig({ kind: "requested", pr: 700, detail: "it feels wrong" }), landings, now });
  assert.equal(asked?.pr, 700, "Michael named it: age does not matter");
  assert.match(asked!.why, /Michael asked/);
  assert.equal(pickCulprit({ signal: sig({ kind: "requested", pr: 999 }), landings, now }), null, "not on main");
});

test("limits: one revert per pull request ever, at most two a day", () => {
  assert.equal(mayPrepare({ reverts: [] }, 802, now).ok, true);
  assert.equal(mayPrepare({ reverts: [{ pr: 802, at: ago(10000), revertPr: null, status: "failed" }] }, 802, now).ok, false, "a failed try is not retried every pass");
  const two = { reverts: [{ pr: 1, at: ago(60), revertPr: 9, status: "gated" as const }, { pr: 2, at: ago(120), revertPr: 10, status: "gated" as const }] };
  assert.equal(mayPrepare(two, 3, now).ok, false);
  assert.equal(mayPrepare({ reverts: [{ pr: 1, at: ago(60 * 25), revertPr: 9, status: "gated" }, { pr: 2, at: ago(120), revertPr: 10, status: "gated" }] }, 3, now).ok, true);
});

/** Like the doctor's real runner: on failure the output is git's own error text. */
const realRunErr: Runner = (cmd, args, o) => { const r = spawnSync(cmd, args, { cwd: o?.cwd, encoding: "utf8" }); return { ok: r.status === 0, out: String(r.stdout) + String(r.stderr) }; };
const realRun: Runner = (cmd, args, o) => { const r = spawnSync(cmd, args, { cwd: o?.cwd, encoding: "utf8" }); return { ok: r.status === 0, out: String(r.stdout) }; };
const git = (cwd: string, ...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...a], { cwd, encoding: "utf8" }).trim();

/**
 * A real origin, a clone, and landings made as squash commits "Title (#N)". The origin is an ordinary repository the landings are committed in, and the clone follows it with
 * fetch: nothing here runs `git push` (the code under test pushes its revert branch; `pushViaFetch` below stands in for exactly that command).
 */
function repoWithLandings() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "auto-revert-"));
  const origin = path.join(root, "origin");
  const repo = path.join(root, "repo");
  fs.mkdirSync(origin);
  git(origin, "init", "-q", "-b", "main");
  fs.mkdirSync(path.join(origin, "scripts"));
  fs.writeFileSync(path.join(origin, "scripts", "doctor.mts"), "export const ok = 1;\n");
  fs.writeFileSync(path.join(origin, "alerts.js"), "a\n");
  git(origin, "add", "-A");
  git(origin, "commit", "-q", "-m", "Base (#700)");
  git(root, "clone", "-q", origin, repo);
  const land = (title: string, file: string, text: string) => {
    fs.writeFileSync(path.join(origin, file), text);
    git(origin, "add", "-A");
    git(origin, "commit", "-q", "-m", title);
    git(repo, "fetch", "-q", "origin");
    git(repo, "reset", "-q", "--hard", "origin/main");
    return git(repo, "rev-parse", "HEAD");
  };
  return { root, origin, repo, land };
}

/** A runner that does everything for real except `git push origin <branch>:<branch>`: that one is checked for its exact shape, then done by fetching the branch into the origin. */
function runnerWithPushViaFetch(origin: string, pushes: string[][]): Runner {
  return (cmd, args, o) => {
    if (cmd === "git" && args[0] === "push") {
      pushes.push([...args]);
      const m = /^(.+):(.+)$/.exec(args[2] ?? "");
      if (!m || args[1] !== "origin" || args.length !== 3) return { ok: false, out: "unexpected push shape" };
      const r = spawnSync("git", ["fetch", "-q", o?.cwd ?? ".", `${m[1]}:refs/heads/${m[2]}`], { cwd: origin, encoding: "utf8" });
      return { ok: r.status === 0, out: String(r.stdout) + String(r.stderr) };
    }
    return realRun(cmd, args, o);
  };
}

test("readLandings on a real repository: newest first, with the files each changed", () => {
  const { root, origin, repo, land } = repoWithLandings();
  try {
    land("Add alerts (#801)", "alerts.js", "b\n");
    land("Break the doctor (#802)", "scripts/doctor.mts", "export const ok = ;\n");
    const l = readLandings(realRun, repo);
    assert.deepEqual(l.map((x) => prOfSubject(x.subject)), [802, 801, 700]);
    assert.deepEqual(l[0]!.files, ["scripts/doctor.mts"]);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test("the whole step on real git: a fail-streak signal prepares the revert branch for the newest landing, opens the pull request, sends it through the gate, remembers it, and does it only once", async () => {
  const { root, origin, repo, land } = repoWithLandings();
  try {
    land("Add alerts (#801)", "alerts.js", "b\n");
    const brokeSha = land("Break the doctor (#802)", "scripts/doctor.mts", "export const ok = ;\n");
    const hermes = path.join(root, "hermes"); const logDir = path.join(hermes, "rick-loop-doctor");
    fs.mkdirSync(logDir, { recursive: true });
    fs.writeFileSync(path.join(logDir, "breakage.json"), JSON.stringify({ kind: "fail-streak", detail: "3 failed passes", at: new Date().toISOString() }));
    const said: string[] = []; const told: string[] = []; const gated: Array<[number, string, string]> = [];
    const created: Array<[string, string]> = [];
    const pushes: string[][] = [];
    const deps = () => ({
      hermes, logDir, repo, now: new Date(), run: runnerWithPushViaFetch(origin, pushes), workDir: path.join(root, "work"),
      createPr: (b: string, t: string) => { created.push([b, t]); return 900; },
      gate: async (pr: number, b: string, item: string) => { gated.push([pr, b, item]); return { state: "gated" as const, detail: "" }; },
      tell: async (m: string) => { told.push(m); }, say: (l: string) => said.push(l),
    });
    const r1 = await runAutoRevertStep(deps());
    assert.deepEqual([r1.handled, r1.prepared], [1, 1]);
    assert.deepEqual(created.map((c) => c[0]), ["rick/revert-pr-802"]);
    assert.match(created[0]![1], /^Revert pull request 802: Break the doctor/);
    assert.deepEqual(gated, [[900, "rick/revert-pr-802", "loop-revert-pr-802"]]);
    // the push was exactly "git push origin rick/revert-pr-802:rick/revert-pr-802" (never main, never forced), once
    assert.deepEqual(pushes, [["push", "origin", "rick/revert-pr-802:rick/revert-pr-802"]]);
    // the branch really exists on origin with a revert commit on top of main that undoes the file
    const tip = git(origin, "log", "-1", "--format=%s", "rick/revert-pr-802");
    assert.match(tip, /^Revert "Break the doctor \(#802\)"/);
    assert.equal(git(origin, "show", "rick/revert-pr-802:scripts/doctor.mts"), "export const ok = 1;");
    assert.equal(git(origin, "rev-parse", "main"), git(repo, "rev-parse", "HEAD"), "main is untouched: Rick never merges");
    assert.ok(git(origin, "merge-base", "--is-ancestor", brokeSha, "main") === "");
    assert.deepEqual(told, [], "a gate was published, so the approval itself notifies Michael");
    assert.match(said.join("\n"), /prepared the revert of pull request 802.*Nothing is reverted until Michael approves/);
    // handled: the second pass does nothing
    const r2 = await runAutoRevertStep(deps());
    assert.deepEqual([r2.handled, r2.prepared], [0, 0]);
    assert.equal(JSON.parse(fs.readFileSync(path.join(logDir, "auto-revert.json"), "utf8")).reverts[0].status, "gated");
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test("a revert that conflicts with a later landing is aborted and told to Michael as a to-do (nothing forced, no pull request, never retried every pass)", async () => {
  const { root, origin, repo, land } = repoWithLandings();
  try {
    land("Change alerts (#801)", "alerts.js", "one\n");
    land("Change alerts again (#802)", "alerts.js", "two\n");
    const hermes = path.join(root, "hermes"); const logDir = path.join(hermes, "rick-loop-doctor");
    fs.mkdirSync(logDir, { recursive: true });
    fs.writeFileSync(path.join(hermes, "RICK_REVERT_REQUEST.json"), JSON.stringify({ pr: 801, reason: "wrong", at: new Date().toISOString() }));
    const told: string[] = []; const created: string[] = [];
    const deps = () => ({ hermes, logDir, repo, now: new Date(), run: runnerWithPushViaFetch(origin, []), workDir: path.join(root, "work"), createPr: (b: string) => { created.push(b); return 1; }, gate: async () => ({ state: "gated" as const, detail: "" }), tell: async (m: string) => { told.push(m); }, say: () => {} });
    const r = await runAutoRevertStep(deps());
    assert.equal(r.prepared, 0);
    assert.deepEqual(created, []);
    assert.equal(told.length, 1);
    assert.match(told[0]!, /pull request 801.*could not prepare the revert.*does not apply cleanly/);
    assert.equal(spawnSync("git", ["rev-parse", "--verify", "rick/revert-pr-801"], { cwd: origin }).status === 0, false, "no branch was pushed");
    assert.equal(git(repo, "status", "--porcelain"), "", "the clone is clean (the revert was aborted in a throwaway copy)");
    assert.deepEqual((await runAutoRevertStep(deps())).handled, 0, "the request is marked handled: no retry");
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test("signals: handled ones are skipped; a stale or unmatched signal is handled once with a plain line and prepares nothing", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "revert-sig-"));
  try {
    const logDir = path.join(dir, "log"); fs.mkdirSync(logDir);
    fs.writeFileSync(path.join(logDir, "breakage.json"), JSON.stringify({ kind: "syntax", files: ["a.ts"], at: ago(2), handled_at: ago(1) }));
    assert.deepEqual(readSignals(dir, logDir), []);
    fs.writeFileSync(path.join(logDir, "breakage.json"), JSON.stringify({ kind: "syntax", files: ["a.ts"], at: ago(2) }));
    assert.equal(readSignals(dir, logDir).length, 1);
    assert.match(revertBody({ pr: 9, sha: "abcdef123456", subject: "x (#9)", landedAt: ago(1), why: "w" }), /Nothing is reverted until Michael approves it/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("the Inspector is still checking: the revert is prepared, Michael is told it is being checked, and every later pass retries the gate until it is published (no signal needed again)", async () => {
  const { root, origin, repo, land } = repoWithLandings();
  try {
    land("Break the doctor (#802)", "scripts/doctor.mts", "export const ok = ;\n");
    const hermes = path.join(root, "hermes"); const logDir = path.join(hermes, "rick-loop-doctor");
    fs.mkdirSync(logDir, { recursive: true });
    fs.writeFileSync(path.join(logDir, "breakage.json"), JSON.stringify({ kind: "fail-streak", detail: "3 failed passes", at: new Date().toISOString() }));
    const told: string[] = []; const said: string[] = []; const calls: string[] = [];
    let answers: Array<{ state: "gated" | "queued" | "failed"; detail: string }> = [{ state: "queued", detail: "INSPECTOR_QUEUED:RUNNING" }, { state: "queued", detail: "INSPECTOR_QUEUED:RUNNING" }, { state: "gated", detail: "" }];
    const deps = () => ({ hermes, logDir, repo, now: new Date(), run: runnerWithPushViaFetch(origin, []), workDir: path.join(root, "work"), createPr: () => 900, gate: async (pr: number) => { calls.push(`gate ${pr}`); return answers.shift() ?? { state: "gated" as const, detail: "" }; }, tell: async (m: string) => { told.push(m); }, say: (l: string) => said.push(l) });
    await runAutoRevertStep(deps());
    assert.equal(JSON.parse(fs.readFileSync(path.join(logDir, "auto-revert.json"), "utf8")).reverts[0].status, "prepared");
    assert.equal(told.length, 1);
    assert.match(told[0]!, /being checked; you get one approval as soon as it passes/);
    assert.match(said.join("\n"), /not gated yet \(INSPECTOR_QUEUED:RUNNING\), Rick tries again every pass/);
    await runAutoRevertStep(deps()); // still queued
    assert.equal(JSON.parse(fs.readFileSync(path.join(logDir, "auto-revert.json"), "utf8")).reverts[0].status, "prepared");
    await runAutoRevertStep(deps()); // gated now
    assert.equal(JSON.parse(fs.readFileSync(path.join(logDir, "auto-revert.json"), "utf8")).reverts[0].status, "gated");
    assert.deepEqual(calls, ["gate 900", "gate 900", "gate 900"], "one try per pass, no more once it is gated");
    assert.match(said.join("\n"), /is gated: its approval is waiting for Michael/);
    await runAutoRevertStep(deps());
    assert.equal(calls.length, 3, "a gated revert is left alone");
    assert.equal(told.length, 1, "Michael was told once, not every pass");
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test("a revert that fails its checks is told to Michael once with the reason and left for a person; one never gated in 48 hours is also given up", async () => {
  const { root, origin, repo, land } = repoWithLandings();
  try {
    land("Break the doctor (#802)", "scripts/doctor.mts", "export const ok = ;\n");
    const hermes = path.join(root, "hermes"); const logDir = path.join(hermes, "rick-loop-doctor");
    fs.mkdirSync(logDir, { recursive: true });
    fs.writeFileSync(path.join(logDir, "breakage.json"), JSON.stringify({ kind: "fail-streak", detail: "", at: new Date().toISOString() }));
    const told: string[] = [];
    let answer: { state: "gated" | "queued" | "failed"; detail: string } = { state: "failed", detail: "INSPECTOR_FAIL: grade D" };
    const at = { now: new Date() };
    const deps = () => ({ hermes, logDir, repo, now: at.now, run: runnerWithPushViaFetch(origin, []), workDir: path.join(root, "work"), createPr: () => 901, gate: async () => answer, tell: async (m: string) => { told.push(m); }, say: () => {} });
    await runAutoRevertStep(deps());
    assert.equal(JSON.parse(fs.readFileSync(path.join(logDir, "auto-revert.json"), "utf8")).reverts[0].status, "failed");
    assert.match(told[0]!, /could not be gated: INSPECTOR_FAIL: grade D/);
    await runAutoRevertStep(deps());
    assert.equal(told.length, 1, "not repeated");
    // a queued one that never finishes
    const state = JSON.parse(fs.readFileSync(path.join(logDir, "auto-revert.json"), "utf8"));
    state.reverts[0].status = "prepared"; state.reverts[0].branch = "rick/revert-pr-802"; state.reverts[0].revertPr = 901;
    fs.writeFileSync(path.join(logDir, "auto-revert.json"), JSON.stringify(state));
    answer = { state: "queued", detail: "INSPECTOR_QUEUED:RUNNING" };
    at.now = new Date(Date.now() + 49 * 3_600_000);
    await runAutoRevertStep(deps());
    assert.equal(JSON.parse(fs.readFileSync(path.join(logDir, "auto-revert.json"), "utf8")).reverts[0].status, "failed");
    assert.match(told[told.length - 1]!, /could not be gated in 48 hours/);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

// The merger lands with a MERGE commit, not a squash. On 2026-10-20 the revert of pull request 870 failed at once ("a merge but no -m option was given") and was reported as a conflict.
function repoWithMergeLanding() {
  const { root, origin, repo, land } = repoWithLandings();
  git(origin, "checkout", "-q", "-b", "feature");
  fs.writeFileSync(path.join(origin, "scripts", "doctor.mts"), "export const ok = ;\n");
  git(origin, "add", "-A");
  git(origin, "commit", "-q", "-m", "work on the branch");
  git(origin, "checkout", "-q", "main");
  git(origin, "merge", "-q", "--no-ff", "-m", "Break the doctor (#802)", "feature");
  git(repo, "fetch", "-q", "origin");
  git(repo, "reset", "-q", "--hard", "origin/main");
  return { root, origin, repo, land, sha: git(repo, "rev-parse", "HEAD") };
}

test("a MERGE landing: its files are listed, and the revert is prepared with -m 1 on the first try", async () => {
  const { root, origin, repo, sha } = repoWithMergeLanding();
  try {
    const l = readLandings(realRun, repo);
    assert.deepEqual(l[0]!.files, ["scripts/doctor.mts"], "a merge commit's files are listed, not an empty list");
    const pushes: string[][] = [];
    const r = prepareRevertFor(origin, repo, root, sha, pushes);
    assert.equal(r.status, "prepared", r.detail);
    assert.equal(git(origin, "show", "rick/revert-pr-802:scripts/doctor.mts"), "export const ok = 1;");
    assert.deepEqual(pushes, [["push", "origin", "rick/revert-pr-802:rick/revert-pr-802"]]);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test("a real conflict is still called a conflict, and any other refusal says what it was", () => {
  const { root, origin, repo, land, sha } = repoWithMergeLanding();
  try {
    land("Fix it again (#803)", "scripts/doctor.mts", "export const ok = 2;\n"); // a later landing touches the same lines
    const r = prepareRevertFor(origin, repo, root, sha, []);
    assert.equal(r.status, "conflict");
    assert.match(r.detail, /later landing touched the same lines/);
    const odd = prepareRevertFor(origin, repo, root, "0".repeat(40), []);
    assert.equal(odd.status, "failed");
    assert.doesNotMatch(odd.detail, /later landing touched/);
    // The commit IS on main and the revert is refused with NO files left unmerged (git is told nothing about which side is main): that is not a conflict.
    const clean = repoWithMergeLanding();
    try {
      const dropM: Runner = (cmd, args, o) => realRunErr(cmd, args[0] === "-c" ? args.filter((a, i, all) => !(a === "-m" || (all[i - 1] === "-m" && a === "1"))) : args, o);
      const refused = prepareRevert({ repo: clean.repo, culprit: { sha: clean.sha, pr: 802, subject: "Break the doctor (#802)", files: [], reason: "test" } as never, run: dropM, workDir: path.join(clean.root, "work") });
      assert.equal(refused.status, "failed", refused.detail);
      assert.match(refused.detail, /is a merge but no -m option was given/, "git's own reason is carried, not a guess");
      assert.doesNotMatch(refused.detail, /later landing touched/);
    } finally { fs.rmSync(clean.root, { recursive: true, force: true }); }
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

function prepareRevertFor(origin: string, repo: string, root: string, sha: string, pushes: string[][]) {
  return prepareRevert({ repo, culprit: { sha, pr: 802, subject: "Break the doctor (#802)", files: [], reason: "test" } as never, run: runnerWithPushViaFetch(origin, pushes), workDir: path.join(root, "work") });
}
