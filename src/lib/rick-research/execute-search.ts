/**
 * Research search executor — routes capability then calls adapter.
 * Does not put provider HTTP details here.
 * 2026-12-23: Ollama is the live GENERAL_WEB_SEARCH provider (Brave retired).
 */
import type { ResearchEvidence, ResearchMode } from "@/lib/rick-research/types";
import { routeResearchCapability } from "@/lib/rick-research/router";
import { newResearchId, nowIso } from "@/lib/rick-research/ids";
import {
  SearchProviderError,
  type GeneralWebSearchResult,
} from "@/lib/rick-research/adapters/types";
import {
  BRAVE_SOURCE_ID,
  braveWebSearch,
  type BraveSearchDeps,
} from "@/lib/rick-research/adapters/brave-search";
import {
  OLLAMA_SEARCH_PROVIDER,
  OLLAMA_SEARCH_SOURCE_ID,
  ollamaWebSearch,
  type OllamaSearchDeps,
} from "@/lib/rick-research/adapters/ollama-search";

export type ExecuteResearchSearchOpts = {
  query: string;
  mode?: ResearchMode;
  requireLive?: boolean;
  maxResults?: number;
  runId?: string;
  /** Stage 8 query budget — refuse additional provider calls beyond maxQueries. */
  maxQueries?: number;
  /** Count of provider searches already executed in this run. */
  queriesUsed?: number;
  /** Test injection for Brave HTTP. */
  braveDeps?: BraveSearchDeps;
  /** Test injection for Ollama HTTP. */
  ollamaDeps?: OllamaSearchDeps;
};

export type ExecuteResearchSearchResult = {
  status: "READY" | "UNAVAILABLE" | "FAILED" | "NO_RESULTS";
  provider?: string;
  query: string;
  retrievedAt?: string;
  evidence: ResearchEvidence[];
  warnings: string[];
  errorCode?: string;
  routeStatus: string;
  selectedSourceIds: string[];
  rejectedSources: Array<{ sourceId: string; reasons: string[] }>;
};

/**
 * Execute GENERAL_WEB_SEARCH via router → adapter (Ollama first, Brave fallback).
 * Never falls back to fixtures.
 */
export async function executeResearchSearch(
  opts: ExecuteResearchSearchOpts,
): Promise<ExecuteResearchSearchResult> {
  const mode = opts.mode ?? "live";
  const requireLive = opts.requireLive ?? mode === "live";
  const runId = opts.runId ?? newResearchId("rr");
  const started = nowIso();

  const used = opts.queriesUsed ?? 0;
  if (opts.maxQueries != null && used >= opts.maxQueries) {
    return {
      status: "FAILED",
      provider: OLLAMA_SEARCH_PROVIDER,
      query: opts.query,
      evidence: [],
      warnings: [
        `LIVE RESEARCH UNAVAILABLE — query budget exhausted (${used}/${opts.maxQueries}).`,
      ],
      errorCode: "LIVE_RESEARCH_UNAVAILABLE",
      routeStatus: "BUDGET_EXCEEDED",
      selectedSourceIds: [],
      rejectedSources: [],
    };
  }

  const route = routeResearchCapability({
    capability: "GENERAL_WEB_SEARCH",
    mode,
    requireLive,
  });

  const baseReject = route.rejectedSources.map((r) => ({
    sourceId: r.sourceId,
    reasons: r.reasons,
  }));

  if (route.status === "UNAVAILABLE" || route.selectedSources.length === 0) {
    console.info(
      JSON.stringify({
        event: "research_search",
        runId,
        provider: null,
        query: opts.query.slice(0, 120),
        started,
        ended: nowIso(),
        resultCount: 0,
        status: "UNAVAILABLE",
        errorClass: "ROUTE_UNAVAILABLE",
      }),
    );
    return {
      status: "UNAVAILABLE",
      query: opts.query,
      evidence: [],
      warnings: [
        ...route.warnings,
        "LIVE RESEARCH UNAVAILABLE — no enabled live GENERAL_WEB_SEARCH adapter (fixture fallback forbidden).",
      ],
      errorCode: "UNAVAILABLE",
      routeStatus: route.status,
      selectedSourceIds: [],
      rejectedSources: baseReject,
    };
  }

  // Prefer Ollama (Brave retired 2026-12-23); Brave remains as a fallback adapter.
  const selected =
    route.selectedSources.find((s) => s.id === OLLAMA_SEARCH_SOURCE_ID) ??
    route.selectedSources.find((s) => s.id === BRAVE_SOURCE_ID);
  if (!selected) {
    // A non-Ollama/non-Brave LIVE source was selected but no Stage 3 executor exists for it
    return {
      status: "UNAVAILABLE",
      query: opts.query,
      evidence: [],
      warnings: [
        `Selected source(s) ${route.selectedSources.map((s) => s.id).join(",")} have no Stage 3 executor.`,
      ],
      errorCode: "UNAVAILABLE",
      routeStatus: route.status,
      selectedSourceIds: route.selectedSources.map((s) => s.id),
      rejectedSources: baseReject,
    };
  }

  const useOllama = selected.id === OLLAMA_SEARCH_SOURCE_ID;

  try {
    const result: GeneralWebSearchResult = useOllama
      ? await ollamaWebSearch(
          {
            query: opts.query,
            maxResults: opts.maxResults,
            runId,
          },
          opts.ollamaDeps,
        )
      : await braveWebSearch(
          {
            query: opts.query,
            maxResults: opts.maxResults,
            runId,
          },
          opts.braveDeps,
        );

    console.info(
      JSON.stringify({
        event: "research_search",
        runId,
        provider: result.provider,
        query: opts.query.slice(0, 120),
        started,
        ended: nowIso(),
        resultCount: result.results.length,
        status: "READY",
        errorClass: null,
      }),
    );

    return {
      status: "READY",
      provider: result.provider,
      query: result.query,
      retrievedAt: result.retrievedAt,
      evidence: result.results,
      warnings: result.warnings,
      routeStatus: route.status,
      selectedSourceIds: [selected.id],
      rejectedSources: baseReject,
    };
  } catch (err) {
    if (err instanceof SearchProviderError) {
      const status =
        err.code === "NO_RESULTS"
          ? ("NO_RESULTS" as const)
          : err.code === "MISSING_CREDENTIALS" ||
              err.code === "SECURITY_BLOCKED" ||
              err.code === "LIVE_RESEARCH_UNAVAILABLE"
            ? ("UNAVAILABLE" as const)
            : ("FAILED" as const);

      console.info(
        JSON.stringify({
          event: "research_search",
          runId,
          provider: err.provider,
          query: opts.query.slice(0, 120),
          started,
          ended: nowIso(),
          resultCount: 0,
          status,
          errorClass: err.code,
        }),
      );

      const liveLabel =
        err.code === "SECURITY_BLOCKED"
          ? "LIVE_RESEARCH_UNAVAILABLE (security blocked — no fixture fallback)"
          : err.code === "MISSING_CREDENTIALS"
            ? "LIVE_RESEARCH_UNAVAILABLE (missing credentials — no fixture fallback)"
            : `LIVE RESEARCH FAILED — Provider: ${err.provider} — Reason: ${err.code}`;

      return {
        status,
        provider: err.provider,
        query: opts.query,
        evidence: [],
        warnings: [liveLabel, err.message],
        errorCode: err.code,
        routeStatus: route.status,
        selectedSourceIds: [selected.id],
        rejectedSources: baseReject,
      };
    }
    throw err;
  }
}
