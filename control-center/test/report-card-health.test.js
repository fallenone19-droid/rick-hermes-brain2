import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { readReportCard, renderReportCardHtml, renderReportCardSectionHtml } from "../lib/report-card-health.js";

function home() {
  const h = mkdtempSync(path.join(tmpdir(), "rc-"));
  mkdirSync(path.join(h, "rick-report-cards"), { recursive: true });
  return h;
}

test("no report card yet reads as such, on Health and in the morning report", () => {
  const env = { HERMES_HOME: home() };
  const rc = readReportCard(env);
  assert.equal(rc.ok, false);
  assert.match(renderReportCardHtml(rc), /No report card yet/);
  assert.match(renderReportCardSectionHtml(rc), /No report card yet/);
});

test("the stored cards show as per-area grades, trends, top problems and the latest landed work", () => {
  const h = home();
  writeFileSync(path.join(h, "rick-report-cards", "cards.json"), JSON.stringify({
    updatedAt: "2026-10-16T20:00:00Z",
    rollup: [{ area: "loop", count: 3, average: 91, grade: "B", trend: "up", topProblems: [{ kind: "stale", why: "its approval went stale and was redone", count: 2 }] }],
    cards: [
      { pr: 10, roadmapItem: "loop-a", area: "loop", grade: "A", score: 100, didWell: "Did well: x.", improve: "Improve: nothing stands out.", landedAt: "2026-10-01T00:00:00Z" },
      { pr: 11, roadmapItem: "loop-<b>", area: "loop", grade: "C", score: 80, didWell: "Did well: y.", improve: "Improve: z.", landedAt: "2026-10-02T00:00:00Z" },
    ],
  }));
  const rc = readReportCard({ HERMES_HOME: h });
  assert.equal(rc.ok, true);
  assert.equal(rc.lines[0], "loop: B (91/100 over 3 tasks, 0 inspected on the work, getting better). Top problems: its approval went stale and was redone (2x)");
  assert.equal(rc.recent[0].pr, 11);
  const html = renderReportCardHtml(rc);
  assert.match(html, /Rick's report card/);
  assert.match(html, /loop-&lt;b&gt;/, "text is escaped");
  assert.match(renderReportCardSectionHtml(rc), /<li>loop: B/);
});

test("Health counts the training examples saved for Rick's own model", async () => {
  const { mkdirSync: mk, writeFileSync: wr } = await import("node:fs");
  const h = home();
  mk(path.join(h, "rick-training-dataset", "good"), { recursive: true });
  mk(path.join(h, "rick-training-dataset", "negative"), { recursive: true });
  wr(path.join(h, "rick-training-dataset", "good", "pr-1.json"), "{}");
  wr(path.join(h, "rick-training-dataset", "good", "pr-2.json"), "{}");
  wr(path.join(h, "rick-training-dataset", "negative", "pr-3.json"), "{}");
  const { readTrainingDatasetSize } = await import("../lib/report-card-health.js");
  assert.deepEqual({ ...readTrainingDatasetSize({ HERMES_HOME: h }), kb: 0 }, { good: 2, negative: 1, kb: 0 });
  assert.match(renderReportCardHtml(readReportCard({ HERMES_HOME: h })), /2 good and 1 negative examples/);
});

test("the Roadmap says honestly when work is done but graded D or F", async () => {
  const { renderRoadmapListBody } = await import("../lib/roadmap-list.js");
  const html = renderRoadmapListBody({ list: { rows: [], pending: [], rejected: [], done: [
    { id: "a", item: "income-x", title: "Product X", grade: "F", improve: "Improve: Michael denied it once." },
    { id: "b", item: "loop-y", title: "Loop Y", grade: "A", improve: "Improve: nothing stands out." },
    { id: "c", item: "z", title: "Z", grade: null, improve: null },
  ] }, csrf: "t" });
  assert.match(html, /Done, but graded F/);
  assert.match(html, /Michael denied it once/);
  assert.match(html, /Graded A/);
  assert.doesNotMatch(html, /Done, but graded A/);
});
