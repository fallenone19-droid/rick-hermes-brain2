/**
 * Two pull requests that each add a lesson both change lessons/LESSONS.json (and the generated LESSONS.md) at the end of the file, so the second one to land conflicts
 * (L-031: shared files; it happened to this very work three times in one day). This merges that kind of conflict by itself: the lessons file is a list of lessons with
 * unique ids, so the result is main's list plus the lessons the pull request ADDED or CHANGED, and the markdown is generated again from it.
 *
 * It only resolves what is safe: a lesson id both sides added with different content, a lesson one side deleted, a lesson both sides changed differently, or any other
 * change to the file is left as a real conflict for a person.
 */
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { renderLessonsMarkdown, validateLessons, type Lesson } from "../rick-lessons/lessons";
import { loopGitEnv } from "./git-identity";

export type LessonsMergeResult = { ok: true; text: string; markdown: string; added: string[]; changed: string[] } | { ok: false; reason: string };

type Doc = Record<string, unknown> & { lessons?: Lesson[] };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** The lessons file is written with two-space indent, a closing newline and every non-ASCII character as \uXXXX (the way the tool that wrote it did). */
export const stringifyLessons = (value: unknown): string => `${JSON.stringify(value, null, 2).replace(/[\u0080-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`)}\n`;

/** Pure. Three versions of lessons.json: the common ancestor, main (upstream) and the pull request's commit. */
export function mergeLessons(baseText: string | null, mainText: string, branchText: string): LessonsMergeResult {
  let base: Doc;
  let main: Doc;
  let branch: Doc;
  try {
    base = baseText === null ? { lessons: [] } : (JSON.parse(baseText) as Doc);
    main = JSON.parse(mainText) as Doc;
    branch = JSON.parse(branchText) as Doc;
  } catch {
    return { ok: false, reason: "NOT_JSON" };
  }
  if (!Array.isArray(main.lessons) || !Array.isArray(branch.lessons) || !Array.isArray(base.lessons)) return { ok: false, reason: "NO_LESSONS_LIST" };
  // writing the file back must reproduce main's formatting, or the result would churn the whole file
  if (stringifyLessons(main) !== mainText) return { ok: false, reason: "MAIN_FORMAT_DIFFERS" };
  for (const key of new Set([...Object.keys(base), ...Object.keys(main), ...Object.keys(branch)])) {
    if (key === "lessons") continue;
    if (!same(base[key], branch[key]) && !same(main[key], branch[key]) && !same(base[key], main[key])) return { ok: false, reason: `BOTH_CHANGED_${key.toUpperCase()}` };
  }
  const byId = (list: Lesson[]) => new Map(list.map((l) => [l.id, l]));
  const [b, o, t] = [byId(base.lessons), byId(main.lessons), byId(branch.lessons)];
  if (o.size !== main.lessons.length || t.size !== branch.lessons.length) return { ok: false, reason: "DUPLICATE_IDS" };
  const merged = new Map<string, Lesson>();
  const added: string[] = [];
  const changed: string[] = [];
  for (const [id, mine] of o) merged.set(id, mine);
  for (const [id, theirs] of t) {
    const ours = o.get(id);
    const was = b.get(id);
    if (ours === undefined) {
      if (was !== undefined) return { ok: false, reason: `MAIN_DELETED_${id}` };
      merged.set(id, theirs);
      added.push(id);
    } else if (!same(ours, theirs)) {
      if (was !== undefined && same(ours, was)) {
        merged.set(id, theirs);
        changed.push(id);
      } else if (was !== undefined && same(theirs, was)) {
        /* main changed it, the pull request did not: keep main's */
      } else return { ok: false, reason: was === undefined ? `BOTH_ADDED_${id}_DIFFERENTLY` : `BOTH_CHANGED_${id}` };
    }
  }
  for (const id of b.keys()) if (!t.has(id) && o.has(id)) return { ok: false, reason: `BRANCH_DELETED_${id}` };
  const lessons = [...merged.values()];
  if (validateLessons(lessons).length) return { ok: false, reason: "MERGED_LESSONS_INVALID" };
  const text = stringifyLessons({ ...main, lessons });
  return { ok: true, text, markdown: renderLessonsMarkdown(lessons), added, changed };
}

function git(cwd: string, args: string[]): { code: number; out: string } {
  const r = spawnSync("git", args, { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, env: loopGitEnv(), timeout: 60_000, killSignal: "SIGKILL" });
  return { code: r.status ?? 1, out: `${r.stdout || ""}` };
}

/**
 * During a rebase or merge stopped on a conflict in lessons/LESSONS.json and/or lessons/LESSONS.md: build the merged JSON from the three stages (1 = ancestor, 2 = main,
 * 3 = the pull request's commit), generate the markdown from it, write and stage both. A conflict in the markdown alone (the JSON merged by itself) only needs the markdown
 * generated again. Returns the lesson ids it added or changed, or null when it cannot resolve the conflict safely (the caller treats that as a real conflict).
 */
export function resolveLessonsConflict(worktree: string): string[] | null {
  const unmerged = git(worktree, ["diff", "--name-only", "--diff-filter=U"]).out.split("\n").filter(Boolean);
  const json = "lessons/LESSONS.json";
  const md = "lessons/LESSONS.md";
  if (!unmerged.includes(json) && !unmerged.includes(md)) return null;
  if (unmerged.some((f) => f !== json && f !== md)) return null;
  let ids: string[] = [];
  let markdown: string;
  if (unmerged.includes(json)) {
    const stage = (n: number) => git(worktree, ["show", `:${n}:${json}`]);
    // In a REBASE stage 2 is main (upstream) and stage 3 is the pull request's commit; in a MERGE of main into the branch it is the other way round.
    const inMerge = git(worktree, ["rev-parse", "-q", "--verify", "MERGE_HEAD"]).code === 0;
    const [base, main, branch] = inMerge ? [stage(1), stage(3), stage(2)] : [stage(1), stage(2), stage(3)];
    if (main.code !== 0 || branch.code !== 0) return null;
    const merged = mergeLessons(base.code === 0 ? base.out : null, main.out, branch.out);
    if (!merged.ok) return null;
    writeFileSync(path.join(worktree, json), merged.text);
    markdown = merged.markdown;
    ids = [...merged.added, ...merged.changed];
  } else {
    // the JSON merged cleanly: read it as it now stands
    let list: Lesson[];
    try {
      list = (JSON.parse(git(worktree, ["show", `:0:${json}`]).out) as Doc).lessons ?? [];
    } catch {
      return null;
    }
    if (!list.length || validateLessons(list).length) return null;
    markdown = renderLessonsMarkdown(list);
  }
  writeFileSync(path.join(worktree, md), markdown);
  return git(worktree, ["add", json, md]).code === 0 ? ids : null;
}
