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
  const byPr = new Map<number, GateLike[]>();
  for (const g of opts.gates) {
    const pr = Number(g.pr_number);
    if (!Number.isInteger(pr) || pr < from || pr > to) continue;
    byPr.set(pr, [...(byPr.get(pr) ?? []), g]);
  }
  const landed = [...byPr.entries()].filter(([, gs]) => gs.some((g) => g.status === "CONSUMED"));
  const minutesList = landed.map(([, gs]) => {
    const first = gs.map((g) => g.created_at).filter(Boolean).sort()[0];
    const done = gs.find((g) => g.status === "CONSUMED");
    return minutes(first, done?.consumed_at);
  }).filter((m): m is number => m !== null);
  const med = median(minutesList);
  const refusals = new Map<number, Set<string>>();
  for (const line of opts.logLines) {
    if (!REFUSAL.test(line)) continue;
    for (const m of line.matchAll(/pull request (\d+)/gi)) {
      const pr = Number(m[1]);
      refusals.set(pr, (refusals.get(pr) ?? new Set()).add(line));
    }
  }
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
