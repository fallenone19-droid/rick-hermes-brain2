import type {
  CollectedDoc,
  OpportunityCard,
  ResearchEvidence,
  ResearchRun,
  ResearchSource,
} from "@/lib/rick-research/types";
import { formatExternalContentForPrompt } from "@/lib/rick-security/external-content";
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
import {
  executePageFetches,
  type ExecutePageFetchResult,
} from "@/lib/rick-research/execute-page-fetch";
import type { PageFetchDeps } from "@/lib/rick-research/adapters/page-fetch";
import {
  PAGE_FETCH_DEFAULT_MAX_PAGES,
} from "@/lib/rick-research/adapters/page-fetch-types";
import {
  assessEvidenceSet,
  inferCredibilityPurpose,
} from "@/lib/rick-research/assess";
import type { CredibilityPurpose, ResearchPlan } from "@/lib/rick-research/types";
import { extractClaimsFromEvidenceList } from "@/lib/rick-research/claims";
import { synthesizeFromClaims } from "@/lib/rick-research/synthesis";
import { createResearchPlan } from "@/lib/rick-research/planning/plan";
import { saveResearchRun } from "@/lib/rick-research/research-history";
import { projectResearchRun } from "@/lib/rick-research/obsidian-research";
import {
  RESEARCH_RUN_SCHEMA_VERSION,
  type ExecutedResearchQuery,
} from "@/lib/rick-research/types";
import { attachFreshnessAssessments } from "@/lib/rick-research/freshness";
import { detectAndResolveConflicts } from "@/lib/rick-research/conflict";
import { attachVerification } from "@/lib/rick-research/verification";
import {
  planResearchAccess,
  appendCostLedger,
  finalizeTokenSavings,
  chunkCleanText,
  selectRelevantChunks,
  tokensSavedEstimate,
  detectJsRequired,
  saveSourceCacheEntry,
  getSourceCacheEntry,
  classifyContentChange,
  recordNegativeCache,
  browserEscalationStatus,
  markKnownSourceFetched,
  type ResearchCostAccounting,
  type RouteDecision,
  type TextChunk,
  type AccessRouterResult,
} from "@/lib/rick-research/cost";

export type ResearchRunOpts = {
  question: string;
  lane?: string;
  mode?: "fixture" | "live" | "mixed";
  manualNotes?: string;
  /** Promote a Phase 0 queued request into a real run */
  queueId?: string;
  maxResults?: number;
  /** Max search results to open via PAGE_FETCH (Stage 4). Default 5. */
  maxPages?: number;
  /** When false, skip page fetch even in live mode (search-only). Default true for live/mixed. */
  fetchPages?: boolean;
  /** Stage 5 credibility purpose override. */
  credibilityPurpose?: CredibilityPurpose;
  /** Test injection — Brave fetch / key. Never used in production UI. */
  braveDeps?: ExecuteResearchSearchOpts["braveDeps"];
  /** Test injection — Ollama search fetch / key. Never used in production UI. */
  ollamaDeps?: ExecuteResearchSearchOpts["ollamaDeps"];
  /** Test injection — page fetch HTTP. */
  pageFetchDeps?: PageFetchDeps;
  /** Stage 8 — attach an existing research plan (immutable copy stored on run). */
  researchPlan?: ResearchPlan;
  /** Stage 8 — when true, create a deterministic plan before execution. */
  planFirst?: boolean;
  /** Stage 8 — additional planned query strings recorded on the run. */
  plannedQueryStrings?: string[];
  /**
   * Stage 9 — persist ResearchRun to durable store (default true).
   * Set false only for ephemeral unit tests that must not touch disk.
   */
  persist?: boolean;
  /**
   * Cost Optimization Stage 1 — research access mode.
   * AUTO infers DISCOVERY / MONITORING / VERIFICATION / REFRESH from the question.
   */
  accessMode?:
    | "DISCOVERY"
    | "MONITORING"
    | "VERIFICATION"
    | "REFRESH"
    | "AUTO";
  /** Force Brave discovery even when cache/known URLs exist. */
  forceDiscovery?: boolean;
  /**
   * When false, skip cost router (legacy always-Brave path).
   * Default true for live/mixed.
   */
  costOptimize?: boolean;
};

function nicheFromQuestion(question: string): string {
  const cleaned = question.replace(/\?+$/, "").trim();
  return cleaned.length > 80 ? `${cleaned.slice(0, 77)}…` : cleaned;
}

