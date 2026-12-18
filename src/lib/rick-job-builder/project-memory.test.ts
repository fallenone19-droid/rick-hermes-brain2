import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { listProjectFilesForChat, prepareTurnInputs, type BuildTurnResult } from "./builder";
import { lookAndScore, type LookResult } from "./look";
import { appendProjectMemory, describeChecksForMemory, MEMORY_KEEP_TURNS, PROJECT_MEMORY_FILE } from "./project-memory";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "rick-mem-test-"));
const ok = (over: Partial<Extract<BuildTurnResult, { ok: true }>> = {}): Extract<BuildTurnResult, { ok: true }> => ({ ok: true, exitCode: 0, timedOut: false, filesChanged: [{ status: "A", path: "index.html" }, { status: "A", path: ".aider.chat.history.md" }], addedLines: 5, tail: "", commitSha: "a", testCmd: "npm test", testsPassed: true, testTail: null, ...over });
const look: LookResult = { ran: true, loaded: true, title: "", textLength: 5, visuals: 0, controls: 4, responded: 3, silent: ["x"], errors: [], screenshotPath: null };

test("the first request is kept at the top, every turn adds one short entry with request, files and what the checks said", () => {
  const d = tmp();
  appendProjectMemory(d, { instruction: "Build a simple calculator", result: ok({ repairTurns: 1, acceptance: { status: "passed", cases: [{ name: "adds", passed: true, failures: [] }] } }), look, now: new Date("2026-12-18T10:00:00Z") });
  appendProjectMemory(d, { instruction: "Make it a scientific calculator", result: ok({ testsPassed: false, acceptance: { status: "failed", cases: [{ name: "sqrt", passed: false, failures: ['expected "3" but saw "9"'] }] } }), look: { ...look, errors: ["Uncaught boom"] }, now: new Date("2026-12-18T11:00:00Z") });
  const t = fs.readFileSync(path.join(d, PROJECT_MEMORY_FILE), "utf8");
  assert.match(t, /First request: Build a simple calculator/);
  assert.match(t, /### 2026-12-18 10:00: Build a simple calculator/);
  assert.match(t, /### 2026-12-18 11:00: Make it a scientific calculator/);
  assert.match(t, /files: A index\.html\n/);
  assert.doesNotMatch(t, /aider/, "Aider's own log file is not worth remembering");
  assert.match(t, /1 automatic repair turn was needed/);
  assert.match(t, /answer checks: 1 of 1 cases pass/);
  assert.match(t, /tests FAIL \(npm test\)/);
  assert.match(t, /answer checks FAIL: sqrt \(expected "3" but saw "9"\)/);
  assert.match(t, /script errors: Uncaught boom/);
  assert.match(t, /3 of 4 controls responded/);
});

test("a refused turn is noted; a long history keeps the first request and only the last turns; long requests are cut", () => {
  const d = tmp();
  appendProjectMemory(d, { instruction: "x".repeat(2000), result: { ok: false, refusalReason: "bwrap_unavailable", detail: "" } });
  assert.match(fs.readFileSync(path.join(d, PROJECT_MEMORY_FILE), "utf8"), /did not run \(bwrap_unavailable\)/);
  for (let i = 0; i < MEMORY_KEEP_TURNS + 5; i++) appendProjectMemory(d, { instruction: `request number ${i}`, result: ok() });
  const t = fs.readFileSync(path.join(d, PROJECT_MEMORY_FILE), "utf8");
  assert.equal((t.match(/### /g) ?? []).length, MEMORY_KEEP_TURNS);
  assert.match(t, /First request: x{400}\n/);
  assert.doesNotMatch(t, /request number 0\b/);
  assert.match(t, new RegExp(`request number ${MEMORY_KEEP_TURNS + 4}`));
  assert.ok(t.length < 8000, `stays small (${t.length})`);
});

test("it never throws: an unwritable folder is swallowed", () => {
  assert.doesNotThrow(() => appendProjectMemory("/proc/nonexistent/x", { instruction: "a", result: ok() }));
  assert.deepEqual(describeChecksForMemory(ok({ exitCode: 1 }))[0], "the build process exited with code 1");
});

test("the next turn is handed the notes even though they are not committed yet, and is told to read but not edit them", () => {
  const d = tmp();
  const g = (...a: string[]) => spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: d, encoding: "utf8" });
  g("init", "-q");
  fs.writeFileSync(path.join(d, "index.html"), "<p>hi</p>");
  g("add", "-A");
  g("commit", "-q", "-m", "first");
  appendProjectMemory(d, { instruction: "Build a calculator", result: ok() });
  const files = listProjectFilesForChat(d);
  assert.ok(files.includes(PROJECT_MEMORY_FILE), `files: ${files.join(",")}`);
  assert.ok(files.includes("index.html"));
  const home = tmp();
  const prep = prepareTurnInputs({ repoPath: d, homeDir: home, instruction: "make it scientific", testCmd: null, boxApiBase: "http://x" });
  assert.match(fs.readFileSync(path.join(home, "task.txt"), "utf8"), /PROJECT_NOTES\.md[\s\S]*do not edit it/);
  assert.ok(JSON.stringify(prep).includes(PROJECT_MEMORY_FILE));
});

test("the wiring: lookAndScore writes the notes for good and for refused builds, and only when it is given the request", () => {
  const base = tmp();
  const jobs = path.join(base, "job-repos");
  const repo = path.join(jobs, "calc");
  fs.mkdirSync(repo, { recursive: true });
  lookAndScore({ repoPath: repo, jobsRepoRoot: jobs, result: ok(), instruction: "Build a calculator", look: () => look });
  lookAndScore({ repoPath: repo, jobsRepoRoot: jobs, result: { ok: false, refusalReason: "change_too_large", detail: "" }, instruction: "Make it huge" });
  const t = fs.readFileSync(path.join(repo, PROJECT_MEMORY_FILE), "utf8");
  assert.match(t, /Build a calculator/);
  assert.match(t, /Make it huge[\s\S]*change_too_large/);
  const repo2 = path.join(jobs, "other");
  fs.mkdirSync(repo2);
  lookAndScore({ repoPath: repo2, jobsRepoRoot: jobs, result: ok(), look: () => look });
  assert.equal(fs.existsSync(path.join(repo2, PROJECT_MEMORY_FILE)), false);
  const src = fs.readFileSync(path.join(__dirname, "../../../scripts/rick-job-builder-run.mts"), "utf8");
  assert.match(src, /lookAndScore\(\{[^}]*instruction[^}]*\}\)/, "the run script hands the request to lookAndScore");
});
