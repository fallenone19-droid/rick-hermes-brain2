import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { classifyTask } from "./task-classifier";
import { inferCapabilities, routeWorkerTask } from "./router";
import { ROUTING_CASES, type RoutingCase } from "./routing-cases";
import { cloneDefaultWorkers } from "./registry";

const label = (task: string) => { const r = classifyTask(task); return r.type === "GENERAL" ? "ASK" : r.type; };
const misses = (cases: RoutingCase[]) => cases.filter((c) => label(c.task) !== c.expect).map((c) => `${c.task} -> ${label(c.task)} (want ${c.expect})`);

test("the hand-written everyday tasks: at least 95% right and never confidently wrong; the rest are questions, not guesses", () => {
  assert.ok(ROUTING_CASES.length >= 50);
  const bad = misses(ROUTING_CASES);
  assert.ok(bad.length <= ROUTING_CASES.length * 0.05, `misses:\n${bad.join("\n")}`);
  assert.deepEqual(ROUTING_CASES.filter((c) => { const l = label(c.task); return l !== c.expect && l !== "ASK"; }), []);
});

/**
 * Sets written by separate agents that had NOT seen the classifier. Measured BEFORE any tuning to them: set 1 scored 70%, set 2 scored 75%
 * (the first classifier version), against 53% for the old first-keyword router on the hand-written set. After tuning, sets 1 and 2 are
 * regression sets, no longer blind: a high score on them proves the rules still cover what they found, not how it does on new wording.
 * Set 3 was never tuned to; its score is the honest estimate, and it is held at the level it measured.
 */
const loadSet = (name: string) => JSON.parse(fs.readFileSync(path.join(__dirname, name), "utf8")) as RoutingCase[];
const confidentlyWrong = (cases: RoutingCase[]) => cases.filter((c) => { const l = label(c.task); return l !== c.expect && l !== "ASK"; });

for (const [name, minPct, maxWrong] of [["routing-heldout.json", 94, 1], ["routing-blind2.json", 94, 1]] as const) {
  test(`regression set ${name}: stays at or above ${minPct}% and almost never confidently wrong`, () => {
    const cases = loadSet(name);
    const bad = misses(cases);
    const pct = Math.round((100 * (cases.length - bad.length)) / cases.length);
    assert.ok(pct >= minPct, `${name}: ${pct}% (${cases.length - bad.length}/${cases.length}); misses:\n${bad.join("\n")}`);
    assert.ok(confidentlyWrong(cases).length <= maxWrong, `${name}: confidently wrong: ${confidentlyWrong(cases).map((c) => c.task).join(" | ")}`);
  });
}

test("set 3, never tuned to, is the honest estimate: it is held at what it measured (73% right, 6 confidently wrong of 90; the old first-keyword router scored 31% with 8 wrong)", () => {
  const cases = loadSet("routing-blind3.json");
  const pct = Math.round((100 * (cases.length - misses(cases).length)) / cases.length);
  assert.ok(pct >= 70, `blind3 fell to ${pct}%: ${misses(cases).join(" | ")}`);
  assert.ok(confidentlyWrong(cases).length <= 7, `blind3 confidently wrong: ${confidentlyWrong(cases).map((c) => c.task).join(" | ")}`);
});

test("when it is not sure it says so, with the scores, so the router asks instead of guessing", () => {
  for (const t of ["Make it better", "Fix it", "Rick, are you there?", "Help me with my shop"]) {
    const c = classifyTask(t);
    assert.equal(c.confidence, "none", t);
    assert.equal(c.type, "GENERAL");
    assert.match(c.reason, /not sure which kind of work/);
  }
  const d = routeWorkerTask(cloneDefaultWorkers(), { objective: "Make it better" });
  assert.ok(!d.ok && d.code === "NO_CAPABLE_WORKER");
  assert.match(!d.ok ? d.detail : "", /ask which kind of work/);
});

test("the first keyword no longer decides: the leading verb and the real object do", () => {
  assert.equal(classifyTask("Write a script that renames my files").type, "CODING");
  assert.equal(classifyTask("Write the chapter about scripts for kids").type, "WRITING");
  assert.equal(classifyTask("Analyze the competitor code and implement the same feature").type, "CODING");
  assert.notEqual(classifyTask("Research how to build an app").type, "CODING"); // research or ask, never code
  assert.equal(classifyTask("Build a tool that researches competitors every week").type, "CODING");
});