async function maybePersistRun(
  run: ResearchRun,
  persist: boolean | undefined,
): Promise<ResearchRun> {
  if (persist === false) return run;
  try {
    return await saveResearchRun({
      ...run,
      version: run.version ?? RESEARCH_RUN_SCHEMA_VERSION,
      originalRequest: run.originalRequest ?? run.question,
      updatedAt: nowIso(),
    });
  } catch (e) {
    return {
      ...run,
      warnings: [
        ...run.warnings,
        `Stage 9 persistence failed: ${String(e)}`,
      ],
    };
  }
}

function sourceMap(sources: ResearchSource[]): Map<string, ResearchSource> {
  return new Map(sources.map((s) => [s.id, s]));
}

function evidenceToDocs(evidence: ResearchEvidence[]): CollectedDoc[] {
  return evidence.map((e) => {
    const source = e.url?.trim() || e.sourceName || "research";
    const raw = e.excerpt ?? e.rawEvidence ?? "";
    return {
      sourceId:
        typeof e.metadata?.searchProviderSourceId === "string"
          ? e.metadata.searchProviderSourceId
          : "brave_search",
      title: e.title?.trim() || e.sourceName || "Search result",
      url: e.url,
      text: raw ? formatExternalContentForPrompt(source, raw) : "",
      collectedAt: e.retrievedAt,
      dataKind: e.dataKind,
      ok: true,
    };
  });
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

/** User-visible live research summary (Stage 3+4). */
export function formatLiveResearchReport(run: ResearchRun): string {
  const searchEv = run.evidence.filter(
    (e) => e.metadata?.evidenceKind === "SEARCH_RESULT" || e.metadata?.searchProvider,
  );
  const pageEv = run.evidence.filter(
    (e) => e.metadata?.evidenceKind === "PAGE_CONTENT",
  );
  const provider = searchEv.some((e) => e.metadata?.searchProvider === "brave")
    ? "Brave Search"
    : undefined;
  const retrieved =
    pageEv[0]?.retrievedAt ??
    searchEv[0]?.retrievedAt ??
    run.completedAt ??
    run.startedAt ??
    run.createdAt;

  const credLines =
    run.sourceCredibilityAssessments?.slice(0, 5).map((a) => {
      const ev = run.evidence.find((e) => e.id === a.evidenceId);
      return `- ${ev?.title ?? a.evidenceId}: Credibility ${a.band} (${a.sourceClass}, ${a.purpose})`;
    }) ?? [];

  const lines = [
    `Research mode: ${run.mode.toUpperCase()}`,
    `Status: ${run.status}`,
    `Retrieved: ${retrieved}`,
    provider ? `Provider: ${provider}` : null,
    `Query: ${run.question}`,
    "",
    "Search results (snippets — not page-verified):",
    ...(searchEv.length
      ? searchEv.map(
          (e) =>
            `- [SEARCH] ${e.title}\n  URL: ${e.url ?? "(none)"}\n  Domain: ${e.sourceName}\n  retrievedAt: ${e.retrievedAt}`,
        )
      : ["- (none)"]),
    "",
    "Pages opened (extracted content):",
    ...(pageEv.length
      ? pageEv.map(
          (e) =>
            `- [PAGE] ${e.title}\n  URL: ${e.url ?? "(none)"}\n  Domain: ${e.sourceName}\n  discoveredFrom: ${String(e.metadata?.discoveredFromEvidenceId ?? "(unknown)")}\n  truncated: ${String(e.metadata?.truncated ?? false)}\n  retrievedAt: ${e.retrievedAt}`,
        )
      : ["- (none)"]),
    "",
    credLines.length ? "Credibility (Stage 5 bands):" : null,
    ...credLines,
    "",
    run.extractedClaims?.length
      ? `Extracted claims (Stage 6): ${run.extractedClaims.length} (truth: NOT_EVALUATED)`
      : null,
    ...(run.extractedClaims ?? []).slice(0, 8).map(
      (c) =>
        `- [${c.category ?? "?"}/${c.kind}] ${c.text}${
          c.truthStatus === "NOT_EVALUATED" || !c.truthStatus
            ? ""
            : ` [UNEXPECTED truth=${c.truthStatus}]`
        }`,
    ),
    "",
    run.syntheses?.length
      ? `Synthesis (Stage 7): ${run.syntheses.length} (truth: not independently resolved)`
      : null,
    ...(run.syntheses ?? []).flatMap((syn) =>
      syn.statements.slice(0, 5).map(
        (s) => `- [${s.kind}/${s.status}] ${s.text}`,
      ),
    ),
    "",
    run.warnings.length ? `Warnings: ${run.warnings.join(" | ")}` : null,
    run.error ? `Error: ${run.error}` : null,
    "",
    run.verification
      ? [
          "Research verification (Stage 13 — readiness, not truth):",
          `Status: ${run.verification.status}`,
          `Critical questions: ${run.verification.coverage.criticalCovered}/${run.verification.coverage.criticalTotal}`,
          run.verification.mandatoryWarnings.length
            ? `Mandatory warnings: ${run.verification.mandatoryWarnings.join(" | ")}`
            : null,
        ]
          .filter(Boolean)
          .join("\n")
      : null,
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

  // Stage 8 — plan first (decomposition only; does not pick winners)
  let researchPlan =
    opts.researchPlan ??
    (opts.planFirst
      ? createResearchPlan({
          goal: opts.question,
          purpose: opts.credibilityPurpose,
          mode,
          runId,
          budget: {
            maxPages: opts.maxPages,
          },
        })
      : undefined);
  if (researchPlan && !researchPlan.runId) {
    researchPlan = { ...researchPlan, runId };
  }
  if (researchPlan) {
    runWarnings.push(
      `Stage 8 plan ${researchPlan.id} status=${researchPlan.status} subquestions=${researchPlan.subquestions.length} queries=${researchPlan.plannedQueries.length}`,
    );
    runWarnings.push(...researchPlan.warnings.slice(0, 8));
  }

  // Live/mixed: Cost Optimization Stage 1 — cache / known URL / Brave tiering.
  let accessPlan: AccessRouterResult | undefined;
  let costAccounting: ResearchCostAccounting | undefined;
  let routeDecisions: RouteDecision[] = [];
  let modelFacingChunks: TextChunk[] = [];
  // Cost optimization: ON for production live/mixed.
  // Test injection (braveDeps/pageFetchDeps) keeps legacy path unless costOptimize:true.
  const costOptimize =
    opts.costOptimize === true
      ? true
      : opts.costOptimize === false
        ? false
        : (mode === "live" || mode === "mixed") &&
          !opts.braveDeps &&
          !opts.pageFetchDeps;

  if (mode === "live" || mode === "mixed") {
    if (costOptimize) {
      accessPlan = await planResearchAccess({
        question: opts.question,
        mode: opts.accessMode ?? "AUTO",
        runId,
        forceDiscovery: opts.forceDiscovery,
        liveRefreshAvailable: true,
        attribution: { researchRunId: runId },
      });
      costAccounting = { ...accessPlan.accounting };
      routeDecisions = [...accessPlan.decisions];
      runWarnings.push(...accessPlan.warnings);
      if (accessPlan.skipBraveReason) {
        runWarnings.push(`Cost router: ${accessPlan.skipBraveReason}`);
      }
    }

    const shouldBrave =
      !costOptimize ||
      (!accessPlan?.skipBrave && (accessPlan?.needDiscovery ?? true)) ||
      opts.forceDiscovery;

    if (shouldBrave) {
      searchResult = await executeResearchSearch({
        query: opts.question,
        mode,
        requireLive: mode === "live",
        maxResults: opts.maxResults,
        runId,
        braveDeps: opts.braveDeps,
        ollamaDeps: opts.ollamaDeps,
        maxQueries: researchPlan?.budget?.maxQueries,
        queriesUsed: 0,
      });
      runWarnings.push(...searchResult.warnings);
      if (costAccounting) costAccounting.braveRequests += 1;
      routeDecisions.push({
        id: newResearchId("route"),
        at: nowIso(),
        mode: accessPlan?.mode ?? "DISCOVERY",
        selectedTier: "TIER_2_BRAVE_DISCOVERY",
        reason: "Brave discovery executed",
        braveUsed: true,
        cacheHit: false,
        knownUrlFetch: false,
      });
    } else if (accessPlan?.sufficientFromCache) {
      runWarnings.push(
        "REUSED_FRESH_EVIDENCE — Brave skipped (cost optimization)",
      );
    }

    if (
      mode === "live" &&
      shouldBrave &&
      searchResult &&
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

      const failedRun: ResearchRun = {
        id: runId,
        version: RESEARCH_RUN_SCHEMA_VERSION,
        question: opts.question,
        originalRequest: opts.question,
        lane: opts.lane,
        mode,
        status: "failed",
        createdAt,
        startedAt,
        completedAt,
        updatedAt: completedAt,
        queries: [
          ...new Set([
            opts.question,
            ...(opts.plannedQueryStrings ?? []),
            ...(researchPlan?.plannedQueries.slice(0, 5).map((q) => q.query) ??
              []),
          ]),
        ],
        executedQueries: [
          {
            id: `queryexec_${runId}_0`,
            query: opts.question,
            capability: "GENERAL_WEB_SEARCH",
            sourceAdapter: "brave_search",
            startedAt,
            completedAt,
            status: "failed",
            resultEvidenceIds: [],
            warning: error,
          } satisfies ExecutedResearchQuery,
        ],
        docs: [],
        signals: [],
        evidence: [],
        researchPlan,
        interpretations: [],
        conflicts: [],
        unknowns: [
          normalizeResearchUnknown({
            question: "What do live web sources say about this niche?",
            reason: error,
          }),
        ],
        warnings: [...card.warnings],
        errors: [
          {
            code: searchResult.errorCode ?? searchResult.status,
            message: error,
            at: completedAt,
          },
        ],
        card,
        queueId: opts.queueId,
        error,
        routeDecisions,
        costAccounting,
      };
      return maybePersistRun(failedRun, opts.persist);
    }
  }

  // Collect legacy docs: fixture mode = fixtures; mixed = fixtures+page; live = page fetch only (no fixtures).
  // When Stage 3 search succeeded, skip static known-URL web collect — Stage 4 opens search URLs instead.
  const sources = sourcesForMode(mode).filter((s) => {
    if (s.kind === "manual" && !opts.manualNotes?.trim()) return false;
    if (mode === "live" && s.kind === "fixture") return false;
    if (
      (mode === "live" || mode === "mixed") &&
      searchResult?.status === "READY" &&
      s.kind === "web"
    ) {
      return false;
    }
    return true;
  });

  const collected = await collectFromSources(sources, {
    manualNotes: opts.manualNotes,
  });
  let docs = rankDocsByCredibility(dedupeDocs(collected), sources);
  let evidence = buildEvidenceFromDocs(runId, opts.question, docs, sources);

  // Cost Stage 1 — inject reused historical evidence (TIER 0)
  if (accessPlan?.reuseEvidence?.length) {
    evidence = [...accessPlan.reuseEvidence, ...evidence];
    docs = [...evidenceToDocs(accessPlan.reuseEvidence), ...docs];
    runWarnings.push(
      `Cost TIER_0: reused ${accessPlan.reuseEvidence.length} historical evidence item(s)`,
    );
  }

  // Cost Stage 1 — known authoritative URL direct fetch (TIER 1) before/without Brave
  if (
    costOptimize &&
    accessPlan?.knownUrlsToFetch?.length &&
    (mode === "live" || mode === "mixed") &&
    opts.fetchPages !== false
  ) {
    const knownFetch = await executePageFetches({
      runId,
      query: opts.question,
      mode,
      requireLive: mode === "live",
      maxPages: Math.min(3, accessPlan.knownUrlsToFetch.length),
      pageFetchDeps: opts.pageFetchDeps,
      targets: accessPlan.knownUrlsToFetch.map((url) => ({
        url,
        searchTitle: "known authoritative source",
      })),
    });
    runWarnings.push(...knownFetch.warnings);
    if (costAccounting) {
      costAccounting.knownUrlFetches += knownFetch.attempted;
      costAccounting.pageFetches += knownFetch.succeeded;
    }
    if (knownFetch.evidence.length) {
      evidence = [...evidence, ...knownFetch.evidence];
      docs = [...docs, ...evidenceToDocs(knownFetch.evidence)];
      for (const ev of knownFetch.evidence) {
        const text = ev.rawEvidence ?? ev.excerpt ?? "";
        if (costAccounting) {
          costAccounting.rawTextCharacters += text.length;
        }
        const prev = ev.url ? await getSourceCacheEntry(ev.url) : null;
        const change = classifyContentChange({
          oldRaw: prev?.cleanText,
          newRaw: text,
          oldNormalizedHash: prev?.normalizedContentHash,
          oldRawHash: prev?.contentHash,
        });
        accessPlan.changeOutcomes.push({
          url: ev.url ?? "",
          kind: change.kind,
          oldHash: change.previousNormalizedHash,
          newHash: change.normalizedHash,
        });
        if (ev.url && text) {
          await saveSourceCacheEntry({
            url: ev.url,
            canonicalUrl: ev.url,
            retrievedAt: nowIso(),
            contentHash: change.rawHash,
            normalizedContentHash: change.normalizedHash,
            cleanText: text,
            title: ev.title,
            status: "OK",
            bytesDownloaded: text.length,
            sourceId: "web_page_fetch",
          });
        }
        if (
          change.kind === "UNCHANGED" ||
          change.kind === "CONTENT_UNCHANGED"
        ) {
          if (costAccounting) costAccounting.unchangedSourceSkips += 1;
          runWarnings.push(
            `Known source unchanged: ${ev.url} (${change.kind}) — skip expensive re-analysis bias`,
          );
        }
        const js = detectJsRequired({ cleanText: text });
        if (js.jsRequired) {
          runWarnings.push(`JS_REQUIRED for ${ev.url}: ${js.reason}`);
          if (ev.url) await recordNegativeCache(ev.url, "JS_REQUIRED");
          const br = browserEscalationStatus();
          runWarnings.push(`Browser tier: ${br.tier4} — ${br.note}`);
        }
      }
      if (!sources.some((s) => s.id === "web_page_fetch")) {
        sources.push({
          id: "web_page_fetch",
          name: "HTTP Page Fetch",
          kind: "web",
          sourceType: "web",
          credibility: "medium",
          notes: "Cost Stage 1 known-URL PAGE_FETCH",
        });
      }
      await markKnownSourceFetched("known_url_batch");
    }
  }

  // Quality overrides cost: if we skipped Brave but still lack page/cache evidence, escalate
  if (costOptimize && (mode === "live" || mode === "mixed")) {
    const hasSubstance =
      evidence.some((e) => e.metadata?.evidenceKind === "PAGE_CONTENT") ||
      (accessPlan?.sufficientFromCache ?? false);
    if (
      !searchResult &&
      accessPlan?.skipBrave &&
      !hasSubstance &&
      !opts.forceDiscovery
    ) {
      runWarnings.push(
        "QUALITY_OVERRIDE — known/cache insufficient; escalating to Brave",
      );
      searchResult = await executeResearchSearch({
        query: opts.question,
        mode,
        requireLive: mode === "live",
        maxResults: opts.maxResults,
        runId,
        braveDeps: opts.braveDeps,
        ollamaDeps: opts.ollamaDeps,
        maxQueries: researchPlan?.budget?.maxQueries,
        queriesUsed: costAccounting?.braveRequests ?? 0,
      });
      if (costAccounting) costAccounting.braveRequests += 1;
      routeDecisions.push({
        id: newResearchId("route"),
        at: nowIso(),
        mode: accessPlan?.mode ?? "AUTO",
        selectedTier: "TIER_2_BRAVE_DISCOVERY",
        reason: "QUALITY_OVERRIDE after known/cache miss",
        escalationReason: "QUALITY_OVERRIDE",
        braveUsed: true,
        cacheHit: Boolean(costAccounting?.cacheHits),
        knownUrlFetch: Boolean(costAccounting?.knownUrlFetches),
      });
    }
  }

  // Merge Brave LIVE search evidence (Stage 3) — keep as SEARCH_RESULT, not page content
  let pageFetchResult: ExecutePageFetchResult | undefined;
  if (searchResult?.status === "READY" && searchResult.evidence.length) {
    evidence = [...searchResult.evidence, ...evidence];
    docs = [...evidenceToDocs(searchResult.evidence), ...docs];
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

    // Stage 4: open top search results via PAGE_FETCH (separate evidence objects)
    const shouldFetchPages =
      opts.fetchPages !== false && (mode === "live" || mode === "mixed");
    if (shouldFetchPages) {
      const maxPages = opts.maxPages ?? PAGE_FETCH_DEFAULT_MAX_PAGES;
      pageFetchResult = await executePageFetches({
        runId,
        query: opts.question,
        mode,
        requireLive: mode === "live",
        maxPages,
        pageFetchDeps: opts.pageFetchDeps,
        targets: searchResult.evidence
          .filter((e) => typeof e.url === "string" && e.url.length > 0)
          .map((e) => ({
            url: e.url!,
            discoveredFromEvidenceId: e.id,
            searchTitle: e.title,
          })),
      });
      runWarnings.push(...pageFetchResult.warnings);

      if (pageFetchResult.evidence.length) {
        evidence = [...evidence, ...pageFetchResult.evidence];
        docs = [...docs, ...evidenceToDocs(pageFetchResult.evidence)];
        if (costAccounting) {
          costAccounting.pageFetches += pageFetchResult.succeeded;
        }
        if (!sources.some((s) => s.id === "web_page_fetch")) {
          sources.push({
            id: "web_page_fetch",
            name: "HTTP Page Fetch",
            kind: "web",
            sourceType: "web",
            credibility: "medium",
            notes: "Stage 4 PAGE_FETCH — extracted page content",
          });
        }
      }

      if (
        pageFetchResult.attempted > 0 &&
        pageFetchResult.succeeded === 0 &&
        searchResult.evidence.length > 0
      ) {
        runWarnings.push(
          "Search results were retrieved, but source pages could not be verified/read. Snippets are NOT equivalent to fetched page content.",
        );
      } else if (
        pageFetchResult.status === "PARTIAL" ||
        (pageFetchResult.succeeded > 0 && pageFetchResult.failed > 0)
      ) {
        runWarnings.push(
          `Page fetch partial: ${pageFetchResult.succeeded} opened, ${pageFetchResult.failed} failed/blocked.`,
        );
      }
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

  // Stage 5 — credibility / evidence-quality assessments (do not mutate raw evidence)
  const purpose = inferCredibilityPurpose(
    opts.question,
    opts.credibilityPurpose,
  );
  const assessments = assessEvidenceSet(evidence, {
    query: opts.question,
    purpose,
  });

  // Stage 6 — claim extraction (reported only; truth NOT_EVALUATED)
  // Snapshot raw evidence text to prove immutability
  const rawSnapshots = evidence.map((e) => ({
    id: e.id,
    raw: e.rawEvidence,
    excerpt: e.excerpt,
  }));
  const claimBundle = extractClaimsFromEvidenceList(evidence, {
    query: opts.question,
    purpose,
  });
  for (const snap of rawSnapshots) {
    const e = evidence.find((x) => x.id === snap.id);
    if (!e) continue;
    if (e.rawEvidence !== snap.raw || e.excerpt !== snap.excerpt) {
      throw new Error("Stage 6 invariant violated: raw evidence mutated during claim extraction");
    }
  }
  runWarnings.push(...claimBundle.warnings.slice(0, 20));

  // Stage 7 — multi-source synthesis (no truth / no winner selection)
  const claimSnapshots = claimBundle.claims.map((c) => ({
    id: c.id,
    text: c.text,
    evidenceIds: [...c.evidenceIds],
  }));
  const synthesis = synthesizeFromClaims(claimBundle.claims, {
    runId,
    query: opts.question,
    purpose,
    mode,
    evidence,
    sourceCredibility: assessments.sourceCredibility,
    evidenceQuality: assessments.evidenceQuality,
  });
  for (const snap of claimSnapshots) {
    const c = claimBundle.claims.find((x) => x.id === snap.id);
    if (!c) continue;
    if (
      c.text !== snap.text ||
      c.evidenceIds.join(",") !== snap.evidenceIds.join(",")
    ) {
      throw new Error("Stage 7 invariant violated: claims mutated during synthesis");
    }
  }
  for (const snap of rawSnapshots) {
    const e = evidence.find((x) => x.id === snap.id);
    if (!e) continue;
    if (e.rawEvidence !== snap.raw || e.excerpt !== snap.excerpt) {
      throw new Error("Stage 7 invariant violated: raw evidence mutated during synthesis");
    }
  }
  runWarnings.push(...synthesis.warnings.slice(0, 15));

  const interpretations = [
    normalizeResearchInterpretation({
      text: card.recommendation,
      evidenceIds: evidence.map((e) => e.id),
      confidence: card.longTermScoreBasis,
    }),
    // Stage 7 supported inferences → ResearchInterpretation (INFERENCE), not reported
    ...synthesis.statements
      .filter((s) => s.kind === "SUPPORTED_INFERENCE")
      .map((s) =>
        normalizeResearchInterpretation({
          text: s.text,
          evidenceIds: s.evidenceIds,
        }),
      ),
  ];

  const warnings = [
    ...card.warnings,
    ...claimBundle.warnings.slice(0, 10),
    ...synthesis.warnings.slice(0, 10),
  ];
  const completedAt = nowIso();

  const hasLiveSearch = evidence.some(
    (e) =>
      e.dataKind === "LIVE" && e.metadata?.searchProvider === "brave",
  );
  const hasPageContent = evidence.some(
    (e) => e.metadata?.evidenceKind === "PAGE_CONTENT",
  );
  const hasOkDocs = docs.some((d) => d.ok);
  const hasRealEvidence = evidence.some((e) => e.dataKind !== "UNKNOWN");

  let status: ResearchRun["status"];
  if (
    mode === "live" &&
    pageFetchResult &&
    pageFetchResult.attempted > 0 &&
    pageFetchResult.succeeded === 0 &&
    (hasLiveSearch ||
      evidence.some((e) => e.metadata?.evidenceKind === "SEARCH_RESULT"))
  ) {
    // Search-only: pages all failed — partial (snippets retained, labeled)
    status = "partial";
  } else if (
    pageFetchResult &&
    pageFetchResult.succeeded > 0 &&
    pageFetchResult.failed > 0
  ) {
    status = "partial";
  } else if (mode === "live" && searchResult?.status === "NO_RESULTS" && !hasLiveSearch) {
    status = hasOkDocs && hasRealEvidence ? "partial" : "completed";
  } else if (hasPageContent && hasRealEvidence) {
    status = "completed";
  } else if (hasOkDocs && hasRealEvidence) {
    status =
      hasPageContent || mode === "fixture" || !pageFetchResult
        ? "completed"
        : "completed";
  } else if (hasOkDocs || hasPageContent) {
    status = "partial";
  } else if (
    accessPlan?.sufficientFromCache &&
    (accessPlan.reuseEvidence?.length ?? 0) > 0
  ) {
    status = "completed";
  } else {
    status = "failed";
  }

  if (opts.queueId) {
    await markResearchDone(opts.queueId, {
      note: `Completed by research_run (${mode}). Score ${card.longTermScore}/10 [${card.longTermScoreBasis.basis}].`,
    });
  }

  const executedQueries: ExecutedResearchQuery[] = [];
  if (searchResult) {
    executedQueries.push({
      id: `queryexec_${runId}_search`,
      query: opts.question,
      capability: "GENERAL_WEB_SEARCH",
      sourceAdapter: "brave_search",
      startedAt,
      completedAt,
      status:
        searchResult.status === "READY"
          ? "completed"
          : searchResult.status === "NO_RESULTS"
            ? "no_results"
            : "failed",
      resultEvidenceIds: evidence
        .filter((e) => e.metadata?.evidenceKind === "SEARCH_RESULT")
        .map((e) => e.id),
      warning: searchResult.warnings?.[0],
    });
  }

  const finalRun: ResearchRun = {
    id: runId,
    version: RESEARCH_RUN_SCHEMA_VERSION,
    question: opts.question,
    originalRequest: opts.question,
    lane: opts.lane,
    mode,
    status,
    createdAt,
    startedAt,
    completedAt,
    updatedAt: completedAt,
    queries: [
      ...new Set([
        opts.question,
        ...(opts.plannedQueryStrings ?? []),
        ...(researchPlan?.plannedQueries.slice(0, 8).map((q) => q.query) ?? []),
      ]),
    ],
    executedQueries,
    docs,
    signals,
    evidence,
    sourceCredibilityAssessments: assessments.sourceCredibility,
    evidenceQualityAssessments: assessments.evidenceQuality,
    extractedClaims: claimBundle.claims,
    claimExtractionResults: claimBundle.results,
    syntheses: [synthesis],
    researchPlan,
    interpretations,
    conflicts: [],
    unknowns: [
      ...unknowns,
      ...(researchPlan?.criticalUnknowns ?? []),
    ],
    warnings,
    card,
    queueId: opts.queueId,
    error,
    routeDecisions: routeDecisions.length ? routeDecisions : undefined,
    costAccounting,
    modelFacingChunks: modelFacingChunks.length ? modelFacingChunks : undefined,
    historicalReuseDecisions: accessPlan?.historicalReuseDecisions,
    reusedEvidenceRefs: accessPlan?.reusedEvidenceRefs,
  };

  // Cost Stage 1 — chunk + rank PAGE_CONTENT for model-facing reduction
  {
    const pageEv = (finalRun.evidence ?? []).filter(
      (e) => e.metadata?.evidenceKind === "PAGE_CONTENT",
    );
    const allChunks: TextChunk[] = [];
    let cleanTotal = 0;
    for (const ev of pageEv) {
      const text = ev.rawEvidence ?? ev.excerpt ?? "";
      cleanTotal += text.length;
      allChunks.push(
        ...chunkCleanText({
          text,
          sourceUrl: ev.url ?? "",
          sourceId: ev.sourceName ?? "web_page_fetch",
          evidenceId: ev.id,
          publishedAt: ev.publishedAt,
          runId,
        }),
      );
    }
    if (allChunks.length) {
      const bundle = selectRelevantChunks({
        query: opts.question,
        chunks: allChunks,
      });
      modelFacingChunks = bundle.chunks;
      const tok = tokensSavedEstimate(cleanTotal, bundle.selectedChars);
      if (costAccounting) {
        costAccounting.cleanTextCharacters += cleanTotal;
        costAccounting.chunksCreated += allChunks.length;
        costAccounting.chunksSentToModel += bundle.chunks.length;
        costAccounting = finalizeTokenSavings(
          costAccounting,
          cleanTotal,
          bundle.selectedChars,
        );
        costAccounting.estimatedTokensSaved = tok.saved;
        costAccounting.tokenEstimateMethodology = tok.methodology;
      }
      finalRun.modelFacingChunks = modelFacingChunks;
      finalRun.costAccounting = costAccounting;
      finalRun.warnings = [
        ...finalRun.warnings,
        `Cost Stage 1: ${allChunks.length} chunks → ${bundle.chunks.length} model-facing (${bundle.selectedChars}/${cleanTotal} chars)`,
      ];
    }
    if (costAccounting) {
      await appendCostLedger({
        researchRunId: runId,
        accounting: costAccounting,
        decisions: routeDecisions,
      });
      finalRun.costAccounting = costAccounting;
    }
  }

  // Stage 11–13 for live/mixed runs with real evidence (do not flatten modes).
  let enriched = finalRun;
  if (mode === "live" || mode === "mixed") {
    try {
      enriched = attachFreshnessAssessments(enriched, {
        query: opts.question,
      });
    } catch (e) {
      enriched = {
        ...enriched,
        warnings: [
          ...enriched.warnings,
          `Stage 11 freshness attach failed: ${String(e)}`,
        ],
      };
    }
    try {
      const { conflicts } = detectAndResolveConflicts({
        runId: enriched.id,
        claims: enriched.extractedClaims ?? [],
        evidence: enriched.evidence,
        mode,
        sourceCredibility: enriched.sourceCredibilityAssessments,
        evidenceQuality: enriched.evidenceQualityAssessments,
        freshness: enriched.freshnessAssessments,
        query: opts.question,
        allowFixture: mode !== "live",
      });
      enriched = { ...enriched, conflicts };
    } catch (e) {
      enriched = {
        ...enriched,
        warnings: [
          ...enriched.warnings,
          `Stage 12 conflict attach failed: ${String(e)}`,
        ],
      };
    }
    try {
      enriched = attachVerification(enriched, { force: true });
    } catch (e) {
      enriched = {
        ...enriched,
        warnings: [
          ...enriched.warnings,
          `Stage 13 verification attach failed: ${String(e)}`,
        ],
      };
    }
    if (searchResult?.status === "READY") {
      enriched = {
        ...enriched,
        warnings: [
          ...enriched.warnings,
          "External provider used: Brave Search (LIVE). No secrets recorded.",
        ],
        metadata: {
          ...(typeof enriched.metadata === "object" && enriched.metadata
            ? enriched.metadata
            : {}),
          externalProviderUsed: "brave",
          researchPrivacy: "external_web_search",
        },
      } as ResearchRun;
    }
  }

  return maybePersistRun(enriched, opts.persist);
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

/** Markdown note body for vault (Stage 10 projection; propose-only unless approved). */
export function researchRunToVaultNote(run: ResearchRun): string {
  const projection = projectResearchRun(run);
  const runFile = projection.files.find((f) => f.kind === "run");
  return runFile?.content ?? `# Research Run\n\n${run.id}\n`;
}

export {
  formatOpportunityCard,
  compareOpportunities,
  SOURCE_REGISTRY,
  getSource,
};
