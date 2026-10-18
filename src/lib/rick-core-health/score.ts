/**
 * CORE HEALTH SCORE (Michael 2026-10-18, 12:18 PM ET): one number for how hard Rick's core is, so Claude Code can harden it until 90%.
 * Six areas, each 0 to 100%, weighted. Pure: the script (scripts/rick-core-health.mts) measures, this adds up and writes the text.
 *
 * WEIGHTS (sum 100) and why:
 *  25  Repeat-mistake guards  the loop has paid the most for these (L-025 56 repeats, L-004 26, L-026 21); a guard that makes a mistake impossible is worth the most
 *  20  Break tests            a guard nobody tests is decoration: switching a safety guard off must fail a test
 *  15  Drills                 outages (WSL crash, full disk, expired login, stuck job...) are rare but they stop everything while Michael is away
 *  15  Test suite green       the net under every other change; a red suite hides new breaks. Green means ZERO failing files: each failing top-level test file costs 15 points of this area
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
