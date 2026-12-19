import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { BENCHMARK_TASKS } from "./index";
import { runOracle } from "./oracles";
import { renderReport, runOneTask, summarize, type TaskRecord } from "./run";

const rec = (o: Partial<TaskRecord>): TaskRecord => ({ id: "x", group: "js", tier: 1, startedAt: "2026-12-18T00:00:00Z", seconds: 1, built: true, refusal: null, filesChanged: 1, repairTurns: 0, ownTestsPassed: null, ownAcceptance: null, hiddenPassed: false, hiddenSkipped: false, hiddenDetail: "", ...o });
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "bench-test-"));

test("there are 30 tier-1 tasks (10 per group), 10 tier-2 web tasks and 9 tier-3 Android tasks (3 of them held out), unique ids, and each names the file its check reads", () => {
  assert.strictEqual(BENCHMARK_TASKS.length, 49);
  assert.strictEqual(new Set(BENCHMARK_TASKS.map((t) => t.id)).size, 49);
  for (const g of ["web", "js", "kotlin"]) assert.strictEqual(BENCHMARK_TASKS.filter((t) => t.group === g && t.tier === 1).length, 10);
  assert.strictEqual(BENCHMARK_TASKS.filter((t) => t.tier === 2).length, 10);
  assert.strictEqual(BENCHMARK_TASKS.filter((t) => t.tier === 3 && t.group === "android").length, 9);
  assert.strictEqual(BENCHMARK_TASKS.filter((t) => t.followUp).length, 2);
  for (const t of BENCHMARK_TASKS) {
    assert.ok(Object.keys(t.reference).length > 0, t.id);
    if (t.group === "js") assert.match(t.prompt, /solution\.js/);
    if (t.group === "kotlin") assert.match(t.prompt, /Solution\.kt/);
    if (t.group === "web") assert.match(t.prompt, /index\.html/);
    if (t.group === "android") assert.match(t.prompt, /Android app/);
  }
});

test("the hidden check is not shown to the model: no oracle text appears in any prompt", () => {
  for (const t of BENCHMARK_TASKS) {
    if (t.oracle.kind === "js") assert.ok(!t.prompt.includes("assert.strictEqual"), t.id);
    if (t.oracle.kind === "kotlin") assert.ok(!t.prompt.includes("assertEquals"), t.id);
  }
});

test("js oracle: the reference passes, a wrong answer fails, a missing file fails", async () => {
  const t = BENCHMARK_TASKS.find((x) => x.id === "js-brackets")!;
  const good = tmp(), bad = tmp(), none = tmp();
  try {
    fs.writeFileSync(path.join(good, "solution.js"), t.reference["solution.js"]!);
    fs.writeFileSync(path.join(bad, "solution.js"), "module.exports={isBalanced:()=>true};");
    assert.strictEqual((await runOracle(t, good)).passed, true);
    assert.strictEqual((await runOracle(t, bad)).passed, false);
    const n = await runOracle(t, none);
    assert.strictEqual(n.passed, false);
    assert.ok(!n.skipped);
  } finally {
    for (const d of [good, bad, none]) fs.rmSync(d, { recursive: true, force: true });
  }
});

