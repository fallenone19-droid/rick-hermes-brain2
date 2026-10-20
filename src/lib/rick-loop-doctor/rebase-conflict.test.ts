import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { loadLessons, scanLogLines } from "../rick-lessons/lessons";
import { clearConflict, conflictFingerprint, conflictHold, conflictKnown, conflictsFile, quarantineUnreadable, readConflictFile, readConflicts, recordConflict } from "./rebase-conflict";
import { publishFailureKind } from "./decide";

const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");
const H1 = "a".repeat(40);
const H2 = "c".repeat(40);

test("a recorded conflict is known for the same pull request and head only: main is not part of it, a new head or another pull request is a different change", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "conflict-"));
  try {
    const file = conflictsFile(dir);
    assert.deepEqual(readConflictFile(file), { records: {}, unreadable: false }, "no file: nothing recorded, not damaged");
    recordConflict(file, 7, H1, ["b.txt", "a.txt"]);
    const rec = readConflicts(file);
    assert.equal(conflictKnown(rec, 7, H1), true);
    assert.equal(conflictKnown(rec, 7, H2), false, "new head");
    assert.equal(conflictKnown(rec, 8, H1), false, "another pull request");
    assert.deepEqual(rec["7"]!.paths, ["a.txt", "b.txt"], "paths are kept sorted");
    assert.equal(conflictFingerprint(H1, ["b.txt", "a.txt"]), conflictFingerprint(H1, ["a.txt", "b.txt"]), "the order of the paths does not matter");
    assert.notEqual(conflictFingerprint(H1, ["a.txt"]), conflictFingerprint(H1, ["c.txt"]));
    clearConflict(file, 7);
    assert.equal(conflictKnown(readConflicts(file), 7, H1), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a damaged record file is NOT 'nothing recorded': it is reported unreadable and moved aside (never deleted)", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "conflict-"));
  try {
    const file = conflictsFile(dir);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, "not json");
    assert.equal(readConflictFile(file).unreadable, true);
    fs.writeFileSync(file, "[1,2]");
    assert.equal(readConflictFile(file).unreadable, true, "a list is not a record map either");
    const moved = quarantineUnreadable(file);
    assert.ok(moved && fs.readFileSync(moved, "utf8") === "[1,2]", "the damaged file is kept under a new name");
    assert.equal(fs.existsSync(file), false);
    assert.equal(readConflictFile(file).unreadable, false, "the next read starts clean");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the pass holds a conflict (no failure counted, no close) and tells Michael once per pull request and head", () => {
  const fp = conflictFingerprint(H1, ["a.txt"]);
  const alerted: Record<string, boolean> = {};
  const first = conflictHold(`REBASE_CONFLICT: ${fp} does not rebase onto main`, 7, alerted);
  assert.deepEqual({ hold: first.hold, alert: first.alert }, { hold: true, alert: true });
  alerted[first.key] = true;
  const again = conflictHold(`REBASE_CONFLICT_STOPPED: ${fp} conflicts with main and was already tried`, 7, alerted);
  assert.deepEqual({ hold: again.hold, alert: again.alert }, { hold: true, alert: false }, "the stopped retry says nothing");
  assert.equal(conflictHold(`REBASE_CONFLICT: ${conflictFingerprint(H2, ["a.txt"])} does not rebase`, 7, alerted).alert, true, "a new head is told again, once");
  assert.equal(conflictHold(`REBASE_CONFLICT: ${fp} does not rebase`, 8, alerted).alert, true, "another pull request is told once");
  assert.equal(conflictHold("SUPERVISOR_UNAVAILABLE: x", 7, alerted).hold, false);
  assert.equal(conflictHold("EACCES: permission denied", 7, alerted).hold, false);
  assert.equal(publishFailureKind("ALREADY_ON_MAIN"), "CONTENT");
});

test("a damaged record file is held under its own name and alert text, not as a conflict of the pull request", () => {
  const alerted: Record<string, boolean> = {};
  const first = conflictHold("REBASE_CONFLICT_RECORD_UNREADABLE: the record of stopped conflicts could not be read (moved aside)", 7, alerted);
  assert.deepEqual({ hold: first.hold, alert: first.alert, kind: first.kind }, { hold: true, alert: true, kind: "record-unreadable" });
  alerted[first.key] = true;
  assert.equal(conflictHold("REBASE_CONFLICT_RECORD_UNREADABLE: again", 7, alerted).alert, false, "told once");
  assert.equal(conflictHold(`REBASE_CONFLICT: ${conflictFingerprint(H1, ["a.txt"])} does not rebase`, 7, alerted).kind, "conflict");
  assert.equal(conflictHold("EACCES", 7, alerted).kind, "none");
});

