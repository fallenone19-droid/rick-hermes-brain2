import { areaFor, gradeCard, median, type CardFacts, type ReportCard } from "./grade";
import type { WorkInspection } from "./inspections";

export type GateLike = {
  pr_number?: number | string | null;
  roadmap_item?: string | null;
  branch?: string | null;
  status?: string | null;
  created_at?: string | null;
  consumed_at?: string | null;
};
export type CommitLike = { subject: string; body?: string; committedAt: string };

const REFUSAL = /REBASE_CONFLICT|SUPERVISOR_BLOCKED|SUPERVISOR_REJECT|LOOP_FREEZE|Could not publish a gate for pull request/i;
const FIX_WORDS = /\b(fix|fixes|repair|restore|restores|hotfix|syntax error)\b/i;

function logRefusals(logLines: readonly string[]): Map<number, Set<string>> {
  const refusals = new Map<number, Set<string>>();
  for (const line of logLines) {
    if (!REFUSAL.test(line)) continue;
    for (const m of line.matchAll(/pull request (\d+)/gi)) {
      const pr = Number(m[1]);
      refusals.set(pr, (refusals.get(pr) ?? new Set()).add(line));
    }
  }
  return refusals;
}

function gatesByPr(gates: readonly GateLike[], from = 0, to = Number.MAX_SAFE_INTEGER): Map<number, GateLike[]> {
  const byPr = new Map<number, GateLike[]>();
  for (const g of gates) {
    const pr = Number(g.pr_number);
    if (!Number.isInteger(pr) || pr < from || pr > to) continue;
    byPr.set(pr, [...(byPr.get(pr) ?? []), g]);
  }
  return byPr;
}

/** Whether a PR's gate history is done (landed), still open, or finally failed without landing. */
export function gateTaskOutcome(gs: readonly GateLike[]): "landed" | "failed" | "pending" {
  if (!gs.length) return "pending";
  if (gs.some((g) => g.status === "CONSUMED")) return "landed";
  const sorted = [...gs].sort((a, b) => String(a.created_at ?? "").localeCompare(String(b.created_at ?? "")));
  const latest = sorted[sorted.length - 1]!;
  const s = String(latest.status ?? "");
  if (s === "PENDING" || s === "APPROVED") return "pending";
  if (s === "DENIED" || s === "STALE" || s === "CANCELLED") return "failed";
  return "pending";
}

const minutes = (a?: string | null, b?: string | null) => {
  const x = Date.parse(String(a ?? "")), y = Date.parse(String(b ?? ""));
  return Number.isFinite(x) && Number.isFinite(y) && y >= x ? (y - x) / 60000 : null;
};

