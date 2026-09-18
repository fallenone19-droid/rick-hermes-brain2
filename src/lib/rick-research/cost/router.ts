/**
 * ResearchAccessRouter — cheapest reliable tier first.
 * Extends Eyes; does not replace Stage 13 / source assessment.
 */
import type { ResearchEvidence, ResearchRun } from "@/lib/rick-research/types";
import { newResearchId, nowIso } from "@/lib/rick-research/ids";
import {
  evaluateHistoricalReuseForQuery,
  applyHistoricalReuseToRun,
} from "@/lib/rick-research/freshness";
import {
  inferAccessMode,
  listKnownSources,
  matchKnownSources,
} from "./known-sources";
import { emptyAccounting } from "./accounting";
import {
  getNegativeCache,
  getSourceCacheEntry,
  canonicalResearchUrl,
} from "./source-cache";
import type {
  AccessRouterResult,
  ResearchAccessMode,
  ResearchCostAccounting,
  RouteDecision,
} from "./types";

export type PlanResearchAccessOpts = {
  question: string;
  mode?: ResearchAccessMode;
  runId: string;
  /** Force discovery even if cache exists */
  forceDiscovery?: boolean;
  /** Prefer known URL path for verification */
  preferKnownSources?: boolean;
  liveRefreshAvailable?: boolean;
  researchStoreRoot?: string;
  attribution?: ResearchCostAccounting["attributedTo"];
};

function decision(
  partial: Omit<RouteDecision, "id" | "at">,
): RouteDecision {
  return {
    id: newResearchId("route"),
    at: nowIso(),
    ...partial,
  };
}

/**
 * Plan access before Brave/page fetch.
 * Does not execute fetches — caller performs PAGE_FETCH via existing secure adapter.
 */
