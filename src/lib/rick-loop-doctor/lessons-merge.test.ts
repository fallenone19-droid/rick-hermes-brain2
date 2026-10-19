import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { renderLessonsMarkdown, validateLessons, type Lesson } from "../rick-lessons/lessons";
import { mergeLessons, resolveLessonsConflict, stringifyLessons } from "./lessons-merge";
import { mergeMainIntoWorktree } from "./merge-main-fallback";

const lesson = (id: string, o: Partial<Lesson> = {}): Lesson => ({ id, title: `title ${id}`, area: "loop", signature: `SIG_${id}`, root_cause: "why", fix: "how", fixed_in: "PR 1", fixed_at: "2026-10-01T00:00:00Z", rule: "rule", worker_prompt: false, source: "test", ...o }) as Lesson;
const doc = (lessons: Lesson[]) => stringifyLessons({ schemaVersion: 1, kind: "rick_lessons_v1", note: "n", lessons });

test("mergeLessons: main's list plus what the pull request ADDED; its own changes win when main left that lesson alone; main's change wins when the pull request left it alone", () => {
  const base = doc([lesson("L-001"), lesson("L-002")]);
  const main = doc([lesson("L-001"), lesson("L-002", { fix: "main changed it" }), lesson("L-003")]);
  const branch = doc([lesson("L-001", { fix: "pr changed it" }), lesson("L-002"), lesson("L-004")]);
  const r = mergeLessons(base, main, branch);
  assert.equal(r.ok, true);
  if (!r.ok) return;
  const merged = (JSON.parse(r.text) as { lessons: Lesson[] }).lessons;
  assert.deepEqual(merged.map((l) => l.id), ["L-001", "L-002", "L-003", "L-004"], "main's order first, the pull request's additions after");
  assert.equal(merged[0]!.fix, "pr changed it");
  assert.equal(merged[1]!.fix, "main changed it");
  assert.deepEqual(r.added, ["L-004"]);
  assert.deepEqual(r.changed, ["L-001"]);
  assert.equal(r.markdown, renderLessonsMarkdown(merged), "the markdown is generated from the merged list");
  assert.equal(validateLessons(merged).length, 0);
  assert.equal(r.text, stringifyLessons(JSON.parse(r.text)), "written in the file's own format");
});

test("mergeLessons refuses what is not safe: the same id added differently, a deletion on either side, both sides changing one lesson, other keys changed by both, a bad list or another format", () => {
  const base = doc([lesson("L-001"), lesson("L-002")]);
  const ok = (m: ReturnType<typeof mergeLessons>) => m.ok;
  assert.equal(ok(mergeLessons(base, doc([lesson("L-001"), lesson("L-002"), lesson("L-009", { title: "a" })]), doc([lesson("L-001"), lesson("L-002"), lesson("L-009", { title: "b" })]))), false, "L-009 added differently");
  assert.equal(ok(mergeLessons(base, doc([lesson("L-001"), lesson("L-002"), lesson("L-009")]), doc([lesson("L-001"), lesson("L-002"), lesson("L-009")]))), true, "the same lesson added identically by both is fine");
  assert.match((mergeLessons(base, doc([lesson("L-001")]), doc([lesson("L-001"), lesson("L-002", { fix: "x" })])) as { reason: string }).reason, /MAIN_DELETED_L-002/);
  assert.match((mergeLessons(base, doc([lesson("L-001"), lesson("L-002")]), doc([lesson("L-001")])) as { reason: string }).reason, /BRANCH_DELETED_L-002/);
  assert.match((mergeLessons(base, doc([lesson("L-001", { fix: "a" }), lesson("L-002")]), doc([lesson("L-001", { fix: "b" }), lesson("L-002")])) as { reason: string }).reason, /BOTH_CHANGED_L-001/);
  const other = (note: string, ls: Lesson[]) => stringifyLessons({ schemaVersion: 1, kind: "rick_lessons_v1", note, lessons: ls });
  assert.match((mergeLessons(other("base", [lesson("L-001")]), other("main note", [lesson("L-001")]), other("branch note", [lesson("L-001")])) as { reason: string }).reason, /BOTH_CHANGED_NOTE/);
  assert.match((mergeLessons(base, "{bad", base) as { reason: string }).reason, /NOT_JSON/);
  assert.match((mergeLessons(base, JSON.stringify({ lessons: [lesson("L-001")] }), base) as { reason: string }).reason, /MAIN_FORMAT_DIFFERS/);
  assert.match((mergeLessons(base, doc([lesson("L-001"), lesson("L-001")]), base) as { reason: string }).reason, /DUPLICATE_IDS/);
  const bad = lesson("L-007");
  (bad as unknown as Record<string, unknown>).signature = "(";
  assert.match((mergeLessons(base, doc([lesson("L-001"), lesson("L-002")]), doc([lesson("L-001"), lesson("L-002"), bad])) as { reason: string }).reason, /MERGED_LESSONS_INVALID/);
});

