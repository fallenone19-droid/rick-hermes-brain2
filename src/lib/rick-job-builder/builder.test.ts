import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { runInSandbox } from "../rick-local-worker/agent";
import { bwrapAvailable } from "../rick-local-worker/sandbox";
import { detectTestCommand, finalizeBuildTurn, restoreGitConfig, snapshotGitConfig, verifyBuildTestsInSandbox, buildAiderInvocation, buildTaskText, androidTurnResult, writeTaskFile, runBuildTurnWithRepair, buildRepairInstruction, JOB_BUILDER_MAX_REPAIR_TURNS, listProjectFilesForChat, prepareTurnInputs, JOB_BUILDER_VENV_DIR, JOB_BUILDER_MODEL, JOB_BUILDER_MAX_ADDED_LINES } from "./builder";

test("every build is told to deliver something a Windows user can open by double-click, plus real tests", () => {
  const t = buildTaskText("build me a calculator");
  assert.ok(t.startsWith("build me a calculator"), "the person's request comes first, untouched");
  assert.match(t, /index\.html/);
  assert.match(t, /double-click/i);
  assert.match(t, /not type="module"/, "ES modules do not load from file://");
  assert.match(t, /Python-only program does not count/);
  assert.match(t, /node --test/, "the existing test rules are still appended");
});

test("what reaches Aider names the openai/ model in argv and settings and points at the relay, or litellm fails every turn with 'LLM Provider NOT provided'", () => {
  const { argv, settingsYaml } = buildAiderInvocation({ venvDir: "/v", messageFile: "/h/t", settingsFile: "/h/s", testCmd: null, boxApiBase: "http://127.0.0.1:11535" });
  assert.equal(argv[argv.indexOf("--model") + 1], `openai/${JOB_BUILDER_MODEL}`);
  assert.match(settingsYaml, new RegExp(`name: openai/${JOB_BUILDER_MODEL}`));
  assert.equal(argv[argv.indexOf("--openai-api-base") + 1], "http://127.0.0.1:11535/v1");
  assert.ok(argv.includes("--openai-api-key"));
  assert.ok(argv.includes("--no-git"), "Aider must not run git inside the box: .git is read-only there, so its own git add of new files fails");
  assert.ok(!JOB_BUILDER_MODEL.includes("/"), "the wire name sent to Ollama Cloud stays bare");
});

function initRepo(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jb-gitcfg-"));
  execFileSync("git", ["init", "--quiet"], { cwd: dir });
  execFileSync("git", ["config", "user.email", "test@localhost"], { cwd: dir });
  execFileSync("git", ["config", "user.name", "Test"], { cwd: dir });
  fs.writeFileSync(path.join(dir, "README.md"), "job repo\n");
  execFileSync("git", ["add", "README.md"], { cwd: dir });
  execFileSync("git", ["commit", "-q", "-m", "first commit"], { cwd: dir });
  return dir;
}

test("restoreGitConfig undoes a config key the sandboxed agent added (core.fsmonitor RCE vector)", () => {
  const repoPath = initRepo();
  const snapshot = snapshotGitConfig(repoPath);
  // Simulate what a sandboxed agent with full repo write access could do: point a git hook-equivalent config key
  // at a command that leaves a marker file, the way core.fsmonitor can make an ordinary `git status`/`git add` run one.
  const marker = path.join(repoPath, "it-ran");
  execFileSync("git", ["config", "core.fsmonitor", `touch ${marker}`], { cwd: repoPath });
  restoreGitConfig(repoPath, snapshot);
  const configText = fs.readFileSync(path.join(repoPath, ".git", "config"), "utf8");
  assert.equal(configText, snapshot);
  assert.doesNotMatch(configText, /fsmonitor/);
});