test("two kinds that both fit and are close together are a question, not a guess", () => {
  const c = classifyTask("Research how to build an app");
  assert.equal(c.confidence, "none");
  assert.match(c.reason, /both (RESEARCH|CODING) and (RESEARCH|CODING) fit/);
});

test("what a task says NOT to do does not count", () => {
  assert.equal(classifyTask("Don't write any code, just research the market for planners").type, "RESEARCH");
  assert.equal(classifyTask("Write the chapter, no images needed").type, "WRITING");
  assert.equal(classifyTask("Make sure the calculator still adds correctly").type, "VERIFICATION");
});

test("a greeting or polite opener does not change the answer", () => {
  assert.equal(classifyTask("hey rick, can you build me a calculator app").type, "CODING");
  assert.equal(classifyTask("Please research competitors for planners").type, "RESEARCH");
});

test("the router uses the classifier: capable worker found for a clear task, with the reason recorded", () => {
  const d = routeWorkerTask(cloneDefaultWorkers(), { objective: "Build me a calculator app for Windows" });
  assert.ok(d.ok, JSON.stringify(d));
  if (d.ok) { assert.equal(d.workerType, "CODING"); assert.match(d.reason, /high confidence/); }
  assert.deepEqual(inferCapabilities("Compare these two business ideas").caps, ["compare_opportunities", "synthesize_findings"]);
});

test("an explicit worker type is still honoured over the guess, both when the words say nothing and when they say something else", () => {
  const vague = routeWorkerTask(cloneDefaultWorkers(), { objective: "Make it better", preferredType: "WRITING" });
  assert.ok(vague.ok, JSON.stringify(vague));
  if (vague.ok) assert.equal(vague.workerType, "WRITING");
  const forced = routeWorkerTask(cloneDefaultWorkers(), { objective: "Research competitors for printable planners", forceType: "CODING", requiredCapabilities: ["implement"] });
  assert.ok(forced.ok, JSON.stringify(forced));
  if (forced.ok) assert.equal(forced.workerType, "CODING");
});

/**
 * The first-keyword router this replaced, copied verbatim from origin/main before the change (router.ts, KEYWORD_CAPS and inferCapabilities),
 * so the baseline numbers in the PR can be reproduced by anyone: run this file and read the two tests below.
 */
const OLD_KEYWORD_CAPS: Array<{ re: RegExp; type: string }> = [
  { re: /\b(research|competitor|brave|sources?|evidence|trend)\b/i, type: "RESEARCH" },
  { re: /\b(implement|patch|code|api endpoint|refactor|bugfix|software factory)\b/i, type: "CODING" },
  { re: /\b(verify|verification|acceptance|ui workflow|e2e|test suite|build check)\b/i, type: "VERIFICATION" },
  { re: /\b(write|draft|chapter|copy|documentation|script|report)\b/i, type: "WRITING" },
  { re: /\b(compare|analy[sz]e|strategy|opportunity rank|synthesize)\b/i, type: "ANALYSIS" },
  { re: /\b(image|video|thumbnail|media render)\b/i, type: "MEDIA" },
];
const oldLabel = (task: string) => OLD_KEYWORD_CAPS.find((r) => r.re.test(task))?.type ?? "ASK";
const oldScore = (cases: RoutingCase[]) => ({
  right: cases.filter((c) => oldLabel(c.task) === c.expect).length,
  wrong: cases.filter((c) => { const l = oldLabel(c.task); return l !== c.expect && l !== "ASK"; }).length,
});

test("the old first-keyword router's baseline is reproducible: about a third right on never-tuned wording, and the new one beats it on every set", () => {
  const b3 = loadSet("routing-blind3.json");
  const old3 = oldScore(b3);
  assert.equal(Math.round((100 * old3.right) / b3.length), 31);
  assert.equal(old3.wrong, 8);
  for (const name of ["routing-heldout.json", "routing-blind2.json", "routing-blind3.json"]) {
    const cases = loadSet(name);
    assert.ok(cases.length - misses(cases).length > oldScore(cases).right, `${name}: the new classifier must beat the old router`);
  }
  assert.ok(ROUTING_CASES.length - misses(ROUTING_CASES).length > oldScore(ROUTING_CASES).right);
});