/** One card per landed pull request in [from, to], from the gates, the doctor log, the job records and the landed commits. */
export function buildCards(opts: {
  gates: readonly GateLike[];
  logLines: readonly string[];
  /** roadmap_item -> number of worker launches. Missing: no job record (Claude Code's own work). */
  attemptsByItem: ReadonlyMap<string, number>;
  commits: readonly CommitLike[];
  /** Work grades from inspections (the audit, later the Inspector), by PR number. A PR without one gets a provisional process-only grade. */
  inspections?: ReadonlyMap<number, WorkInspection>;
  from?: number;
  to?: number;
}): ReportCard[] {
  const from = opts.from ?? 0, to = opts.to ?? Number.MAX_SAFE_INTEGER;
  const byPr = gatesByPr(opts.gates, from, to);
  const landed = [...byPr.entries()].filter(([, gs]) => gs.some((g) => g.status === "CONSUMED"));
  const minutesList = landed.map(([, gs]) => {
    const first = gs.map((g) => g.created_at).filter(Boolean).sort()[0];
    const done = gs.find((g) => g.status === "CONSUMED");
    return minutes(first, done?.consumed_at);
  }).filter((m): m is number => m !== null);
  const med = median(minutesList);
  const refusals = logRefusals(opts.logLines);
  return landed
    .map(([pr, gs]) => {
      const done = gs.find((g) => g.status === "CONSUMED")!;
      const first = gs.map((g) => g.created_at).filter(Boolean).sort()[0];
      const item = String(done.roadmap_item ?? "");
      const landedAt = String(done.consumed_at ?? done.created_at ?? "");
      const follow = opts.commits.find((c) => {
        const t = Date.parse(c.committedAt), l = Date.parse(landedAt);
        if (!(t > l && t - l <= 7 * 86400000)) return false;
        const m = /\(#(\d+)\)\s*$/.exec(c.subject.split("\n")[0] ?? "");
        if (!m || Number(m[1]) === pr) return false;
        const text = `${c.subject}\n${c.body ?? ""}`;
        return FIX_WORDS.test(c.subject) && new RegExp(`(?:PR |pull request |#|\\b)${pr}\\b`).test(text.replace(/\(#\d+\)\s*$/m, ""));
      });
      const facts: CardFacts = {
        pr,
        roadmapItem: item,
        branch: String(done.branch ?? ""),
        area: areaFor(item, String(done.branch ?? "")),
        supervisorApprovedFirstTry: !(refusals.get(pr)?.size),
        gateRefusals: refusals.get(pr)?.size ?? 0,
        gatesMade: gs.length,
        staleGates: gs.filter((g) => g.status === "STALE").length,
        michaelDenied: gs.some((g) => g.status === "DENIED"),
        minutesToLand: minutes(first, done.consumed_at),
        medianMinutesToLand: med,
        workerAttempts: opts.attemptsByItem.has(item) ? opts.attemptsByItem.get(item)! : null,
        followUpFixPr: follow ? Number(/\(#(\d+)\)\s*$/.exec(follow.subject)![1]) : null,
        landedAt,
        inspection: opts.inspections?.get(pr) ? { grade: opts.inspections.get(pr)!.grade, pattern: opts.inspections.get(pr)!.pattern, source: opts.inspections.get(pr)!.source } : null,
      };
      return gradeCard(facts);
    })
    .sort((a, b) => a.pr - b.pr);
}

/** One report card for a pull request that never landed (DENIED, or STALE/CANCELLED with no later gate). */
export function buildFailedCard(
  pr: number,
  gs: readonly GateLike[],
  logLines: readonly string[],
  attemptsByItem: ReadonlyMap<string, number>,
): ReportCard {
  const sorted = [...gs].sort((a, b) => String(a.created_at ?? "").localeCompare(String(b.created_at ?? "")));
  const last = sorted[sorted.length - 1]!;
  const item = String(last.roadmap_item ?? sorted.find((g) => g.roadmap_item)?.roadmap_item ?? "");
  const refusals = logRefusals(logLines);
  const facts: CardFacts = {
    pr,
    roadmapItem: item,
    branch: String(last.branch ?? ""),
    area: areaFor(item, String(last.branch ?? "")),
    supervisorApprovedFirstTry: !(refusals.get(pr)?.size),
    gateRefusals: refusals.get(pr)?.size ?? 0,
    gatesMade: gs.length,
    staleGates: gs.filter((g) => g.status === "STALE").length,
    michaelDenied: gs.some((g) => g.status === "DENIED"),
    minutesToLand: null,
    medianMinutesToLand: null,
    workerAttempts: attemptsByItem.has(item) ? attemptsByItem.get(item)! : null,
    followUpFixPr: null,
    landedAt: String(last.created_at ?? ""),
    inspection: null,
  };
  return gradeCard(facts);
}

/** PR numbers whose gate history ended in failure and are not in [from, to] filter only by pr list. */
export function failedPrNumbers(gates: readonly GateLike[], from?: number, to?: number): number[] {
  const lo = from ?? 0;
  const hi = to ?? Number.MAX_SAFE_INTEGER;
  const byPr = gatesByPr(gates, lo, hi);
  return [...byPr.entries()]
    .filter(([, gs]) => gateTaskOutcome(gs) === "failed")
    .map(([pr]) => pr)
    .sort((a, b) => a - b);
}