test("restoreGitConfig also strips a diff/merge driver command the agent could have added", () => {
  const repoPath = initRepo();
  const snapshot = snapshotGitConfig(repoPath);
  execFileSync("git", ["config", "diff.evil.command", "rm -rf /"], { cwd: repoPath });
  restoreGitConfig(repoPath, snapshot);
  assert.equal(fs.readFileSync(path.join(repoPath, ".git", "config"), "utf8"), snapshot);
});

test("snapshotGitConfig captures real config set before the snapshot, unaffected by later changes", () => {
  const repoPath = initRepo();
  const before = snapshotGitConfig(repoPath);
  assert.match(before, /\[core\]/);
  execFileSync("git", ["config", "some.other.key", "value"], { cwd: repoPath });
  const after = fs.readFileSync(path.join(repoPath, ".git", "config"), "utf8");
  assert.notEqual(after, before);
});

test("restoreGitConfig never follows a symlink: a .git/config turned into a symlink to an outside file is replaced, and the outside file is untouched", () => {
  const repoPath = initRepo();
  const snapshot = snapshotGitConfig(repoPath);
  const outsideFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "jb-outside-")), "victim.txt");
  fs.writeFileSync(outsideFile, "not git config, leave me alone");
  const configPath = path.join(repoPath, ".git", "config");
  fs.rmSync(configPath);
  fs.symlinkSync(outsideFile, configPath);

  restoreGitConfig(repoPath, snapshot);

  assert.equal(fs.readFileSync(outsideFile, "utf8"), "not git config, leave me alone", "a symlink attack must never let a host write escape the repo");
  assert.equal(fs.lstatSync(configPath).isSymbolicLink(), false, "the symlink itself must be gone, replaced by a real file");
  assert.equal(fs.readFileSync(configPath, "utf8"), snapshot);
});

test("finalizeBuildTurn commits a normal-sized change", () => {
  const repoPath = initRepo();
  const baseSha = execFileSync("git", ["rev-parse", "HEAD"], { cwd: repoPath, encoding: "utf8" }).trim();
  fs.writeFileSync(path.join(repoPath, "index.html"), "<h1>hello</h1>\n");
  const result = finalizeBuildTurn({
    repoPath,
    baseSha,
    instruction: "build a hello page",
    gitConfigSnapshot: snapshotGitConfig(repoPath),
    runResult: { exitCode: 0, timedOut: false, out: "" },
  });
  assert.equal(result.ok, true);
  if (!result.ok) throw new Error("unreachable");
  assert.deepEqual(result.filesChanged, [{ status: "A", path: "index.html" }]);
  assert.ok(result.commitSha);
  assert.equal(result.testCmd, null, "no testCmd was passed in, so the result must not invent one");
  assert.equal(execFileSync("git", ["rev-parse", "HEAD"], { cwd: repoPath, encoding: "utf8" }).trim(), result.commitSha);
});

test("finalizeBuildTurn passes the testCmd it was given straight through to the result", () => {
  const repoPath = initRepo();
  const baseSha = execFileSync("git", ["rev-parse", "HEAD"], { cwd: repoPath, encoding: "utf8" }).trim();
  fs.writeFileSync(path.join(repoPath, "index.html"), "<h1>hello</h1>\n");
  const result = finalizeBuildTurn({
    repoPath,
    baseSha,
    instruction: "build a hello page",
    gitConfigSnapshot: snapshotGitConfig(repoPath),
    runResult: { exitCode: 0, timedOut: false, out: "" },
    testCmd: "npm test --silent",
  });
  assert.equal(result.ok, true);
  if (!result.ok) throw new Error("unreachable");
  assert.equal(result.testCmd, "npm test --silent");
});

