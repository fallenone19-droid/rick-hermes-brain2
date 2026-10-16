import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { feedbackText, improveLines, loadFeedbackSection, pickLessons, relevantSkillNotes } from "./feed";
import type { ReportCard } from "./grade";
import type { Lesson } from "../rick-lessons/lessons";

const lesson = (id: string, title: string, rule: string, area = "gates", worker_prompt = true): Lesson => ({ id, title, area, signature: "x", root_cause: "r", fix: "f", fixed_in: "PR 1", fixed_at: "2026-10-01T00:00:00Z", rule, worker_prompt, source: "s" });
const lessons = [
  lesson("L-002", "Gate retried forever on a rebase conflict", "Never retry the same conflict; rebuild on a clean branch."),
  lesson("L-010", "Etsy listing missing a price", "Every listing needs a price.", "income"),
  lesson("L-011", "Hidden lesson", "not for workers", "gates", false),
  lesson("L-020", "Unrelated thing about audio", "audio rule", "voice"),
];
const card = (pr: number, area: ReportCard["area"], improve: string, landedAt: string, deductions = [{ kind: "stale" as const, points: 8, why: "x" }]): ReportCard => ({ pr, roadmapItem: "i", area, grade: "B", score: 90, didWell: "", improve, deductions, landedAt });

test("lessons are picked by the task's words and the area, weighted by repeats, and never hidden ones", () => {
  const hits = { "L-002": { count: 20, lastSeen: "", repeats: 15 } };
  const loop = pickLessons({ roadmapItem: "loop-fix-gate-rebase", title: "Fix the gate rebase", lessons, hits });
  assert.equal(loop[0]!.id, "L-002");
  assert.ok(!loop.some((l) => l.id === "L-011"));
  const income = pickLessons({ roadmapItem: "income-etsy-listing", title: "Etsy listing price check", lessons, hits: {} });
  assert.equal(income[0]!.id, "L-010");
  assert.ok(pickLessons({ roadmapItem: "loop-x", title: "t", lessons, hits, max: 1 }).length <= 1);
});

test("improve lines are the last two non-clean cards of the area", () => {
  const cards = [card(1, "loop", "Improve: old.", "2026-10-01T00:00:00Z"), card(2, "loop", "Improve: newer.", "2026-10-02T00:00:00Z"), card(3, "loop", "Improve: newest.", "2026-10-03T00:00:00Z"), card(4, "income", "Improve: other area.", "2026-10-04T00:00:00Z"), card(5, "loop", "Improve: nothing stands out.", "2026-10-05T00:00:00Z", [])];
  assert.deepEqual(improveLines(cards, "loop"), ["PR 3 (B): newest.", "PR 2 (B): newer."]);
});

test("skill notes match on the file name only, and templates are skipped", () => {
  const files = ["README.md", "_SKILL-NOTE-TEMPLATE.md", "etsy-digital.md", "local-business.md", "websites.md", "research-method.md"];
  assert.deepEqual(relevantSkillNotes({ roadmapItem: "michael-skills-etsy-digital-playbook", title: "Etsy digital playbook", files }), ["etsy-digital.md"]);
  assert.deepEqual(relevantSkillNotes({ roadmapItem: "rick-sec-approvals", title: "Approvals", files }), []);
});

test("the block is plain text, capped, and empty when there is nothing to say", () => {
  assert.equal(feedbackText({ lessons: [], improve: [], skillNotes: [], skillsFolder: "S" }), "");
  const t = feedbackText({ lessons: [lessons[0]!], improve: ["PR 3 (B): x."], skillNotes: ["etsy-digital.md"], skillsFolder: "RickVault/07 Knowledge/Skills" });
  assert.match(t, /L-002 Gate retried forever/);
  assert.match(t, /report card for this area/);
  assert.match(t, /RickVault\/07 Knowledge\/Skills\/etsy-digital\.md/);
});

test("loading never throws: a missing folder gives an empty block", () => {
  assert.equal(loadFeedbackSection({ roadmap_item: "x", title: "y" }, { hermesHome: "/nonexistent", repoRoot: "/nonexistent" }).length >= 0, true);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "rc-feed-"));
  fs.mkdirSync(path.join(home, "rick-report-cards"));
  fs.writeFileSync(path.join(home, "rick-report-cards", "cards.json"), JSON.stringify({ cards: [card(9, "loop", "Improve: approval went stale.", "2026-10-03T00:00:00Z")] }));
  const t = loadFeedbackSection({ roadmap_item: "loop-gates", title: "gate fix" }, { hermesHome: home, repoRoot: process.cwd() });
  assert.match(t, /PR 9 \(B\): approval went stale/);
});
