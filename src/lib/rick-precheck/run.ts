/** Runs the pre-check in a git checkout whose HEAD is the pull request: git for the diff, tsx for the tests, a throwaway worktree for the break test. */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  checkAsciiPs1, checkBody, checkCannotFail, checkClaims, checkDiffSize, checkForbidden, checkHeadings, checkScope, checkSecrets, checkTests, parseTap, sourceKind,
  type CheckResult, type Lane, type TapSummary,
} from "./checks";

/** Runs `tsx --test files` in a folder. The default runs it on this machine; the local workers pass one that runs it inside a box, because the tests were written by the agent. */
export type TestRunner = (dir: string, files: string[], tsx: string) => { stdout: string; stderr: string; status: number | null };

export type PrecheckOptions = {
  repo: string;
  base: string;
  lane: Lane;
  /** The roadmap item (loop- items may change loop files). */
  item: string | null;
  /** The PR text, or null when none was given. */
  body: string | null;
  skipTests?: boolean;
  skipBreak?: boolean;
  /** Where tsx lives; default: node_modules in the repo itself. */
  tsx?: string;
  /** How tests are run (default: on this machine). */
  testRunner?: TestRunner;
};
export type PrecheckReport = { status: "PASS" | "FAIL"; counts: Record<string, number>; checks: CheckResult[]; notCovered: string[] };

const NOT_COVERED = [
  "install lists (a new script that a loop file imports must be on the install list)",
  "tests that only run on Windows, and the skipped ones: run them where they can run",
  "type checking of the whole project (run `npx tsc --noEmit` yourself)",
  "whether the change is the RIGHT change: the Inspector still judges that",
];

function git(repo: string, args: string[], input?: string) {
  return spawnSync("git", args, { cwd: repo, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, input });
}

export type Changed = { status: string; path: string };
export function changedFiles(repo: string, base: string): Changed[] {
  const r = git(repo, ["diff", "--name-status", "--no-renames", `${base}...HEAD`]);
  if (r.status !== 0) throw new Error(`git diff failed: ${(r.stderr || "").slice(0, 200)}`);
  return r.stdout.split("\n").filter(Boolean).map((l) => {
    const [status, ...rest] = l.split("\t");
    return { status: status![0]!, path: rest.join("\t") };
  });
}

/** Test files to run: every changed test file that still exists, and the sibling `name.test.*` of every changed source file. */
export function selectTests(repo: string, changed: Changed[]): string[] {
  const out = new Set<string>();
  for (const c of changed) {
    if (c.status === "D") continue;
    const kind = sourceKind(c.path);
    if (kind === "test" && fs.existsSync(path.join(repo, c.path))) out.add(c.path);
    if (kind === "source") {
      const m = /^(.*)\.(ts|tsx|mts|js|mjs|cjs)$/.exec(c.path);
      if (m) for (const ext of ["ts", "mts", "js", "mjs"]) if (fs.existsSync(path.join(repo, `${m[1]}.test.${ext}`))) out.add(`${m[1]}.test.${ext}`);
    }
  }
  return [...out].sort();
}

export const hostTestRunner: TestRunner = (dir, files, tsx) => {
  // Inside `node --test` the child would think it is a nested test run and stop printing the summary: give it a clean environment.
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const r = spawnSync(process.execPath, [tsx, "--test", ...files], { cwd: dir, encoding: "utf8", maxBuffer: 128 * 1024 * 1024, timeout: 15 * 60_000, env });
  return { stdout: r.stdout ?? "", stderr: r.stderr ?? "", status: r.status };
};

function runTests(dir: string, files: string[], tsx: string, runner: TestRunner = hostTestRunner) {
  const r = runner(dir, files, tsx);
  return { tap: parseTap(r.stdout ?? ""), exit: r.status, out: (r.stdout ?? "") + (r.stderr ?? "") };
}

/**
 * The break test: put the pull request's old code back (modified source files from the base; new source files removed), keep its tests, run them.
 * At least one test must fail, or the tests do not depend on the change. Needs a source file; a docs-or-data-only change has nothing to break.
 */