test("detectTestCommand", async (t) => {
  await t.test("finds npm test via package.json's own test script", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jb-detect-"));
    fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ scripts: { test: "node --test" } }));
    assert.equal(detectTestCommand(dir), "npm test --silent");
  });

  await t.test("the detected npm test command actually runs node's own built-in test runner, no install needed", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jb-detect-"));
    fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "x", scripts: { test: "node --test" } }));
    fs.writeFileSync(
      path.join(dir, "calc.test.js"),
      "const { test } = require('node:test');\nconst assert = require('node:assert/strict');\ntest('adds', () => { assert.equal(1 + 1, 2); });\n"
    );
    const cmd = detectTestCommand(dir);
    assert.equal(cmd, "npm test --silent");
    execFileSync("/bin/sh", ["-c", cmd!], { cwd: dir, stdio: "ignore" });
  });

  await t.test("ignores npm's own placeholder 'no test specified' script", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jb-detect-"));
    fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ scripts: { test: 'echo "Error: no test specified" && exit 1' } }));
    assert.equal(detectTestCommand(dir), null);
  });

  await t.test("finds Python test files even without a package.json — unittest, never pytest (not installed in the box)", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jb-detect-"));
    fs.mkdirSync(path.join(dir, "src"));
    fs.writeFileSync(path.join(dir, "src", "test_calculator.py"), "def test_add(): assert 1 + 1 == 2\n");
    assert.equal(detectTestCommand(dir), "python3 -m unittest discover -p '*test*.py'");
  });

  await t.test("recognizes the trailing _test.py convention too", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jb-detect-"));
    fs.writeFileSync(path.join(dir, "calculator_test.py"), "def test_add(): assert 1 + 1 == 2\n");
    assert.equal(detectTestCommand(dir), "python3 -m unittest discover -p '*test*.py'");
  });

  await t.test("never descends into node_modules or .git looking for test files", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jb-detect-"));
    fs.mkdirSync(path.join(dir, "node_modules", "somedep"), { recursive: true });
    fs.writeFileSync(path.join(dir, "node_modules", "somedep", "test_whatever.py"), "x");
    assert.equal(detectTestCommand(dir), null);
  });

  await t.test("the detected unittest command actually runs and passes against a real test file (not just a plausible-looking string)", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jb-detect-"));
    fs.writeFileSync(path.join(dir, "test_calc.py"), "import unittest\n\nclass T(unittest.TestCase):\n    def test_ok(self):\n        self.assertEqual(1 + 1, 2)\n");
    const cmd = detectTestCommand(dir);
    assert.ok(cmd);
    // A passing test means the command exits zero — execFileSync throws on anything else, so just not throwing IS the assertion.
    execFileSync("/bin/sh", ["-c", cmd!], { cwd: dir, stdio: "ignore" });
  });

  await t.test("the detected unittest command actually fails (non-zero exit) against a genuinely failing test", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jb-detect-"));
    fs.writeFileSync(path.join(dir, "test_calc.py"), "import unittest\n\nclass T(unittest.TestCase):\n    def test_broken(self):\n        self.assertEqual(1 + 1, 3)\n");
    const cmd = detectTestCommand(dir);
    assert.ok(cmd);
    assert.throws(() => execFileSync("/bin/sh", ["-c", cmd!], { cwd: dir, stdio: "ignore" }), "a failing test must make the command itself fail, so Aider's --auto-test actually notices");
  });

  await t.test("a brand-new, empty repo has no detectable test command yet", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jb-detect-"));
    fs.writeFileSync(path.join(dir, "README.md"), "job repo\n");
    assert.equal(detectTestCommand(dir), null);
  });
});

