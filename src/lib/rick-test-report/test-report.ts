/**
 * The report Michael asked for at the end of the 24-hour no-limit test (8 AM): what was launched, passed and failed; the FIRST-TRY PASS RATE
 * (the main success number) at the start and at the end of the test, by job type and by model; grades by model; OpenAI against Claude; what
 * the OpenAI Inspector cost and how many Claude calls it saved; the rules learned; estimated Cursor and Claude Max usage; every stop.
 * Pure: the script (scripts/rick-test-report.mts) gathers the inputs from Rick's files and writes the text.
 */
const PASS = new Set(["A", "B"]);
const GRADES = ["A", "B", "C", "D", "F"] as const;

export type VerdictRow = { pr: number; item: string; grade: string; inspectedAt: string; inspector: string };
export type JobRow = { item: string; createdAt: string; started: boolean; state: string; model: string | null };
export type ReportInput = {
  start: string;
  end: string;
  now: string;
  verdicts: VerdictRow[];
  jobs: JobRow[];
  /** Roadmap item -> its job type (the skill pack type, or the item's own prefix). */
  typeOf: (item: string) => string;
  escalatedItems: string[];
  openai: { calibration: { agreed: number; of: number; passed: boolean; costUsd: number } | null; usage: Array<{ at: string; purpose: string; costUsd: number }>; capUsd: number };
  rules: Array<{ type: string; text: string; addedAt: string; seen: number }>;
  cursorLine: string;
  maxLine: string;
  stops: string[];
};

export type Rate = { passed: number; of: number; pct: number | null };
const rate = (passed: number, of: number): Rate => ({ passed, of, pct: of ? Math.round((passed / of) * 100) : null });
const show = (r: Rate) => (r.pct == null ? "no jobs yet" : `${r.pct}% (${r.passed} of ${r.of})`);
const t = (iso: string) => Date.parse(iso);

/** Pure: for each roadmap item, its first inspection ever decides "first try". An item whose first inspection is before the window is not counted in it. */
export function firstTryRows(verdicts: readonly VerdictRow[], from: number, to: number): VerdictRow[] {
  const firstOf = new Map<string, VerdictRow>();
  for (const v of [...verdicts].sort((a, b) => t(a.inspectedAt) - t(b.inspectedAt))) if (!firstOf.has(v.item)) firstOf.set(v.item, v);
  return [...firstOf.values()].filter((v) => t(v.inspectedAt) >= from && t(v.inspectedAt) < to);
}

export function firstTryRate(verdicts: readonly VerdictRow[], from: number, to: number): Rate {
  const rows = firstTryRows(verdicts, from, to);
  return rate(rows.filter((v) => PASS.has(v.grade)).length, rows.length);
}

/** The worker model of a verdict: the newest job for the same item created before the inspection. */
export function modelOfVerdict(v: VerdictRow, jobs: readonly JobRow[]): string {
  const before = jobs.filter((j) => j.item === v.item && t(j.createdAt) <= t(v.inspectedAt)).sort((a, b) => t(b.createdAt) - t(a.createdAt));
  return before[0]?.model || "unknown";
}

function tally(rows: readonly VerdictRow[], key: (v: VerdictRow) => string): Array<[string, Rate]> {
  const by = new Map<string, VerdictRow[]>();
  for (const r of rows) by.set(key(r), [...(by.get(key(r)) ?? []), r]);
  return [...by].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, rate(v.filter((x) => PASS.has(x.grade)).length, v.length)]);
}

