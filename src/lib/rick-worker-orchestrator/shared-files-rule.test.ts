import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadLessons, scanLogLines } from "../rick-lessons/lessons";
import { SHARED_HANDOFF_PATH, WORKER_SHARED_FILES_RULE, workerSharedFileRefusal } from "./shared-files-rule";
import { publishFailureKind, publishGiveUp } from "../rick-loop-doctor/decide";
import { buildWorkerLaunchPrompt } from "./worker-launch-prompt";

test("the rule names the handoff file and the one-line-per-script habit", () => {
  assert.ok(WORKER_SHARED_FILES_RULE.includes(SHARED_HANDOFF_PATH));
  assert.match(WORKER_SHARED_FILES_RULE, /do NOT edit/);
  assert.match(WORKER_SHARED_FILES_RULE, /its own single line/);
});

test("every worker launch prompt carries it", () => {
  const prompt = buildWorkerLaunchPrompt({ title: "Any task", roadmap_item: "income-anything", task_id: "rt_1" });
  assert.ok(prompt.includes("Shared files rule: do NOT edit"));
  const loop = buildWorkerLaunchPrompt({ title: "A loop task", roadmap_item: "loop-anything", task_id: "rt_2" });
  assert.ok(loop.includes("Shared files rule"), "loop tasks keep the handoff rule too");
});

// L-031 ("every worker pull request edited the same shared files, so each landing conflicted"): the gate-boundary refusal.
const git = (cwd: string, ...a: string[]) => execFileSync("git", a, { cwd, env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t", GIT_CONFIG_GLOBAL: "/dev/null" }, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

test("the refusal rule: a worker (cursor/) branch that changes the shared handoff is refused; Claude Code, people, other files and package.json script lines are not", () => {
  assert.equal(workerSharedFileRefusal("cursor/rick-income-x-1a2b", ["src/a.ts", SHARED_HANDOFF_PATH]), "WORKER_SHARED_HANDOFF_EDIT");
  assert.equal(workerSharedFileRefusal("cursor/rick-income-x-1a2b", ["src/a.ts", "package.json"]), null);
  assert.equal(workerSharedFileRefusal("claude/something", [SHARED_HANDOFF_PATH]), null, "Claude Code and people may update the handoff");
  assert.equal(workerSharedFileRefusal("", [SHARED_HANDOFF_PATH]), null);
  assert.equal(workerSharedFileRefusal("cursor/x", ["rick/reviews/control-center/RICK_HANDOFF__CURRENT.md.bak", "docs/rick/reviews/control-center/RICK_HANDOFF__CURRENT.md"]), null, "only the exact path counts");
});

test("with a real repository: the file list the doctor reads (git diff --name-only origin/main...branch) of a worker branch that edits the handoff is refused; a scripts-only package.json worker branch is not", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "l031-"));
  try {
    const origin = path.join(root, "origin.git");
    const repo = path.join(root, "repo");
    git(root, "init", "-q", "--bare", "-b", "main", origin);
    git(root, "clone", "-q", origin, repo);
    fs.mkdirSync(path.join(repo, path.dirname(SHARED_HANDOFF_PATH)), { recursive: true });
    fs.writeFileSync(path.join(repo, SHARED_HANDOFF_PATH), "# handoff\n");
    fs.writeFileSync(path.join(repo, "package.json"), '{"scripts":{"a":"x"}}\n');
    git(repo, "add", ".");
    git(repo, "commit", "-q", "-m", "base");
    git(repo, "push", "-q", "origin", "HEAD:main");
    const names = (branch: string) => git(repo, "diff", "--name-only", `origin/main...origin/${branch}`).split("\n").filter(Boolean);
    git(repo, "checkout", "-q", "-b", "cursor/worker-edits-handoff");
    fs.writeFileSync(path.join(repo, SHARED_HANDOFF_PATH), "# handoff edited by a worker\n");
    fs.writeFileSync(path.join(repo, "feature.txt"), "x\n");
    git(repo, "add", ".");
    git(repo, "commit", "-q", "-m", "worker");
    git(repo, "push", "-q", "origin", "cursor/worker-edits-handoff");
    git(repo, "checkout", "-q", "main");
    git(repo, "checkout", "-q", "-b", "cursor/worker-scripts-only");
    fs.writeFileSync(path.join(repo, "package.json"), '{"scripts":{"a":"x","b":"y"}}\n');
    git(repo, "commit", "-q", "-am", "worker adds a script");
    git(repo, "push", "-q", "origin", "cursor/worker-scripts-only");
    git(repo, "checkout", "-q", "main");
    git(repo, "checkout", "-q", "-b", "claude/maintains-handoff");
    fs.writeFileSync(path.join(repo, SHARED_HANDOFF_PATH), "# handoff by Claude Code\n");
    git(repo, "commit", "-q", "-am", "claude");
    git(repo, "push", "-q", "origin", "claude/maintains-handoff");
    git(repo, "fetch", "-q", "origin");
    assert.equal(workerSharedFileRefusal("cursor/worker-edits-handoff", names("cursor/worker-edits-handoff")), "WORKER_SHARED_HANDOFF_EDIT");
    assert.equal(workerSharedFileRefusal("cursor/worker-scripts-only", names("cursor/worker-scripts-only")), null);
    assert.equal(workerSharedFileRefusal("claude/maintains-handoff", names("claude/maintains-handoff")), null);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("the refusal is a CONTENT failure (the second one closes the pull request; it is never an outage) and is the one line the lesson counts", () => {
  assert.equal(publishFailureKind("WORKER_SHARED_HANDOFF_EDIT"), "CONTENT");
  assert.equal(publishFailureKind("Error: WORKER_SHARED_HANDOFF_EDIT"), "CONTENT");
  assert.equal(publishGiveUp(1), false);
  assert.equal(publishGiveUp(2), true, "the second content failure closes the pull request");
  const lessons = loadLessons();
  const at = "2026-12-01T00:00:00.000Z";
  const repeats = (line: string) => scanLogLines([`${at} ${line}`], lessons, {}).hits["L-031"]?.repeats ?? 0;
  assert.equal(repeats("Could not publish a gate for pull request 592: WORKER_SHARED_HANDOFF_EDIT"), 1);
  assert.equal(repeats("Could not publish a gate for pull request 811: REBASE_CONFLICT"), 0, "an ordinary conflict is not this mistake");
  assert.equal(repeats("Merged main into pull request 592 after the rebase gave up."), 0);
});

test("workers are told in AGENTS.md too: the handoff exception for worker jobs", () => {
  const agents = fs.readFileSync(path.resolve(__dirname, "../../../AGENTS.md"), "utf8");
  assert.match(agents, /Exception: Rick worker jobs/);
  assert.match(agents, /do NOT create or edit `rick\/reviews\/control-center\/RICK_HANDOFF__CURRENT\.md`/);
});