export async function planResearchAccess(
  opts: PlanResearchAccessOpts,
): Promise<AccessRouterResult> {
  const mode = inferAccessMode(opts.question, opts.mode);
  const accounting = emptyAccounting({
    ...opts.attribution,
    researchRunId: opts.runId,
  });
  const decisions: RouteDecision[] = [];
  const warnings: string[] = [];
  let reuseEvidence: ResearchEvidence[] = [];
  let reuseRunIds: string[] = [];
  let historicalReuseDecisions: AccessRouterResult["historicalReuseDecisions"] =
    [];
  let reusedEvidenceRefs: AccessRouterResult["reusedEvidenceRefs"] = [];
  let sufficientFromCache = false;
  let skipBrave = false;
  let skipBraveReason: string | undefined;
  let needDiscovery = mode === "DISCOVERY" || Boolean(opts.forceDiscovery);

  // TIER 0 — cache / historical ResearchRuns
  if (!opts.forceDiscovery) {
    try {
      const evaluated = await evaluateHistoricalReuseForQuery({
        query: opts.question,
        liveRefreshAvailable: opts.liveRefreshAvailable ?? true,
        excludeRunId: opts.runId,
        limit: 12,
        researchStoreRoot: opts.researchStoreRoot,
      });
      const reusable = evaluated.reusable;
      historicalReuseDecisions = reusable.map((c) => c.reuseDecision);

      if (reusable.length >= 2 && mode !== "DISCOVERY") {
        const stub: ResearchRun = {
          id: opts.runId,
          question: opts.question,
          mode: "live",
          status: "running",
          createdAt: nowIso(),
          queries: [opts.question],
          docs: [],
          signals: [],
          evidence: [],
          interpretations: [],
          conflicts: [],
          unknowns: [],
          warnings: [],
          card: {
            niche: opts.question.slice(0, 80),
            dimensions: [],
            longTermScore: 0,
            longTermScoreBasis: {
              value: 0,
              basis: "HEURISTIC",
              explanation: "cost-router stub",
            },
            recommendation: "pending",
            confidence: "low",
            sources: [],
            warnings: [],
            createdAt: nowIso(),
          },
        };
        const applied = applyHistoricalReuseToRun(stub, reusable);
        reuseEvidence = reusable.map((c) => c.evidence);
        reusedEvidenceRefs = applied.reusedEvidenceRefs ?? [];
        historicalReuseDecisions = applied.historicalReuseDecisions ?? [];
        reuseRunIds = [
          ...new Set(reusable.map((c) => c.sourceRunId).filter(Boolean)),
        ];
        accounting.cacheHits = reuseEvidence.length;
        // Cache alone answers only MONITORING refreshes or explicit historical questions.
        // Current/auto live questions must still refresh or discover (quality > cost).
        sufficientFromCache =
          mode === "MONITORING" ||
          (mode === "AUTO" &&
            /in 20\d{2}|historically|was the|background on/i.test(
              opts.question,
            ));

        if (evaluated.refreshRequired && mode !== "MONITORING") {
          sufficientFromCache = false;
        }

        decisions.push(
          decision({
            mode,
            selectedTier: "TIER_0_CACHE",
            reason: sufficientFromCache
              ? "REUSED_FRESH_EVIDENCE — existing ResearchRuns answer question"
              : "Partial cache candidates — may still escalate",
            braveUsed: false,
            cacheHit: true,
            knownUrlFetch: false,
          }),
        );

        if (sufficientFromCache) {
          skipBrave = true;
          skipBraveReason = "REUSED_FRESH_EVIDENCE";
          accounting.braveRequestsAvoided += 1;
        } else {
          const stale = evaluated.refreshRequired;
          decisions.push(
            decision({
              mode,
              selectedTier: "TIER_0_CACHE",
              reason: stale
                ? "CACHE_STALE — refresh required for current question"
                : "EVIDENCE_INSUFFICIENT from cache alone",
              escalationReason: stale ? "CACHE_STALE" : "EVIDENCE_INSUFFICIENT",
              fallbackTier: "TIER_1_KNOWN_URL",
              braveUsed: false,
              cacheHit: true,
              knownUrlFetch: false,
            }),
          );
        }
      } else if (mode === "DISCOVERY") {
        decisions.push(
          decision({
            mode,
            selectedTier: "TIER_2_BRAVE_DISCOVERY",
            reason: "DISCOVERY_REQUIRED — new coverage needs Brave",
            escalationReason: "DISCOVERY_REQUIRED",
            braveUsed: true,
            cacheHit: false,
            knownUrlFetch: false,
          }),
        );
        needDiscovery = true;
      } else {
        decisions.push(
          decision({
            mode,
            selectedTier: "TIER_0_CACHE",
            reason: "CACHE_MISS — no sufficient historical evidence",
            escalationReason: "CACHE_MISS",
            fallbackTier: "TIER_1_KNOWN_URL",
            braveUsed: false,
            cacheHit: false,
            knownUrlFetch: false,
          }),
        );
      }
    } catch (e) {
      warnings.push(
        `Cache lookup failed: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
  } else {
    needDiscovery = true;
    decisions.push(
      decision({
        mode,
        selectedTier: "TIER_2_BRAVE_DISCOVERY",
        reason: "forceDiscovery — Brave discovery required",
        escalationReason: "DISCOVERY_REQUIRED",
        braveUsed: true,
        cacheHit: false,
        knownUrlFetch: false,
      }),
    );
  }

  // TIER 1 — known authoritative URLs
  const knownSources = await listKnownSources();
  const matched = matchKnownSources(opts.question, knownSources);
  const knownUrlsToFetch: string[] = [];

  if (!sufficientFromCache && matched.length && mode !== "DISCOVERY") {
    for (const src of matched.slice(0, 3)) {
      for (const url of src.knownUrls.slice(0, 2)) {
        const neg = await getNegativeCache(url);
        if (neg) {
          warnings.push(`Negative cache skip ${url}: ${neg.reason}`);
          continue;
        }
        const cached = await getSourceCacheEntry(url);
        if (
          cached &&
          cached.status === "OK" &&
          mode === "MONITORING" &&
          src.refreshPolicyDays
        ) {
          const ageMs =
            Date.now() - Date.parse(cached.retrievedAt);
          if (ageMs < src.refreshPolicyDays * 86400000 * 0.5) {
            // Very fresh cached known page — reuse without refetch if monitoring
            accounting.cacheHits += 1;
            accounting.unchangedSourceSkips += 1;
            continue;
          }
        }
        knownUrlsToFetch.push(canonicalResearchUrl(url));
      }
    }
    knownUrlsToFetch.splice(3); // cap

    if (knownUrlsToFetch.length) {
      decisions.push(
        decision({
          mode,
          selectedTier: "TIER_1_KNOWN_URL",
          reason: `Known authoritative URLs matched (${matched.map((m) => m.sourceId).join(", ")}) — direct fetch before Brave`,
          braveUsed: false,
          cacheHit: false,
          knownUrlFetch: true,
        }),
      );
      // For VERIFICATION / policy questions, prefer skip Brave if known URLs exist
      if (
        mode === "VERIFICATION" ||
        (mode === "AUTO" &&
          /policy|official|guidelines|documentation|terms|fees|spec/i.test(
            opts.question,
          ))
      ) {
        skipBrave = true;
        skipBraveReason = "KNOWN_URL_PRIMARY — fetch official pages first";
        accounting.braveRequestsAvoided += 1;
        needDiscovery = false;
      }
    } else if (!skipBrave) {
      decisions.push(
        decision({
          mode,
          selectedTier: "TIER_2_BRAVE_DISCOVERY",
          reason: "KNOWN_SOURCE_MISSING usable URL — escalate to Brave",
          escalationReason: "KNOWN_SOURCE_MISSING",
          braveUsed: true,
          cacheHit: false,
          knownUrlFetch: false,
        }),
      );
      needDiscovery = true;
    }
  }

  if (needDiscovery && !skipBrave) {
    skipBrave = false;
  }

  // Quality override note: if cache insufficient and no known URLs, must discover
  if (!sufficientFromCache && !knownUrlsToFetch.length && !needDiscovery) {
    needDiscovery = true;
    skipBrave = false;
    skipBraveReason = undefined;
    decisions.push(
      decision({
        mode,
        selectedTier: "TIER_2_BRAVE_DISCOVERY",
        reason: "QUALITY_OVERRIDE — escalate; cost must not force weak answer",
        escalationReason: "QUALITY_OVERRIDE",
        braveUsed: true,
        cacheHit: Boolean(accounting.cacheHits),
        knownUrlFetch: false,
      }),
    );
  }

  return {
    mode,
    decisions,
    accounting,
    reuseEvidence,
    reuseRunIds,
    historicalReuseDecisions,
    reusedEvidenceRefs,
    knownUrlsToFetch,
    skipBrave,
    skipBraveReason,
    needDiscovery,
    sufficientFromCache,
    changeOutcomes: [],
    warnings,
  };
}

/** Browser tiers — Stage 1 represents as unavailable unless already present. */
export function browserEscalationStatus(): {
  tier4: "UNAVAILABLE" | "ESCALATION_REQUIRED";
  tier5: "UNAVAILABLE" | "ESCALATION_REQUIRED";
  note: string;
} {
  return {
    tier4: "ESCALATION_REQUIRED",
    tier5: "UNAVAILABLE",
    note: "Lightweight/full browser not enabled in Cost Stage 1 — record JS_REQUIRED and stop or escalate manually.",
  };
}