test("the lesson counts the one line the first detection writes (the alert line) and not the skipped retries: the repeat counter stops growing", () => {
  const at = "2099-01-01T00:00:00.000Z";
  const fp = conflictFingerprint(H1, ["a.txt"]);
  const alertLine = `${at} Pull request 7 conflicts with main and will not merge by itself (REBASE_CONFLICT: ${fp} does not rebase onto main and main cannot be merged into it). Stopped retrying it; it stays open.`;
  const publishLine = `${at} Could not publish a gate for pull request 7: REBASE_CONFLICT: ${fp} does not rebase onto main (known problem L-002: stop)`;
  const skip = `${at} Could not publish a gate for pull request 7: REBASE_CONFLICT_STOPPED: ${fp} conflicts with main and was already tried`;
  const lessons = loadLessons();
  assert.equal(scanLogLines([alertLine], lessons, {}).hits["L-002"]?.repeats, 1);
  assert.equal(scanLogLines([publishLine, skip, skip, skip, skip], lessons, {}).hits["L-002"]?.repeats ?? 0, 0, "the retries, skipped or noted, add nothing");
});

// ---- the real doctor (--gate-pr), temporary repositories, a stand-in forge tool ----
const git = (cwd: string, ...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const HANDOFF = "rick/reviews/control-center/RICK_HANDOFF__CURRENT.md";

/** An origin with main, and a branch `claude/conflicting` that conflicts with main. `extra` shapes the branch. */
function world(shape: "simple" | "many-steps") {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "l002-"));
  const origin = path.join(root, "origin");
  const repo = path.join(root, "repo");
  fs.mkdirSync(origin);
  git(origin, "init", "-q", "-b", "main");
  git(origin, "config", "receive.denyCurrentBranch", "ignore");
  fs.mkdirSync(path.join(origin, path.dirname(HANDOFF)), { recursive: true });
  fs.writeFileSync(path.join(origin, "a.txt"), "base\n");
  fs.writeFileSync(path.join(origin, HANDOFF), "handoff base\n");
  git(origin, "add", ".");
  git(origin, "commit", "-q", "-m", "base");
  git(origin, "checkout", "-q", "-b", "claude/conflicting", "main");
  if (shape === "many-steps") {
    // 21 commits that each conflict with main only in the handoff file (the doctor stubs those and goes on), then one that conflicts for real: the rebase is still
    // running after the doctor's 20 steps, so it leaves through the SECOND hard-conflict exit.
    for (let i = 0; i < 21; i++) {
      fs.writeFileSync(path.join(origin, HANDOFF), `branch handoff ${i}\n`);
      git(origin, "commit", "-q", "-am", `branch handoff ${i}`);
    }
  }
  fs.writeFileSync(path.join(origin, "a.txt"), "branch text\n");
  git(origin, "commit", "-q", "-am", "branch change");
  git(origin, "checkout", "-q", "main");
  fs.writeFileSync(path.join(origin, "a.txt"), "main text\n");
  if (shape === "many-steps") fs.writeFileSync(path.join(origin, HANDOFF), "main handoff\n");
  git(origin, "commit", "-q", "-am", "main change");
  git(root, "clone", "-q", origin, repo);
  const hermes = path.join(root, "hermes");
  const calls = path.join(root, "origin-calls.txt");
  const fake = path.join(root, "origin-tool.sh");
  // the stand-in for the forge tool: `pr view` answers as an open pull request, every call is written down
  fs.writeFileSync(fake, `#!/bin/sh\necho "$@" >> '${calls}'\nif [ "$1 $2" = "pr view" ]; then echo "A test pull request #9058"; echo "m/r • open • claude/conflicting → main"; fi\nexit 0\n`, { mode: 0o755 });
  return { root, origin, repo, hermes, calls, fake };
}

