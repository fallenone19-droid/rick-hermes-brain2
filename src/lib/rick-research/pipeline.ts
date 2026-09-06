import type { OpportunityCard, ResearchRun } from "@/lib/rick-research/types";
import { sourcesForMode, getSource, SOURCE_REGISTRY } from "@/lib/rick-research/sources";
import { collectFromSources } from "@/lib/rick-research/collect";
import { dedupeDocs } from "@/lib/rick-research/dedupe";
import { rankDocsByCredibility } from "@/lib/rick-research/credibility";
import { extractSignals } from "@/lib/rick-research/extract";
import { scoreOpportunity } from "@/lib/rick-research/score";
import {
  makeRecommendation,
  formatOpportunityCard,
  compareOpportunities,
} from "@/lib/rick-research/recommend";
import {
  listResearchQueue,
  markResearchDone,
} from "@/lib/rick-core/research";

export type ResearchRunOpts = {
  question: string;
  lane?: string;
  mode?: "fixture" | "live" | "mixed";
  manualNotes?: string;
  /** Promote a Phase 0 queued request into a real run */
  queueId?: string;
};

function nicheFromQuestion(question: string): string {
  const cleaned = question.replace(/\?+$/, "").trim();
  return cleaned.length > 80 ? `${cleaned.slice(0, 77)}…` : cleaned;
}

/** Full locked pipeline: Question → … → recommendation. */
export async function runResearch(
  opts: ResearchRunOpts,
): Promise<ResearchRun> {
  const mode = opts.mode ?? "fixture";
  const sources = sourcesForMode(mode).filter((s) => {
    // Skip empty manual unless notes provided
    if (s.kind === "manual" && !opts.manualNotes?.trim()) return false;
    return true;
  });

  const collected = await collectFromSources(sources, {
    manualNotes: opts.manualNotes,
  });
  const docs = rankDocsByCredibility(dedupeDocs(collected), sources);
  const signals = extractSignals(docs);
  const scored = scoreOpportunity({
    niche: nicheFromQuestion(opts.question),
    lane: opts.lane,
    signals,
    sources,
  });
  const card = makeRecommendation(scored);

  if (opts.queueId) {
    await markResearchDone(opts.queueId, {
      note: `Completed by Phase 2 research_run (${mode}). Score ${card.longTermScore}/10.`,
    });
  }

  return {
    id: `rr_${Date.now().toString(36)}`,
    question: opts.question,
    lane: opts.lane,
    mode,
    docs,
    signals,
    card,
    queueId: opts.queueId,
  };
}

/** Promote oldest queued Phase 0 question into a research run. */
export async function promoteQueuedResearch(opts?: {
  mode?: "fixture" | "live" | "mixed";
  manualNotes?: string;
  queueId?: string;
}): Promise<ResearchRun | null> {
  const queue = await listResearchQueue();
  const target = opts?.queueId
    ? queue.find((q) => q.id === opts.queueId && q.status === "queued")
    : queue.find((q) => q.status === "queued");
  if (!target) return null;
  return runResearch({
    question: target.question,
    lane: target.lane,
    mode: opts?.mode ?? "fixture",
    manualNotes: opts?.manualNotes,
    queueId: target.id,
  });
}

export async function scoreNicheOnly(opts: {
  niche: string;
  lane?: string;
  mode?: "fixture" | "live" | "mixed";
  manualNotes?: string;
}): Promise<OpportunityCard> {
  const run = await runResearch({
    question: opts.niche,
    lane: opts.lane,
    mode: opts.mode ?? "fixture",
    manualNotes: opts.manualNotes,
  });
  return run.card;
}

export async function compareNiches(opts: {
  nicheA: string;
  nicheB: string;
  lane?: string;
  mode?: "fixture" | "live" | "mixed";
}): Promise<{ a: OpportunityCard; b: OpportunityCard; comparison: string }> {
  const mode = opts.mode ?? "fixture";
  const [a, b] = await Promise.all([
    scoreNicheOnly({ niche: opts.nicheA, lane: opts.lane, mode }),
    scoreNicheOnly({ niche: opts.nicheB, lane: opts.lane, mode }),
  ]);
  return { a, b, comparison: compareOpportunities(a, b) };
}

/** Markdown note body for vault (propose-only unless approved). */
export function researchRunToVaultNote(run: ResearchRun): string {
  const today = new Date().toISOString().slice(0, 10);
  return [
    "---",
    `title: Research — ${run.card.niche}`,
    "authority: research-run",
    `updated: ${today}`,
    `run_id: ${run.id}`,
    `mode: ${run.mode}`,
    "---",
    "",
    `# Research — ${run.card.niche}`,
    "",
    `Question: ${run.question}`,
    run.lane ? `Lane: ${run.lane}` : "",
    "",
    "## Opportunity card",
    "",
    "```",
    formatOpportunityCard(run.card),
    "```",
    "",
    "## Docs collected",
    "",
    ...run.docs.map(
      (d) =>
        `- ${d.ok ? "ok" : "FAIL"} ${d.sourceId}: ${d.title}${d.error ? ` (${d.error})` : ""}`,
    ),
    "",
    "## Factory gate",
    "",
    "This note is intelligence only. Book/Video/Etsy factories remain STRAY until their phases are active and Michael approves.",
    "",
  ]
    .filter((l) => l !== "")
    .join("\n");
}

export {
  formatOpportunityCard,
  compareOpportunities,
  SOURCE_REGISTRY,
  getSource,
};
