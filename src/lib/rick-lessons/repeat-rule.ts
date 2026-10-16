import type { Lesson, LessonHits } from "./lessons";

/** A lesson that repeated this many times is not working as a note: it becomes a code check that makes the mistake impossible. */
export const REPEAT_THRESHOLD = 5;

/** What the check should be, in plain words, for the lessons that have repeated the most. Others get the generic wording. */
export const CHECK_HINTS: Record<string, string> = {
  "L-004": "a test and a guard that make it impossible for any code path to merge a gate that Michael has not approved",
  "L-002": "a guard that never retries the same rebase conflict: it rebuilds the work on a clean branch off current main instead",
  "L-026": "a check that refuses a pull request containing files its description does not name, so a parked file cannot ride along",
  "L-031": "an automatic merge for the shared files (handoff, package.json, lessons) and a check that fails a worker pull request that edits them",
  "L-023": "a check that the doctor's working copy is complete before a pass starts, and a test that it never runs from a half-built copy",
  "L-025": "a check that every claim on an approval card is true of the actual changes, so a card cannot describe a change that is not there",
  "L-034": "a fallback test that merges main into a branch when a rebase stops on a middle commit, so a good branch is never given up on",
};

export type LessonFixTask = { roadmap_item: string; title: string; idempotency_key: string; repeats: number; lessonId: string };

export function lessonFixItem(id: string): string {
  return `loop-lesson-fix-${id.toLowerCase()}`;
}

export function plainFixTitle(l: Lesson, repeats: number): string {
  const how = CHECK_HINTS[l.id] ?? "a check or test that fails when it happens, so it cannot be forgotten";
  return `lesson-fix ${l.id}. Rick has made this mistake ${repeats} times: "${l.title}". A note did not stop it, so make it impossible in code: add ${how}. Today's rule: ${l.rule} Done when a test fails without the fix and passes with it, the lesson's fixed_in is updated, and the repeat counter for ${l.id} stops growing. This is a loop change (Claude Code builds it).`;
}

/** Tasks to queue for every lesson at or over the threshold that has no fix task yet. */
export function lessonFixTasks(opts: { lessons: readonly Lesson[]; hits: LessonHits; existingKeys: ReadonlySet<string>; threshold?: number }): LessonFixTask[] {
  const threshold = opts.threshold ?? REPEAT_THRESHOLD;
  return opts.lessons
    .map((l) => ({ l, repeats: opts.hits[l.id]?.repeats ?? 0 }))
    .filter(({ l, repeats }) => repeats >= threshold && !opts.existingKeys.has(`lesson-fix:${l.id}`))
    .sort((a, b) => b.repeats - a.repeats || a.l.id.localeCompare(b.l.id))
    .map(({ l, repeats }) => ({ roadmap_item: lessonFixItem(l.id), title: plainFixTitle(l, repeats), idempotency_key: `lesson-fix:${l.id}`, repeats, lessonId: l.id }));
}