test("finalizeBuildTurn discards (not just warns about) a turn over the added-lines cap, leaving the repo exactly at baseSha", () => {
  const repoPath = initRepo();
  const baseSha = execFileSync("git", ["rev-parse", "HEAD"], { cwd: repoPath, encoding: "utf8" }).trim();
  const tooMany = Array.from({ length: JOB_BUILDER_MAX_ADDED_LINES + 1 }, (_, i) => `line ${i}`).join("\n");
  fs.writeFileSync(path.join(repoPath, "huge.txt"), tooMany);
  const result = finalizeBuildTurn({
    repoPath,
    baseSha,
    instruction: "build something huge",
    gitConfigSnapshot: snapshotGitConfig(repoPath),
    runResult: { exitCode: 0, timedOut: false, out: "" },
  });
  assert.equal(result.ok, false);
  if (result.ok) throw new Error("unreachable");
  assert.equal(result.refusalReason, "change_too_large");
  assert.equal(execFileSync("git", ["rev-parse", "HEAD"], { cwd: repoPath, encoding: "utf8" }).trim(), baseSha, "nothing should have been committed");
  assert.equal(fs.existsSync(path.join(repoPath, "huge.txt")), false, "the discarded file must not be left lying around untracked");
});

test("a real sandboxed process cannot write into .git even though the rest of the workdir is read-write", { skip: !bwrapAvailable() }, async () => {
  const repoPath = initRepo();
  const r = await runInSandbox({
    workdir: repoPath,
    workdirMode: "rw",
    roBindsAfterWorkdir: [path.join(repoPath, ".git")],
    env: { PATH: "/usr/bin:/bin" },
    timeoutMs: 20_000,
    argv: ["/bin/sh", "-c", `(echo evil >> .git/config 2>/dev/null && echo WROTE_GIT) || echo GIT_READONLY; echo ok > plain-file.txt && echo WROTE_PLAIN`],
  });
  assert.match(r.out, /GIT_READONLY/, r.out);
  assert.doesNotMatch(r.out, /WROTE_GIT/, r.out);
  assert.match(r.out, /WROTE_PLAIN/, r.out);
  assert.equal(fs.readFileSync(path.join(repoPath, "plain-file.txt"), "utf8").trim(), "ok");
});

test("verifyBuildTestsInSandbox says null/null when there is nothing to test yet — never a guessed pass", { skip: !bwrapAvailable() }, async () => {
  const repoPath = initRepo();
  const result = await verifyBuildTestsInSandbox(repoPath);
  assert.deepEqual(result, { testCmd: null, testsPassed: null, testTail: null });
});

test("verifyBuildTestsInSandbox reports a real passing test as passing, inside the real no-network sandbox", { skip: !bwrapAvailable() }, async () => {
  const repoPath = initRepo();
  fs.writeFileSync(path.join(repoPath, "test_calc.py"), "import unittest\nclass T(unittest.TestCase):\n    def test_ok(self):\n        self.assertEqual(1 + 1, 2)\n");
  const result = await verifyBuildTestsInSandbox(repoPath);
  assert.equal(result.testCmd, "python3 -m unittest discover -p '*test*.py'");
  assert.equal(result.testsPassed, true);
});

test("verifyBuildTestsInSandbox reports a real failing test as failing, not as a pass just because a command ran", { skip: !bwrapAvailable() }, async () => {
  const repoPath = initRepo();
  fs.writeFileSync(path.join(repoPath, "test_calc.py"), "import unittest\nclass T(unittest.TestCase):\n    def test_broken(self):\n        self.assertEqual(1 + 1, 3)\n");
  const result = await verifyBuildTestsInSandbox(repoPath);
  assert.equal(result.testsPassed, false);
  assert.match(result.testTail ?? "", /FAILED|AssertionError/);
});

test("verifyBuildTestsInSandbox runs with no network, same as the build itself — a test that depends on reaching out sees it fail, not silently succeed", { skip: !bwrapAvailable() }, async () => {
  const repoPath = initRepo();
  fs.writeFileSync(
    path.join(repoPath, "package.json"),
    JSON.stringify({ name: "x", scripts: { test: "node -e \"require('node:http').get('http://127.0.0.1:1/', ()=>{process.exit(0)}).on('error', ()=>{console.log('NO_NETWORK');process.exit(0)})\"" } })
  );
  const result = await verifyBuildTestsInSandbox(repoPath);
  assert.equal(result.testCmd, "npm test --silent");
  assert.equal(result.testsPassed, true, "the script exits 0 either way; what matters is which branch it took");
  assert.match(result.testTail ?? "", /NO_NETWORK/, "it must have taken the connection-error branch, proving the sandbox really has no network");
});

