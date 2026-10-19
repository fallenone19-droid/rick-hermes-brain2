import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadLessons, scanLogLines } from "../rick-lessons/lessons";
import { isWorkerBranch, packageJsonChangedOutsideScripts, SHARED_HANDOFF_PATH, WORKER_SHARED_FILES_RULE, workerSharedFileRefusal } from "./shared-files-rule";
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
const ENV = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t", GIT_CONFIG_GLOBAL: "/dev/null" } as NodeJS.ProcessEnv;
const git = (cwd: string, ...a: string[]) => execFileSync("git", a, { cwd, env: ENV, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

test("who is a worker: cursor/ always; in the automatic pass any branch that is not claude/; never a hand-run claude/ or other branch", () => {
  assert.equal(isWorkerBranch("cursor/rick-income-x-1a2b", true), true);
  assert.equal(isWorkerBranch("cursor/rick-income-x-1a2b", false), true);
  assert.equal(isWorkerBranch("loop-something", false), true, "automatic pass: a worker's job branch, whatever its prefix");
  assert.equal(isWorkerBranch("loop-something", true), false, "a hand-run gate of a person's branch");
  assert.equal(isWorkerBranch("claude/anything", false), false);
  assert.equal(isWorkerBranch("claude/anything", true), false);
  assert.equal(isWorkerBranch("", false), false);
});

test("package.json: a change to scripts only is not 'outside scripts'; any other key, an unreadable file or a deleted file is", () => {
  const base = '{"name":"x","scripts":{"a":"1"},"dependencies":{"z":"1"}}';
  assert.equal(packageJsonChangedOutsideScripts(base, '{"name":"x","scripts":{"a":"1","b":"2"},"dependencies":{"z":"1"}}'), false, "a new script");
  assert.equal(packageJsonChangedOutsideScripts(base, '{"name":"x","scripts":{"a":"changed"},"dependencies":{"z":"1"}}'), false, "a changed script");
  assert.equal(packageJsonChangedOutsideScripts(base, '{"name":"x","scripts":{"a":"1"},"dependencies":{"z":"1"}}'.replace('"scripts":{"a":"1"},', '"scripts":{"a":"1","b":"2"},')), false, "a new script among the same keys in the same order");
  assert.equal(packageJsonChangedOutsideScripts(base, '{"dependencies":{"z":"1"},"scripts":{"a":"1"},"name":"x"}'), true, "reordered top-level keys");
  assert.equal(packageJsonChangedOutsideScripts(base, '{"name":"x","scripts":{"a":"1"},"dependencies":{"z":"2"}}'), true, "a dependency");
  assert.equal(packageJsonChangedOutsideScripts(base, '{"name":"y","scripts":{"a":"1"},"dependencies":{"z":"1"}}'), true, "the name");
  assert.equal(packageJsonChangedOutsideScripts(base, "{broken"), true);
  assert.equal(packageJsonChangedOutsideScripts(base, null), true);
});

test("the refusal rule: a worker that changes the handoff, a lessons file or package.json outside scripts is refused with its own reason; people, Claude Code and clean worker changes are not", () => {
  const cur = "cursor/rick-income-x-1a2b";
  assert.equal(workerSharedFileRefusal(cur, ["src/a.ts", SHARED_HANDOFF_PATH]), "WORKER_SHARED_HANDOFF_EDIT");
  assert.equal(workerSharedFileRefusal(cur, ["lessons/LESSONS.json"]), "WORKER_SHARED_LESSONS_EDIT");
  assert.equal(workerSharedFileRefusal(cur, ["lessons/LESSONS.md"]), "WORKER_SHARED_LESSONS_EDIT");
  assert.equal(workerSharedFileRefusal(cur, ["package.json"], { packageOutsideScripts: true }), "WORKER_SHARED_PACKAGE_EDIT");
  assert.equal(workerSharedFileRefusal(cur, ["package.json"], { packageOutsideScripts: false }), null, "scripts only: the doctor merges those");
  assert.equal(workerSharedFileRefusal(cur, ["src/a.ts", "package.json"]), null);
  for (const f of [SHARED_HANDOFF_PATH, "lessons/LESSONS.json"]) {
    assert.equal(workerSharedFileRefusal("claude/something", [f]), null, "Claude Code may maintain it");
    assert.equal(workerSharedFileRefusal("loop-by-hand", [f], { manual: true }), null, "a person's hand-run gate");
    assert.equal(workerSharedFileRefusal("loop-by-job", [f], { manual: false }), "WORKER_SHARED_" + (f === SHARED_HANDOFF_PATH ? "HANDOFF" : "LESSONS") + "_EDIT", "a job branch in the automatic pass is a worker's");
  }
  assert.equal(workerSharedFileRefusal(cur, ["rick/reviews/control-center/RICK_HANDOFF__CURRENT.md.bak", "docs/rick/reviews/control-center/RICK_HANDOFF__CURRENT.md", "lessons/LESSONS.json.bak"]), null, "only the exact paths count");
});

function tempWorld(files: Record<string, string>, workerFiles: Record<string, string>, branch: string) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "l031-real-"));
  const origin = path.join(root, "origin");
  const repo = path.join(root, "repo");
  fs.mkdirSync(origin);
  git(origin, "init", "-q", "-b", "main");
  const write = (rel: string, text: string) => {
    fs.mkdirSync(path.dirname(path.join(origin, rel)), { recursive: true });
    fs.writeFileSync(path.join(origin, rel), text);
  };
  for (const [f, t] of Object.entries(files)) write(f, t);
  git(origin, "add", ".");
  git(origin, "commit", "-q", "-m", "base");
  git(origin, "checkout", "-q", "-b", branch);
  for (const [f, t] of Object.entries(workerFiles)) write(f, t);
  git(origin, "add", ".");
  git(origin, "commit", "-q", "-m", "worker");
  git(origin, "checkout", "-q", "main");
  // the branches live in the origin repository itself and the working clone only fetches them: no push is needed
  git(root, "clone", "-q", origin, repo);
  const refs = () => git(origin, "for-each-ref", "--format=%(refname) %(objectname)");
  return { root, repo, origin, refs };
}

