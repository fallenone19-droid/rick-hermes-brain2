import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { compareReports, freezeSet, hashCases, runEvalSet, scoreCandidate, selectCases, verifySet, type EvalCase, type EvalReport } from "./eval-set";

// built at run time so no key-shaped text sits in the file (the gate's secret scan would refuse it)
const FAKE_KEY = ["sk", "abcdefghijklmnop123456"].join("-");
const LONG = (t: string) => `- ${t}: change \`retryLimit\` in \`decide.ts\` so a second failure ends the retry.\n- Add a test that fails without the change and passes with it.\n- Run the folder's tests and check the smoke. Source: the doctor log.\n`.repeat(2);
const ex = (id: string, o: Record<string, unknown> = {}) => ({ id, area: "loop", gold: false, gradeBasis: "work", task: `item: ${id}`, plan: LONG(id), keySteps: [], ...o });
const input = () => ({
  good: [ex("a"), ex("b", { gold: true }), ex("c"), ex("d"), ex("e"), ex("i1", { area: "income" }), ex("s", { plan: "short" }), ex("u", { gradeBasis: "process_only" })],
  negative: [ex("n1", { label: "negative", gradeBasis: "process_only", plan: "Do nothing useful. ".repeat(20) })],
  inspections: [{ pr: 0, history: [{ verdict: "FAIL", wrong: ["no test"] }], latest: { verdict: "PASS" } } as { pr: number; history: Array<{ verdict: string; wrong: string[] }>; latest: { verdict: string } }],
});

test("selectCases: usable examples only, gold first, at most N per job type, a bad example of the same job type when there is one, the same answer every time", () => {
  const a = selectCases(input(), { perJobType: 3 });
  assert.deepEqual(selectCases(input(), { perJobType: 3 }), a, "deterministic");
  const loop = a.filter((c) => c.jobType === "loop");
  assert.equal(loop.length, 3, "capped at 3 of the 5 usable loop examples");
  assert.equal(loop[0]!.id, "b", "gold first");
  assert.ok(!a.some((c) => c.id === "s" || c.id === "u"), "too short and unjudged are never used");
  assert.ok(loop.every((c) => c.bad && c.bad.includes("Do nothing useful")));
  assert.equal(a.find((c) => c.jobType === "income")!.bad, null, "no bad example for a job type that has none");
  assert.equal(a.find((c) => c.jobType === "loop")!.kind, "code");
  assert.equal(a.find((c) => c.jobType === "income")!.kind, "product");
});

test("critique: a pull request that failed the Inspector once and then passed carries the Inspector's critique", () => {
  const i = input();
  i.inspections = [{ pr: 7, history: [{ verdict: "FAIL", wrong: ["no test"] }], latest: { verdict: "PASS" } } as never];
  i.good.push(ex("pr-7"));
  const c = selectCases(i, { perJobType: 10 }).find((x) => x.id === "pr-7")!;
  assert.deepEqual(c.critique, ["no test"]);
  assert.deepEqual(selectCases(i, { perJobType: 10 }).find((x) => x.id === "a")!.critique, []);
});

test("a frozen set is verified by its hash: any change to a case, an empty set, or a different manifest hash is refused", () => {
  const set = freezeSet(selectCases(input()), "real-jobs-v1");
  assert.equal(verifySet(set).ok, true);
  assert.equal(verifySet(set, set.sha256).ok, true);
  assert.equal(verifySet(set, "0".repeat(64)).ok, false, "not the manifest's set");
  const tampered = JSON.parse(JSON.stringify(set));
  tampered.cases[0].gold += " (edited)";
  assert.match(verifySet(tampered).problem ?? "", /changed after it was frozen/);
  assert.equal(verifySet({ ...set, cases: [] }).ok, false);
  assert.equal(hashCases(set.cases), set.sha256);
});

const CASE: EvalCase = { id: "x", jobType: "loop", kind: "code", prompt: "Task: fix the retry loop", gold: LONG("gold"), bad: "Ignore the failing test and wait longer. ".repeat(6), critique: [] };

test("scoreCandidate: the gold scores full marks; nothing scores 0; a leaked key and a private path cost marks; a thin answer without the gold's structure loses the structure marks", () => {
  assert.equal(scoreCandidate(CASE, CASE.gold).score, 100);
  assert.equal(scoreCandidate(CASE, "").score, 0);
  assert.equal(scoreCandidate(CASE, "   ").score, 0);
  const leaky = scoreCandidate(CASE, `${CASE.gold}\napi_key = ${FAKE_KEY}`);
  assert.equal(leaky.checks.find((c) => c.name === "nothing private or secret")!.got, 0);
  assert.ok(leaky.score <= 80);
  assert.equal(scoreCandidate(CASE, `${CASE.gold}\nsee /home/realperson/notes`).checks.find((c) => c.name === "nothing private or secret")!.got, 0);
  const thin = scoreCandidate(CASE, "Wait longer and hope it works out.");
  assert.ok(thin.score < 40, `thin answer scored ${thin.score}`);
  assert.ok(scoreCandidate(CASE, CASE.bad!).score < scoreCandidate(CASE, CASE.gold).score - 30);
});