export function breakTest(repo: string, base: string, changed: Changed[], testFiles: string[], tsx: string, runner: TestRunner = hostTestRunner): CheckResult {
  const sources = changed.filter((c) => sourceKind(c.path) === "source" && c.status !== "D");
  if (!sources.length) return { name: "break-test", status: "SKIP", reason: "no source file changed, so there is no code to put back (for a data or config change, break one value by hand and confirm a test fails)" };
  if (!testFiles.length) return { name: "break-test", status: "FAIL", reason: "source files changed but there are no tests to break" };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "precheck-break-"));
  const wt = path.join(tmp, "wt");
  try {
    const add = git(repo, ["worktree", "add", "--detach", wt, "HEAD"]);
    if (add.status !== 0) return { name: "break-test", status: "FAIL", reason: `could not make a scratch copy: ${(add.stderr || "").slice(0, 160)}` };
    const nm = path.join(repo, "node_modules");
    if (fs.existsSync(nm) && !fs.existsSync(path.join(wt, "node_modules"))) fs.symlinkSync(fs.realpathSync(nm), path.join(wt, "node_modules"), "dir");
    const modified = sources.filter((s) => s.status === "M").map((s) => s.path);
    const added = sources.filter((s) => s.status === "A").map((s) => s.path);
    for (const f of modified) git(wt, ["checkout", base, "--", f]);
    for (const f of added) fs.rmSync(path.join(wt, f), { force: true });
    const r = runTests(wt, testFiles, tsx, runner);
    const failed = (r.tap?.fail ?? 0) > 0 || r.exit !== 0;
    const what = `${modified.length ? `put back the old version of ${modified.length} changed source file${modified.length === 1 ? "" : "s"}` : ""}${modified.length && added.length ? " and " : ""}${added.length ? `removed ${added.length} new source file${added.length === 1 ? "" : "s"}` : ""}`;
    if (!failed) return { name: "break-test", status: "FAIL", reason: `with the change undone (${what}) every test still passes: the tests do not prove the change`, details: testFiles };
    const weak = !modified.length;
    return { name: "break-test", status: "PASS", reason: `with the change undone (${what}) ${r.tap ? `${r.tap.fail} test${r.tap.fail === 1 ? "" : "s"} fail` : "the tests fail"}${weak ? " (weak: only new files, so the tests fail at least partly because the file is missing)" : ""}` };
  } finally {
    git(repo, ["worktree", "remove", "--force", wt]);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function parseScripts(repo: string, changed: Changed[]): CheckResult {
  const bad: string[] = [];
  let n = 0;
  for (const c of changed) {
    if (c.status === "D") continue;
    const f = path.join(repo, c.path);
    if (!fs.existsSync(f)) continue;
    let r: ReturnType<typeof spawnSync> | null = null;
    if (/\.json$/i.test(c.path)) { n += 1; try { JSON.parse(fs.readFileSync(f, "utf8").replace(/^﻿/, "")); } catch (e) { bad.push(`${c.path}: not valid JSON (${(e as Error).message.slice(0, 80)})`); } continue; }
    if (/\.(js|mjs|cjs)$/.test(c.path) && !/\.test\./.test(c.path)) r = spawnSync(process.execPath, ["--check", f], { encoding: "utf8" });
    else if (/\.py$/.test(c.path)) r = spawnSync("python3", ["-m", "py_compile", f], { encoding: "utf8" });
    else if (/\.sh$/.test(c.path)) r = spawnSync("bash", ["-n", f], { encoding: "utf8" });
    if (r) { n += 1; if (r.status !== 0) bad.push(`${c.path}: ${String(r.stderr || r.stdout).trim().split("\n")[0]!.slice(0, 120)}`); }
  }
  if (bad.length) return { name: "parse", status: "FAIL", reason: `${bad.length} changed file${bad.length === 1 ? "" : "s"} do not parse`, details: bad };
  return n ? { name: "parse", status: "PASS", reason: `${n} changed JSON, script or Python file${n === 1 ? "" : "s"} parse` } : { name: "parse", status: "SKIP", reason: "no JSON, shell, Python or plain JavaScript file changed" };
}

/** tsx runs the tests: the one given, else the checked-out repo's own, else the one next to this tool (the repo being checked may have no node_modules). */
function findTsx(opts: PrecheckOptions): string {
  const rel = ["node_modules", "tsx", "dist", "cli.mjs"];
  const toolRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", ".."); // fileURLToPath, not URL.pathname: that gives "/C:/..." on Windows
  for (const c of [opts.tsx, path.join(opts.repo, ...rel), path.join(toolRoot, ...rel)]) if (c && fs.existsSync(c)) return c;
  return opts.tsx ?? path.join(opts.repo, ...rel);
}

export function runPrecheck(opts: PrecheckOptions): PrecheckReport {
  const tsx = findTsx(opts);
  const changed = changedFiles(opts.repo, opts.base);
  const diff = git(opts.repo, ["diff", "-U0", "--no-color", `${opts.base}...HEAD`]).stdout;
  const numstat = git(opts.repo, ["diff", "--numstat", `${opts.base}...HEAD`]).stdout.split("\n").filter(Boolean);
  const added = numstat.reduce((s, l) => s + (Number(l.split("\t")[0]) || 0), 0);
  const names = changed.map((c) => c.path);
  const checks: CheckResult[] = [];
  if (!changed.length) {
    checks.push({ name: "changes", status: "FAIL", reason: `no difference between ${opts.base} and HEAD` });
  } else {
    checks.push(checkBody(opts.body), checkScope(names, opts.body), checkForbidden(names, opts.lane, opts.item), checkSecrets(diff), checkDiffSize(added, opts.lane));
    checks.push(checkAsciiPs1(changed.filter((c) => c.status !== "D" && /\.ps1$/i.test(c.path)).map((c) => ({ path: c.path, content: fs.readFileSync(path.join(opts.repo, c.path), "utf8") }))));
    checks.push(checkHeadings(diff), checkClaims(opts.body, diff), parseScripts(opts.repo, changed));
    checks.push(checkCannotFail(changed.filter((c) => c.status !== "D" && sourceKind(c.path) === "test" && fs.existsSync(path.join(opts.repo, c.path))).map((c) => ({ path: c.path, content: fs.readFileSync(path.join(opts.repo, c.path), "utf8") })), { requireTestBlocks: opts.lane === "local" }));
    const hasCode = changed.some((c) => sourceKind(c.path) === "source" && c.status !== "D");
    const testFiles = selectTests(opts.repo, changed);
    if (!hasCode && !testFiles.length) checks.push({ name: "tests", status: "SKIP", reason: "no code or test file changed" });
    else if (hasCode && !testFiles.length) checks.push(checkTests([], null, null)); // never start node --test with no files: it would search the whole repo
    else if (opts.skipTests) checks.push({ name: "tests", status: "SKIP", reason: "skipped by --skip-tests" });
    else {
      const r = runTests(opts.repo, testFiles, tsx, opts.testRunner);
      checks.push(hasCode || testFiles.length ? checkTests(testFiles, r.tap, r.exit) : { name: "tests", status: "SKIP", reason: "nothing to run" });
    }
    checks.push(opts.skipBreak || opts.skipTests ? { name: "break-test", status: "SKIP", reason: "skipped by option" } : breakTest(opts.repo, opts.base, changed, testFiles, tsx, opts.testRunner));
  }
  const counts: Record<string, number> = { PASS: 0, FAIL: 0, WARN: 0, SKIP: 0 };
  for (const c of checks) counts[c.status] = (counts[c.status] ?? 0) + 1;
  return { status: counts.FAIL ? "FAIL" : "PASS", counts, checks, notCovered: NOT_COVERED };
}

export function renderPrecheck(r: PrecheckReport): string {
  const lines: string[] = [];
  for (const c of r.checks) {
    lines.push(`PRECHECK ${c.name} ${c.status} ${c.reason}`);
    for (const d of c.details ?? []) lines.push(`    - ${d}`);
  }
  lines.push(`PRECHECK=${r.status} (${r.counts.PASS} pass, ${r.counts.FAIL} fail, ${r.counts.WARN} warn, ${r.counts.SKIP} skipped)`);
  lines.push("Not covered by this tool: " + r.notCovered.join("; ") + ".");
  return lines.join("\n");
}
