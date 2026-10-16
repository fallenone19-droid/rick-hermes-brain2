/**
 * Rick's report card: one grade per landed pull request, from facts the loop already records. Pure functions, no I/O.
 * A fact that was not recorded is left out of the grade and says so, never guessed.
 */
export type Area = "loop" | "income" | "security" | "ui" | "toolkit" | "research" | "other";
export const AREAS: readonly Area[] = ["loop", "income", "security", "ui", "toolkit", "research", "other"];

/** What an inspector found when it ran or opened the work. This, not the paperwork, decides whether work is good. */
export type WorkFinding = { grade: Grade; pattern: string; source: string };

export type CardFacts = {
  pr: number;
  roadmapItem: string;
  branch: string;
  area: Area;
  /** The first approval card the Supervisor wrote for this PR said APPROVE (a card exists only after an APPROVE). */
  supervisorApprovedFirstTry: boolean;
  /** Times the Supervisor or the gate refused the PR before a card existed (conflicts, protected files, rejects). */
  gateRefusals: number;
  /** Approval cards made for the PR, and how many went stale (a base that moved, a rebase conflict). */
  gatesMade: number;
  staleGates: number;
  michaelDenied: boolean;
  /** Minutes from the first approval card to landing. null when not recorded. */
  minutesToLand: number | null;
  medianMinutesToLand: number | null;
  /** Worker launches for the task (1 = first try). null when no job record exists (Claude Code's own PRs). */
  workerAttempts: number | null;
  /** A later fix PR within 7 days that names this one: a defect. */
  followUpFixPr: number | null;
  landedAt: string;
  /** The work grade from an inspection of the real work. Absent = not inspected yet. */
  inspection?: WorkFinding | null;
};

export type ProblemKind = "denied" | "defect" | "refused" | "stale" | "retries" | "slow";
/** How a kind of problem reads in a rollup. */
export const PROBLEM_LABEL: Record<ProblemKind, string> = {
  denied: "Michael had to deny it first",
  defect: "a fix was needed within a week",
  refused: "the gate or Supervisor refused it first",
  stale: "its approval went stale and was redone",
  retries: "the worker needed more than one launch",
  slow: "it took far longer than usual to land",
};

export type Grade = "A" | "B" | "C" | "D" | "F";

export type ReportCard = {
  pr: number;
  roadmapItem: string;
  area: Area;
  grade: Grade;
  score: number;
  didWell: string;
  improve: string;
  /** The grade from quality problems only (denied, defect, refused). Process trouble such as a stale approval does not count: the work itself was fine. */
  qualityScore?: number;
  qualityGrade?: Grade;
  /**
   * "work": the grade comes from an inspector that ran or opened the work. "process_only": nobody has inspected the
   * work yet, so the grade is PROVISIONAL (it only reflects how smoothly the paperwork went) and can never reopen a task.
   */
  basis?: "work" | "process_only";
  workGrade?: Grade;
  workPattern?: string;
  workSource?: string;
  /** How smoothly the paperwork went (stale approvals, conflicts, retries, speed). Shown beside the work grade, never instead of it. */
  processScore?: number;
  /** Plain-English reasons points were lost, worst first. */
  deductions: Array<{ kind: ProblemKind; points: number; why: string }>;
  landedAt: string;
};

/**
 * Below a C: the WORK is a D or an F. Decided by an inspection of the work when there is one. With no inspection, only a
 * real quality signal counts (Michael denied it, or a fix was needed within a week); a stale approval, a rebase conflict or a
 * slow landing says nothing about the work and never sends it back.
 */
export function belowC(c: Pick<ReportCard, "qualityScore" | "score" | "workGrade">): boolean {
  if (c.workGrade) return c.workGrade === "D" || c.workGrade === "F";
  return (c.qualityScore ?? c.score) < 75;
}

/** The score a work grade stands for in averages. */
export const WORK_GRADE_SCORE: Record<Grade, number> = { A: 97, B: 88, C: 78, D: 68, F: 45 };

export function letter(score: number): Grade {
  if (score >= 95) return "A";
  if (score >= 85) return "B";
  if (score >= 75) return "C";
  if (score >= 65) return "D";
  return "F";
}

