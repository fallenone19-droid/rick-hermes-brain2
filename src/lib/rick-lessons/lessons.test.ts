import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test, { after } from "node:test";
import { lessonNote, loadLessons, matchLessons, renderLessonsMarkdown, scanLogLines, validateLessons, workerLessonsPrompt, type Lesson } from "./lessons";

const root = process.cwd();
const made: string[] = [];
after(() => {
  for (const d of made) fs.rmSync(d, { recursive: true, force: true });
});

const real = loadLessons(path.join(root, "lessons", "LESSONS.json"));
const one = (over: Partial<Lesson> = {}): Lesson => ({ id: "L-900", title: "T", area: "a", signature: "BOOM", root_cause: "c", fix: "f", fixed_in: "PR 1", fixed_at: "2026-10-13T00:00:00Z", rule: "Do not boom.", worker_prompt: true, source: "s", ...over });

test("the shipped lessons file is valid and seeded from today's lessons", () => {
  assert.ok(real.length >= 20);
  assert.deepEqual(validateLessons(real), []);
  const text = JSON.stringify(real);
  for (const needle of ["Tests never touch live paths", "removes the folders it creates", "ships switched off", "install list", "post-land lock"]) {
    assert.match(text.replace(/\s+/g, " "), new RegExp(needle, "i"), needle);
  }
});

test("the markdown file in the repo is current", () => {
  const md = fs.readFileSync(path.join(root, "lessons", "LESSONS.md"), "utf8");
  assert.equal(md, renderLessonsMarkdown(real));
});

test("a bad lessons list is rejected, and a broken file loads as nothing", () => {
  assert.ok(validateLessons([one({ id: "bad" })]).length);
  assert.ok(validateLessons([one(), one()]).some((p) => /duplicate/.test(p)));
  assert.ok(validateLessons([one({ signature: "(" })]).some((p) => /valid pattern/.test(p)));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lessons-"));
  made.push(dir);
  fs.writeFileSync(path.join(dir, "x.json"), "{ not json");
  assert.deepEqual(loadLessons(path.join(dir, "x.json")), []);
});

test("known failures are recognised and named", () => {
  assert.equal(matchLessons("2026-10-13T23:02:08Z Cleared a stale post-land lock.", real)[0]?.id, "L-006");
  assert.equal(matchLessons("Cannot find module '/tmp/rick-loop-scheduled/control-center/lib/roadmap-order.js'", real).some((l) => l.id === "L-023"), true);
  assert.match(lessonNote("MERGE_FAILED: REBASE_CONFLICT in x", real), /known problem L-002: /);
  assert.equal(lessonNote("something nobody has seen", real), "");
});

test("worker prompts carry the rules of worker lessons only", () => {
  const text = workerLessonsPrompt([one(), one({ id: "L-901", rule: "Quiet rule.", worker_prompt: false })]);
  assert.match(text, /L-900: Do not boom\./);
  assert.doesNotMatch(text, /Quiet rule/);
  assert.equal(workerLessonsPrompt([]), "");
  assert.match(workerLessonsPrompt(real), /Tests never touch live paths/);
});

test("a failure after its fix counts as a repeat, once; the scanner ignores its own lines", () => {
  const l = one();
  const lines = ["2026-10-12T00:00:00Z BOOM before the fix", "2026-10-14T00:00:00Z BOOM again", "2026-10-14T01:00:00Z BOOM again", "2026-10-14T01:00:01Z Repeat of a known problem L-900 (T) BOOM"];
  const r = scanLogLines(lines, [l], {});
  assert.equal(r.hits["L-900"].count, 3);
  assert.equal(r.hits["L-900"].repeats, 2);
  assert.deepEqual(r.newRepeats.map((x) => x.id), ["L-900"]);
  const next = scanLogLines(["2026-10-14T02:00:00Z BOOM"], [l], r.hits);
  assert.deepEqual(next.newRepeats, [], "already announced");
  assert.equal(next.hits["L-900"].repeats, 3);
});

test("the render script validates and reports whether the markdown is current", () => {
  const r = spawnSync("npx", ["tsx", "scripts/rick-lessons-render.mts", "--check"], { cwd: root, encoding: "utf8", timeout: 60_000 });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /LESSONS_MD=CURRENT/);
});

test("the Health page shows lessons and repeat failures", async () => {
  const { readLessonsStatus } = await import("../../../control-center/lib/health-ops-status.js");
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "lessons-health-"));
  made.push(home);
  assert.match(readLessonsStatus({ HERMES_HOME: home } as never).label, /No lessons check yet/);
  fs.mkdirSync(path.join(home, "rick-loop-doctor"), { recursive: true });
  fs.writeFileSync(path.join(home, "rick-loop-doctor", "lessons-status.json"), JSON.stringify({ count: 23, repeats: [{ id: "L-006", title: "Lock", repeats: 2 }] }));
  const s = readLessonsStatus({ HERMES_HOME: home } as never);
  assert.equal(s.count, 23);
  assert.match(s.label, /23 lessons known; 1 came back/);
});
