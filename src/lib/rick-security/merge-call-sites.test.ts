/**
 * L-004 ("the doctor tried to merge gates that were not approved") made impossible by structure, not by a note:
 * the ONLY places in the code that can land a pull request (`origin pr merge`) are two, each behind a guard that refuses anything that is not an APPROVED gate from
 * Michael at the live head: approved-resume-merge.ts (the live merger: michaelMergeGuard before the call) and origin-merge-auth.ts (the older automation driver:
 * guardPrMerge in mergePr before runOriginPrMergeAuthorized, which nothing else may call). A third place that merges, a merge before its guard, or another caller of
 * the merging function fails here.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { michaelMergeGuard } from "../rick-discord-human-gate/merge-guard";

const ROOT = path.resolve(__dirname, "../../..");
const SCAN_DIRS = ["src", "scripts", "control-center/lib", "desktop", "server.js"];
const CODE_EXT = /\.(?:[cm]?[jt]sx?|sh|ps1)$/;
const MERGER = "src/lib/rick-discord-human-gate/approved-resume-merge.ts";
const LEGACY_DRIVER = "src/lib/rick-dev-orchestrator/origin-merge-auth.ts";

function* files(rel: string): Generator<string> {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) return;
  const st = fs.statSync(abs);
  if (st.isFile()) { if (CODE_EXT.test(abs)) yield rel; return; }
  for (const name of fs.readdirSync(abs)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    yield* files(path.join(rel, name));
  }
}

/** Lines of code (comments, blank lines and message strings dropped) that RUN a pull-request merge: an argument list with "pr", "merge", or an exec/spawn/run of `pr merge`. */
function mergeLines(text: string): number[] {
  const hits: number[] = [];
  text.split("\n").forEach((line, i) => {
    const code = line.replace(/\/\/.*$/, "");
    if (/^\s*(\/\*|\*|#)/.test(code)) return;
    if (/["'`]pr["'`]\s*,\s*["'`]merge["'`]/.test(code) || /(?:exec|spawn|run)\w*\([^)]*\b(?:origin|gh)\s+pr\s+merge\b/.test(code)) hits.push(i + 1);
  });
  return hits;
}

const lineOf = (text: string, re: RegExp, from = 0) => { const lines = text.split("\n"); for (let i = from; i < lines.length; i++) if (re.test(lines[i]!) && !/^\s*(import|\/\/|\*|\/\*)/.test(lines[i]!)) return i + 1; return 0; };

test("only two files can land a pull request, and nothing else calls the older driver's merging function", () => {
  const found: Record<string, number[]> = {};
  const callers: string[] = [];
  for (const dir of SCAN_DIRS) for (const f of files(dir)) {
    if (/\.test\.[cm]?[jt]sx?$/.test(f) || /(^|\/)test\//.test(f) || /smoke/.test(f)) continue;
    const text = fs.readFileSync(path.join(ROOT, f), "utf8");
    const lines = mergeLines(text);
    if (lines.length) found[f] = lines;
    if (f !== LEGACY_DRIVER && /\brunOriginPrMergeAuthorized\(/.test(text.replace(/\/\/.*$/gm, ""))) callers.push(f);
  }
  assert.deepEqual(Object.keys(found).sort(), [LEGACY_DRIVER, MERGER].sort(), `a pull-request merge outside the two guarded files: ${JSON.stringify(found)}`);
  assert.equal(found[MERGER]!.length, 1, "exactly one merge call in the live merger");
  assert.equal(found[LEGACY_DRIVER]!.length, 1, "exactly one merge call in the older driver");
  assert.deepEqual(callers, [], `another caller of runOriginPrMergeAuthorized: ${callers.join(", ")}`);
});

test("live merger: the guard runs first and a refusal returns before the merge call", () => {
  const text = fs.readFileSync(path.join(ROOT, MERGER), "utf8");
  const mergeLine = mergeLines(text)[0]!;
  const guardLine = lineOf(text, /michaelMergeGuard\(/);
  assert.ok(guardLine > 0, "the guard is called");
  assert.ok(guardLine < mergeLine, "the guard is called BEFORE the merge");
  assert.match(text.split("\n").slice(guardLine, mergeLine - 1).join("\n"), /if \(!allowed\.ok\) \{[\s\S]*?return \{ result: "FAILED"/, "a refusal returns before the merge");
  assert.match(text, /loadHumanGateByPr\(prNumber, expectedHead\)/, "the gate comes from the Hermes gate store, bound to the live head");
});

test("older driver: mergePr asks guardPrMerge and returns on a refusal before it calls the merging function", () => {
  const text = fs.readFileSync(path.join(ROOT, LEGACY_DRIVER), "utf8");
  const start = lineOf(text, /async mergePr\(/);
  const guard = lineOf(text, /await guardPrMerge\(/, start);
  const refuse = lineOf(text, /if \(!guard\.ok\)/, guard);
  const call = lineOf(text, /runOriginPrMergeAuthorized\(\{ prId: opts\.prId \}\)/, start);
  assert.ok(start > 0 && guard > start && refuse > guard && call > refuse, `order in mergePr: method ${start}, guard ${guard}, refusal ${refuse}, merge ${call}`);
  assert.match(text.split("\n").slice(refuse - 1, refuse + 2).join("\n"), /return \{ merged: false/);
});

test("the guard itself: only an APPROVED gate approved by michael at the live head passes; stale, pending, denied, other approver, other head all refuse", () => {
  const head = "a".repeat(40);
  const gate = { gate_id: "g", status: "APPROVED", approved_by: "michael", bound_head: head, pr_number: 1, bound_base_sha: "b".repeat(40), bound_diff_sha256: "c".repeat(64) };
  assert.deepEqual(michaelMergeGuard(gate, head), { ok: true });
  for (const bad of [{ status: "STALE" }, { status: "PENDING", approved_by: null }, { status: "DENIED" }, { status: "CONSUMED" }, { approved_by: "rick" }, { approved_by: null }, { bound_head: "d".repeat(40) }]) {
    assert.equal(michaelMergeGuard({ ...gate, ...bad }, head).ok, false, JSON.stringify(bad));
  }
  assert.equal(michaelMergeGuard(null as never, head).ok, false, "no gate at all");
});

test("the scan really finds a merge (it is not blind): a planted file with a merge call is seen", () => {
  assert.deepEqual(mergeLines('run("origin", ["pr", "merge", "5"]);'), [1]);
  assert.deepEqual(mergeLines('execSync("gh pr merge 5 --squash")'), [1]);
  assert.deepEqual(mergeLines("detail: `origin pr merge failed`"), [], "a message is not a merge");
  assert.deepEqual(mergeLines("/** PC owns `origin pr merge`. */"), [], "a doc comment is not a merge");
  assert.deepEqual(mergeLines('// ["pr", "merge"] is only a comment'), []);
  assert.deepEqual(mergeLines('const x = ["pr", "view"];'), []);
});