/** Problems that say the work itself was not good enough. A stale approval or a slow landing says nothing about the work. */
export const QUALITY_KINDS: readonly ProblemKind[] = ["denied", "defect"];

export const GRADE_POINTS: Record<Grade, number> = { A: 4, B: 3, C: 2, D: 1, F: 0 };

export function gradeCard(f: CardFacts): ReportCard {
  const d: Array<{ kind: ProblemKind; points: number; why: string }> = [];
  if (f.michaelDenied) d.push({ kind: "denied", points: 25, why: "Michael denied it once, so the first version was not what he wanted" });
  if (f.followUpFixPr) d.push({ kind: "defect", points: 20, why: `a fix pull request (${f.followUpFixPr}) followed within 7 days, so there was a defect` });
  if (f.gateRefusals > 0) d.push({ kind: "refused", points: Math.min(30, 10 * f.gateRefusals), why: `the gate or Supervisor refused it ${f.gateRefusals} time${f.gateRefusals === 1 ? "" : "s"} first (conflicts or protected files; paperwork, not the work)` });
  if (f.staleGates > 0) d.push({ kind: "stale", points: Math.min(24, 8 * f.staleGates), why: `its approval went stale ${f.staleGates} time${f.staleGates === 1 ? "" : "s"} and had to be redone` });
  if (f.workerAttempts !== null && f.workerAttempts > 1) d.push({ kind: "retries", points: Math.min(24, 8 * (f.workerAttempts - 1)), why: `it took ${f.workerAttempts} worker launches` });
  if (f.minutesToLand !== null && f.medianMinutesToLand && f.minutesToLand > 2 * f.medianMinutesToLand && f.minutesToLand > 60)
    d.push({ kind: "slow", points: 5, why: `it took ${Math.round(f.minutesToLand)} minutes to land, over twice the usual ${Math.round(f.medianMinutesToLand)}` });
  d.sort((a, b) => b.points - a.points);
  const score = Math.max(0, 100 - d.reduce((s, x) => s + x.points, 0));
  const good: string[] = [];
  if (f.supervisorApprovedFirstTry && f.gateRefusals === 0) good.push("the Supervisor approved it on the first try");
  if (f.staleGates === 0 && f.gatesMade > 0) good.push("the approval never went stale");
  if (!f.michaelDenied) good.push("Michael approved it without a redo");
  if (f.minutesToLand !== null && f.medianMinutesToLand && f.minutesToLand <= f.medianMinutesToLand) good.push(`it landed in ${Math.round(f.minutesToLand)} minutes`);
  if (f.workerAttempts === 1) good.push("the worker got it right on the first launch");
  if (!f.followUpFixPr) good.push("no fix was needed afterwards");
  const didWell = good.length ? `Did well: ${good.slice(0, 2).join(" and ")}.` : "Did well: it landed.";
  const improve = d.length ? `Improve: ${d[0].why}.` : "Improve: nothing stands out.";
  const qualityScore = Math.max(0, 100 - d.filter((x) => QUALITY_KINDS.includes(x.kind)).reduce((n, x) => n + x.points, 0));
  const w = f.inspection ?? null;
  if (w) {
    // The grade is the inspector's grade of the work. The paperwork score is kept beside it.
    const improveWork = w.grade === "A" || w.grade === "B" ? (d.length ? `Improve: ${d[0].why}.` : "Improve: nothing stands out.") : `Improve: ${w.pattern}.`;
    const didWorkWell = w.grade === "A" || w.grade === "B" ? `Did well: the inspector ran and opened the work and found it sound (${w.grade}).` : `Did well: ${good.slice(0, 1).join("") || "it landed"}; but the inspector graded the work ${w.grade}.`;
    return { pr: f.pr, roadmapItem: f.roadmapItem, area: f.area, grade: w.grade, score: WORK_GRADE_SCORE[w.grade], basis: "work", workGrade: w.grade, workPattern: w.pattern, workSource: w.source, processScore: score, qualityScore: WORK_GRADE_SCORE[w.grade], qualityGrade: w.grade, didWell: didWorkWell, improve: improveWork, deductions: d, landedAt: f.landedAt };
  }
  return { pr: f.pr, roadmapItem: f.roadmapItem, area: f.area, grade: letter(score), score, basis: "process_only", processScore: score, qualityScore, qualityGrade: letter(qualityScore), didWell: `${didWell} (provisional: the work itself has not been inspected)`, improve, deductions: d, landedAt: f.landedAt };
}

