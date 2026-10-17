import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { inspectBeforeGate, afterFail, inspectorRedoLimit, MAX_INSPECTOR_REDOS, MAX_INSPECTOR_REDOS_WITH_PACKS } from "../rick-inspector/gate";
import { parseVerdict } from "../rick-inspector/parse";
import { buildInspectorPrompt } from "../rick-inspector/prompt";
import type { InspectorRunner } from "../rick-inspector/types";
import { parseRubricAnswers, parseRubricLines, scoreAgainstRubric } from "./rubric-lines";
import { sendBackWithLimit } from "../rick-inspector/send-back";
import { createRoadmapTask, loadTaskLedger } from "../rick-worker-orchestrator/task-state";
import { rubricForType } from "./packs";

const made: string[] = [];
const tmp = (p: string) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), p));
  made.push(d);
  return d;
};
after(() => made.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

const RUBRIC = "# R\n- MUST  1. Delivered X\n- MUST  2. Real pages\n- A      3. Gold-level cover\n- MUST S1. Security line\nplain text\n";
const lines = parseRubricLines(RUBRIC);
const verdictJson = (grade: string, rubric: unknown, extra: object = {}) => JSON.stringify({ grade, ran: ["opened interior.pdf"], wrong: grade === "A" || grade === "B" ? [] : ["bad"], fix: grade === "A" || grade === "B" ? [] : ["fix it"], check: [], lesson: "new", pattern: "test", ...(rubric === undefined ? {} : { rubric }), ...extra });
const all = (r: "pass" | "miss") => lines.map((l) => ({ line: l.id, result: r, evidence: r === "pass" ? "opened it" : "the exact miss" }));

describe("the Inspector scores every rubric line", () => {
  it("reads MUST and A lines (with the spacing the real rubrics use), including S-numbered security lines", () => {
    assert.deepEqual(lines.map((l) => l.id), ["MUST 1", "MUST 2", "A 3", "MUST S1"]);
    assert.deepEqual(lines.map((l) => l.level), ["MUST", "MUST", "A", "MUST"]);
    assert.equal(parseRubricAnswers([{ line: "must 1", result: "PASS" }, { line: "Line MUST 2", result: "nope" }, null, { id: "A 3", why: "x" }]).length, 3);
  });
  it("a missed MUST caps at C, a missed A caps at B, an unscored line counts as a miss, all pass keeps the grade", () => {
    assert.equal(scoreAgainstRubric("A", lines, parseRubricAnswers(all("pass"))).grade, "A");
    const mustMiss = parseRubricAnswers(all("pass").map((a) => (a.line === "MUST 2" ? { ...a, result: "miss" as const, evidence: "page 3 is label-only" } : a)));
    const s = scoreAgainstRubric("A", lines, mustMiss);
    assert.equal(s.grade, "C");
    assert.deepEqual(s.misses.map((m) => m.id), ["MUST 2"]);
    const aMiss = parseRubricAnswers(all("pass").map((a) => (a.line === "A 3" ? { ...a, result: "miss" as const } : a)));
    assert.equal(scoreAgainstRubric("A", lines, aMiss).grade, "B");
    assert.equal(scoreAgainstRubric("B", lines, aMiss).grade, "B", "a B stays a B when only an A line is missed");
    const unscored = scoreAgainstRubric("A", lines, parseRubricAnswers(all("pass").slice(1)));
    assert.deepEqual(unscored.unscored, ["MUST 1"]);
    assert.equal(unscored.grade, "C");
    assert.equal(scoreAgainstRubric("D", lines, parseRubricAnswers(all("pass"))).grade, "D", "never raised");
  });
  it("parseVerdict: the model says A but misses a MUST line -> C, FAIL, with the exact miss in the fix note; the rubric is stored", () => {
    const text = verdictJson("A", all("pass").map((a) => (a.line === "MUST 2" ? { ...a, result: "miss", evidence: "page 3 is label-only" } : a)));
    const r = parseVerdict(text, "B", lines);
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.equal(r.value.grade, "C");
    assert.equal(r.value.verdict, "FAIL");
    assert.ok(r.value.wrong.some((w) => /Rubric MUST 2: page 3 is label-only/.test(w)));
    assert.ok(r.value.fix.some((w) => /Fix rubric MUST 2/.test(w)));
    assert.equal(r.value.rubric?.length, 4);
  });
  it("parseVerdict: every line passes with evidence -> the model's grade stands and PASSes; no rubric answered at all -> every line unscored -> C", () => {
    const ok = parseVerdict(verdictJson("B", all("pass")), "B", lines);
    assert.ok(ok.ok && ok.value.verdict === "PASS" && ok.value.grade === "B");
    const none = parseVerdict(verdictJson("A", undefined), "B", lines);
    assert.ok(none.ok && none.value.grade === "C" && none.value.verdict === "FAIL");
    const off = parseVerdict(verdictJson("B", undefined), "B");
    assert.ok(off.ok && off.value.verdict === "PASS", "packs off: unchanged");
  });
  it("the prompt asks for every line only when a pack is given", () => {
    const base = { prNumber: 1, branch: "b", roadmapItem: "x", taskText: "t", prDescription: "d", changedFiles: ["a"], rubric: "R", lessons: [] };
    const withPack = buildInspectorPrompt({ ...base, pack: { type: "activity-book", text: RUBRIC, ids: lines.map((l) => l.id) } });
    assert.match(withPack, /Score EACH of these lines: MUST 1, MUST 2, A 3, MUST S1/);
    assert.match(withPack, /"rubric":\[/);
    const without = buildInspectorPrompt(base);
    assert.doesNotMatch(without, /Score EACH/);
    assert.doesNotMatch(without, /"rubric":\[/);
  });
  it("requeue ONCE with packs on (2 attempts in all), unchanged (2 send-backs) when off", () => {
    const h = tmp("rl-h-");
    assert.equal(inspectorRedoLimit(h), MAX_INSPECTOR_REDOS);
    fs.writeFileSync(path.join(h, "RICK_SKILL_PACKS.json"), JSON.stringify({ enabled: true }));
    assert.equal(inspectorRedoLimit(h), MAX_INSPECTOR_REDOS_WITH_PACKS);
    assert.equal(afterFail(0, 1), "send_back");
    assert.equal(afterFail(1, 1), "escalate");
    assert.equal(afterFail(1), "send_back");
    assert.equal(afterFail(2), "escalate");
  });
  it("a bare 'pass' with no evidence is a miss", () => {
    const answers = parseRubricAnswers(all("pass").map((a, i) => (i === 1 ? { ...a, evidence: "  " } : a)));
    const s = scoreAgainstRubric("A", lines, answers);
    assert.equal(s.grade, "C");
    assert.match(s.misses[0].why, /passed with no evidence/);
  });
  it("the doctor's send-back: with packs on a failed task is sent back ONCE and the second fail ESCALATES (on a real ledger); with packs off it is sent back twice", async () => {
    const root = tmp("rl-sb-");
    const hermes = path.join(root, "hermes");
    fs.mkdirSync(hermes, { recursive: true });
    const keys = ["RICK_ROADMAP_TASKS_PATH", "RICK_WORKER_JOBS_DIR", "RICK_SCHEDULER_EVENTS_DIR", "RICK_WORKER_WAKE_TRIGGER"];
    const before = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
    Object.assign(process.env, { RICK_ROADMAP_TASKS_PATH: path.join(root, "T.json"), RICK_WORKER_JOBS_DIR: path.join(root, "jobs"), RICK_SCHEDULER_EVENTS_DIR: path.join(root, "ev"), RICK_WORKER_WAKE_TRIGGER: "0" });
    try {
      const off = await createRoadmapTask({ roadmap_item: "income-off", title: "t", priority: 1, state: "RUNNING" });
      assert.equal((await sendBackWithLimit(off.task_id, "n1", hermes)).escalated, false);
      assert.equal((await sendBackWithLimit(off.task_id, "n2", hermes)).escalated, false, "packs off: two send-backs");
      assert.equal((await sendBackWithLimit(off.task_id, "n3", hermes)).escalated, true);
      fs.writeFileSync(path.join(hermes, "RICK_SKILL_PACKS.json"), JSON.stringify({ enabled: true }));
      const on = await createRoadmapTask({ roadmap_item: "income-on", title: "t", priority: 2, state: "RUNNING" });
      const first = await sendBackWithLimit(on.task_id, "n1", hermes);
      assert.equal(first.escalated, false);
      assert.equal((await loadTaskLedger()).tasks.find((t) => t.task_id === on.task_id)!.state, "READY");
      const second = await sendBackWithLimit(on.task_id, "n2", hermes);
      assert.equal(second.escalated, true, "packs on: the second fail stops the job");
      assert.equal((await loadTaskLedger()).tasks.find((t) => t.task_id === on.task_id)!.state, "ESCALATED");
    } finally {
      for (const k of keys) (before[k] === undefined ? delete process.env[k] : (process.env[k] = before[k]));
    }
  });
  it("a requires chain: security-fix is scored on loop-fix lines too", () => {
    const repo = tmp("rl-repo-");
    fs.mkdirSync(path.join(repo, "skills", "loop-fix"), { recursive: true });
    fs.mkdirSync(path.join(repo, "skills", "security-fix"), { recursive: true });
    fs.writeFileSync(path.join(repo, "skills", "loop-fix", "RUBRIC.md"), "- MUST 1. loop line\n");
    fs.writeFileSync(path.join(repo, "skills", "security-fix", "RUBRIC.md"), "- MUST S1. security line\n");
    const idx = { version: 1, types: { "security-fix": { title: "s", requires: ["loop-fix"] }, "loop-fix": { title: "l" } } };
    const r = rubricForType(repo, idx as never, "security-fix")!;
    assert.deepEqual(r.lines.map((l) => l.id), ["loop-fix MUST 1", "MUST S1"]);
    // two rubrics that both have a "MUST 1" are scored separately: one answer cannot satisfy both
    fs.writeFileSync(path.join(repo, "skills", "security-fix", "RUBRIC.md"), "- MUST 1. own line\n- MUST S1. security line\n");
    const both = rubricForType(repo, idx as never, "security-fix")!;
    assert.deepEqual(both.lines.map((l) => l.id), ["loop-fix MUST 1", "MUST 1", "MUST S1"]);
    const oneAnswer = scoreAgainstRubric("B", both.lines, parseRubricAnswers([{ line: "MUST 1", result: "pass", evidence: "opened x" }, { line: "MUST S1", result: "pass", evidence: "ran y" }]));
    assert.deepEqual(oneAnswer.unscored, ["loop-fix MUST 1"], "the answer for MUST 1 does not count for the required type's MUST 1");
    assert.equal(rubricForType(repo, idx as never, "no-such"), null);
  });
});

describe("end to end: the real gate, packs on, a fake Claude that grades A but misses a MUST line", () => {
  it("the verdict is capped to C, sent back, and the per-line result is stored with the verdict", async () => {
    const hermes = tmp("rl-e2e-h-");
    const repo = tmp("rl-e2e-r-");
    const sh = (...a: string[]) => execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...a], { cwd: repo, encoding: "utf8" }).trim();
    sh("init", "-q", "-b", "main", ".");
    fs.mkdirSync(path.join(repo, "RickVault", "07 Knowledge", "Skills"), { recursive: true });
    fs.writeFileSync(path.join(repo, "RickVault", "07 Knowledge", "Skills", "inspection-rubric.md"), "# rubric\n");
    fs.mkdirSync(path.join(repo, "skills", "activity-book"), { recursive: true });
    fs.writeFileSync(path.join(repo, "skills", "index.json"), JSON.stringify({ version: 1, types: { "activity-book": { title: "AB", roadmapItems: ["income-ab"], files: ["x"] } } }));
    fs.writeFileSync(path.join(repo, "skills", "activity-book", "SKILL.md"), "s");
    fs.writeFileSync(path.join(repo, "skills", "activity-book", "RUBRIC.md"), RUBRIC);
    fs.writeFileSync(path.join(repo, "a.ts"), "x\n");
    sh("add", "-A");
    sh("commit", "-qm", "c");
    const head = sh("rev-parse", "HEAD");
    fs.writeFileSync(path.join(hermes, "RICK_INSPECTOR.json"), JSON.stringify({ enabled: true }));
    fs.writeFileSync(path.join(hermes, "RICK_SKILL_PACKS.json"), JSON.stringify({ enabled: true }));
    let promptSeen = "";
    const runner: InspectorRunner = { id: "fake", run: async ({ prompt }) => { promptSeen = prompt; return { kind: "ok", text: verdictJson("A", all("pass").map((a) => (a.line === "MUST 2" ? { ...a, result: "miss", evidence: "page 3 is label-only" } : a))), model: "m", tokensIn: 1, tokensOut: 1, costUsd: 0, denials: [] }; } };
    const d = await inspectBeforeGate({ hermesHome: hermes, repoDir: repo, headSha: head, pr: 970, branch: "b", roadmapItem: "income-ab", taskText: "Build the book", prDescription: "d", changedFiles: ["a.ts"], redosSoFar: 0, runner });
    assert.match(promptSeen, /Score EACH of these lines/);
    assert.equal(d.kind, "send_back");
    if (d.kind !== "send_back") return;
    assert.equal(d.verdict.grade, "C");
    assert.equal(d.verdict.packType, "activity-book");
    assert.ok(d.verdict.rubric?.some((r) => r.line === "MUST 2" && r.result === "miss"));
    assert.match(d.notes, /Rubric MUST 2: page 3 is label-only/);
    const second = await inspectBeforeGate({ hermesHome: hermes, repoDir: repo, headSha: head, pr: 971, branch: "b", roadmapItem: "income-ab", taskText: "Build the book", prDescription: "d", changedFiles: ["a.ts"], redosSoFar: 1, runner });
    assert.equal(second.kind, "escalate", "the second fail stops the job and goes to Michael");
  });
});
