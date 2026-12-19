import assert from "node:assert";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { buildTaskText, type BuildTurnResult } from "./builder";
import { describePipeline, extractJson, REVIEW_ANDROID_NOTE, reviewBuild, parsePlan, parseReview, PIPELINE_MAX_STEPS, PLAN_FILE, planBuild, renderPlan, reviewFixInstruction, runPipeline, stepInstruction, type Ask } from "./pipeline";

const okResult = (o: Partial<Extract<BuildTurnResult, { ok: true }>> = {}): Extract<BuildTurnResult, { ok: true }> => ({ ok: true, exitCode: 0, timedOut: false, filesChanged: [{ status: "A", path: "index.html" }], addedLines: 10, tail: "", commitSha: "abc", testCmd: "npm test", testsPassed: true, testTail: null, repairTurns: 0, ...o });
const repo = (files: Record<string, string> = { "README.md": "# x\n" }) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "pipe-"));
  for (const [f, c] of Object.entries(files)) fs.writeFileSync(path.join(d, f), c);
  execFileSync("git", ["init", "-q"], { cwd: d });
  execFileSync("git", ["add", "-A"], { cwd: d });
  execFileSync("git", ["-c", "user.email=a@b", "-c", "user.name=t", "commit", "-qm", "x"], { cwd: d });
  return d;
};
const PLAN2 = JSON.stringify({ kind: "web", summary: "A todo app", requirements: ["adds items", "removes items"], assumptions: ["no login"], steps: [{ title: "logic", instruction: "write the list logic" }, { title: "screen", instruction: "write the page" }] });

test("extractJson handles fenced and padded model text and returns null for junk", () => {
  assert.deepStrictEqual(extractJson('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepStrictEqual(extractJson('Sure! here: {"a":{"b":2}} hope it helps'), { a: { b: 2 } });
  assert.strictEqual(extractJson("no json here"), null);
  assert.strictEqual(extractJson("{broken"), null);
});

test("parsePlan keeps a good plan, caps steps, defaults kind to web, and rejects a plan without steps", () => {
  const p = parsePlan(PLAN2)!;
  assert.strictEqual(p.steps.length, 2);
  assert.strictEqual(p.kind, "web");
  assert.deepStrictEqual(p.assumptions, ["no login"]);
  const many = parsePlan(JSON.stringify({ kind: "code", steps: Array.from({ length: 9 }, (_, i) => ({ title: `t${i}`, instruction: `do ${i}` })) }))!;
  assert.strictEqual(many.steps.length, PIPELINE_MAX_STEPS);
  assert.strictEqual(many.kind, "code");
  assert.strictEqual(parsePlan(JSON.stringify({ kind: "web", steps: [] })), null);
  assert.strictEqual(parsePlan(JSON.stringify({ steps: [{ title: "x", instruction: "  " }] })), null);
  assert.strictEqual(parsePlan("lol"), null);
});

test("planBuild returns null (never throws) when the model call fails or answers nonsense", async () => {
  const boom: Ask = async () => { throw new Error("down"); };
  assert.strictEqual(await planBuild("x", boom), null);
  assert.strictEqual(await planBuild("x", async () => "I cannot"), null);
});

test("the review verdict comes from the defects, not from what the model claimed", () => {
  assert.strictEqual(parseReview('{"verdict":"fix","defects":[{"severity":"minor","what":"naming"}]}')!.verdict, "ok");
  assert.strictEqual(parseReview('{"verdict":"ok","defects":[{"severity":"major","what":"adds wrong"}]}')!.verdict, "fix");
  assert.strictEqual(parseReview("nope"), null);
  assert.match(reviewFixInstruction(parseReview('{"defects":[{"severity":"major","what":"adds wrong","fix":"use +"},{"severity":"minor","what":"style"}]}')!), /1\. adds wrong \(suggested fix: use \+\)/);
});

test("stepInstruction: one step is the request plus the spec; several steps say which one to do now", () => {
  const one = parsePlan(JSON.stringify({ kind: "web", requirements: ["r1"], steps: [{ title: "all", instruction: "everything" }] }))!;
  assert.match(stepInstruction("build X", one, 0), /^build X[\s\S]*- r1/);
  assert.doesNotMatch(stepInstruction("build X", one, 0), /Do ONLY step/);
  const two = parsePlan(PLAN2)!;
  assert.match(stepInstruction("build X", two, 1), /Do ONLY step 2 now: write the page/);
  assert.match(stepInstruction("build X", two, 0), /1\) logic; 2\) screen/);
});

test("kind code leaves out the web-app rules; kind web keeps them", () => {
  assert.doesNotMatch(buildTaskText("write slugify", false, "code"), /index\.html|acceptance\.json/);
  assert.match(buildTaskText("write slugify", false, "code"), /node --test/);
  assert.match(buildTaskText("write slugify", false, "web"), /index\.html/);
  assert.match(buildTaskText("write slugify"), /acceptance\.json/);
});