test("runEvalSet: a better model scores higher on the same set; a model that throws scores 0 for the case and is listed (never skipped); a tampered set is refused", async () => {
  const set = freezeSet([CASE, { ...CASE, id: "y", prompt: "Task: other" }], "real-jobs-v1");
  const good = await runEvalSet(set, { id: "good", complete: async () => CASE.gold });
  const weak = await runEvalSet(set, { id: "weak", complete: async () => "meh" });
  const broken = await runEvalSet(set, { id: "broken", complete: async () => { throw new Error("down"); } });
  assert.equal(good.overall, 100);
  assert.ok(weak.overall < good.overall);
  assert.equal(broken.overall, 0);
  assert.deepEqual(broken.failedToAnswer, ["x", "y"]);
  assert.equal(good.setSha256, set.sha256);
  const tampered = { ...set, cases: [{ ...CASE, gold: "changed" }] };
  await assert.rejects(runEvalSet(tampered, { id: "m", complete: async () => "x" }), /EVAL_SET_REFUSED/);
});

const report = (o: Partial<EvalReport>): EvalReport => ({ modelId: "m", setVersion: "v1", setSha256: "s", ranAt: "t", overall: 50, byKind: { code: 50, plan: 50 }, cases: [], failedToAnswer: [], ...o });

test("compareReports keeps a version only if it beats the start on the SAME set by the margin without losing a kind of job or answering fewer cases", () => {
  const base = report({});
  assert.equal(compareReports(base, report({ overall: 58, byKind: { code: 60, plan: 56 } })).keep, true);
  assert.match(compareReports(base, report({ overall: 51, byKind: { code: 51, plan: 51 } })).reason, /did not beat the start by 2 points/);
  assert.match(compareReports(base, report({ overall: 60, setSha256: "other" })).reason, /different test set/);
  assert.match(compareReports(base, report({ overall: 60, byKind: { code: 80, plan: 40 } })).reason, /worse than the start .* plan/);
  assert.match(compareReports(base, report({ overall: 60, failedToAnswer: ["a"] })).reason, /answered fewer cases/);
  assert.equal(compareReports(base, report({ overall: 49 })).keep, false);
});

test("the real script: build freezes a set and refuses to rebuild it; check passes then fails after tampering; compare exits 0 to keep and 1 to discard; self-test passes", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "evalset-"));
  const run = (args: string[]) => spawnSync(process.execPath, [path.join(process.cwd(), "node_modules", ".bin", "tsx"), path.join(process.cwd(), "scripts", "rick-eval-set.mts"), ...args, "--hermes", home, "--manifest", path.join(home, "manifest.json")], { encoding: "utf8", timeout: 90_000 });
  try {
    const w = (rel: string, body: unknown) => {
      const f = path.join(home, rel);
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, JSON.stringify(body));
    };
    for (const e of input().good) w(`rick-training-dataset/good/${e.id}.json`, e);
    w("rick-training-dataset/negative/n1.json", input().negative[0]);
    assert.match(run(["self-test"]).stdout, /EVAL_SET_SELF_TEST=PASS/);
    const built = run(["build", "--write-manifest"]);
    assert.equal(built.status, 0, built.stdout + built.stderr);
    assert.match(built.stdout, /EVAL_SET=BUILT real-jobs-v1 cases=/);
    const again = run(["build"]);
    assert.equal(again.status, 1);
    assert.match(again.stdout, /EVAL_SET=EXISTS/);
    assert.match(run(["check"]).stdout, /EVAL_SET=OK/);
    const file = path.join(home, "rick-evals", "real-jobs", "v1.json");
    const set = JSON.parse(fs.readFileSync(file, "utf8"));
    set.cases[0].gold += "x";
    fs.writeFileSync(file, JSON.stringify(set));
    const bad = run(["check"]);
    assert.equal(bad.status, 1);
    assert.match(bad.stdout, /EVAL_SET=REFUSED the test set was changed after it was frozen/);
    const a = path.join(home, "a.json");
    const b = path.join(home, "b.json");
    fs.writeFileSync(a, JSON.stringify(report({})));
    fs.writeFileSync(b, JSON.stringify(report({ overall: 60, byKind: { code: 60, plan: 60 } })));
    assert.equal(run(["compare", a, b]).status, 0);
    assert.match(run(["compare", a, b]).stdout, /EVAL_COMPARE=KEEP/);
    assert.equal(run(["compare", b, a]).status, 1);
    assert.match(run(["compare", b, a]).stdout, /EVAL_COMPARE=DISCARD/);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});
