import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { cleanRule, fallbackDistill, learnFromPass, mergeRules, MAX_RULES, parseRules, readRules, rulesLines, sameRule, type FailedTry } from "./rules";
import { packPromptSection } from "./packs";

const home = () => fs.mkdtempSync(path.join(os.tmpdir(), "rules-"));
const now = new Date("2026-10-18T15:00:00Z");
const failed: FailedTry[] = [
  { grade: "C", pattern: "label-only pdf", wrong: ["pack.pdf has 14 label-only pages"], fix: ["Render the real puzzle pages into pack.pdf (PR 616 renderer)", "Add the age range to the cover"] },
  { grade: "D", pattern: "no age range", wrong: ["cover has no age range"], fix: ["Put the kids age range on the cover"] },
];
const passed = { grade: "B", pattern: "clean", ran: ["opened pack.pdf pages 1-3"] };

test("rules are one clean sentence: no ids, hashes, pull request numbers or secrets", () => {
  assert.equal(cleanRule("  - Render the real pages (PR 616 renderer) before 7363462d and dhg_575a0818af0db041 shipped.  "), "Render the real pages (the pull request renderer) before and shipped.");
  assert.equal(cleanRule("short"), "");
  assert.ok(cleanRule("x ".repeat(300)).length <= 200);
});

test("a repeat of an existing rule counts, it is not added twice; the list is capped; the most repeated come first", () => {
  const a = mergeRules([], ["Put the kids age range on the cover.", "Render the real puzzle pages into the PDF."], "item-a", now);
  assert.equal(a.added.length, 2);
  const b = mergeRules(a.rules, ["Always put the age range for kids on the cover page", "Check every page matches the theme."], "item-b", now);
  assert.deepEqual([b.added.length, b.merged], [1, 1]);
  assert.equal(b.rules[0].seen, 2, "the repeated rule moves to the top");
  assert.match(b.rules[0].text, /age range/);
  let many = b.rules;
  for (let i = 0; i < 30; i += 1) many = mergeRules(many, [`Unique rule number ${i} about topic${i}x${i}y alpha${i} beta${i}`], "i", now).rules;
  assert.ok(many.length <= MAX_RULES);
  assert.equal(sameRule("Put the kids age range on the cover.", "Check the PDF has page numbers"), false);
});

test("learning needs failed tries: a first-try pass teaches nothing; otherwise 1 to 3 rules are saved for the job's type", async () => {
  const h = home();
  assert.equal((await learnFromPass({ hermesHome: h, type: "activity-book", item: "i", failed: [], passed, now })).learned, false);
  const res = await learnFromPass({ hermesHome: h, type: "activity-book", item: "income-book", failed, passed, now });
  assert.deepEqual([res.learned, res.via], [true, "fixes"]);
  assert.ok(res.added.length >= 1 && res.added.length <= 3);
  assert.equal(readRules(h, "activity-book").length, res.added.length);
  assert.equal(readRules(h, "coloring-book").length, 0, "rules belong to their own job type");
  fs.rmSync(h, { recursive: true, force: true });
});

test("the model writes the rules when it can; when it fails the Inspector's own fix lines are used", async () => {
  const h = home();
  const ok = await learnFromPass({ hermesHome: h, type: "t", item: "i", failed, passed, now, distill: async () => ["Render the real puzzle pages into the PDF before opening the pull request.", "Put the kids age range on the cover."] });
  assert.equal(ok.via, "model");
  const down = await learnFromPass({ hermesHome: h, type: "t2", item: "i", failed, passed, now, distill: async () => { throw new Error("network"); } });
  assert.equal(down.via, "fixes");
  assert.equal(down.learned, true);
  assert.ok(fallbackDistill({ type: "t", item: "i", failed, passed }).every((r) => r.length <= 200));
  assert.deepEqual(parseRules('Here: ["a rule that is long enough", "another good rule here"]'), ["a rule that is long enough", "another good rule here"]);
  fs.rmSync(h, { recursive: true, force: true });
});

test("workers get the rules at the start of the next job of that type", () => {
  const section = packPromptSection({ type: "activity-book", skill: "S", rubric: "R", gold: "", bad: "" }, [], ["Put the kids age range on the cover."]);
  assert.match(section, /RULES LEARNED FROM EARLIER FAILED TRIES[^\n]*\n- Put the kids age range on the cover\./);
  assert.doesNotMatch(packPromptSection({ type: "t", skill: "S", rubric: "R", gold: "", bad: "" }, []), /RULES LEARNED/);
  const h = home();
  assert.deepEqual(rulesLines(h, "none"), []);
  fs.rmSync(h, { recursive: true, force: true });
});
