import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test, { after } from "node:test";
import { L034_MARKER } from "../rick-loop-doctor/merge-main-fallback";
import { WORKER_LESSONS_MAX_CHARS, WORKER_RULE_MAX_CHARS, lessonNote, loadLessons, matchLessons, renderLessonsMarkdown, scanLogLines, validateLessons, workerLessonsPrompt, type Lesson } from "./lessons";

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

test("every worker lesson reaches the worker prompt (the old cap of 12 dropped L-026 and six more)", () => {
  const workerIds = real.filter((l) => l.worker_prompt).map((l) => l.id);
  assert.ok(workerIds.length > 12, "there are more worker lessons than the old cap");
  const block = workerLessonsPrompt(real);
  for (const id of workerIds) assert.match(block, new RegExp(`- ${id}: `), `${id} is missing from the worker prompt`);
  assert.match(block, /- L-026: /);
});

test("the worker lessons block stays inside its budget, so a lesson is merged or shortened, never silently dropped", () => {
  assert.ok(workerLessonsPrompt(real).length <= WORKER_LESSONS_MAX_CHARS, `block is ${workerLessonsPrompt(real).length} characters`);
  const long = one({ rule: `${"A long sentence that goes on. ".repeat(40)}` });
  const line = workerLessonsPrompt([long]).split("\n")[1];
  assert.ok(line.length <= WORKER_RULE_MAX_CHARS + 20, "one rule is cut at a sentence end");
});

test("the audit lessons exist and none can fire on ordinary log lines (no false repeat counts)", () => {
  const ids = ["L-036", "L-037", "L-038", "L-039", "L-040", "L-041", "L-042", "L-043"];
  for (const id of ids) assert.ok(real.find((l) => l.id === id)?.worker_prompt, id);
  const ordinary = ["2026-10-16T20:00:00.000Z Checked for APPROVED gates: 0 waiting to land.", "2026-10-16T20:00:01.000Z Wrote a stub file and a placeholder note; the label-only page count is 0.", "2026-10-16T20:00:02.000Z Published an approval gate for pull request 700."];
  for (const line of ordinary) assert.deepEqual(matchLessons(line, real.filter((l) => ids.includes(l.id))).map((l) => l.id), [], line);
  assert.equal(matchLessons("2026-10-16T17:00:00.000Z /tmp/rick-loop-scheduled/scripts/rick-loop-doctor.mts:512 SyntaxError: Unexpected token", real)[0]?.id, "L-036");
});

test("a lesson may count repeats on its own line (repeat_signature) while its signature keeps recognising the problem; an invalid pattern is reported", () => {
  const base = { id: "L-900", title: "t", area: "loop", signature: "REBASE_CONFLICT", root_cause: "r", fix: "f", fixed_in: "x", fixed_at: "2026-01-01T00:00:00Z", rule: "r", worker_prompt: false, source: "s" };
  const withRepeat = { ...base, repeat_signature: "RETRIED_PAST_LIMIT" };
  const at = "2026-12-01T00:00:00.000Z";
  assert.equal(scanLogLines([`${at} stayed unmerged (REBASE_CONFLICT)`], [withRepeat], {}).hits["L-900"]?.repeats ?? 0, 0, "the guard working is not a repeat");
  assert.equal(scanLogLines([`${at} RETRIED_PAST_LIMIT pr=1`], [withRepeat], {}).hits["L-900"]?.repeats, 1);
  assert.equal(scanLogLines([`${at} stayed unmerged (REBASE_CONFLICT)`], [base], {}).hits["L-900"]?.repeats, 1, "without repeat_signature the signature counts, as before");
  assert.match(lessonNote("MERGE_FAILED: REBASE_CONFLICT", [withRepeat]), /known problem L-900/, "the hint still uses the signature");
  assert.ok(validateLessons([{ ...withRepeat, repeat_signature: "(" }]).some((p) => /repeat_signature is not a valid pattern/.test(p)));
});

test("L-034 counts the line the code prints when it gives a pull request up although a plain merge of main is clean, and nothing else: not a genuine REBASE_CONFLICT, not the guard working", () => {
  const real = loadLessons();
  const at = "2026-12-01T00:00:00.000Z";
  const notRepeats = [
    `${at} Could not publish a gate for pull request 603: REBASE_CONFLICT`,
    `${at} Pull request 603 stayed unmerged (REGATE_REBASE_CONFLICT).`,
    `${at} Pull request 603 would not rebase, so main was merged into it instead.`,
    `${at} Repeat of a known problem L-034: REBASE_CONFLICT`,
  ];
  assert.equal(scanLogLines(notRepeats, real, {}).hits["L-034"], undefined, "none of these lines is an L-034 repeat");
  const doctorLine = `${at} ${L034_MARKER}: pull request 603 was refused as a conflict although merging main into it is clean.`;
  const queueLine = `${at} Pull request 603 stayed unmerged (REGATE_REBASE_CONFLICT; ${L034_MARKER}).`;
  assert.equal(scanLogLines([doctorLine], real, {}).hits["L-034"]?.repeats, 1, "the doctor's line is an L-034 repeat");
  assert.equal(scanLogLines([queueLine], real, {}).hits["L-034"]?.repeats, 1, "the merge queue's line is an L-034 repeat");
  assert.equal(scanLogLines([doctorLine], real, {}).hits["L-002"]?.repeats ?? 0, 0, "the marker line alone is not an L-002 line (no REBASE_CONFLICT text in it)");
});