test("runPipeline: plans, writes PLAN.md, builds each step with its own instruction, then reviews", async () => {
  const d = repo();
  try {
    const calls: Array<{ instruction: string; kind?: string }> = [];
    const asked: string[] = [];
    const ask: Ask = async (sys, user) => { asked.push(sys.slice(0, 20)); return sys.includes("planner") ? PLAN2 : '{"verdict":"ok","defects":[]}'; };
    const build = async (o: { instruction: string; kind?: string }) => { calls.push({ instruction: o.instruction, kind: o.kind }); fs.writeFileSync(path.join(d, "index.html"), "<p>built</p>"); return okResult({ repairTurns: 1 }); };
    const r = await runPipeline({ repoPath: d, jobsRepoRoot: path.dirname(d), instruction: "build a todo app" }, { ask, build: build as never, checkAcceptance: () => ({ status: "none", reason: "x" }) });
    assert.strictEqual(r.result.ok, true);
    assert.strictEqual(calls.length, 2);
    assert.match(calls[0]!.instruction, /Do ONLY step 1/);
    assert.match(calls[1]!.instruction, /Do ONLY step 2/);
    assert.strictEqual(calls[0]!.kind, "web");
    assert.ok(fs.readFileSync(path.join(d, PLAN_FILE), "utf8").includes("no login"));
    assert.strictEqual(r.pipeline.planned, true);
    assert.strictEqual(r.pipeline.reviewed, true);
    assert.strictEqual(r.pipeline.fixTurn, false);
    assert.strictEqual(r.result.ok && r.result.repairTurns, 2);
    assert.match(describePipeline(r.pipeline), /planned it as 2 steps.*no problems.*no login/);
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

test("runPipeline: a major defect gets exactly one fix turn and the review is not repeated", async () => {
  const d = repo();
  try {
    let reviews = 0;
    const calls: string[] = [];
    const ask: Ask = async (sys) => { if (sys.includes("planner")) return JSON.stringify({ kind: "code", steps: [{ title: "a", instruction: "do a" }] }); reviews++; return '{"defects":[{"severity":"major","what":"empty input crashes","fix":"guard it"}]}'; };
    const build = async (o: { instruction: string }) => { calls.push(o.instruction); fs.writeFileSync(path.join(d, "solution.js"), "module.exports={}"); return okResult(); };
    const r = await runPipeline({ repoPath: d, jobsRepoRoot: path.dirname(d), instruction: "write f" }, { ask, build: build as never, checkAcceptance: () => ({ status: "none", reason: "x" }) });
    assert.strictEqual(reviews, 1);
    assert.strictEqual(calls.length, 2);
    assert.match(calls[1]!, /empty input crashes/);
    assert.strictEqual(r.pipeline.fixTurn, true);
    assert.strictEqual(r.pipeline.majorDefects, 1);
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

test("describePipeline does not claim a fix that did not happen", () => {
  const base = { planned: true, kind: "web" as const, steps: 1, assumptions: [], reviewed: true, defectsFound: 1, majorDefects: 1, fixTurn: true };
  assert.match(describePipeline({ ...base, fixApplied: true }), /and I fixed it/);
  assert.match(describePipeline({ ...base, fixApplied: false }), /tried to fix it but the fix did not build or pass its checks/);
  assert.doesNotMatch(describePipeline({ ...base, fixApplied: false }), /and I fixed it/);
});

test("runPipeline: fixApplied is true only when the fix turn's own checks pass", async () => {
  for (const [fixResult, expected] of [[okResult({ testsPassed: true }), true], [okResult({ testsPassed: false }), false], [({ ok: false, refusalReason: "timeout", detail: "x" } as unknown as BuildTurnResult), false]] as const) {
    const d = repo();
    try {
      let n = 0;
      const ask: Ask = async (sys) => (sys.includes("planner") ? "garbage" : '{"defects":[{"severity":"major","what":"x"}]}');
      const build = async () => { if (++n === 1) { fs.writeFileSync(path.join(d, "index.html"), "<p>x</p>"); return okResult(); } return fixResult; };
      const r = await runPipeline({ repoPath: d, jobsRepoRoot: path.dirname(d), instruction: "go" }, { ask, build: build as never, checkAcceptance: () => ({ status: "none", reason: "x" }) });
      assert.strictEqual(r.pipeline.fixApplied, expected);
    } finally {
      fs.rmSync(d, { recursive: true, force: true });
    }
  }
});

test("runPipeline: a failed fix turn keeps the working build", async () => {
  const d = repo();
  try {
    fs.writeFileSync(path.join(d, "index.html"), "<p>x</p>");
    let n = 0;
    const ask: Ask = async (sys) => (sys.includes("planner") ? "garbage" : '{"defects":[{"severity":"major","what":"x"}]}');
    const build = async () => (++n === 1 ? okResult() : ({ ok: false, refusalReason: "timeout", detail: "slow" } as unknown as BuildTurnResult));
    const r = await runPipeline({ repoPath: d, jobsRepoRoot: path.dirname(d), instruction: "go" }, { ask, build: build as never, checkAcceptance: () => ({ status: "none", reason: "x" }) });
    assert.strictEqual(r.result.ok, true);
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

test("runPipeline: when the planner fails it is a plain one-step build; when a step fails the build stops and says where", async () => {
  const d = repo();
  try {
    const calls: string[] = [];
    const ask: Ask = async () => { throw new Error("down"); };
    const ok = async (o: { instruction: string }) => { calls.push(o.instruction); return okResult(); };
    const r = await runPipeline({ repoPath: d, jobsRepoRoot: path.dirname(d), instruction: "plain request" }, { ask, build: ok as never, checkAcceptance: () => ({ status: "none", reason: "x" }) });
    assert.deepStrictEqual(calls, ["plain request"]);
    assert.strictEqual(r.pipeline.planned, false);
    assert.strictEqual(r.pipeline.reviewed, false);
    assert.ok(!fs.existsSync(path.join(d, PLAN_FILE)));

    let n = 0;
    const ask2: Ask = async () => PLAN2;
    const flaky = async () => (++n === 1 ? okResult() : ({ ok: false, refusalReason: "timeout", detail: "slow" } as unknown as BuildTurnResult));
    const r2 = await runPipeline({ repoPath: repo(), jobsRepoRoot: os.tmpdir(), instruction: "x" }, { ask: ask2, build: flaky as never, checkAcceptance: () => ({ status: "none", reason: "x" }) });
    assert.match(r2.pipeline.stoppedAt ?? "", /step 2 of 2 \(screen\)/);
    assert.strictEqual(r2.result.ok, true); // step 1's work is kept
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

test("runPipeline: a step whose checks still fail stops the build instead of stacking more on it, and skips the review", async () => {
  const d = repo();
  try {
    let reviews = 0;
    const ask: Ask = async (sys) => { if (sys.includes("planner")) return PLAN2; reviews++; return "{}"; };
    const bad = async () => okResult({ testsPassed: false });
    const calls: number[] = [];
    const counted = async (...a: unknown[]) => { calls.push(1); return (bad as never as (...x: unknown[]) => unknown)(...a); };
    const r = await runPipeline({ repoPath: d, jobsRepoRoot: path.dirname(d), instruction: "x" }, { ask, build: counted as never, checkAcceptance: () => ({ status: "none", reason: "x" }) });
    assert.strictEqual(calls.length, 1);
    assert.strictEqual(reviews, 0);
    assert.match(r.pipeline.stoppedAt ?? "", /checks still fail/);
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

test("runPipeline: an existing project (a follow-up) is not re-planned but is reviewed", async () => {
  const d = repo();
  try {
    fs.writeFileSync(path.join(d, "index.html"), "<p>x</p>");
    fs.writeFileSync(path.join(d, "app.js"), "var a=1;");
    const systems: string[] = [];
    const ask: Ask = async (sys) => { systems.push(sys.includes("planner") ? "plan" : "review"); return '{"defects":[]}'; };
    const calls: string[] = [];
    const build = async (o: { instruction: string }) => { calls.push(o.instruction); return okResult(); };
    await runPipeline({ repoPath: d, jobsRepoRoot: path.dirname(d), instruction: "add a reset button" }, { ask, build: build as never, checkAcceptance: () => ({ status: "none", reason: "x" }) });
    assert.deepStrictEqual(systems, ["review"]);
    assert.deepStrictEqual(calls, ["add a reset button"]);
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

test("renderPlan lists the request, requirements, assumptions and numbered steps", () => {
  const md = renderPlan("build X", parsePlan(PLAN2)!);
  assert.match(md, /## Assumptions made for you\n- no login/);
  assert.match(md, /1\. \*\*logic\*\*: write the list logic/);
});

test("the reviewer judges the look of an Android app (design kit, spacing, empty state, AppPreview) and not of anything else", async () => {
  const seen: string[] = [];
  const ask: Ask = async (system) => {
    seen.push(system);
    return '{"verdict":"ok","defects":[]}';
  };
  const android = repo({ "README.md": "# x\n", "settings.gradle.kts": "include(\":app\")\n", "Main.kt": "fun main() {}\n" });
  fs.mkdirSync(path.join(android, "app"), { recursive: true });
  fs.writeFileSync(path.join(android, "app", "build.gradle.kts"), "plugins {}\n");
  const web = repo({ "README.md": "# x\n", "index.html": "<p>hi</p>\n" });
  try {
    await reviewBuild({ repoPath: android, request: "a habit app", plan: null, result: okResult(), ask });
    await reviewBuild({ repoPath: web, request: "a page", plan: null, result: okResult(), ask });
    assert.ok(seen[0]!.includes(REVIEW_ANDROID_NOTE), "Android project: look rules added");
    assert.match(REVIEW_ANDROID_NOTE, /AppTheme\.kt/);
    assert.match(REVIEW_ANDROID_NOTE, /AppPreview\(\)/);
    assert.ok(!seen[1]!.includes(REVIEW_ANDROID_NOTE), "a web project is reviewed as before");
  } finally {
    fs.rmSync(android, { recursive: true, force: true });
    fs.rmSync(web, { recursive: true, force: true });
  }
});