test("the oracle never changes the model's project (it checks a copy)", async () => {
  const t = BENCHMARK_TASKS.find((x) => x.id === "js-slugify")!;
  const d = tmp();
  try {
    fs.writeFileSync(path.join(d, "solution.js"), t.reference["solution.js"]!);
    await runOracle(t, d);
    assert.deepStrictEqual(fs.readdirSync(d), ["solution.js"]);
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

test("kotlin oracle: reference passes, code that does not compile fails with a reason, wrong logic fails (skipped if no toolchain)", async (ctx) => {
  const t = BENCHMARK_TASKS.find((x) => x.id === "kt-fizzbuzz")!;
  const good = tmp(), broken = tmp(), wrong = tmp();
  try {
    fs.writeFileSync(path.join(good, "Solution.kt"), t.reference["Solution.kt"]!);
    const g = await runOracle(t, good);
    if (g.skipped) return ctx.skip(g.detail);
    assert.strictEqual(g.passed, true, g.detail);
    fs.writeFileSync(path.join(broken, "Solution.kt"), "package bench\nfun fizzBuzz(n: Int): List<String> = oops(");
    const b = await runOracle(t, broken);
    assert.strictEqual(b.passed, false);
    assert.match(b.detail, /compile/);
    fs.writeFileSync(path.join(wrong, "Solution.kt"), "package bench\nfun fizzBuzz(n: Int): List<String> = (1..n).map { it.toString() }");
    assert.strictEqual((await runOracle(t, wrong)).passed, false);
  } finally {
    for (const d of [good, broken, wrong]) fs.rmSync(d, { recursive: true, force: true });
  }
});

test("a model's own test file does not stand in for the hidden check (kotlin)", async (ctx) => {
  const t = BENCHMARK_TASKS.find((x) => x.id === "kt-fizzbuzz")!;
  const d = tmp();
  try {
    fs.writeFileSync(path.join(d, "Solution.kt"), "package bench\nfun fizzBuzz(n: Int): List<String> = emptyList()");
    fs.writeFileSync(path.join(d, "SolutionTest.kt"), "package bench\nimport org.junit.Test\nclass SolutionTest { @Test fun t() {} }");
    const r = await runOracle(t, d);
    if (r.skipped) return ctx.skip(r.detail);
    assert.strictEqual(r.passed, false);
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

test("runOneTask: records a build that the hidden check rejects, and a build that never finished", async () => {
  const t = BENCHMARK_TASKS[10]!;
  const root = tmp();
  try {
    const okBuild = async () => ({ ok: true as const, exitCode: 0, timedOut: false, filesChanged: [{ status: "A", path: "solution.js" }], addedLines: 3, tail: "", commitSha: "abc", testCmd: "npm test", testsPassed: true, testTail: null, repairTurns: 1 });
    const r1 = await runOneTask(t, { rootDir: root }, { build: okBuild as never, judge: async () => ({ passed: false, detail: "wrong on empty input" }) });
    assert.strictEqual(r1.built, true);
    assert.strictEqual(r1.hiddenPassed, false);
    assert.strictEqual(r1.ownTestsPassed, true);
    assert.strictEqual(r1.repairTurns, 1);
    const bad = async () => ({ ok: false as const, refusalReason: "timeout" as never, detail: "took too long" });
    const r2 = await runOneTask(t, { rootDir: root }, { build: bad as never, judge: async () => ({ passed: false, detail: "no solution.js was written" }) });
    assert.strictEqual(r2.built, false);
    assert.match(r2.refusal ?? "", /took too long/);
    const boom = async () => { throw new Error("kaboom"); };
    const r3 = await runOneTask(t, { rootDir: root }, { build: boom as never, judge: async () => ({ passed: false, detail: "x" }) });
    assert.match(r3.refusal ?? "", /kaboom/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("a skipped (not judged) task is never counted as a pass, and does not lower the pass rate", () => {
  const s = summarize([rec({ hiddenPassed: true }), rec({ hiddenPassed: false }), rec({ hiddenSkipped: true })]);
  assert.strictEqual(s.total.passed, 1);
  assert.strictEqual(s.total.skipped, 1);
  assert.strictEqual(s.total.passRate, 0.5);
  assert.strictEqual(summarize([rec({ hiddenSkipped: true })]).total.passRate, null);
});

test("self-check fooled counts builds whose own checks said fine but the hidden check failed", () => {
  const s = summarize([
    rec({ ownTestsPassed: true }),
    rec({ ownAcceptance: "passed" }),
    rec({ ownTestsPassed: null }),
    rec({ ownTestsPassed: true, hiddenPassed: true }),
    rec({ ownTestsPassed: true, built: false }),
  ]);
  assert.strictEqual(s.selfCheckFooled, 2);
});

test("the report states pass rates per group and the failure reasons", () => {
  const md = renderReport([rec({ id: "a", hiddenPassed: true }), rec({ id: "b", group: "kotlin", hiddenDetail: "did not compile: x | y" })], { model: "m", startedAt: "2026-12-18T00:00:00Z" });
  assert.match(md, /\| js \| 1 \| 1 \| 100% /);
  assert.match(md, /\| kotlin \| 1 \| 0 \| 0% /);
  assert.match(md, /\| b \| FAIL .*did not compile: x \/ y/);
});

test("runOneTask: a check that could not judge is recorded as not judged, never as a pass, even if it says passed", async () => {
  const t = BENCHMARK_TASKS[0]!;
  const root = tmp();
  try {
    const okBuild = async () => ({ ok: true as const, exitCode: 0, timedOut: false, filesChanged: [], addedLines: 0, tail: "", commitSha: null, testCmd: null, testsPassed: null, testTail: null });
    const r = await runOneTask(t, { rootDir: root }, { build: okBuild as never, judge: async () => ({ passed: true, skipped: true, detail: "no browser" }) });
    assert.strictEqual(r.hiddenPassed, false);
    assert.strictEqual(r.hiddenSkipped, true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("web oracle: the reference passes; a page with no behaviour fails; a button that does nothing fails; none of them are skipped", async (ctx) => {
  const t = BENCHMARK_TASKS.find((x) => x.id === "web-counter")!;
  const good = tmp(), blank = tmp(), dead = tmp(), none = tmp();
  try {
    fs.writeFileSync(path.join(good, "index.html"), t.reference["index.html"]!);
    const g = await runOracle(t, good);
    if (g.skipped) return ctx.skip(g.detail);
    assert.strictEqual(g.passed, true, g.detail);
    fs.writeFileSync(path.join(blank, "index.html"), "<!doctype html><html><body><p>hello</p></body></html>");
    fs.writeFileSync(path.join(dead, "index.html"), '<!doctype html><html><body><div id="count">0</div><button>+</button><button>-</button><button>Reset</button></body></html>');
    for (const d of [blank, dead]) {
      const r = await runOracle(t, d);
      assert.strictEqual(r.passed, false);
      assert.ok(!r.skipped, r.detail);
    }
    const n = await runOracle(t, none);
    assert.strictEqual(n.passed, false);
    assert.ok(!n.skipped);
  } finally {
    for (const d of [good, blank, dead, none]) fs.rmSync(d, { recursive: true, force: true });
  }
});

test("a follow-up task sends the second request to the same project, and a failed first build skips it", async () => {
  const t = BENCHMARK_TASKS.find((x) => x.id === "w2-todo-followup")!;
  const root = tmp();
  try {
    const seen: string[] = [];
    const ok = async (o: { instruction: string }) => { seen.push(o.instruction); return { ok: true as const, exitCode: 0, timedOut: false, filesChanged: [], addedLines: 0, tail: "", commitSha: null, testCmd: null, testsPassed: null, testTail: null, repairTurns: 1 }; };
    const r = await runOneTask(t, { rootDir: root }, { build: ok as never, judge: async () => ({ passed: true, detail: "" }) });
    assert.strictEqual(seen.length, 2);
    assert.strictEqual(seen[0], t.prompt);
    assert.strictEqual(seen[1], t.followUp);
    assert.strictEqual(r.repairTurns, 2);
    assert.strictEqual(r.tier, 2);
    const seen2: string[] = [];
    const bad = async (o: { instruction: string }) => { seen2.push(o.instruction); return { ok: false as const, refusalReason: "timeout" as never, detail: "x" }; };
    await runOneTask(t, { rootDir: root }, { build: bad as never, judge: async () => ({ passed: false, detail: "" }) });
    assert.strictEqual(seen2.length, 1);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("android oracle: the reference passes, the bare starter fails, the model's own passing test does not stand in for the hidden one (skipped without the toolchain)", async (ctx) => {
  const { androidBuildAvailable, seedAndroidTemplate } = await import("../rick-android/android");
  if (!androidBuildAvailable()) return ctx.skip("Android build tools or bubblewrap not available");
  const t = BENCHMARK_TASKS.find((x) => x.id === "a-tip")!;
  const logic = "app/src/main/kotlin/com/rickapp/app/Logic.kt";
  const good = tmp(), bare = tmp(), cheat = tmp();
  try {
    for (const d of [good, bare, cheat]) seedAndroidTemplate(d, { commit: false });
    fs.writeFileSync(path.join(good, logic), t.reference[logic]!);
    const g = await runOracle(t, good);
    if (g.skipped) return ctx.skip(g.detail);
    assert.strictEqual(g.passed, true, g.detail);
    const b = await runOracle(t, bare);
    assert.strictEqual(b.passed, false);
    assert.ok(!b.skipped);
    // wrong logic with a test of its own that passes: the hidden test replaces it and fails
    fs.writeFileSync(path.join(cheat, logic), "package com.rickapp.app\nfun totalWithTip(bill: Double, percent: Int): Double = bill\nfun perPerson(total: Double, people: Int): Double = total\n");
    fs.writeFileSync(path.join(cheat, "app/src/test/kotlin/com/rickapp/app/GreetingTest.kt"), "package com.rickapp.app\nimport org.junit.Assert.assertEquals\nimport org.junit.Test\nclass GreetingTest { @Test fun t() { assertEquals(100.0, totalWithTip(100.0, 20), 0.001) } }\n");
    const c = await runOracle(t, cheat);
    assert.strictEqual(c.passed, false);
    assert.ok(!c.skipped);
    // the model's project folder is left exactly as it was
    assert.ok(fs.readFileSync(path.join(cheat, "app/src/test/kotlin/com/rickapp/app/GreetingTest.kt"), "utf8").includes("assertEquals(100.0"));
  } finally {
    for (const d of [good, bare, cheat]) fs.rmSync(d, { recursive: true, force: true });
  }
});

test("the run script refuses an Android request when the tools are missing instead of building a web page", () => {
  const src = fs.readFileSync(new URL("../../../scripts/rick-job-builder-run.mts", import.meta.url), "utf8");
  assert.match(src, /\(wantsAndroid\(instruction\) \|\| detectProjectKind\(repoPath\) === "android"\) && !androidBuildAvailable\(\)/);
  assert.match(src, /nothing was built/);
});