test("the task file Aider reads starts with the request and carries the Windows double-click rule", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jb-task-"));
  try {
    const file = writeTaskFile(dir, "build me a calculator");
    assert.equal(path.basename(file), "task.txt");
    const text = fs.readFileSync(file, "utf8");
    assert.ok(text.startsWith("build me a calculator"));
    assert.ok(text.includes("index.html"));
    assert.ok(text.includes('not type="module"'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("runBuildTurn writes its task file through writeTaskFile, not its own copy", () => {
  const src = fs.readFileSync(path.join(__dirname, "builder.ts"), "utf8");
  assert.match(src, /prepareTurnInputs\(\{ repoPath, homeDir, instruction, testCmd, boxApiBase/);
});

const okTurn = (over: Record<string, unknown> = {}) => ({
  ok: true as const, exitCode: 0, timedOut: false, filesChanged: [{ status: "A", path: "a.js" }], addedLines: 10, tail: "",
  commitSha: "c1", testCmd: "npm test --silent", testsPassed: false as boolean | null, testTail: "SyntaxError: Cannot use import statement", ...over,
});

test("failing tests go back to Rick with the failure text, and a later pass is reported as a pass", async () => {
  const seen: string[] = [];
  let n = 0;
  const r = await runBuildTurnWithRepair({ repoPath: "/x", jobsRepoRoot: "/x", instruction: "build it" }, async (o) => {
    seen.push(o.instruction); n += 1;
    return n === 1 ? okTurn() : okTurn({ testsPassed: true, commitSha: "c2", filesChanged: [{ status: "M", path: "calculator.test.js" }], addedLines: 3 });
  });
  assert.equal(seen.length, 2);
  assert.equal(seen[0], "build it");
  assert.match(seen[1]!, /SyntaxError: Cannot use import statement/);
  assert.match(seen[1]!, /Do not delete tests/);
  assert.ok(r.ok && r.testsPassed === true && r.repairTurns === 1 && r.commitSha === "c2" && r.addedLines === 13);
  assert.ok(r.ok && r.filesChanged.map((f) => f.path).sort().join() === "a.js,calculator.test.js");
});

test("repair stops after the limit and still reports failing tests honestly", async () => {
  let n = 0;
  const r = await runBuildTurnWithRepair({ repoPath: "/x", jobsRepoRoot: "/x", instruction: "build it" }, async () => { n += 1; return okTurn(); });
  assert.equal(n, 1 + JOB_BUILDER_MAX_REPAIR_TURNS);
  assert.ok(r.ok && r.testsPassed === false && r.repairTurns === JOB_BUILDER_MAX_REPAIR_TURNS);
});

test("no repair when tests pass or there are no tests", async () => {
  for (const testsPassed of [true, null]) {
    let n = 0;
    const r = await runBuildTurnWithRepair({ repoPath: "/x", jobsRepoRoot: "/x", instruction: "b" }, async () => { n += 1; return okTurn({ testsPassed }); });
    assert.equal(n, 1);
    assert.ok(r.ok && r.repairTurns === 0);
  }
});

test("a repair turn that cannot run keeps the earlier result instead of hiding it", async () => {
  let n = 0;
  const r = await runBuildTurnWithRepair({ repoPath: "/x", jobsRepoRoot: "/x", instruction: "b" }, async () => {
    n += 1;
    return n === 1 ? okTurn() : { ok: false as const, refusalReason: "change_too_large" as const, detail: "big" };
  });
  assert.ok(r.ok && r.testsPassed === false && r.repairTurns === 0);
});

test("the build script runs the repairing wrapper, not a single bare turn", () => {
  const src = fs.readFileSync(path.join(__dirname, "../../../scripts/rick-job-builder-run.mts"), "utf8");
  assert.match(src, /await runBuildTurnWithRepair\(/);
  assert.match(src, /runBuildTurnWithRepair\(\{[^)]*\},\s*undefined,\s*runAcceptance\)/, "the answer checks must be passed in as the third argument");
  assert.match(src, /import \{ runAcceptance \} from "\.\.\/src\/lib\/rick-job-builder\/acceptance"/);
  assert.equal(buildRepairInstruction("t", null).includes("(no output captured)"), true);
});

test("a repair that deletes the tests is still reported as failing tests, not as 'no tests'", async () => {
  let n = 0;
  const r = await runBuildTurnWithRepair({ repoPath: "/x", jobsRepoRoot: "/x", instruction: "b" }, async () => {
    n += 1;
    return n === 1 ? okTurn() : okTurn({ testsPassed: null, testCmd: null, testTail: null });
  });
  assert.ok(r.ok && r.testsPassed === false && r.testCmd === "npm test --silent");
  assert.ok(r.ok && /removed the tests/.test(r.testTail ?? ""));
});

test("a file first added then edited by a repair stays marked as added", async () => {
  let n = 0;
  const r = await runBuildTurnWithRepair({ repoPath: "/x", jobsRepoRoot: "/x", instruction: "b" }, async () => {
    n += 1;
    return n === 1 ? okTurn() : okTurn({ testsPassed: true, filesChanged: [{ status: "M", path: "a.js" }] });
  });
  assert.ok(r.ok && r.filesChanged.find((f) => f.path === "a.js")?.status === "A");
});

function tmpGitRepo(files: Record<string, string | Buffer>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jb-proj-"));
  execFileSync("git", ["init", "-q"], { cwd: dir });
  for (const [name, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), body);
  }
  execFileSync("git", ["add", "-A"], { cwd: dir });
  execFileSync("git", ["-c", "user.email=a@b.c", "-c", "user.name=x", "commit", "-qm", "i"], { cwd: dir });
  return dir;
}

test("a follow-up turn is shown the project's own files, and only sensible ones", () => {
  const dir = tmpGitRepo({
    "index.html": "<html></html>", "script.js": "const a = 1;", "test/calculator.test.js": "x",
    "npm test": "junk from a README", ".aider.chat.history.md": "log", "package-lock.json": "{}",
    "node_modules/x/index.js": "dep", "logo.png": Buffer.from([0x89, 0x50, 0, 1, 2]), "huge.js": "x".repeat(50_000),
  });
  try {
    assert.deepEqual(listProjectFilesForChat(dir), ["index.html", "script.js", "test/calculator.test.js"]);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("those files are passed to Aider after a -- so a odd name can never be read as a flag", () => {
  const base = { venvDir: "/v", messageFile: "/m", settingsFile: "/s", testCmd: null, boxApiBase: "http://127.0.0.1:1" };
  const withFiles = buildAiderInvocation({ ...base, files: ["index.html", "script.js"] }).argv;
  assert.deepEqual(withFiles.slice(-3), ["--", "index.html", "script.js"]);
  assert.ok(!buildAiderInvocation(base).argv.includes("--"));
});

test("a follow-up is told to extend the existing project, a first turn is not", () => {
  assert.match(buildTaskText("make it better", true), /Do not start over/);
  assert.doesNotMatch(buildTaskText("make it better", false), /Do not start over/);
  assert.ok(buildTaskText("make it better", true).startsWith("make it better"));
});

test("real Aider, fake model: the existing file's contents are really sent to the model on a follow-up", { skip: !fs.existsSync(`${JOB_BUILDER_VENV_DIR}/bin/aider`) }, async () => {
  const http = await import("node:http");
  const bodies: string[] = [];
  const server = http.createServer((req, res) => {
    let b = ""; req.on("data", (c) => (b += c));
    req.on("end", () => {
      bodies.push(b);
      const out = JSON.stringify({ id: "x", object: "chat.completion", created: 0, model: "m", choices: [{ index: 0, message: { role: "assistant", content: "script.js\n```\nconst a = 2;\n```\n" }, finish_reason: "stop" }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } });
      res.writeHead(200, { "content-type": "application/json" }); res.end(out);
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const port = (server.address() as { port: number }).port;
  const dir = tmpGitRepo({ "index.html": "<html></html>", "script.js": "const MARKER_ALREADY_THERE = 1;" });
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "jb-home-t-"));
  try {
    const messageFile = writeTaskFile(home, "make it more advanced", true);
    const settingsFile = path.join(home, "s.yml");
    const inv = buildAiderInvocation({ venvDir: JOB_BUILDER_VENV_DIR, messageFile, settingsFile, testCmd: null, boxApiBase: `http://127.0.0.1:${port}`, files: listProjectFilesForChat(dir) });
    fs.writeFileSync(settingsFile, inv.settingsYaml);
    const [cmd, ...args] = inv.argv;
    await new Promise<void>((resolve) => {
      const { spawn } = require("node:child_process");
      const c = spawn(cmd, args, { cwd: dir, env: { PATH: process.env.PATH, HOME: home, AIDER_ANALYTICS: "false" }, stdio: "ignore" });
      const t = setTimeout(() => c.kill("SIGKILL"), 60_000);
      c.on("exit", () => { clearTimeout(t); resolve(); });
    });
    assert.ok(bodies.some((b) => b.includes("MARKER_ALREADY_THERE")), "the model was never shown the existing script.js");
    assert.equal(fs.readFileSync(path.join(dir, "script.js"), "utf8").trim(), "const a = 2;", "its edit to the existing file is applied");
  } finally {
    server.close(); fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(home, { recursive: true, force: true });
  }
});

test("what a turn really hands to Aider: the project's files in argv and the follow-up rule in task.txt", () => {
  const dir = tmpGitRepo({ "README.md": "# j", "index.html": "<html></html>", "script.js": "const a = 1;" });
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "jb-home-p-"));
  try {
    const t = prepareTurnInputs({ repoPath: dir, homeDir: home, instruction: "make it scientific", testCmd: null, boxApiBase: "http://127.0.0.1:9" });
    assert.equal(t.hasExistingProject, true);
    assert.deepEqual(t.argv.slice(-4), ["--", "README.md", "index.html", "script.js"]);
    assert.match(fs.readFileSync(t.messageFile, "utf8"), /^make it scientific[\s\S]*Do not start over/);
    assert.match(fs.readFileSync(t.settingsFile, "utf8"), /gpt-oss/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(home, { recursive: true, force: true }); }
});

test("a brand-new job (only the stub README) is a first turn: no follow-up rule", () => {
  const dir = tmpGitRepo({ "README.md": "# j" });
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "jb-home-p-"));
  try {
    const t = prepareTurnInputs({ repoPath: dir, homeDir: home, instruction: "build a calculator", testCmd: null, boxApiBase: "http://127.0.0.1:9" });
    assert.equal(t.hasExistingProject, false);
    assert.doesNotMatch(fs.readFileSync(t.messageFile, "utf8"), /Do not start over/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(home, { recursive: true, force: true }); }
});

test("Android: a failed host build is reported as failing tests with the compiler's own words, and that is what triggers a repair turn", async () => {
  const base = { ok: true as const, exitCode: 0, timedOut: false, filesChanged: [{ status: "M", path: "app/src/main/kotlin/com/rickapp/app/Logic.kt" }], addedLines: 5, tail: "", commitSha: "abc", testCmd: null, testsPassed: null, testTail: null };
  const bad = androidTurnResult(base, { ran: true, ok: false, testsPassed: null, apkPath: null, apkBytes: 0, tail: "e: app/src/main/kotlin/com/rickapp/app/Logic.kt:3:5 Unresolved reference: foo", seconds: 9 });
  assert.strictEqual(bad.testsPassed, false);
  assert.match(bad.testTail ?? "", /Unresolved reference: foo/);
  assert.strictEqual(bad.android?.ok, false);
  assert.strictEqual(bad.android?.apkPath, null);
  const good = androidTurnResult(base, { ran: true, ok: true, testsPassed: true, apkPath: "/tmp/x.apk", apkBytes: 99, tail: "", seconds: 9 });
  assert.strictEqual(good.testsPassed, true);
  assert.strictEqual(good.testTail, null);
  assert.strictEqual(good.android?.apkPath, "/tmp/x.apk");
  // a build that did not even run (no tools) is a failure too, never a silent pass
  assert.strictEqual(androidTurnResult(base, { ran: false, ok: false, testsPassed: null, apkPath: null, apkBytes: 0, tail: "tools not found", seconds: 0, reason: "tools not found" }).testsPassed, false);
  // the repair loop: the failure goes back to the model with its compiler text, up to the Android cap, then stops
  const instructions: string[] = [];
  const runTurn = async (o: { instruction: string }) => { instructions.push(o.instruction); return bad; };
  const r = await runBuildTurnWithRepair({ repoPath: "/x", jobsRepoRoot: "/x", instruction: "build it", kind: "android" }, runTurn as never);
  assert.strictEqual(instructions.length, 1 + 4);
  assert.match(instructions[1]!, /Unresolved reference: foo/);
  assert.ok(r.ok && r.testsPassed === false && r.repairTurns === 4);
  // web builds keep the old cap
  instructions.length = 0;
  await runBuildTurnWithRepair({ repoPath: "/x", jobsRepoRoot: "/x", instruction: "build it" }, (async (o: { instruction: string }) => { instructions.push(o.instruction); return { ...bad, testCmd: "npm test" }; }) as never);
  assert.strictEqual(instructions.length, 1 + JOB_BUILDER_MAX_REPAIR_TURNS);
});

test("runBuildTurn verifies an Android project through the host build, not through the web test command", () => {
  const src = fs.readFileSync(new URL("./builder.ts", import.meta.url), "utf8");
  assert.match(src, /opts\.kind === "android"\) return androidTurnResult\(result, await buildAndroidProject\(repoPath\)\)/);
  assert.match(src, /opts\.kind === "android" \? null : detectTestCommand\(repoPath\)/);
});

test("Android: when the build tools are missing the result is returned once, with the reason, and no repair turns are spent", async () => {
  const base = { ok: true as const, exitCode: 0, timedOut: false, filesChanged: [{ status: "M", path: "a.kt" }], addedLines: 1, tail: "", commitSha: "a", testCmd: null, testsPassed: null, testTail: null };
  const missing = androidTurnResult(base, { ran: false, ok: false, testsPassed: null, apkPath: null, apkBytes: 0, tail: "the Android build tools (JDK, Gradle, SDK, offline cache) were not found on this machine", seconds: 0, reason: "not found" });
  let turns = 0;
  const r = await runBuildTurnWithRepair({ repoPath: "/x", jobsRepoRoot: "/x", instruction: "go", kind: "android" }, (async () => { turns++; return missing; }) as never);
  assert.strictEqual(turns, 1);
  assert.ok(r.ok && r.testsPassed === false && /not found/.test(r.testTail ?? ""));
  // a real compile failure (the build ran, took time) still gets its repair turns
  const real = androidTurnResult(base, { ran: true, ok: false, testsPassed: null, apkPath: null, apkBytes: 0, tail: "e: Unresolved reference", seconds: 12 });
  turns = 0;
  await runBuildTurnWithRepair({ repoPath: "/x", jobsRepoRoot: "/x", instruction: "go", kind: "android" }, (async () => { turns++; return real; }) as never);
  assert.strictEqual(turns, 5);
});
