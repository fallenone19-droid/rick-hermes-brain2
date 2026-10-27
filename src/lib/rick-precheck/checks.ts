/**
 * The local pre-check: the mechanical things the Inspector keeps failing pull requests for, run BEFORE the Inspector so a worker (Claude Code or a local one)
 * fixes them first. Pure checks live here; run.ts does the git and test running. Nothing here uses a model: a model's opinion is never a pass.
 * Every check answers PASS, FAIL (fix it before the Inspector), WARN (look at it) or SKIP (does not apply, said why).
 */
import { LOOP_FILE_PREFIXES } from "../rick-loop-doctor/decide";
import { findUnbackedClaims } from "../rick-development-supervisor/card-claims";

export type Status = "PASS" | "FAIL" | "WARN" | "SKIP";
export type CheckResult = { name: string; status: Status; reason: string; details?: string[] };
export type Lane = "claude-code" | "cursor" | "local";

const res = (name: string, status: Status, reason: string, details?: string[]): CheckResult => ({ name, status, reason, ...(details && details.length ? { details: details.slice(0, 12) } : {}) });
const norm = (p: string) => p.replace(/\\/g, "/").replace(/^\.\//, "").trim();
const isTestFile = (p: string) => /\.test\.(ts|tsx|mts|js|mjs|cjs)$/.test(p);

/** Paths a LOCAL worker may never touch: the loop files the Supervisor already refuses for ordinary tasks, plus the Inspector, gates, installers, security and instructions. */
export const LOCAL_LANE_EXTRA_FORBIDDEN: readonly string[] = [
  "src/lib/rick-inspector/", "src/lib/rick-development-supervisor/", "src/lib/rick-precheck/", "control-center/lib/kill-switch.js", "lessons/", ".cursor/", "AGENTS.md", "CLAUDE.md", "rick/LOCKED-PLAN.md",
  // things that run code when git or npm touches them
  ".husky/", ".github/", ".gitattributes", ".gitignore", "package.json", "package-lock.json",
  "scripts/rick-android-release", "scripts/rick-license-check-package.mts", "src/lib/rick-asset-library/license-policy.ts",
];
export const LOCAL_LANE_MAX_ADDED_LINES = 400;

/* ---------- the PR text ---------- */

export type FilesRow = { path: string; reason: string };
/** The "## Files in this PR" table: one `path` per row with a reason in the next cell. */
export function parseFilesTable(body: string): { found: boolean; rows: FilesRow[] } {
  const lines = String(body ?? "").replace(/\r\n/g, "\n").split("\n");
  const start = lines.findIndex((l) => /^#{1,4}\s*Files in this PR\s*$/i.test(l.trim()));
  if (start < 0) return { found: false, rows: [] };
  const rows: FilesRow[] = [];
  for (let i = start + 1; i < lines.length; i++) {
    const l = lines[i]!.trim();
    if (/^#{1,4}\s/.test(l)) break;
    if (!l.startsWith("|") || /^\|[\s:|-]+\|?$/.test(l)) continue;
    const cells = l.split("|").slice(1, -1).map((c) => c.trim());
    const m = /`([^`]+)`/.exec(cells[0] ?? "");
    if (!m) continue;
    rows.push({ path: norm(m[1]!), reason: (cells[1] ?? "").trim() });
  }
  return { found: true, rows };
}

const BODY_SOFT_MAX = 2500;
const BODY_HARD_MAX = 4000;

export function checkBody(body: string | null): CheckResult {
  if (body == null) return res("pr-text", "WARN", "no PR text given: the Files table, scope and claims checks did NOT run (pass --pr-body <file>)");
  const problems: string[] = [];
  const t = parseFilesTable(body);
  if (!t.found) problems.push('there is no "## Files in this PR" table');
  else if (t.rows.length === 0) problems.push("the Files table has no rows");
  for (const r of t.rows) if (!r.reason) problems.push(`row \`${r.path}\` has no reason`);
  const seen = new Set<string>();
  for (const r of t.rows) {
    if (seen.has(r.path)) problems.push(`\`${r.path}\` is listed twice (one file per row)`);
    seen.add(r.path);
  }
  if (/shut(?:\s|-)?down/i.test(body)) problems.push('the words "shut down" appear: the approval-card writer reads them as a claim about Rick\'s own stop switch (use "closed" or "ended")');
  if (body.length > BODY_HARD_MAX) problems.push(`the PR text is ${body.length} characters (over ${BODY_HARD_MAX}): the card writer fails on long text; move evidence to the first comment`);
  if (problems.length) return res("pr-text", "FAIL", `${problems.length} problem${problems.length === 1 ? "" : "s"} in the PR text`, problems);
  if (body.length > BODY_SOFT_MAX) return res("pr-text", "WARN", `the PR text is ${body.length} characters; the card writer may struggle over ${BODY_SOFT_MAX}`);
  return res("pr-text", "PASS", `Files table with ${t.rows.length} row${t.rows.length === 1 ? "" : "s"}, each with a reason; ${body.length} characters`);
}

/** Every changed file is in the Files table and every table row is a changed file. A row ending in "/" covers that folder. */
export function checkScope(changed: string[], body: string | null): CheckResult {
  if (body == null) return res("scope", "WARN", "no PR text given, so the Files table was NOT compared with the diff");
  const t = parseFilesTable(body);
  if (!t.found) return res("scope", "FAIL", 'no "## Files in this PR" table to compare with');
  const ch = changed.map(norm);
  const covered = (f: string) => t.rows.some((r) => r.path === f || (r.path.endsWith("/") && f.startsWith(r.path)));
  const notListed = ch.filter((f) => !covered(f));
  const notChanged = t.rows.filter((r) => !ch.some((f) => f === r.path || (r.path.endsWith("/") && f.startsWith(r.path)))).map((r) => r.path);
  const problems = [...notListed.map((f) => `changed but not in the Files table: ${f}`), ...notChanged.map((f) => `in the Files table but not changed: ${f}`)];
  if (problems.length) return res("scope", "FAIL", `${problems.length} file${problems.length === 1 ? "" : "s"} do not match the Files table`, problems);
  return res("scope", "PASS", `${ch.length} changed file${ch.length === 1 ? "" : "s"}, all in the Files table and no extra rows`);
}

/** Loop files need a loop- task; a local worker also keeps away from the Inspector, gates, installers and instructions. */
export function checkForbidden(changed: string[], lane: Lane, item: string | null): CheckResult {
  const loopTask = !!item && item.startsWith("loop-");
  const lists: string[] = [];
  if (!loopTask || lane === "local") lists.push(...LOOP_FILE_PREFIXES);
  if (lane === "local") lists.push(...LOCAL_LANE_EXTRA_FORBIDDEN);
  if (!lists.length) return res("forbidden-paths", "SKIP", "a loop- task by Claude Code may change loop files (the Supervisor still checks)");
  const hits = changed.map(norm).filter((f) => lists.some((p) => f === p || f.startsWith(p)));
  if (hits.length) return res("forbidden-paths", "FAIL", `${hits.length} file${hits.length === 1 ? "" : "s"} this ${lane === "local" ? "local worker" : "task"} may not change`, hits.map((f) => `${f}${loopTask ? "" : " (loop or protected file in a task not named loop-)"}`));
  return res("forbidden-paths", "PASS", `none of the ${changed.length} changed files is a loop or protected file`);
}

/* ---------- the diff ---------- */

export type AddedLine = { file: string; line: number; text: string };
/** Added lines of a `git diff -U0` with their file and new line number. */
export function addedLines(diff: string): AddedLine[] {
  const out: AddedLine[] = [];
  let file = "";
  let n = 0;
  for (const l of diff.split("\n")) {
    const f = /^\+\+\+ b\/(.+)$/.exec(l);
    if (f) { file = f[1]!; continue; }
    const h = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(l);
    if (h) { n = Number(h[1]); continue; }
    if (l.startsWith("+") && !l.startsWith("+++")) { out.push({ file, line: n, text: l.slice(1) }); n += 1; }
  }
  return out;
}

const SECRET_RULES: Array<[string, RegExp]> = [
  ["an API key (sk-...)", /\bsk-[A-Za-z0-9_-]{8,}/],
  ["a GitHub token", /\bgh[pousr]_[A-Za-z0-9]{20,}|\bgithub_pat_[A-Za-z0-9_]{20,}/],
  ["a JSON web token", /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/],
  ["an AWS key", /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/],
  ["a private key", /-----BEGIN [A-Z ]*PRIVATE KEY/],
  ["a password or token assignment", /\b(?:api[_-]?key|secret|token|password|passwd|authorization)\b["']?\s*[:=]\s*["'][^"'\s,;]{12,}["']/i],
  ["a bearer token", /bearer\s+[A-Za-z0-9._-]{16,}/i],
  ["a Discord webhook", /discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/\S+/i],
  ["another person's home folder", /\/mnt\/c\/Users\/(?!falle\b|Public\b|<)[^/\s"']+|C:\\Users\\(?!falle\b|Public\b|<)[^\\\s"']+/i],
];
/** Where the rule fired, never what it matched: the report must not print a secret. */
export function checkSecrets(diff: string): CheckResult {
  const hits: string[] = [];
  for (const a of addedLines(diff)) for (const [label, re] of SECRET_RULES) if (re.test(a.text)) hits.push(`${a.file}:${a.line} looks like ${label}`);
  if (hits.length) return res("secrets-and-private-paths", "FAIL", `${hits.length} added line${hits.length === 1 ? "" : "s"} look like secrets or private paths`, hits);
  return res("secrets-and-private-paths", "PASS", "no added line looks like a secret, token or someone else's folder");
}

export function checkDiffSize(added: number, lane: Lane): CheckResult {
  if (lane === "local") {
    return added > LOCAL_LANE_MAX_ADDED_LINES ? res("diff-size", "FAIL", `${added} added lines is over the local worker cap of ${LOCAL_LANE_MAX_ADDED_LINES}`) : res("diff-size", "PASS", `${added} added lines (local cap ${LOCAL_LANE_MAX_ADDED_LINES})`);
  }
  return added > 1500 ? res("diff-size", "WARN", `${added} added lines is large; the Inspector takes longer and fails more often on big pull requests`) : res("diff-size", "PASS", `${added} added lines`);
}

/** Installed .ps1 scripts must be plain ASCII (the Windows PowerShell 5.1 reader mangles anything else). */
export function checkAsciiPs1(files: Array<{ path: string; content: string }>): CheckResult {
  const ps1 = files.filter((f) => /\.ps1$/i.test(f.path));
  if (!ps1.length) return res("ascii-ps1", "SKIP", "no .ps1 file changed");
  const bad: string[] = [];
  for (const f of ps1) f.content.split("\n").forEach((l, i) => { if (/[^\x00-\x7f]/.test(l)) bad.push(`${f.path}:${i + 1} has a non-ASCII character`); });
  return bad.length ? res("ascii-ps1", "FAIL", `${bad.length} line${bad.length === 1 ? "" : "s"} with non-ASCII text in .ps1 files`, bad) : res("ascii-ps1", "PASS", `${ps1.length} .ps1 file${ps1.length === 1 ? "" : "s"}, all ASCII`);
}

/** A markdown heading removed (or reworded) in a doc without the same heading appearing again in that file. */
export function checkHeadings(diff: string): CheckResult {
  const removed = new Map<string, string[]>();
  const added = new Map<string, Set<string>>();
  let file = "";
  for (const l of diff.split("\n")) {
    const f = /^\+\+\+ b\/(.+)$/.exec(l);
    if (f) { file = f[1]!; continue; }
    if (/^--- /.test(l) || !/\.md$/i.test(file)) continue;
    const h = /^([+-])(#{1,6}\s+.+)$/.exec(l);
    if (!h) continue;
    const text = h[2]!.trim();
    if (h[1] === "-") removed.set(file, [...(removed.get(file) ?? []), text]);
    else added.set(file, (added.get(file) ?? new Set()).add(text));
  }
  const lost: string[] = [];
  for (const [f, hs] of removed) for (const h of hs) if (!added.get(f)?.has(h)) lost.push(`${f}: "${h}" was removed or reworded`);
  return lost.length ? res("doc-headings", "FAIL", `${lost.length} heading${lost.length === 1 ? "" : "s"} removed from docs (a replace once deleted one by accident)`, lost) : res("doc-headings", "PASS", "no markdown heading was removed");
}

/** L-025: PR text that says it changes the stop switch, spending, publishing and so on must have that change in the diff. */
export function checkClaims(body: string | null, diff: string): CheckResult {
  if (body == null) return res("claims-backed", "WARN", "no PR text given, so claims in it were NOT compared with the diff");
  const unbacked = findUnbackedClaims({ body }, diff);
  if (unbacked.length) return res("claims-backed", "FAIL", `${unbacked.length} claim${unbacked.length === 1 ? "" : "s"} in the PR text with no matching change in the diff`, unbacked.map((u) => `${u.label}: "${u.said.slice(0, 140)}"`));
  return res("claims-backed", "PASS", "every safety claim in the PR text has a matching change in the diff");
}

/* ---------- test output ---------- */

export type TapSummary = { tests: number; pass: number; fail: number; skipped: number };
export function parseTap(out: string): TapSummary | null {
  const n = (k: string) => Number(new RegExp(`^# ${k} (\\d+)`, "m").exec(out)?.[1] ?? NaN);
  const s = { tests: n("tests"), pass: n("pass"), fail: n("fail"), skipped: n("skipped") };
  return [s.tests, s.pass, s.fail, s.skipped].some(Number.isNaN) ? null : s;
}

export function checkTests(files: string[], tap: TapSummary | null, exit: number | null): CheckResult {
  if (!files.length) return res("tests", "FAIL", "the pull request changes code but no test file was found for it (a sibling *.test.ts or a changed test)");
  if (!tap) return res("tests", "FAIL", `the tests did not finish (exit ${exit ?? "none"}, no summary)`);
  if (tap.fail > 0 || exit) return res("tests", "FAIL", `${tap.fail} of ${tap.tests} tests fail in ${files.length} file${files.length === 1 ? "" : "s"}`);
  if (tap.skipped > 0) return res("tests", "WARN", `${tap.pass} of ${tap.tests} pass but ${tap.skipped} are skipped: run them yourself where they can run and say so in the PR`);
  return res("tests", "PASS", `${tap.pass} of ${tap.tests} tests pass, 0 skipped, in ${files.length} file${files.length === 1 ? "" : "s"}`);
}

/* ---------- tests that cannot fail ---------- */

const ASSERT_CALL = /\b(?:assert(?:\.(?:ok|equal|strictEqual|deepEqual|deepStrictEqual|notEqual|notStrictEqual|match|doesNotMatch|throws|rejects|doesNotThrow|fail))?|expect)\s*\(/;
const TEST_CALL = /(?:^|[^\w.])(?:test|it)(?:\.(?:only|skip))?\s*\(/m;
const LITERAL = String.raw`(?:true|1|"[^"]+"|'[^']+')`;

/**
 * One finding per assertion or test that cannot go red. Pure text rules; a model's opinion is never used.
 * `requireTestBlocks` (the local lane, whose tasks ask for node:test): assertions must sit inside a test() or it() block, not at the top level of the file.
 */
export function cannotFailFindings(path: string, content: string, opts: { requireTestBlocks?: boolean } = {}): string[] {
  const out: string[] = [];
  const lines = content.split("\n");
  const codeOf = (l: string) => l.replace(/\/\/.*$/, "");
  lines.forEach((line, i) => {
    const where = `${path}:${i + 1}`;
    const code = codeOf(line);
    if (new RegExp(String.raw`\bassert(?:\.ok)?\(\s*${LITERAL}\s*[,)]`).test(code)) out.push(`${where} asserts a fixed true value, so it can never fail`);
    else if (/\bassert\.(?:equal|strictEqual|deepEqual|deepStrictEqual)\(\s*([^,()]+?)\s*,\s*\1\s*[,)]/.test(code)) out.push(`${where} compares a value with itself, so it can never fail`);
    else if (/\bexpect\(\s*true\s*\)\.toBe\(\s*true\s*\)/.test(code)) out.push(`${where} expects true to be true, so it can never fail`);
    if (/\bif\s*\(\s*(?:false|0|null|undefined)\s*\)/.test(code) && lines.slice(i, i + 4).some((l) => ASSERT_CALL.test(codeOf(l)))) out.push(`${where} guards an assertion with a condition that is never true`);
    if (opts.requireTestBlocks && /^(?:assert|expect)\b/.test(code) && ASSERT_CALL.test(code)) out.push(`${where} is an assertion at the top level of the file, outside any test`);
  });
  for (const m of content.matchAll(/\b(?:test|it)\(\s*(?:"[^"]*"|'[^']*'|`[^`]*`)\s*,\s*(?:async\s*)?\(\s*\)\s*=>\s*\{\s*\}\s*\)/g)) out.push(`${path}:${content.slice(0, m.index ?? 0).split("\n").length} is a test with an empty body`);
  const asserts = lines.filter((l) => ASSERT_CALL.test(codeOf(l))).length;
  if (!asserts) out.push(`${path} has no assertion at all`);
  else if (opts.requireTestBlocks && !TEST_CALL.test(content)) out.push(`${path} has assertions but no test() or it() block: they run outside any test`);
  return out;
}

/** Fails a pull request whose new or changed test files hold a test that cannot go red. */
export function checkCannotFail(files: Array<{ path: string; content: string }>, opts: { requireTestBlocks?: boolean } = {}): CheckResult {
  if (!files.length) return res("cannot-fail", "SKIP", "no test file added or changed");
  const found = files.flatMap((f) => cannotFailFindings(f.path, f.content, opts));
  if (found.length) return res("cannot-fail", "FAIL", `${found.length} test problem${found.length === 1 ? "" : "s"}: a test that cannot fail proves nothing`, found);
  return res("cannot-fail", "PASS", `${files.length} test file${files.length === 1 ? "" : "s"} checked: every one has assertions that can go red`);
}

export const sourceKind = (p: string): "test" | "source" | "other" => (isTestFile(p) ? "test" : /\.(ts|tsx|mts|js|mjs|cjs|py)$/.test(p) ? "source" : "other");
