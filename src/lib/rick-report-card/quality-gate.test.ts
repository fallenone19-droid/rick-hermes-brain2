import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { belowC, gradeCard, type CardFacts } from "./grade";
import { MAX_QUALITY_REDOS, planLandings, redoNotes } from "./pipeline";
import { buildExample, datasetSize, looksUnsafe, saveExample, scrub } from "./training";

const facts = (over: Partial<CardFacts> = {}): CardFacts => ({ pr: 100, roadmapItem: "income-x", branch: "cursor/x", area: "income", supervisorApprovedFirstTry: true, gateRefusals: 0, gatesMade: 1, staleGates: 0, michaelDenied: false, minutesToLand: 30, medianMinutesToLand: 60, workerAttempts: 1, followUpFixPr: null, landedAt: "2026-10-15T00:00:00Z", ...over });

test("below a C is decided by quality problems only: a stale approval alone never sends work back", () => {
  const stale = gradeCard(facts({ staleGates: 3 }));
  assert.equal(stale.grade, "C");
  assert.equal(stale.qualityScore, 100);
  assert.equal(belowC(stale), false);
  const denied = gradeCard(facts({ michaelDenied: true, followUpFixPr: 105 }));
  assert.equal(denied.qualityScore, 55);
  assert.equal(denied.qualityGrade, "F");
  assert.equal(belowC(denied), true);
  assert.equal(belowC(gradeCard(facts({ michaelDenied: true }))), false, "a C (75) is not below a C");
});

const gate = (pr: number, status: string, created: string, extra: Record<string, unknown> = {}) => ({ pr_number: pr, roadmap_item: "income-x", branch: "cursor/x", status, created_at: created, supervisor_verdict: "APPROVE", changed_files: ["a.ts", "b.ts"], ...extra });
const base = (over: Record<string, unknown> = {}) => ({
  gates: [gate(10, "DENIED", "2026-10-10T09:00:00Z"), gate(10, "CONSUMED", "2026-10-10T10:00:00Z", { consumed_at: "2026-10-10T11:00:00Z" })],
  logLines: [] as string[],
  attemptsByItem: new Map<string, number>(),
  commits: [{ subject: "fix the thing from PR 10 (#11)", committedAt: "2026-10-11T00:00:00Z" }],
  storedPrs: new Set<number>(),
  tasks: [{ task_id: "rt_1", roadmap_item: "income-x", title: "Make the product", state: "DONE" as string, quality_redos: 0 as number | null, last_error: null as string | null }],
  describe: () => "## Summary\n\nDoes the thing.\n\n## Test plan\n\n- [x] `tsx --test a.test.ts` (3 pass)\n",
  allowReopen: true,
  ...over,
});

test("a done task whose landed work graded below a C goes back to READY with notes; the first redo is round 1", () => {
  const plan = planLandings(base());
  assert.equal(plan.newCards.length, 1);
  assert.equal(plan.quality.length, 1);
  const q = plan.quality[0]!;
  assert.equal(q.kind, "reopen");
  assert.match((q as { notes: string }).notes, /QUALITY REDO, round 1 of 2/);
  assert.match((q as { notes: string }).notes, /Michael denied it once/);
});

test("after two redos the task is escalated to a person, not reopened again", () => {
  const plan = planLandings(base({ tasks: [{ task_id: "rt_1", roadmap_item: "income-x", title: "t", state: "DONE", quality_redos: MAX_QUALITY_REDOS, last_error: null }] }));
  assert.equal(plan.quality[0]!.kind, "escalate");
});

test("the first run (a backfill), superseded tasks and tasks not yet done are never reopened", () => {
  assert.equal(planLandings(base({ allowReopen: false })).quality.length, 0);
  assert.equal(planLandings(base({ tasks: [{ task_id: "rt_1", roadmap_item: "income-x", title: "t", state: "DONE", quality_redos: 0, last_error: "SUPERSEDED" }] })).quality.length, 0);
  assert.equal(planLandings(base({ tasks: [{ task_id: "rt_1", roadmap_item: "income-x", title: "t", state: "READY", quality_redos: 0, last_error: null }] })).quality.length, 0);
});

test("cards already stored are not graded again, and a run is capped", () => {
  assert.equal(planLandings(base({ storedPrs: new Set([10]) })).newCards.length, 0);
  const many = Array.from({ length: 5 }, (_, i) => gate(20 + i, "CONSUMED", "2026-10-10T10:00:00Z", { consumed_at: "2026-10-10T11:00:00Z", roadmap_item: `i${i}` }));
  assert.equal(planLandings(base({ gates: many, maxNew: 2 })).newCards.length, 2);
});

test("every graded task becomes a scrubbed training example in the right folder", () => {
  const plan = planLandings(base());
  const ex = plan.examples[0]!;
  assert.equal(ex.label, "negative", "denied work is a negative example, never a good one");
  assert.equal(ex.plan, "Does the thing.");
  assert.deepEqual(ex.diffSummary.files, ["a.ts", "b.ts"]);
  assert.match(ex.testResults[0]!, /tsx --test a\.test\.ts/);
  assert.ok(ex.whatWentWrong.length >= 1);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "rc-train-"));
  saveExample(home, ex);
  assert.deepEqual(datasetSize(home), { good: 0, negative: 1, bytes: datasetSize(home).bytes });
  saveExample(home, { ...ex, label: "good" });
  const size = datasetSize(home);
  assert.equal(size.good, 1);
  assert.equal(size.negative, 0);
  assert.ok(fs.readdirSync(path.join(home, "rick-training-dataset", "_replaced")).length === 1, "the old file is moved, never deleted");
});

test("the scrub removes keys, emails, phone numbers, user folders and addresses, and fails closed when unsure", () => {
  const fakeKey = ["sk", "abcdefghijklmnop1234"].join("-");
  const dirty = `key ${fakeKey} token=abcd1234efgh mail me@example.com call 555-123-4567 C:\\Users\\falle\\x /home/omni/y 10.0.0.5`;
  const clean = scrub(dirty);
  assert.doesNotMatch(clean, /sk-abc|abcd1234|me@example|555-123|falle|omni|10\.0\.0\.5/);
  assert.equal(looksUnsafe("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"), true);
  const card = gradeCard(facts());
  const bad = buildExample({ card, title: "t", prDescription: `## Summary\n\n${"Z9".repeat(30)}\n`, changedFiles: [], supervisorVerdict: "APPROVE" });
  assert.equal(bad.ok, false);
  assert.equal(redoNotes(card, 1).includes("round 1 of 2"), true);
});