/** The REAL doctor script (`rick-loop-doctor.mts --gate-pr`) against a temporary repository, gate folder and Hermes folder, with a bare PATH. */
function realGate(world: ReturnType<typeof tempWorld>, branch: string) {
  const gates = path.join(world.root, "gates");
  fs.mkdirSync(gates, { recursive: true });
  const r = spawnSync(path.join(process.cwd(), "node_modules", ".bin", "tsx"), [path.join(process.cwd(), "scripts", "rick-loop-doctor.mts"), "--gate-pr", "9031", branch, "loop-l031-test"], {
    cwd: process.cwd(),
    encoding: "utf8",
    timeout: 120_000,
    env: { HOME: process.env.HOME ?? "", PATH: "/usr/bin:/bin", RICK_LOOP_DOCTOR_REPO: world.repo, HERMES_HOME: path.join(world.root, "hermes"), RICK_DISCORD_HUMAN_GATE_DIR: gates, RICK_DISCORD_HUMAN_GATE_DIR_EXCLUSIVE: "1", RICK_ROADMAP_TASKS_PATH: path.join(world.root, "tasks.json"), RICK_WORKER_JOBS_DIR: path.join(world.root, "jobs") } as unknown as NodeJS.ProcessEnv,
  });
  return { out: `${r.stdout}${r.stderr}`, code: r.status, gates: fs.readdirSync(gates) };
}

