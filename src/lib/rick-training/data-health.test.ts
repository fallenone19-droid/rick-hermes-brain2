import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { dataHealth, loadHealthInput, MIN_PLAN_CHARS, renderHealthMarkdown } from "./data-health";

const LONG = "A".repeat(MIN_PLAN_CHARS + 5);
function home(files: Record<string, unknown | string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "train-health-"));
  for (const [rel, body] of Object.entries(files)) {
    const file = path.join(dir, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, typeof body === "string" ? body : JSON.stringify(body));
  }
  return dir;
}
const ex = (o: Record<string, unknown>) => ({ label: "good", gold: false, gradeBasis: "work", area: "loop", plan: LONG, ...o });
const insp = (verdicts: string[], extra: Record<string, unknown> = {}) => ({
  history: verdicts.slice(0, -1).map((v) => ({ verdict: v, wrong: v === "FAIL" ? ["something was wrong"] : [], packType: "loop-fix" })),
  latest: { verdict: verdicts[verdicts.length - 1], wrong: [], ...extra },
});

test("counts examples by job type: usable needs real inspection AND enough plan text; gold counts; unjudged and too-short are named", () => {
  const dir = home({
    "rick-training-dataset/good/a.json": ex({ id: "a", gold: true }),
    "rick-training-dataset/good/b.json": ex({ id: "b", plan: "short" }),
    "rick-training-dataset/good/c.json": ex({ id: "c", gradeBasis: "process_only" }),
    "rick-training-dataset/good/d.json": ex({ id: "d", area: "income" }),
    "rick-training-dataset/negative/e.json": ex({ id: "e", label: "negative", gradeBasis: "process_only" }),
  });
  try {
    const r = dataHealth(loadHealthInput(dir));
    assert.deepEqual(r.totals, { examples: 5, good: 4, negative: 1, gold: 1, usable: 2, tooShort: 1, unjudged: 1 });
    const loop = r.byJobType.find((j) => j.jobType === "loop")!;
    assert.deepEqual({ good: loop.good, usable: loop.usable, gold: loop.gold, negative: loop.negative }, { good: 3, usable: 1, gold: 1, negative: 1 });
    assert.equal(r.byJobType.find((j) => j.jobType === "income")!.usable, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("fail-then-pass pairs: FAIL then PASS counts once per pull request (with its critique); FAIL only and PASS only do not", () => {
  const dir = home({
    "rick-inspections/pr-1.json": insp(["FAIL", "FAIL", "PASS"]),
    "rick-inspections/pr-2.json": insp(["PASS"]),
    "rick-inspections/pr-3.json": insp(["FAIL", "FAIL"]),
    "rick-inspections/pr-4.json": insp(["PASS", "FAIL"]),
    "rick-inspections/pr-5.json": { history: [{ verdict: "FAIL", wrong: [] }], latest: { verdict: "PASS" } },
    "rick-inspections/notes.json": { ignored: true },
  });
  try {
    const r = dataHealth(loadHealthInput(dir));
    assert.equal(r.pairs.prsWithFailThenPass, 2, "pr-1 and pr-5");
    assert.equal(r.pairs.withCritique, 1, "only pr-1's failed try carries a critique");
    assert.equal(r.pairs.failedNeverPassed, 2, "pr-3 and pr-4 failed and never passed afterwards");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("scrub refusals are counted and grouped by reason", () => {
  const dir = home({ "rick-training-dataset/refused.json": { refusals: [{ pr: 1, reason: "r1" }, { pr: 2, reason: "r1" }, { pr: 3, reason: "r2" }] } });
  try {
    const r = dataHealth(loadHealthInput(dir));
    assert.deepEqual(r.refused, { total: 3, reasons: [{ reason: "r1", count: 2 }, { reason: "r2", count: 1 }] });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a missing dataset is not a crash and is not 'ready'; a corrupt file is listed and also blocks 'ready'", () => {
  const empty = home({});
  const corrupt = home({ "rick-training-dataset/good/x.json": "{not json", "rick-inspections/pr-9.json": "{nope" });
  try {
    const none = dataHealth(loadHealthInput(empty));
    assert.equal(none.totals.examples, 0);
    assert.equal(none.ready.enough, false);
    const bad = dataHealth(loadHealthInput(corrupt));
    assert.deepEqual(bad.unreadable.sort(), [path.join("good", "x.json"), path.join("rick-inspections", "pr-9.json")].sort());
    assert.ok(bad.ready.missing.some((m) => /could not be read/.test(m)));
  } finally {
    fs.rmSync(empty, { recursive: true, force: true });
    fs.rmSync(corrupt, { recursive: true, force: true });
  }
});

test("'enough' needs usable examples, pairs AND every job type covered; one missing thing keeps the answer NOT YET and names it", () => {
  const goods: Record<string, unknown> = {};
  for (let i = 0; i < 320; i++) goods[`rick-training-dataset/good/g${i}.json`] = ex({ id: `g${i}`, area: i % 2 ? "loop" : "income" });
  const pairs: Record<string, unknown> = {};
  for (let i = 0; i < 100; i++) pairs[`rick-inspections/pr-${i + 1}.json`] = insp(["FAIL", "PASS"]);
  const full = home({ ...goods, ...pairs });
  const noPairs = home(goods);
  try {
    assert.equal(dataHealth(loadHealthInput(full)).ready.enough, true);
    const r = dataHealth(loadHealthInput(noPairs));
    assert.equal(r.ready.enough, false);
    assert.ok(r.ready.missing.some((m) => /fail-then-pass pairs/.test(m)));
  } finally {
    fs.rmSync(full, { recursive: true, force: true });
    fs.rmSync(noPairs, { recursive: true, force: true });
  }
});

test("the plain-English report says YES/NOT YET and what is missing, and never prints example text", () => {
  const dir = home({ "rick-training-dataset/good/a.json": ex({ id: "a", plan: `SECRET-PLAN-TEXT ${LONG}`, task: "SECRET-TASK-TEXT" }) });
  try {
    const md = renderHealthMarkdown(dataHealth(loadHealthInput(dir)));
    assert.match(md, /first small fine-tune on the 3090s\? NOT YET/);
    assert.match(md, /What is missing/);
    assert.doesNotMatch(md, /SECRET-(PLAN|TASK)-TEXT/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the real script on a real folder prints the counts and the answer and writes the report", () => {
  const dir = home({ "rick-training-dataset/good/a.json": ex({ id: "a" }), "rick-inspections/pr-1.json": insp(["FAIL", "PASS"]) });
  const out = path.join(dir, "report.md");
  try {
    const r = spawnSync(process.execPath, [path.join(process.cwd(), "node_modules", ".bin", "tsx"), path.join(process.cwd(), "scripts", "rick-training-data-health.mts"), "--hermes", dir, "--out", out], { encoding: "utf8", timeout: 60_000 });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /TRAINING_DATA_EXAMPLES=1 GOOD=1 USABLE=1 GOLD=0 PAIRS=1 REFUSED=0/);
    assert.match(r.stdout, /TRAINING_DATA_READY=NO/);
    assert.match(fs.readFileSync(out, "utf8"), /# TRAINING DATA HEALTH/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
