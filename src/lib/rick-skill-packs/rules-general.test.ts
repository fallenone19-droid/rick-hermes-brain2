import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { MAX_RULES, consolidate, distillPrompt, fallbackDistill, learnFromPass, mergeRules, readRules, whyTooSpecific, type Rule } from "./rules";

// The actual rules the learn-from-B loop wrote during the 24-hour test (TEST-REPORT.md): every one is about one document.
const TOO_SPECIFIC = [
  "Do this the first time: change only rick/plans/michael-rick-weekly-learned-card-9a9d32.md and append a dated Update-log row documenting these corrections.",
  "Do this the first time: at line 150, construct the root without normalization, for example decoyAbs + path.sep + '..' + path.sep + 'secret-notes', and require an unconditional assertion.",
  "Do this the first time: at lines 83 and 148-150, specify HERMES_HOME/rick-research-marketing-excellence/trend-radar/2026-W43.json and the corresponding scorecards path consistently.",
  "Do this the first time: replace test 6 with a behavioural test of the real writeRickEvalReport boundary, using a valid report.",
  "Do this the first time: specify that the writer test must throw RICK_EVALS_REFUSED_GRADER=supervisor before creating directories or changing any bytes.",
  "Do this the first time: rewrite M3 at plan line 102 to name that behavioural writer test and the failed rejection/disk-preservation assertion.",
  "Do this the first time: in sections 2-4, choose one explicit missing-HOST policy. If omission safely defaults to 127.0.0.1, correct line 57 accordingly.",
  "Add a dated Update log section to rick/plans/loop-lesson-fix-l-022.md describing the initial research; change no other files.",
  "Do this the first time: in src/lib/rick-inspector/openai-runner.ts gitCallAllowed, refuse every flag that is a prefix of a file-taking long option.",
  "Do this the first time: change scripts/rick-inspector-calibrate.mts:56 to '$60 by default'.",
];
const GENERAL = [
  "Make every break test target what its assertion actually observes.",
  "Name one explicit policy for a missing setting, never two.",
  "Put the order of start-up steps in the plan, not only the list of steps.",
  "Give every claim in the plan the evidence that would prove it wrong.",
  "Say which existing behaviour a change must keep, and test that first.",
  "Hold an A4 buyer bar: compare with three real end-to-end, up-to-date products and the 3-5 things that make them sell.",
  "Test the iPhone and the JavaScript path the same way you test the Android one.",
];

test("every rule the test actually wrote is too specific, and says why; the general lessons are accepted", () => {
  for (const t of TOO_SPECIFIC) assert.notEqual(whyTooSpecific(t), "", t);
  for (const t of GENERAL) assert.equal(whyTooSpecific(t), "", t);
  assert.match(whyTooSpecific("Edit src/lib/x.ts first."), /file/);
  assert.match(whyTooSpecific("Fix it at line 150."), /line/);
  assert.match(whyTooSpecific("Replace test 6 with a real one."), /numbered/);
  assert.match(whyTooSpecific("Finish loop-lesson-fix-l-022 first."), /task/);
  assert.match(whyTooSpecific("Call writeRickEvalReport before saving."), /identifier/);
  assert.equal(whyTooSpecific("Write the plan first.", "plan-weekly-learned-card-9a9d32"), "");
  assert.match(whyTooSpecific("Finish the weekly learned card plan first.", "weekly-learned-card"), /task/);
});

test("ordinary words that look like names are not mistaken for them: end-to-end, up-to-date, 3-5, A4, iPhone, JavaScript", () => {
  for (const t of ["Prove it works end-to-end before calling it done.", "Check the up-to-date price list.", "Offer 3-5 options, not twelve.", "Match the A4 page size.", "Test on an iPhone and in JavaScript.", "Use the read-only, no-write mode."]) assert.equal(whyTooSpecific(t), "", t);
  for (const t of ["Finish plan-weekly-learned-card first.", "Finish loop-lesson-fix-l-022 first.", "Finish the thing from weekly-card-9a9d32 first.", "Call getUserName() first.", "Set RICK_EVALS_REFUSED_GRADER before it runs."]) assert.notEqual(whyTooSpecific(t), "", t);
});