const runGate = (w: ReturnType<typeof world>): Promise<string> =>
  new Promise((resolve) => {
    const child = spawn(path.join(REPO_ROOT, "node_modules", ".bin", "tsx"), ["--tsconfig", path.join(REPO_ROOT, "tsconfig.json"), path.join(REPO_ROOT, "scripts", "rick-loop-doctor.mts"), "--gate-pr", "9058", "claude/conflicting", "l002-test"], {
      cwd: REPO_ROOT,
      env: { HOME: process.env.HOME ?? "", PATH: "/usr/bin:/bin", RICK_LOOP_DOCTOR_REPO: w.repo, HERMES_HOME: w.hermes, RICK_ORIGIN_CLI: w.fake, RICK_DISCORD_HUMAN_GATE_DIR: path.join(w.root, "gates"), RICK_DISCORD_HUMAN_GATE_DIR_EXCLUSIVE: "1", RICK_ROADMAP_TASKS_PATH: path.join(w.root, "tasks.json"), RICK_WORKER_JOBS_DIR: path.join(w.root, "jobs"), RICK_SCHEDULER_EVENTS_DIR: path.join(w.root, "events") } as unknown as NodeJS.ProcessEnv,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("close", () => resolve(out));
  });

const closed = (w: ReturnType<typeof world>) => fs.existsSync(w.calls) && fs.readFileSync(w.calls, "utf8").split("\n").some((l) => /^pr close/.test(l));

test("THE REAL DOCTOR (--gate-pr): a conflicting pull request is tried once and then skipped, never closed; a moved main does NOT earn a new try; a new commit does, once; a fixed branch clears the record", { timeout: 300_000 }, async () => {
  const w = world("simple");
  try {
    const first = await runGate(w);
    assert.match(first, /Error: REBASE_CONFLICT: [0-9a-f]{8}:[0-9a-f]{6} does not rebase onto main/, first.slice(-600));
    assert.deepEqual(Object.keys(readConflicts(conflictsFile(w.hermes))), ["9058"], "the conflict was recorded under the pull request");
    assert.deepEqual(readConflicts(conflictsFile(w.hermes))["9058"]!.paths, ["a.txt"]);
    const second = await runGate(w);
    assert.match(second, /Error: REBASE_CONFLICT_STOPPED: /, second.slice(-600));
    assert.doesNotMatch(second, /Error: REBASE_CONFLICT: /, "the same change is not tried again");
    // main moves: it is still the same change (same head), so it is still not tried
    git(w.origin, "checkout", "-q", "main");
    fs.writeFileSync(path.join(w.origin, "b.txt"), "other file\n");
    git(w.origin, "add", ".");
    git(w.origin, "commit", "-q", "-m", "main moves");
    const third = await runGate(w);
    assert.match(third, /Error: REBASE_CONFLICT_STOPPED: /, "a moved main does not earn another try");
    assert.doesNotMatch(third, /Error: REBASE_CONFLICT: /);
    // a new commit that still conflicts is a different change: one new try, then skipped again
    git(w.origin, "checkout", "-q", "claude/conflicting");
    fs.writeFileSync(path.join(w.origin, "a.txt"), "branch text, second attempt\n");
    git(w.origin, "commit", "-q", "-am", "still conflicts");
    git(w.origin, "checkout", "-q", "main");
    assert.match(await runGate(w), /Error: REBASE_CONFLICT: /, "tried once more after a new commit");
    assert.match(await runGate(w), /Error: REBASE_CONFLICT_STOPPED: /, "and then skipped again");
    // the branch is fixed (it adopts main's text): the next try rebases, the record is cleared, nothing is said about a conflict
    git(w.origin, "checkout", "-q", "claude/conflicting");
    fs.writeFileSync(path.join(w.origin, "a.txt"), "main text\n");
    git(w.origin, "commit", "-q", "-am", "adopt main's text");
    git(w.origin, "checkout", "-q", "main");
    const fixed = await runGate(w);
    assert.doesNotMatch(fixed, /REBASE_CONFLICT/, fixed.slice(-600));
    assert.deepEqual(readConflicts(conflictsFile(w.hermes)), {}, "the record was cleared");
    assert.equal(closed(w), false, "never closed");
  } finally {
    fs.rmSync(w.root, { recursive: true, force: true });
  }
});

test("THE REAL DOCTOR, the SECOND hard-conflict exit (the rebase is still running after 20 steps): recorded and skipped the same way, never a bare REBASE_CONFLICT that is retried", { timeout: 300_000 }, async () => {
  const w = world("many-steps");
  try {
    const first = await runGate(w);
    assert.match(first, /Error: REBASE_CONFLICT: [0-9a-f]{8}:[0-9a-f]{6} /, `the long-rebase exit records the conflict:\n${first.slice(-600)}`);
    assert.equal(Object.keys(readConflicts(conflictsFile(w.hermes))).length, 1);
    const second = await runGate(w);
    assert.match(second, /Error: REBASE_CONFLICT_STOPPED: /, second.slice(-600));
    assert.equal(closed(w), false);
  } finally {
    fs.rmSync(w.root, { recursive: true, force: true });
  }
});

test("THE REAL DOCTOR with a damaged record file: this pass refuses without trying the rebase, the file is moved aside, the next pass starts clean", { timeout: 300_000 }, async () => {
  const w = world("simple");
  try {
    fs.mkdirSync(path.dirname(conflictsFile(w.hermes)), { recursive: true });
    fs.writeFileSync(conflictsFile(w.hermes), "{ not json");
    const refused = await runGate(w);
    assert.match(refused, /Error: REBASE_CONFLICT_RECORD_UNREADABLE: the record of stopped conflicts could not be read \(moved aside\)/, refused.slice(-600));
    assert.doesNotMatch(refused, /Error: REBASE_CONFLICT: /, "no rebase was tried on that pass");
    const names = fs.readdirSync(path.dirname(conflictsFile(w.hermes)));
    assert.ok(names.some((n) => n.startsWith("rebase-conflicts.json.unreadable-")), `the damaged file is kept: ${names.join(",")}`);
    assert.match(await runGate(w), /Error: REBASE_CONFLICT: /, "the next pass tries once and records");
  } finally {
    fs.rmSync(w.root, { recursive: true, force: true });
  }
});
