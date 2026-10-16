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
  assert.equal(rc.lines[0], "loop: B (91/100 over 3 tasks, getting better). Top problems: its approval went stale and was redone (2x)");
  assert.equal(rc.recent[0].pr, 11);
  const html = renderReportCardHtml(rc);
  assert.match(html, /Rick's report card/);
  assert.match(html, /loop-&lt;b&gt;/, "text is escaped");
  assert.match(renderReportCardSectionHtml(rc), /<li>loop: B/);
});
