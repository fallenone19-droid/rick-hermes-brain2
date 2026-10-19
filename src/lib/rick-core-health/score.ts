/**
 * CORE HEALTH SCORE (Michael 2026-10-18, 12:18 PM ET): one number for how hard Rick's core is, so Claude Code can harden it until 90%.
 * Six areas, each 0 to 100%, weighted. Pure: the script (scripts/rick-core-health.mts) measures, this adds up and writes the text.
 *
 * WEIGHTS (sum 100) and why:
 *  25  Repeat-mistake guards  the loop has paid the most for these (L-025 56 repeats, L-004 26, L-026 21); a guard that makes a mistake impossible is worth the most
 *  20  Break tests            a guard nobody tests is decoration: switching a safety guard off must fail a test
 *  15  Drills                 outages (WSL crash, full disk, expired login, stuck job...) are rare but they stop everything while Michael is away
 *  15  Test suite green       the net under every other change; a red suite hides new breaks. Green means ZERO failing files: each failing top-level test file costs 10 points of this area
 *  15  Security               a gate that can only fail once, loudly: secret scan, not public, abuse tests
 *  10  Error rate             real but noisy (it moves with how busy Rick is), so it counts least
 * TARGET: 90% overall. Each area is shown so the weakest is worked first.
 */
export type Area = { id: string; name: string; weight: number; score: number; line: string; details: string[] };

export const WEIGHTS: Record<string, number> = { guards: 25, breaks: 20, drills: 15, suite: 15, security: 15, errors: 10 };
export const TARGET = 90;

export const pct = (x: number) => Math.round(Math.max(0, Math.min(1, x)) * 1000) / 10;

export function total(areas: readonly Area[]): number {
  const w = areas.reduce((a, r) => a + r.weight, 0) || 1;
  return Math.round((areas.reduce((a, r) => a + r.score * r.weight, 0) / w) * 1000) / 10;
}

/** The weakest area counting what it could add to the total (weight x missing score): that is where the next pull request goes. */
export function weakest(areas: readonly Area[]): Area {
  return [...areas].sort((a, b) => (1 - b.score) * b.weight - (1 - a.score) * a.weight)[0]!;
}

/** Errors per day against the baseline day-rate: at the baseline = 0%, at a quarter of it or less = 100%, straight line between. */
export function errorScore(perDayNow: number, baselinePerDay: number): number {
  if (baselinePerDay <= 0) return perDayNow <= 0 ? 1 : 0;
  return Math.max(0, Math.min(1, (baselinePerDay - perDayNow) / (0.75 * baselinePerDay)));
}

export function render(opts: { at: string; areas: readonly Area[]; baseline?: { at: string; total: number; areas: Record<string, number> } | null; history?: Array<{ at: string; total: number; note: string }> }): string {
  const t = total(opts.areas);
  const out: string[] = ["# CORE HEALTH", "", `**${t}%** (target ${TARGET}%), measured ${opts.at}.${opts.baseline ? ` Baseline: ${opts.baseline.total}% (${opts.baseline.at}).` : ""}`, ""];
  out.push("| Area | Weight | Now | Baseline | What it measures |", "|---|---|---|---|---|");
  for (const a of opts.areas) out.push(`| ${a.name} | ${a.weight} | ${pct(a.score)}% | ${opts.baseline ? `${opts.baseline.areas[a.id] ?? "?"}%` : "this is the baseline"} | ${a.line} |`);
  const w = weakest(opts.areas);
  out.push("", `**Weakest (most points to gain): ${w.name}.** Next pull request goes there.`, "", "## Details");
  for (const a of opts.areas) out.push("", `### ${a.name}: ${pct(a.score)}%`, ...a.details.map((d) => `- ${d}`));
  if (opts.history?.length) out.push("", "## History (after each landed pull request)", ...opts.history.map((h) => `- ${h.at}: ${h.total}% ${h.note}`));
  out.push("", "## How the score is made", "Weights: " + Object.entries(WEIGHTS).map(([k, v]) => `${k} ${v}`).join(", ") + ". Each area is the fraction of its checks that pass (errors: see below). Re-measure with `npx tsx scripts/rick-core-health.mts --write`.", "Error rate: errors in the doctor log per day (counted by the narrow pattern in the script) against the 7-day baseline; at the baseline the area is 0%, at a quarter of it or less 100%.", "");
  return out.join("\n");
}

// ---------- the pure parts of each measurement (the script only gathers inputs) ----------

/** Every failing top-level test file costs this much of the suite area: green means zero, and a pass fraction (99%) would hide a red suite. */
export const SUITE_PENALTY = 0.1;