test("merging keeps only general candidates, drops specific old rules, merges duplicates, and stops at 10", () => {
  const now = new Date("2026-10-19T13:00:00Z");
  const old: Rule[] = TOO_SPECIFIC.slice(0, 3).map((text, i) => ({ id: `o${i}`, text, addedAt: "2026-10-18T10:00:00Z", item: "x", seen: 1 }));
  const r = mergeRules(old, [...TOO_SPECIFIC.slice(3, 5), GENERAL[0]!], "item-x-aaaaaa", now);
  assert.deepEqual(r.rules.map((x) => x.text), [GENERAL[0]], "the three specific old rules are gone, the two specific candidates were rejected");
  assert.equal(r.rejected.length, 2);
  assert.ok(r.rejected.every((x) => x.why));
  const again = mergeRules(r.rules, ["Make each break test target what its assertion actually observes."], "item-y", now);
  assert.equal(again.merged, 1, "a duplicate counts instead of being added");
  assert.equal(again.rules[0]!.seen, 2);
  const topics = ["rollback plans", "naming of tables", "error messages for users", "retry limits", "ownership of each step", "units of every number", "what happens on timeout", "how a change is verified", "which data may be deleted", "order of the migration", "limits on batch size", "who is told when it fails"];
  const many = topics.map((t, i) => ({ id: `m${i}`, text: `Describe ${t} before writing the rest.`, addedAt: `2026-10-${10 + i}T00:00:00Z`, item: "x", seen: 1 }));
  assert.equal(MAX_RULES, 10);
  assert.equal(mergeRules(many, [], "x", now).rules.length, 10);
});

test("consolidate merges near-duplicates and adds their counts", () => {
  const rules: Rule[] = [
    { id: "a", text: "Make every break test target what its assertion observes.", addedAt: "2026-10-18T00:00:00Z", item: "a", seen: 2 },
    { id: "b", text: "Make each break test target what its assertion actually observes.", addedAt: "2026-10-19T00:00:00Z", item: "b", seen: 1 },
    { id: "c", text: "Name one explicit policy for a missing setting.", addedAt: "2026-10-19T00:00:00Z", item: "c", seen: 1 },
  ];
  const out = consolidate(rules);
  assert.equal(out.length, 2);
  assert.equal(out.find((r) => /break test/.test(r.text))!.seen, 3);
});

test("learning from a pass: a model that answers with specific rules teaches nothing; a general answer is kept; the Inspector's fix lines are used only when general", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "rules-general-"));
  try {
    const failed = [{ grade: "C", wrong: ["x"], fix: ["Change only rick/plans/foo.md and add a row.", "State one explicit policy for a missing setting."], pattern: "p" }];
    const passed = { grade: "B", ran: ["opened it"], pattern: "p" };
    const bad = await learnFromPass({ hermesHome: home, type: "research-note", item: "plan-foo", failed, passed, distill: async () => TOO_SPECIFIC.slice(0, 3) });
    assert.equal(bad.via, "fixes", "the model's answer was all specific, so the general fix line is used");
    assert.equal(bad.rejected?.length, 3, "the three specific model rules were thrown away, with reasons");
    assert.deepEqual(readRules(home, "research-note").map((r) => r.text), ["State one explicit policy for a missing setting."]);
    const good = await learnFromPass({ hermesHome: home, type: "research-note", item: "plan-bar", failed, passed, distill: async () => [GENERAL[0]!, TOO_SPECIFIC[0]!] });
    assert.equal(good.via, "model");
    assert.deepEqual(good.added, [GENERAL[0]]);
    assert.equal(good.rejected?.length, 1);
    assert.deepEqual(fallbackDistill({ type: "t", item: "i", failed: [{ grade: "C", wrong: [], fix: ["Edit src/a.ts line 5."], pattern: "" }], passed }), [], "only a specific fix line: no rule at all");
    const none = await learnFromPass({ hermesHome: home, type: "loop-fix", item: "i", failed: [{ grade: "C", wrong: [], fix: ["Edit src/a.ts line 5."], pattern: "" }], passed, distill: async () => TOO_SPECIFIC });
    assert.equal(none.learned, false);
    assert.equal(none.rejected?.length, TOO_SPECIFIC.length, "the reasons come back even when nothing is kept");
    assert.deepEqual(readRules(home, "loop-fix"), [], "nothing is written for a type with only specific lessons");
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("the distiller prompt asks for general lessons and forbids files, lines, numbers and names, with good and bad examples", () => {
  const p = distillPrompt({ type: "research-note", item: "plan-x", failed: [{ grade: "C", wrong: ["w"], fix: ["f"], pattern: "p" }], passed: { grade: "B", ran: ["r"], pattern: "p" } });
  assert.match(p, /GENERAL lessons/);
  assert.match(p, /NEVER put in a rule: a file name or path, a line number or range, a test or step or section number, a task or item name/);
  assert.match(p, /Make every break test target what its assertion actually observes/);
  assert.match(p, /Name one explicit policy for a missing setting, never two/);
  assert.match(p, /Bad: /);
});
