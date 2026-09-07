import type {
  CollectedDoc,
  OpportunityCard,
  ResearchEvidence,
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
import {
  executeResearchSearch,
  type ExecuteResearchSearchOpts,
  type ExecuteResearchSearchResult,
} from "@/lib/rick-research/execute-search";

export type ResearchRunOpts = {
  question: string;
  lane?: string;
  mode?: "fixture" | "live" | "mixed";
  manualNotes?: string;
  /** Promote a Phase 0 queued request into a real run */
  queueId?: string;
  maxResults?: number;
  /** Test injection — Brave fetch / key. Never used in production UI. */
  braveDeps?: ExecuteResearchSearchOpts["braveDeps"];
};

function nicheFromQuestion(question: string): string {
  const cleaned = question.replace(/\?+$/, "").trim();
  return cleaned.length > 80 ? `${cleaned.slice(0, 77)}…` : cleaned;
}

function sourceMap(sources: ResearchSource[]): Map<string, ResearchSource> {
  return new Map(sources.map((s) => [s.id, s]));
}

function evidenceToDocs(evidence: ResearchEvidence[]): CollectedDoc[] {
  return evidence.map((e) => ({
    sourceId:
      typeof e.metadata?.searchProviderSourceId === "string"
        ? e.metadata.searchProviderSourceId
        : "brave_search",
    title: e.title?.trim() || e.sourceName || "Search result",
    url: e.url,
    text: e.excerpt ?? e.rawEvidence ?? "",
    collectedAt: e.retrievedAt,
    dataKind: e.dataKind,
    ok: true,
  }));
}

function buildEvidenceFromDocs(
  runId: string,
  question: string,
  docs: CollectedDoc[],
  sources: ResearchSource[],
): ResearchEvidence[] {
  const bySource = sourceMap(sources);
  return docs
    .filter((d) => d.ok)
    .map((doc) =>
      normalizeResearchEvidence({
        runId,
        query: question,
        doc,
        source: bySource.get(doc.sourceId),
      }),
    );
}

function attachSignalClaims(
  evidence: ResearchEvidence[],
  signals: ReturnType<typeof extractSignals>,
): void {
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
    ev.claims.push(claim);
  }
}

/** User-visible live research summary (Stage 3). */
export function formatLiveResearchReport(run: ResearchRun): string {
  const live = run.evidence.filter((e) => e.dataKind === "LIVE");
  const provider =
    live.find((e) => e.metadata?.searchProvider)?.metadata?.searchProvider ??
    (run.mode === "live" || run.mode === "mixed" ? "brave" : undefined);
  const retrieved =
    live[0]?.retrievedAt ?? run.completedAt ?? run.startedAt ?? run.createdAt;

  const lines = [
    `Research mode: ${run.mode.toUpperCase()}`,
    `Status: ${run.status}`,
    `Retrieved: ${retrieved}`,
    provider ? `Provider: Brave Search` : null,
    `Query: ${run.question}`,
    "",
    "Sources found:",
    ...(live.length
      ? live.map(
          (e) =>
            `- ${e.title}\n  URL: ${e.url ?? "(none)"}\n  Domain: ${e.sourceName}\n  dataKind: ${e.dataKind}\n  retrievedAt: ${e.retrievedAt}`,
        )
      : ["- (none)"]),
    "",
    run.warnings.length ? `Warnings: ${run.warnings.join(" | ")}` : null,
    run.error ? `Error: ${run.error}` : null,
    "",
    "---",
    "",
    formatOpportunityCard(run.card),
  ];
  return lines.filter((l) => l != null).join("\n");
}