export type Lesson = { id: string; repeats: number; title: string };

/** Guards: lessons with 5+ repeats whose fix task is DONE. A missing lessons file is NOT a perfect score: it is unknown, so 0. */
export function guardsScore(lessons: readonly Lesson[] | null, doneIds: ReadonlySet<string>): { score: number; details: string[] } {
  if (!lessons) return { score: 0, details: ["INPUT MISSING: the doctor's lessons-status.json could not be read, so nothing is proven (counted as 0%)."] };
  const rows = lessons.filter((l) => l.repeats >= 5).sort((a, b) => b.repeats - a.repeats);
  if (!rows.length) return { score: 1, details: ["No lesson has 5 or more repeats."] };
  const done = rows.filter((r) => doneIds.has(r.id));
  return { score: done.length / rows.length, details: [`${done.length} of ${rows.length} lessons are guarded.`, ...rows.map((r) => `${doneIds.has(r.id) ? "GUARDED" : "open   "} ${r.id} (${r.repeats} repeats): ${r.title}`)] };
}

/** Failing test FILES in a TAP log from `node --test`. node prints a failing case at column 0 too, so names are not files: each failing entry's `location:` line (file:line:col) names the file, and every failing file counts once however many of its cases fail. An entry without a location counts under its own name. Null when there are no entries or the run is incomplete (no "# tests" and "# fail" summary lines), so a cut-off log is never scored. */
export function parseSuiteLog(text: string): { total: number; bad: string[]; tests: number | null; fail: number | null } | null {
  const src = String(text);
  const heads = [...src.matchAll(/^(not ok|ok) \d+ - (.+?)(?: #.*)?$/gm)];
  const n = (re: RegExp) => { const m = re.exec(src); return m ? Number(m[1]) : null; };
  const tests = n(/^# tests (\d+)/m);
  const fail = n(/^# fail (\d+)/m);
  if (!heads.length || tests == null || fail == null) return null;
  const files = new Set<string>();
  const bad = new Set<string>();
  heads.forEach((m, i) => {
    const block = src.slice(m.index!, i + 1 < heads.length ? heads[i + 1]!.index : undefined);
    const loc = /^\s+location: '(.+?):\d+:\d+'/m.exec(block)?.[1];
    const file = loc ? loc.replace(/^.*?\/((?:src|scripts|control-center|test|tests|lib)\/.*)$/, "$1") : m[2]!;
    files.add(file);
    if (m[1] === "not ok") bad.add(file);
  });
  return { total: files.size, bad: [...bad], tests, fail };
}

export function suiteScore(parsed: ReturnType<typeof parseSuiteLog>): { score: number; details: string[] } {
  if (!parsed) return { score: 0, details: ["INPUT MISSING: no full-suite log (a `npx tsx --test` run saved to hermes/rick-health/suite.log): counted as 0%."] };
  return { score: Math.max(0, 1 - SUITE_PENALTY * parsed.bad.length), details: [`${parsed.bad.length} test file(s) failing${parsed.tests != null ? ` (${parsed.tests} tests, ${parsed.fail} failing)` : ""}.`, ...parsed.bad.slice(0, 40).map((b) => `FAILING ${b}`)] };
}

export type DrillScenario = { name: string; drill: number | null };
export function drillsScore(passed: ReadonlySet<number>, scenarios: readonly DrillScenario[]): { score: number; details: string[] } {
  const ok = scenarios.filter((s) => s.drill != null && passed.has(s.drill)).length;
  return { score: scenarios.length ? ok / scenarios.length : 0, details: [`${ok} of ${scenarios.length} scenarios have a passing drill.`, ...scenarios.map((s) => `${s.drill != null && passed.has(s.drill) ? "DRILLED " : s.drill != null ? "FAILING " : "no drill"} ${s.name}`)] };
}

/** A guard is CAUGHT only if the same tests pass with it on (the control) and fail with it off. Anything else is a miss, and says why. */
export function classifyMutation(m: { found: boolean; controlPassed: boolean; mutatedPassed: boolean }): { caught: boolean; why: string } {
  if (!m.found) return { caught: false, why: "the line to switch off was not found (the guard moved: update the list)" };
  if (!m.controlPassed) return { caught: false, why: "the tests fail even with the guard on, so nothing is proven" };
  if (m.mutatedPassed) return { caught: false, why: "switching it off left every test passing" };
  return { caught: true, why: "" };
}

/** Errors per day and in the last 24 hours from the doctor's log. A missing or empty log is unknown (null), never zero errors. */
export function countErrors(logText: string | null, now: Date, pattern: RegExp): { byDay: Map<string, number>; last24: number } | null {
  if (!logText || !logText.trim()) return null;
  // Evidence needs timestamped lines: a log with none (garbage, wrong file, truncated to nothing) is unknown, never "zero errors".
  if (!/^\d{4}-\d{2}-\d{2}T[\d:.]+Z /m.test(logText)) return null;
  const byDay = new Map<string, number>();
  const cut = now.getTime() - 24 * 3_600_000;
  let last24 = 0;
  for (const l of logText.split("\n")) {
    const m = /^(\d{4}-\d{2}-\d{2})T([\d:.]+)Z (.*)$/.exec(l);
    if (!m || !pattern.test(m[3]!)) continue;
    byDay.set(m[1]!, (byDay.get(m[1]!) ?? 0) + 1);
    if (Date.parse(`${m[1]}T${m[2]}Z`) >= cut) last24 += 1;
  }
  return { byDay, last24 };
}

export type RunResult = { name: string; kind: "smoke" | "tests"; status: number | null; stdout: string; error?: string };

/** Abuse credit needs EVERY listed run to have completed affirmatively: the smoke prints its PASS line and exits 0; a test run exits 0 with passes and "# fail 0". A missing, timed-out, malformed or failing run gives no credit, and the reason is listed. */
export function abuseEvidence(runs: readonly RunResult[]): { ok: boolean; details: string[] } {
  if (!runs.length) return { ok: false, details: ["no abuse runs were configured: no credit"] };
  const lines = runs.map((r) => {
    if (r.error || r.status !== 0) return { ok: false, line: `${r.name}: no credit (${r.error ?? `exit ${r.status}`})` };
    if (r.kind === "smoke") { const ok = /^RICK_SECURITY_ABUSE_SMOKE=PASS$/m.test(r.stdout); return { ok, line: `${r.name}: ${ok ? "passed" : "no credit (no PASS line)"}` }; }
    const pass = Number(/^# pass (\d+)/m.exec(r.stdout)?.[1] ?? 0);
    const fail = /^# fail (\d+)/m.exec(r.stdout)?.[1];
    const ok = pass > 0 && fail === "0";
    return { ok, line: `${r.name}: ${ok ? `${pass} passed, 0 failed` : `no credit (${pass} passed, fail=${fail ?? "unknown"})`}` };
  });
  return { ok: lines.every((l) => l.ok), details: lines.map((l) => l.line) };
}

/** The security area: each of three checks is worth a third; a check that could not be made counts as failed. */
export function securityScore(checks: { secretScan: boolean; notPublic: boolean; abuse: boolean }): number {
  return [checks.secretScan, checks.notPublic, checks.abuse].filter(Boolean).length / 3;
}

/**
 * The Command Center listener check from a PowerShell run: credit only for a COMPLETED run (exit 0, no error, no signal, not timed out) that printed
 * at least one address, every one of them loopback. A timed-out or failed query with partial output, or no output, is unknown and earns nothing.
 */
export function listenerCheck(r: { status: number | null; signal?: string | null; error?: string; stdout: string }): { ok: boolean; addrs: string[]; why: string } {
  if (r.error) return { ok: false, addrs: [], why: `the query could not run (${r.error})` };
  if (r.signal) return { ok: false, addrs: [], why: `the query was killed (${r.signal}), probably a timeout` };
  if (r.status !== 0) return { ok: false, addrs: [], why: `the query exited ${r.status}` };
  const addrs = String(r.stdout).split(/\s+/).filter(Boolean);
  if (!addrs.length) return { ok: false, addrs, why: "no listener was reported (nothing to check)" };
  return addrs.every((a) => a === "127.0.0.1" || a === "::1") ? { ok: true, addrs, why: "" } : { ok: false, addrs, why: "a listener is on a non-loopback address" };
}

/**
 * The listener query can be slow or hang when the doctor starts the measurement detached (2026-10-19: it timed out at 20 s and the area dropped from 100% to
 * 66.7%). It is tried up to `attempts` times; the first run that COMPLETED (no error, no signal) is judged by listenerCheck; if none completed, the last one's
 * reason is returned (and earns nothing).
 */
export function listenerCheckWithRetry(run: () => { status: number | null; signal?: string | null; error?: string; stdout: string }, attempts = 2): { ok: boolean; addrs: string[]; why: string; attempts: number } {
  let last = { ok: false, addrs: [] as string[], why: "the query never ran" };
  for (let i = 1; i <= attempts; i++) {
    const r = run();
    const c = listenerCheck(r);
    last = c;
    const completed = !r.error && !r.signal && r.status === 0;
    if (completed) return { ...c, attempts: i };
  }
  return { ...last, attempts };
}