const PKG = '{"name":"x","scripts":{"a":"1"},"dependencies":{"z":"1"}}';
for (const [label, branch, base, worker, expected] of [
  ["the handoff file", "cursor/worker-edits-handoff", { [SHARED_HANDOFF_PATH]: "# handoff\n" }, { [SHARED_HANDOFF_PATH]: "# edited by a worker\n", "feature.txt": "x\n" }, "WORKER_SHARED_HANDOFF_EDIT"],
  ["a lessons file", "cursor/worker-edits-lessons", { "lessons/LESSONS.json": "{}\n" }, { "lessons/LESSONS.json": '{"changed":true}\n' }, "WORKER_SHARED_LESSONS_EDIT"],
  ["package.json outside its scripts", "cursor/worker-edits-deps", { "package.json": PKG }, { "package.json": PKG.replace('"z":"1"', '"z":"2"') }, "WORKER_SHARED_PACKAGE_EDIT"],
] as const) {
  test(`the REAL doctor (--gate-pr, temporary repo, bare PATH): a worker pull request that changes ${label} is refused with ${expected}; no gate is made, no ref moves, the checkout is untouched`, () => {
    const world = tempWorld(base as Record<string, string>, worker as Record<string, string>, branch);
    try {
      const before = world.refs();
      const run = realGate(world, branch);
      assert.notEqual(run.code, 0, run.out.slice(-600));
      assert.match(run.out, new RegExp(`Error: ${expected}`), run.out.slice(-600));
      assert.deepEqual(run.gates, [], "no gate was made");
      assert.equal(world.refs(), before, "no ref moved");
      assert.equal(git(world.repo, "status", "--porcelain"), "", "the checkout is untouched");
      assert.match(run.out + fs.readFileSync(path.join(world.root, "hermes", "rick-loop-doctor", "LOG.txt"), "utf8"), /was not gated: a worker changed a shared file/);
    } finally {
      fs.rmSync(world.root, { recursive: true, force: true });
    }
  });
}

test("with a real repository: the file list the doctor reads (git diff --name-only origin/main...branch) of a worker branch that edits the handoff is refused; a scripts-only package.json worker branch is not", () => {
  const world = tempWorld({ [SHARED_HANDOFF_PATH]: "# handoff\n", "package.json": PKG }, { [SHARED_HANDOFF_PATH]: "# worker\n" }, "cursor/a");
  try {
    const names = (b: string) => git(world.repo, "diff", "--name-only", `origin/main...origin/${b}`).split("\n").filter(Boolean);
    assert.equal(workerSharedFileRefusal("cursor/a", names("cursor/a")), "WORKER_SHARED_HANDOFF_EDIT");
    git(world.origin, "checkout", "-q", "-b", "cursor/b", "main");
    fs.writeFileSync(path.join(world.origin, "package.json"), PKG.replace('"a":"1"', '"a":"1","b":"2"'));
    git(world.origin, "commit", "-q", "-am", "adds a script");
    git(world.origin, "checkout", "-q", "main");
    git(world.repo, "fetch", "-q", "origin");
    const n = names("cursor/b");
    assert.deepEqual(n, ["package.json"]);
    assert.equal(workerSharedFileRefusal("cursor/b", n, { packageOutsideScripts: packageJsonChangedOutsideScripts(PKG, git(world.repo, "show", "origin/cursor/b:package.json")) }), null);
  } finally {
    fs.rmSync(world.root, { recursive: true, force: true });
  }
});

test("the refusals are CONTENT failures (the second closes the pull request; never an outage) and are the lines the lesson counts", () => {
  for (const reason of ["WORKER_SHARED_HANDOFF_EDIT", "WORKER_SHARED_LESSONS_EDIT", "WORKER_SHARED_PACKAGE_EDIT"]) {
    assert.equal(publishFailureKind(reason), "CONTENT", reason);
    assert.equal(publishFailureKind(`Error: ${reason}`), "CONTENT", reason);
  }
  assert.equal(publishGiveUp(1), false);
  assert.equal(publishGiveUp(2), true, "the second content failure closes the pull request");
  const lessons = loadLessons();
  const at = "2026-12-01T00:00:00.000Z";
  const repeats = (line: string) => scanLogLines([`${at} ${line}`], lessons, {}).hits["L-031"]?.repeats ?? 0;
  assert.equal(repeats("Could not publish a gate for pull request 592: WORKER_SHARED_HANDOFF_EDIT"), 1);
  assert.equal(repeats("Could not publish a gate for pull request 593: WORKER_SHARED_LESSONS_EDIT"), 1);
  assert.equal(repeats("Could not publish a gate for pull request 811: REBASE_CONFLICT"), 0, "an ordinary conflict is not this mistake");
  assert.equal(repeats("Merged main into pull request 592 after the rebase gave up."), 0);
});

test("workers are told in AGENTS.md too: the handoff exception for worker jobs", () => {
  const agents = fs.readFileSync(path.resolve(__dirname, "../../../AGENTS.md"), "utf8");
  assert.match(agents, /Exception: Rick worker jobs/);
  assert.match(agents, /do NOT create or edit `rick\/reviews\/control-center\/RICK_HANDOFF__CURRENT\.md`/);
});
