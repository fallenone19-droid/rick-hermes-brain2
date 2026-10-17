import { buildCards, buildFailedCard, failedPrNumbers, gateTaskOutcome, type CommitLike, type GateLike } from "./build";
import { belowC, type ReportCard } from "./grade";
import type { WorkInspection } from "./inspections";
import { buildExample, type TrainingExample } from "./training";

export const MAX_QUALITY_REDOS = 2;

export type TaskLike = { task_id: string; roadmap_item: string; title: string; state: string; last_error?: string | null; quality_redos?: number | null };
export type GateWithSummary = GateLike & { changed_files?: string[]; supervisor_verdict?: string | null; plain_summary?: { what_it_does?: string } | string | null };

export type QualityAction =
  | { kind: "reopen"; taskId: string; roadmapItem: string; round: number; notes: string }
  | { kind: "escalate"; taskId: string; roadmapItem: string; notes: string };

export type LandingPlan = {
  newCards: ReportCard[];
  examples: TrainingExample[];
  exampleRefusals: Array<{ pr: number; reason: string }>;
  quality: QualityAction[];
};

/** Notes a worker gets when its task goes back: what was wrong and how to do better, in the card's own words. */
export function redoNotes(card: ReportCard, round: number): string {
  const wrong = card.workPattern ? [`the inspector ran and opened the work and found: ${card.workPattern}`] : card.deductions.filter((d) => ["denied", "defect"].includes(d.kind)).map((d) => d.why);
  return `QUALITY REDO, round ${round} of ${MAX_QUALITY_REDOS}: pull request ${card.pr} was graded ${card.qualityGrade ?? card.grade} for quality, below a C, so it does not count as done. What was wrong: ${wrong.join("; ") || card.improve}. ${card.improve} Fix the cause, not the symptom, and show in the pull request description how you checked it.`;
}

/**
 * New landings since the last pass: their report cards, their training examples, and which tasks fail the quality bar.
 * A task is only done if it passes: a card below a C (quality problems only) sends the task back to READY with notes, twice at most,
 * then escalates it to a person. `allowReopen` is false for the very first run (a backfill must not reopen history).
 */
export function planLandings(opts: {
  gates: readonly GateWithSummary[];
  logLines: readonly string[];
  attemptsByItem: ReadonlyMap<string, number>;
  commits: readonly CommitLike[];
  inspections?: ReadonlyMap<number, WorkInspection>;
  storedPrs: ReadonlySet<number>;
  /** PRs whose stored card already carries a work grade. A stored process-only card is re-graded when an inspection arrives. */
  storedWorkPrs?: ReadonlySet<number>;
  tasks: readonly TaskLike[];
  describe: (pr: number) => string;
  allowReopen: boolean;
  from?: number;
  maxNew?: number;
  now?: Date;
}): LandingPlan {
  const cards = buildCards({ gates: opts.gates, logLines: opts.logLines, attemptsByItem: opts.attemptsByItem, commits: opts.commits, inspections: opts.inspections, from: opts.from, to: undefined })
    .filter((c) => !opts.storedPrs.has(c.pr) || (c.basis === "work" && !(opts.storedWorkPrs ?? new Set<number>()).has(c.pr)))
    .slice(0, opts.maxNew ?? Number.MAX_SAFE_INTEGER);
  const plan: LandingPlan = { newCards: cards, examples: [], exampleRefusals: [], quality: [] };
  for (const card of cards) {
    const gates = opts.gates.filter((g) => Number(g.pr_number) === card.pr);
    const done = gates.find((g) => g.status === "CONSUMED") ?? gates[0];
    const task = opts.tasks.find((t) => t.roadmap_item === card.roadmapItem);
    const summary = typeof done?.plain_summary === "string" ? done.plain_summary : done?.plain_summary?.what_it_does || "";
    const built = buildExample({
      card,
      title: task?.title ?? card.roadmapItem,
      prDescription: opts.describe(card.pr),
      changedFiles: done?.changed_files ?? [],
      supervisorVerdict: String(done?.supervisor_verdict ?? "unknown"),
      plainSummary: summary,
      now: opts.now,
    });
    if (built.ok) plan.examples.push(built.example);
    else plan.exampleRefusals.push({ pr: card.pr, reason: built.reason });
    // Re-grading an old card from the audit is a backfill: it never reopens history. Only a new landing, or a live Inspector verdict, can send work back.
    const mayReopen = !opts.storedPrs.has(card.pr) || card.workSource === "inspector";
    if (opts.allowReopen && mayReopen && task && task.state === "DONE" && task.last_error !== "SUPERSEDED" && belowC(card)) {
      const redos = task.quality_redos ?? 0;
      plan.quality.push(
        redos >= MAX_QUALITY_REDOS
          ? { kind: "escalate", taskId: task.task_id, roadmapItem: task.roadmap_item, notes: `Failed its quality check ${redos + 1} times (latest: pull request ${card.pr}, ${card.qualityGrade ?? card.grade}). A person needs to look.` }
          : { kind: "reopen", taskId: task.task_id, roadmapItem: task.roadmap_item, round: redos + 1, notes: redoNotes(card, redos + 1) },
      );
    }
  }
  return plan;
}

export type FailedCapturePlan = {
  examples: TrainingExample[];
  exampleRefusals: Array<{ pr: number; reason: string }>;
};

/**
 * Failed tasks (never landed): one negative training example per PR, capped like landed cards.
 * Skips PRs already in good/, negative/, or refused.json.
 */
export function planFailedCaptures(opts: {
  gates: readonly GateWithSummary[];
  logLines: readonly string[];
  attemptsByItem: ReadonlyMap<string, number>;
  tasks: readonly TaskLike[];
  capturedPrs: ReadonlySet<number>;
  describe: (pr: number) => string;
  from?: number;
  maxNew?: number;
  now?: Date;
}): FailedCapturePlan {
  const byPr = new Map<number, GateWithSummary[]>();
  const from = opts.from ?? 0;
  for (const g of opts.gates) {
    const pr = Number(g.pr_number);
    if (!Number.isInteger(pr) || pr < from) continue;
    byPr.set(pr, [...(byPr.get(pr) ?? []), g]);
  }
  const failedCards = failedPrNumbers(opts.gates, from)
    .filter((pr) => !opts.capturedPrs.has(pr))
    .slice(0, opts.maxNew ?? 10);
  const plan: FailedCapturePlan = { examples: [], exampleRefusals: [] };
  for (const pr of failedCards) {
    const gs = byPr.get(pr) ?? [];
    if (gateTaskOutcome(gs) !== "failed") continue;
    const sorted = [...gs].sort((a, b) => String(a.created_at ?? "").localeCompare(String(b.created_at ?? "")));
    const last = sorted[sorted.length - 1]!;
    const card = buildFailedCard(pr, gs, opts.logLines, opts.attemptsByItem);
    const task = opts.tasks.find((t) => t.roadmap_item === card.roadmapItem);
    const summary = typeof last.plain_summary === "string" ? last.plain_summary : last.plain_summary?.what_it_does || "";
    const built = buildExample({
      card,
      title: task?.title ?? card.roadmapItem,
      prDescription: opts.describe(pr),
      changedFiles: last.changed_files ?? [],
      supervisorVerdict: String(last.supervisor_verdict ?? "unknown"),
      plainSummary: summary,
      outcome: "failed",
      now: opts.now,
    });
    if (built.ok) plan.examples.push(built.example);
    else plan.exampleRefusals.push({ pr, reason: built.reason });
  }
  return plan;
}