/** The area a roadmap item belongs to. */
export function areaFor(roadmapItem: string, branch = ""): Area {
  const item = roadmapItem.toLowerCase();
  const b = branch.toLowerCase();
  if (item.startsWith("loop-") || b.includes("/loop-") || /watchdog|sentinel|doctor|keepalive|night-shift|nightly|sync|gate|reconcile/.test(item)) return "loop";
  if (item.startsWith("rick-sec") || item.includes("security") || item.includes("secrets")) return "security";
  if (item.includes("toolkit") || item.includes("rick-studio") || item.includes("video-gen") || item.includes("hybrid")) return "toolkit";
  if (item.startsWith("cc-") || item.startsWith("app-") || /control-center|health|phone|android|approvals-page|ui\b/.test(item)) return "ui";
  if (item.includes("research") || item.includes("trend") || item.includes("skills") || item.includes("evals")) return "research";
  if (item.includes("income") || /etsy|kdp|book|coloring|puzzle|sale-ready|owned-audience|newsletter|local-sites|local-cs|printable|product/.test(item)) return "income";
  return "other";
}

export type AreaRollup = { area: Area; count: number; inspected: number; average: number; grade: Grade; trend: "up" | "down" | "flat" | "new"; topProblems: Array<{ kind: ProblemKind; why: string; count: number }> };

/** Per-area average grade, trend (latest third against the rest), and the three problems that cost points most often. */
export function rollupByArea(cards: readonly ReportCard[]): AreaRollup[] {
  return AREAS.map((area) => {
    const mine = cards.filter((c) => c.area === area).sort((a, b) => a.landedAt.localeCompare(b.landedAt));
    const avg = mine.length ? mine.reduce((s, c) => s + c.score, 0) / mine.length : 0;
    const cut = Math.max(1, Math.floor(mine.length / 3));
    const recent = mine.slice(-cut);
    const earlier = mine.slice(0, mine.length - cut);
    const avgOf = (xs: ReportCard[]) => xs.reduce((s, c) => s + c.score, 0) / xs.length;
    const trend: AreaRollup["trend"] = !earlier.length ? "new" : avgOf(recent) - avgOf(earlier) >= 3 ? "up" : avgOf(earlier) - avgOf(recent) >= 3 ? "down" : "flat";
    const counts = new Map<ProblemKind, number>();
    for (const c of mine) for (const x of c.deductions) counts.set(x.kind, (counts.get(x.kind) ?? 0) + 1);
    const topProblems = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([kind, count]) => ({ kind, why: PROBLEM_LABEL[kind], count }));
    return { area, count: mine.length, inspected: mine.filter((c) => c.basis === "work").length, average: Math.round(avg), grade: mine.length ? letter(avg) : "F", trend, topProblems };
  }).filter((r) => r.count > 0);
}

export function median(xs: readonly number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

export type WeeklyChange = { area: Area; thisWeek: number | null; lastWeek: number | null; thisGrade: Grade | null; lastGrade: Grade | null; change: "better" | "worse" | "steady" | "no data" };

/** This week's average score per area against last week's (7-day windows ending at `now`). */
export function weeklyChange(cards: readonly ReportCard[], now: Date): WeeklyChange[] {
  const day = 86400000;
  const t = now.getTime();
  const avg = (xs: ReportCard[]) => (xs.length ? xs.reduce((n, c) => n + c.score, 0) / xs.length : null);
  return AREAS.map((area) => {
    const mine = cards.filter((c) => c.area === area);
    const within = (from: number, to: number) => mine.filter((c) => { const x = Date.parse(c.landedAt); return x > t - to * day && x <= t - from * day; });
    const a = avg(within(0, 7)), b = avg(within(7, 14));
    const change: WeeklyChange["change"] = a === null || b === null ? "no data" : a - b >= 3 ? "better" : b - a >= 3 ? "worse" : "steady";
    return { area, thisWeek: a === null ? null : Math.round(a), lastWeek: b === null ? null : Math.round(b), thisGrade: a === null ? null : letter(a), lastGrade: b === null ? null : letter(b), change };
  }).filter((w) => w.thisWeek !== null || w.lastWeek !== null);
}