export function buildTestReport(i: ReportInput): string {
  const s = t(i.start), e = t(i.end), third = (e - s) / 3;
  const week = 7 * 24 * 3_600_000;
  const inWin = (iso: string) => t(iso) >= s && t(iso) < e;
  const winVerdicts = i.verdicts.filter((v) => inWin(v.inspectedAt));
  const launched = i.jobs.filter((j) => j.started && inWin(j.createdAt));
  const passedItems = new Set(winVerdicts.filter((v) => PASS.has(v.grade)).map((v) => v.item));
  const failedVerdicts = winVerdicts.filter((v) => !PASS.has(v.grade));
  const out: string[] = [];
  out.push("# 24-hour no-limit test report", "", `Test window: ${i.start} to ${i.end}. Written ${i.now}.`, "");

  out.push("## Tasks", `- Launched: ${launched.length} Cursor workers.`, `- Passed the Inspector (grade B or better): ${passedItems.size} tasks.`, `- Failed inspections: ${failedVerdicts.length} (below B), across ${new Set(failedVerdicts.map((v) => v.item)).size} tasks.`, `- Gave up (3 failures, sent to you): ${i.escalatedItems.length}${i.escalatedItems.length ? ` (${i.escalatedItems.join(", ")})` : ""}.`, "");

  out.push(
    "## First-try pass rate (the main number)",
    `- Before the test (the 7 days before): ${show(firstTryRate(i.verdicts, s - week, s))}`,
    `- First third of the test: ${show(firstTryRate(i.verdicts, s, s + third))}`,
    `- Last third of the test: ${show(firstTryRate(i.verdicts, e - third, e + 1))}`,
    `- Whole test: ${show(firstTryRate(i.verdicts, s, e))}`,
    "",
  );
  const rows = firstTryRows(i.verdicts, s, e);
  const types = tally(rows, (r) => i.typeOf(r.item));
  const models = tally(rows, (r) => modelOfVerdict(r, i.jobs));
  out.push("By job type:", ...(types.length ? types.map(([k, r]) => `- ${k}: ${show(r)}`) : ["- no jobs finished their first inspection in the window"]), "");
  out.push("By worker model:", ...(models.length ? models.map(([k, r]) => `- ${k}: ${show(r)}`) : ["- none"]), "");

  out.push("## Grades by worker model (every inspection in the window)");
  const grades = new Map<string, Record<string, number>>();
  for (const v of winVerdicts) {
    const m = modelOfVerdict(v, i.jobs);
    const row = grades.get(m) ?? Object.fromEntries(GRADES.map((g) => [g, 0]));
    if (v.grade in row) row[v.grade] += 1;
    grades.set(m, row);
  }
  out.push("| Model | A | B | C | D | F |", "|---|---|---|---|---|---|", ...(grades.size ? [...grades].sort(([a], [b]) => a.localeCompare(b)).map(([m, r]) => `| ${m} | ${GRADES.map((g) => r[g]).join(" | ")} |`) : ["| (none) | | | | | |"]), "");

  const openaiRuns = winVerdicts.filter((v) => v.inspector.startsWith("openai:"));
  const spent = i.openai.usage.reduce((a, u) => a + u.costUsd, 0);
  const byPurpose = (p: string) => i.openai.usage.filter((u) => u.purpose === p).reduce((a, u) => a + u.costUsd, 0);
  out.push(
    "## OpenAI Inspector",
    i.openai.calibration ? `- Calibration against Claude: ${i.openai.calibration.agreed} of ${i.openai.calibration.of} agree (8 needed): ${i.openai.calibration.passed ? "passed" : "NOT passed"}.` : "- Calibration: not run.",
    `- Pull requests the OpenAI Inspector judged in the window: ${openaiRuns.length}. Claude Inspector calls saved: ${openaiRuns.length}.`,
    `- OpenAI cost: about $${spent.toFixed(2)} of the $${i.openai.capUsd} test cap (calibration $${byPurpose("calibration").toFixed(2)}, inspections $${byPurpose("inspection").toFixed(2)}, learning $${byPurpose("learn").toFixed(2)}).`,
    "",
  );

  const learned = i.rules.filter((r) => inWin(r.addedAt));
  out.push("## Rules learned from passes after failures", ...(learned.length ? learned.map((r) => `- [${r.type}] ${r.text}`) : ["- none yet"]), "");
  out.push("## Usage", `- Cursor (estimate): ${i.cursorLine}`, `- Claude Max: ${i.maxLine}`, "");
  out.push("## Stops", ...(i.stops.length ? i.stops.map((x) => `- ${x}`) : ["- Rick did not stop."]), "");
  return out.join("\n");
}