/** Full locked pipeline: Question → … → recommendation (+ Stage 1/3 contract fields). */
export async function runResearch(
  opts: ResearchRunOpts,
): Promise<ResearchRun> {
  const mode = normalizeResearchMode(opts.mode ?? "fixture");
  const createdAt = nowIso();
  const runId = newResearchId("rr");
  const startedAt = nowIso();
  const runWarnings: string[] = [];
  let searchResult: ExecuteResearchSearchResult | undefined;
  let error: string | undefined;

  // Live/mixed: route GENERAL_WEB_SEARCH → Brave. Never silent fixture fallback for live.
  if (mode === "live" || mode === "mixed") {
    searchResult = await executeResearchSearch({
      query: opts.question,
      mode,
      requireLive: mode === "live",
      maxResults: opts.maxResults,
      runId,
      braveDeps: opts.braveDeps,
    });
    runWarnings.push(...searchResult.warnings);

    if (
      mode === "live" &&
      (searchResult.status === "FAILED" ||
        searchResult.status === "UNAVAILABLE")
    ) {
      // CRITICAL: do not collect fixtures; do not relabel fixture as LIVE.
      const completedAt = nowIso();
      const emptySources: ResearchSource[] = [];
      const scored = scoreOpportunity({
        niche: nicheFromQuestion(opts.question),
        lane: opts.lane,
        signals: [],
        sources: emptySources,
      });
      const card = makeRecommendation({
        ...scored,
        warnings: [
          ...scored.warnings,
          ...runWarnings,
          "LIVE RESEARCH FAILED — fixture fallback forbidden.",
        ],
      });
      error = `LIVE RESEARCH FAILED — Provider: Brave Search — Reason: ${
        searchResult.errorCode ?? searchResult.status
      }`;

      if (opts.queueId) {
        await markResearchDone(opts.queueId, {
          note: `Failed live research_run. ${error}`,
        });
      }

      return {
        id: runId,
        question: opts.question,
        lane: opts.lane,
        mode,
        status: "failed",
        createdAt,
        startedAt,
        completedAt,
        queries: [opts.question],
        docs: [],
        signals: [],
        evidence: [],
        interpretations: [],
        conflicts: [],
        unknowns: [
          normalizeResearchUnknown({
            question: "What do live web sources say about this niche?",
            reason: error,
          }),
        ],
        warnings: [...card.warnings],
        card,
        queueId: opts.queueId,
        error,
      };
    }
  }

  // Collect legacy docs: fixture mode = fixtures; mixed = fixtures+page; live = page fetch only (no fixtures).
  const sources = sourcesForMode(mode).filter((s) => {
    if (s.kind === "manual" && !opts.manualNotes?.trim()) return false;
    // Live: never pull fixture sources even if somehow listed
    if (mode === "live" && s.kind === "fixture") return false;
    return true;
  });

  const collected = await collectFromSources(sources, {
    manualNotes: opts.manualNotes,
  });
  let docs = rankDocsByCredibility(dedupeDocs(collected), sources);
  let evidence = buildEvidenceFromDocs(runId, opts.question, docs, sources);

  // Merge Brave LIVE search evidence (Stage 3)
  if (searchResult?.status === "READY" && searchResult.evidence.length) {
    evidence = [...searchResult.evidence, ...evidence];
    docs = [...evidenceToDocs(searchResult.evidence), ...docs];
    // Register Brave as a logical source for scoring/card SOURCES list
    if (!sources.some((s) => s.id === "brave_search")) {
      sources.push({
        id: "brave_search",
        name: "Brave Search",
        kind: "web",
        sourceType: "api",
        credibility: "medium",
        notes: "Live GENERAL_WEB_SEARCH provider (Stage 3)",
      });
    }
  } else if (searchResult?.status === "NO_RESULTS") {
    runWarnings.push(
      "LIVE search executed successfully but returned NO_RESULTS (distinct from provider failure).",
    );
  } else if (mode === "mixed" && searchResult && searchResult.status !== "READY") {
    runWarnings.push(
      `Mixed mode: live search ${searchResult.status}; continuing with non-live sources. Fixture evidence remains FIXTURE.`,
    );
  }

  const signals = extractSignals(docs);
  attachSignalClaims(evidence, signals);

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

  // Live success with search: prefer scoring signals from search docs too
  const scored = scoreOpportunity({
    niche: nicheFromQuestion(opts.question),
    lane: opts.lane,
    signals,
    sources,
  });
  const card = makeRecommendation({
    ...scored,
    warnings: [...scored.warnings, ...runWarnings],
  });

  const interpretations = [
    normalizeResearchInterpretation({
      text: card.recommendation,
      evidenceIds: evidence.map((e) => e.id),
      confidence: card.longTermScoreBasis,
    }),
  ];

  const warnings = [...card.warnings];
  const completedAt = nowIso();

  const hasLiveSearch = evidence.some(
    (e) =>
      e.dataKind === "LIVE" && e.metadata?.searchProvider === "brave",
  );
  const hasOkDocs = docs.some((d) => d.ok);
  const hasRealEvidence = evidence.some((e) => e.dataKind !== "UNKNOWN");

  let status: ResearchRun["status"];
  if (mode === "live" && searchResult?.status === "NO_RESULTS" && !hasLiveSearch) {
    status = hasOkDocs && hasRealEvidence ? "partial" : "completed";
  } else if (hasOkDocs && hasRealEvidence) {
    status = "completed";
  } else if (hasOkDocs) {
    status = "partial";
  } else {
    status = "failed";
  }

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
    error,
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
  const live = run.evidence.filter((e) => e.dataKind === "LIVE");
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
    `Research mode: ${run.mode.toUpperCase()}`,
    `Question: ${run.question}`,
    run.lane ? `Lane: ${run.lane}` : "",
    `Status: ${run.status}`,
    live[0] ? `Retrieved: ${live[0].retrievedAt}` : "",
    live.some((e) => e.metadata?.searchProvider === "brave")
      ? "Provider: Brave Search"
      : "",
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
        `- [${e.dataKind}] ${e.title} · ${e.sourceName}${e.url ? ` <${e.url}>` : ""} · retrieved ${e.retrievedAt}${
          e.metadata?.searchProvider
            ? ` · provider=${String(e.metadata.searchProvider)}`
            : ""
        }`,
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
