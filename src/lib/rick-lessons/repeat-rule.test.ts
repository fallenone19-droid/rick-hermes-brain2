import assert from "node:assert/strict";
import { test } from "node:test";
import type { Lesson } from "./lessons";
import { CHECK_HINTS, lessonFixItem, lessonFixTasks, plainFixTitle, REPEAT_THRESHOLD } from "./repeat-rule";

const l = (id: string, title: string, rule: string): Lesson => ({ id, title, area: "gates", signature: "x", root_cause: "r", fix: "f", fixed_in: "PR 1", fixed_at: "2026-10-01T00:00:00Z", rule, worker_prompt: true, source: "s" });
const lessons = [l("L-004", "Doctor tried to merge gates that were not approved", "Only merge APPROVED gates."), l("L-013", "Late install list", "List it in the same PR."), l("L-022", "Stuck job counted as progress", "Only a state change counts."), l("L-099", "Brand new", "r")];
const hits = { "L-004": { count: 20, lastSeen: "", repeats: 20 }, "L-013": { count: 2, lastSeen: "", repeats: 2 }, "L-022": { count: 5, lastSeen: "", repeats: 5 } };

test("only lessons repeated five or more times get a fix task, the worst first", () => {
  const t = lessonFixTasks({ lessons, hits, existingKeys: new Set() });
  assert.deepEqual(t.map((x) => x.lessonId), ["L-004", "L-022"]);
  assert.equal(t[0]!.roadmap_item, "loop-lesson-fix-l-004");
  assert.equal(t[0]!.idempotency_key, "lesson-fix:L-004");
  assert.equal(REPEAT_THRESHOLD, 5);
});

test("a lesson that already has its fix task is not queued again", () => {
  assert.deepEqual(lessonFixTasks({ lessons, hits, existingKeys: new Set(["lesson-fix:L-004"]) }).map((x) => x.lessonId), ["L-022"]);
});

test("titles are plain English: what repeated, how often, the check to add, and when it is done", () => {
  const t = plainFixTitle(lessons[0]!, 20);
  assert.match(t, /made this mistake 20 times/);
  assert.match(t, /impossible for any code path to merge a gate that Michael has not approved/);
  assert.match(t, /Done when a test fails without the fix and passes with it/);
  assert.match(plainFixTitle(lessons[2]!, 5), /a check or test that fails when it happens/);
  assert.equal(lessonFixItem("L-034"), "loop-lesson-fix-l-034");
  for (const id of ["L-004", "L-002", "L-026", "L-031", "L-023", "L-025", "L-034"]) assert.ok(CHECK_HINTS[id], id);
});
