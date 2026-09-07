import type {
  OpportunityCard,
  ResearchRun,
  ResearchSource,
} from "@/lib/rick-research/types";
import {
  sourcesForMode,
  getSource,
  SOURCE_REGISTRY,
} from "@/lib/rick-research/sources";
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
  normalizeResearchClaim,
  normalizeResearchEvidence,
  normalizeResearchInterpretation,
  normalizeResearchMode,
  normalizeResearchUnknown,
} from "@/lib/rick-research/normalize";
import { newResearchId, nowIso } from "@/lib/rick-research/ids";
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

function sourceMap(sources: ResearchSource[]): Map<string, ResearchSource> {
  return new Map(sources.map((s) => [s.id, s]));
}

/** Full locked pipeline: Question → … → recommendation (+ Stage 1 contract fields). */
export async function runResearch(
  opts: ResearchRunOpts,
): Promise<ResearchRun> {
  const mode = normalizeResearchMode(opts.mode ?? "fixture");
  const createdAt = nowIso();
  const runId = newResearchId("rr");
  const sources = sourcesForMode(mode).filter((s) => {
    if (s.kind === "manual" && !opts.manualNotes?.trim()) return false;
    return true;
  });

  const startedAt = nowIso();
  const collected = await collectFromSources(sources, {
    manualNotes: opts.manualNotes,
  });
  const docs = rankDocsByCredibility(dedupeDocs(collected), sources);
  const signals = extractSignals(docs);
  const bySource = sourceMap(sources);

  const evidence = docs
    .filter((d) => d.ok)
    .map((doc) =>
      normalizeResearchEvidence({
        runId,
        query: opts.question,
        doc,
        source: bySource.get(doc.sourceId),
      }),
    );

  // Reported claims from keyword signals — linked to matching evidence
  const claims = [];
  for (const signal of signals) {
    if (signal.key === "source_title") continue;
    const ev = evidence.find(
      (e) => e.metadata?.legacySourceId === signal.sourceId,
    );
    if (!ev) continue;
    const claim = normalizeResearchClaim({
      text: signal.value.slice(0, 280),
      kind: "reported",
      evidenceIds: [ev.id],
      confidence: {
        value: Math.max(0, Math.min(1, signal.confidence)),
        basis: "REPORTED_CLAIM",
        explanation: `Keyword signal key=${signal.key}`,
      },
    });
    claims.push(claim);
    ev.claims.push(claim);
  }

  const unknowns = [
    normalizeResearchUnknown({
      question: "Exact market size / revenue for this niche?",
      reason:
        "No reliable live marketplace metric supplied in this run — UNKNOWN preserved.",
    }),
  ];

  if (evidence.length === 0) {
    evidence.push(
      normalizeResearchEvidence({
        runId,
        query: opts.question,
        doc: {
          sourceId: "internal_empty_run",
          title: "Empty collection",
          text: "No documents collected for this run.",
          collectedAt: nowIso(),
          ok: true,
          dataKind: "UNKNOWN",
        },
      }),
    );
  }

  const scored = scoreOpportunity({
    niche: nicheFromQuestion(opts.question),
    lane: opts.lane,
    signals,
    sources,
  });
  const card = makeRecommendation(scored);

  const interpretations = [
    normalizeResearchInterpretation({
      text: card.recommendation,
      evidenceIds: evidence.map((e) => e.id),
      confidence: card.longTermScoreBasis,
    }),
  ];

  const warnings = [...card.warnings];
  const completedAt = nowIso();
  const status =
    docs.some((d) => d.ok) && evidence.some((e) => e.dataKind !== "UNKNOWN")
      ? ("completed" as const)
      : docs.some((d) => d.ok)
        ? ("partial" as const)
        : ("failed" as const);

  if (opts.queueId) {
    await markResearchDone(opts.queueId, {
      note: `Completed by research_run (${mode}). Score ${card.longTermScore}/10 [${card.longTermScoreBasis.basis}].`,
    });
  }

  return {
    id: runId,
    question: opts.question,
    lane: opts.lane,
    mode,
    status,
    createdAt,
    startedAt,
    completedAt,
    queries: [opts.question],
    docs,
    signals,
    evidence,
    interpretations,
    conflicts: [],
    unknowns,
    warnings,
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
    `status: ${run.status}`,
    "---",
    "",
    `# Research — ${run.card.niche}`,
    "",
    `Question: ${run.question}`,
    run.lane ? `Lane: ${run.lane}` : "",
    `Status: ${run.status}`,
    "",
    "## Opportunity card",
    "",
    "```",
    formatOpportunityCard(run.card),
    "```",
    "",
    "## Evidence (Stage 1 contract)",
    "",
    ...run.evidence.map(
      (e) =>
        `- [${e.dataKind}] ${e.id} · ${e.sourceName}${e.url ? ` <${e.url}>` : ""} · retrieved ${e.retrievedAt}`,
    ),
    "",
    "## Unknowns",
    "",
    ...run.unknowns.map((u) => `- ${u.question} — ${u.reason}`),
    "",
    "## Docs collected",
    "",
    ...run.docs.map(
      (d) =>
        `- [${d.dataKind ?? "?"}] ${d.ok ? "ok" : "FAIL"} ${d.sourceId}: ${d.title}${d.error ? ` (${d.error})` : ""}`,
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