const ENV = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t", GIT_CONFIG_GLOBAL: "/dev/null", GIT_EDITOR: "true" } as NodeJS.ProcessEnv;
const git = (cwd: string, ...a: string[]) => execFileSync("git", a, { cwd, env: ENV, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const tryGit = (cwd: string, ...a: string[]) => {
  try {
    git(cwd, ...a);
    return true;
  } catch {
    return false;
  }
};

/** main and a pull request branch that each add a lesson at the end of the lessons file (the conflict this module exists for). */
function twoAdds(mainAdd: Lesson, branchAdd: Lesson, opts: { branchPage?: string; mainPage?: string; code?: boolean } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lessons-merge-"));
  const w = (rel: string, text: string) => {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  };
  const base = [lesson("L-001"), lesson("L-002")];
  git(dir, "init", "-q", "-b", "main");
  w("lessons/LESSONS.json", doc(base));
  w("lessons/LESSONS.md", renderLessonsMarkdown(base));
  w("code.txt", "base\n");
  git(dir, "add", ".");
  git(dir, "commit", "-q", "-m", "base");
  git(dir, "checkout", "-q", "-b", "pr");
  w("lessons/LESSONS.json", doc([...base, branchAdd]));
  w("lessons/LESSONS.md", opts.branchPage ?? renderLessonsMarkdown([...base, branchAdd]));
  w("pr-file.txt", "the pull request's own work\n");
  if (opts.code) w("code.txt", "pr change\n");
  git(dir, "add", ".");
  git(dir, "commit", "-q", "-m", "the pull request adds a lesson");
  git(dir, "checkout", "-q", "main");
  w("lessons/LESSONS.json", doc([...base, mainAdd]));
  w("lessons/LESSONS.md", opts.mainPage ?? renderLessonsMarkdown([...base, mainAdd]));
  if (opts.code) w("code.txt", "main change\n");
  git(dir, "add", ".");
  git(dir, "commit", "-q", "-m", "main adds a lesson");
  git(dir, "update-ref", "refs/remotes/origin/main", "main");
  git(dir, "checkout", "-q", "pr");
  return dir;
}
const read = (dir: string, rel: string) => fs.readFileSync(path.join(dir, rel), "utf8");

test("real git, a REBASE: two pull requests that each add a lesson conflict; the resolver keeps both, the markdown matches, and the rebase finishes", () => {
  const dir = twoAdds(lesson("L-050"), lesson("L-051"));
  try {
    assert.equal(tryGit(dir, "rebase", "origin/main"), false, "the plain rebase stops on the lessons conflict");
    const ids = resolveLessonsConflict(dir);
    assert.deepEqual(ids, ["L-051"]);
    git(dir, "-c", "core.editor=true", "rebase", "--continue");
    const lessons = (JSON.parse(read(dir, "lessons/LESSONS.json")) as { lessons: Lesson[] }).lessons;
    assert.deepEqual(lessons.map((l) => l.id), ["L-001", "L-002", "L-050", "L-051"]);
    assert.equal(read(dir, "lessons/LESSONS.md"), renderLessonsMarkdown(lessons));
    assert.equal(git(dir, "status", "--porcelain"), "");
    assert.equal(fs.existsSync(path.join(dir, "pr-file.txt")), true, "the pull request's own file is kept");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("real git, a REBASE where both added the SAME id differently: not resolved, the conflict stays for a person", () => {
  const dir = twoAdds(lesson("L-050", { title: "main's" }), lesson("L-050", { title: "the pull request's" }));
  try {
    assert.equal(tryGit(dir, "rebase", "origin/main"), false);
    const before = read(dir, "lessons/LESSONS.json");
    assert.equal(resolveLessonsConflict(dir), null);
    assert.equal(read(dir, "lessons/LESSONS.json"), before, "nothing was rewritten");
    assert.match(git(dir, "diff", "--name-only", "--diff-filter=U"), /lessons\/LESSONS\.json/);
  } finally {
    tryGit(dir, "rebase", "--abort");
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the merge-main fallback (the doctor's second try) resolves the same conflict by itself", () => {
  const dir = twoAdds(lesson("L-050"), lesson("L-051"));
  try {
    const r = mergeMainIntoWorktree(dir, { pr: 1, env: ENV });
    assert.equal(r.ok, true, JSON.stringify(r));
    const lessons = (JSON.parse(read(dir, "lessons/LESSONS.json")) as { lessons: Lesson[] }).lessons;
    assert.deepEqual(lessons.map((l) => l.id), ["L-001", "L-002", "L-050", "L-051"]);
    assert.equal(read(dir, "lessons/LESSONS.md"), renderLessonsMarkdown(lessons));
    assert.equal(git(dir, "rev-list", "--parents", "-n", "1", "HEAD").split(" ").length, 3, "a merge commit");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the merge-main fallback still refuses a real lessons conflict (the same id added differently) and leaves the branch untouched", () => {
  const dir = twoAdds(lesson("L-050", { title: "main's" }), lesson("L-050", { title: "the pull request's" }));
  try {
    const before = git(dir, "rev-parse", "HEAD");
    const r = mergeMainIntoWorktree(dir, { pr: 1, env: ENV });
    assert.equal(r.ok, false);
    assert.equal(git(dir, "rev-parse", "HEAD"), before);
    assert.equal(git(dir, "status", "--porcelain"), "");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a conflict in the markdown alone (both sides made the same JSON change, the generated page differs) only needs the page generated again", () => {
  const same = lesson("L-050");
  const page = renderLessonsMarkdown([lesson("L-001"), lesson("L-002"), same]);
  const dir = twoAdds(same, same, { branchPage: `${page}\nhand-edited by the pull request\n`, mainPage: `${page}\nhand-edited on main\n` });
  try {
    assert.equal(tryGit(dir, "rebase", "origin/main"), false);
    assert.equal(git(dir, "diff", "--name-only", "--diff-filter=U"), "lessons/LESSONS.md", "only the page conflicts");
    assert.deepEqual(resolveLessonsConflict(dir), []);
    git(dir, "-c", "core.editor=true", "rebase", "--continue");
    const lessons = (JSON.parse(read(dir, "lessons/LESSONS.json")) as { lessons: Lesson[] }).lessons;
    assert.equal(read(dir, "lessons/LESSONS.md"), renderLessonsMarkdown(lessons), "the page is generated from the merged list, not from either hand-edit");
  } finally {
    tryGit(dir, "rebase", "--abort");
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a conflict in any other file alongside the lessons files is not touched: the resolver returns null", () => {
  const dir = twoAdds(lesson("L-050"), lesson("L-051"), { code: true });
  try {
    assert.equal(tryGit(dir, "rebase", "origin/main"), false);
    assert.match(git(dir, "diff", "--name-only", "--diff-filter=U"), /code\.txt/);
    assert.equal(resolveLessonsConflict(dir), null, "a real code conflict is a person's");
  } finally {
    tryGit(dir, "rebase", "--abort");
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
