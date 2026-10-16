import assert from "node:assert/strict";
import { test } from "node:test";
import { buildCards } from "./build";
import { areaFor, gradeCard, letter, rollupByArea, type CardFacts } from "./grade";

const facts = (over: Partial<CardFacts> = {}): CardFacts => ({
  pr: 100, roadmapItem: "income-x", branch: "cursor/x", area: "income", supervisorApprovedFirstTry: true, gateRefusals: 0, gatesMade: 1, staleGates: 0,
  michaelDenied: false, minutesToLand: 30, medianMinutesToLand: 60, workerAttempts: 1, followUpFixPr: null, landedAt: "2026-10-15T00:00:00Z", ...over,
});

test("a clean first-try landing is an A with a did-well line and nothing to improve", () => {
  const c = gradeCard(facts());
  assert.equal(c.grade, "A");
  assert.equal(c.score, 100);
  assert.match(c.didWell, /^Did well: the Supervisor approved it on the first try/);
  assert.equal(c.improve, "Improve: nothing stands out.");
});

test("trouble lowers the grade and the worst problem is named in plain words", () => {
  const c = gradeCard(facts({ gateRefusals: 2, staleGates: 2, workerAttempts: 3, michaelDenied: true, followUpFixPr: 105 }));
  assert.equal(c.score, 100 - 25 - 20 - 20 - 16 - 16);
  assert.equal(c.grade, "F");
  assert.match(c.improve, /^Improve: Michael denied it once/);
  assert.ok(c.deductions.every((d) => d.points > 0));
  assert.equal(letter(94.9), "B");
  assert.equal(letter(95), "A");
  assert.equal(letter(64), "F");
});

test("slow landing is only marked when over twice the median and over an hour", () => {
  assert.equal(gradeCard(facts({ minutesToLand: 90, medianMinutesToLand: 30 })).score, 95);
  assert.equal(gradeCard(facts({ minutesToLand: 50, medianMinutesToLand: 10 })).score, 100);
});

test("areas come from the roadmap item", () => {
  assert.equal(areaFor("loop-fix-doctor-syntax"), "loop");
  assert.equal(areaFor("rick-sec-approvals"), "security");
  assert.equal(areaFor("toolkit-a-installed"), "toolkit");
  assert.equal(areaFor("cc-home-rebuild-phase1"), "ui");
  assert.equal(areaFor("michael-income-coloring-book-pipeline-55465c"), "income");
  assert.equal(areaFor("michael-rick-evals-25d6ef"), "research");
  assert.equal(areaFor("something-else"), "other");
});

const gate = (pr: number, status: string, created: string, extra: Record<string, unknown> = {}) => ({ pr_number: pr, roadmap_item: "income-x", branch: "cursor/x", status, created_at: created, ...extra });

test("cards are built from gates, log refusals, jobs and a later fix commit; only landed PRs get one", () => {
  const cards = buildCards({
    gates: [
      gate(10, "STALE", "2026-10-10T10:00:00Z"),
      gate(10, "CONSUMED", "2026-10-10T12:00:00Z", { consumed_at: "2026-10-10T13:00:00Z" }),
      gate(11, "PENDING", "2026-10-10T10:00:00Z"),
      gate(12, "CONSUMED", "2026-10-10T10:00:00Z", { consumed_at: "2026-10-10T10:30:00Z", roadmap_item: "loop-x", branch: "claude/loop-x" }),
    ],
    logLines: ["2026-10-10T09:00:00Z Could not publish a gate for pull request 10: REBASE_CONFLICT"],
    attemptsByItem: new Map([["income-x", 2]]),
    commits: [{ subject: "loop: fix the thing from PR 10 (#13)", committedAt: "2026-10-12T00:00:00Z" }, { subject: "unrelated (#14)", committedAt: "2026-10-12T00:00:00Z" }],
  });
  assert.deepEqual(cards.map((c) => c.pr), [10, 12]);
  const c10 = cards[0]!;
  assert.equal(c10.area, "income");
  assert.deepEqual(c10.deductions.map((d) => d.kind).sort(), ["defect", "refused", "retries", "stale"]);
  assert.equal(c10.score, 100 - 20 - 10 - 8 - 8);
  assert.equal(c10.grade, "F");
  assert.equal(cards[1]!.area, "loop");
  assert.equal(cards[1]!.grade, "A");
});

test("rollup gives each area an average, a trend and its three most common problems", () => {
  const mk = (pr: number, score: number, kind?: "stale") => ({ pr, roadmapItem: "i", area: "income" as const, grade: letter(score), score, didWell: "", improve: "", deductions: kind ? [{ kind, points: 100 - score, why: "x" }] : [], landedAt: `2026-10-${String(pr).padStart(2, "0")}T00:00:00Z` });
  const r = rollupByArea([mk(1, 70, "stale"), mk(2, 70, "stale"), mk(3, 100), mk(4, 100), mk(5, 100), mk(6, 100)]);
  assert.equal(r.length, 1);
  assert.equal(r[0]!.count, 6);
  assert.equal(r[0]!.trend, "up");
  assert.equal(r[0]!.topProblems[0]!.count, 2);
  assert.equal(r[0]!.topProblems[0]!.why, "its approval went stale and was redone");
});

test("this week against last week, per area", async () => {
  const { weeklyChange } = await import("./grade");
  const now = new Date("2026-10-20T00:00:00Z");
  const mk = (pr: number, score: number, at: string) => ({ pr, roadmapItem: "i", area: "loop" as const, grade: letter(score), score, didWell: "", improve: "", deductions: [], landedAt: at });
  const w = weeklyChange([mk(1, 100, "2026-10-19T00:00:00Z"), mk(2, 80, "2026-10-12T00:00:00Z"), mk(3, 80, "2026-10-13T00:00:00Z")], now);
  assert.equal(w.length, 1);
  assert.equal(w[0]!.change, "better");
  assert.equal(w[0]!.thisWeek, 100);
  assert.equal(w[0]!.lastWeek, 80);
  assert.equal(weeklyChange([mk(1, 90, "2026-10-19T00:00:00Z")], now)[0]!.change, "no data");
});
