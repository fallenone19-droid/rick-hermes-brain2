/**
 * Rick Eyes Stage 2 — capability-based source registry.
 *
 * OWNERSHIP MODEL (one truth):
 * - Canonical store: private `DESCRIPTORS` (exported as SOURCE_DESCRIPTOR_REGISTRY).
 * - Legacy `SOURCE_REGISTRY` / `getSource()` / `sourcesForMode()` are ALWAYS derived
 *   projections — never independently edited.
 * - Adding/removing a descriptor automatically changes all legacy views.
 */
import type {
  ResearchCapability,
  ResearchMode,
  ResearchSource,
  ResearchSourceDescriptor,
} from "@/lib/rick-research/types";
import { ResearchContractError } from "@/lib/rick-research/normalize";

export const RESEARCH_CAPABILITIES: readonly ResearchCapability[] = [
  "GENERAL_WEB_SEARCH",
  "PAGE_FETCH",
  "NEWS_SEARCH",
  "MARKET_RESEARCH",
  "TREND_RESEARCH",
  "COMPETITOR_RESEARCH",
  "PRICE_RESEARCH",
  "YOUTUBE_RESEARCH",
  "ETSY_RESEARCH",
  "BOOK_MARKET_RESEARCH",
  "SOFTWARE_MARKET_RESEARCH",
  "CUSTOMER_PAIN_RESEARCH",
] as const;

function heuristicTrust(
  value: number,
  explanation: string,
): ResearchSourceDescriptor["trustScore"] {
  return {
    value,
    basis: "HEURISTIC",
    explanation,
  };
}

function toLegacy(d: ResearchSourceDescriptor): ResearchSource {
  return {
    id: d.id,
    name: d.name,
    url: d.url,
    kind: d.kind,
    credibility: d.credibility,
    notes: d.notes,
    sourceType: d.sourceType,
  };
}

/** Exclude from Phase 2 collect lists (still routable via descriptors). */
function excludeFromLegacyCollect(d: ResearchSourceDescriptor): boolean {
  if (!d.enabled) return true;
  if (d.metadata?.legacyExcludeFromCollect === true) return true;
  return false;
}

/**
 * Canonical descriptors — THE only list to edit when adding/removing sources.
 */
const DESCRIPTORS: ResearchSourceDescriptor[] = [
  {
    id: "fixture_preschool_patterns",
    name: "Fixture: preschool story pattern notes",
    sourceType: "internal",
    kind: "fixture",
    capabilities: [
      "MARKET_RESEARCH",
      "BOOK_MARKET_RESEARCH",
      "TREND_RESEARCH",
    ],
    enabled: true,
    supportsModes: ["fixture", "mixed"],
    outputDataKinds: ["FIXTURE"],
    requiresCredentials: false,
    trustWeight: 0.55,
    trustScore: heuristicTrust(
      0.55,
      "Curated offline fixture — useful for smoke, not live market proof",
    ),
    credibility: "medium",
    description:
      "Local curated preschool story pattern notes for offline/fixture research.",
    notes: "Local curated fixture for offline smoke — not live market data.",
  },
  {
    id: "fixture_yt_kids_constraints",
    name: "Fixture: kids-content constraint notes",
    sourceType: "internal",
    kind: "fixture",
    capabilities: [
      "MARKET_RESEARCH",
      "YOUTUBE_RESEARCH",
      "BOOK_MARKET_RESEARCH",
    ],
    enabled: true,
    supportsModes: ["fixture", "mixed"],
    outputDataKinds: ["FIXTURE"],
    requiresCredentials: false,
    trustWeight: 0.7,
    trustScore: heuristicTrust(
      0.7,
      "Policy/constraint fixture patterns — not live viewership or search volume",
    ),
    credibility: "high",
    description:
      "Kids-content / COPPA-style constraint fixture. Not live YouTube API.",
    notes: "Policy/constraint patterns only — not viewership claims.",
  },
  {
    id: "web_page_fetch",
    name: "HTTP Page Fetch",
    sourceType: "web",
    kind: "web",
    capabilities: ["PAGE_FETCH"],
    enabled: true,
    supportsModes: ["live", "mixed"],
    outputDataKinds: ["LIVE"],
    requiresCredentials: false,
    trustWeight: 0.7,
    trustScore: heuristicTrust(
      0.7,
      "Generic LIVE page retrieval with SSRF guards — Stage 4 PAGE_FETCH",
    ),
    credibility: "medium",
    description:
      "Fetches arbitrary validated http(s) URLs for research. SSRF-blocked for localhost/private ranges. Not a search index.",
    rateLimitNotes: "Bounded concurrency (default 4); timeout 12s; max body 1.5MB; max text 40k chars.",
    notes:
      "Stage 4 general PAGE_FETCH adapter. Prefer this for search→page provenance fetches.",
    metadata: {
      stage: "eyes-stage4",
      implementsPageFetch: true,
      legacyExcludeFromCollect: true,
    },
  },
  {
    id: "web_wikipedia_childrens_lit",
    name: "Wikipedia: Children's literature (page fetch)",
    sourceType: "web",
    kind: "web",
    capabilities: ["PAGE_FETCH"],
    enabled: true,
    supportsModes: ["live", "mixed"],
    outputDataKinds: ["LIVE"],
    requiresCredentials: false,
    trustWeight: 0.65,
    trustScore: heuristicTrust(
      0.65,
      "Single known-URL page fetch — not a search index",
    ),
    credibility: "medium",
    url: "https://en.wikipedia.org/wiki/Children%27s_literature",
    description:
      "Plain HTTP fetch of one Wikipedia URL. Capability is PAGE_FETCH only — does NOT provide GENERAL_WEB_SEARCH.",
    rateLimitNotes: "Public Wikipedia; be polite; no API key.",
  },
  {
    id: "manual_user",
    name: "Manual user-supplied notes",
    sourceType: "user",
    kind: "manual",
    capabilities: ["MARKET_RESEARCH", "CUSTOMER_PAIN_RESEARCH"],
    enabled: true,
    supportsModes: ["fixture", "live", "mixed"],
    outputDataKinds: ["ESTIMATE"],
    requiresCredentials: false,
    trustWeight: 0.8,
    trustScore: heuristicTrust(
      0.8,
      "Michael-provided notes — ESTIMATE, not independently verified live fetch",
    ),
    credibility: "high",
    description: "Manual notes attached to a research run.",
    notes: "Michael-provided context for a run.",
  },
  {
    id: "ollama_search",
    name: "Ollama Search",
    sourceType: "api",
    kind: "web",
    capabilities: ["GENERAL_WEB_SEARCH"],
    enabled: true,
    supportsModes: ["live", "mixed"],
    outputDataKinds: ["LIVE"],
    requiresCredentials: true,
    credentialEnvVars: ["OLLAMA_API_KEY"],
    trustWeight: 0.75,
    trustScore: heuristicTrust(
      0.75,
      "Live Ollama Search API (ollama.com/api/web_search) — GENERAL_WEB_SEARCH provider; Brave retired 2026-12-23",
    ),
    credibility: "medium",
    description:
      "Genuine live web search via Ollama's search API. Available only when OLLAMA_API_KEY is set. Does not silently fall back to fixtures.",
    rateLimitNotes: "Ollama search API rate limits; map HTTP 429 → RATE_LIMITED.",
    notes:
      "Live GENERAL_WEB_SEARCH provider (Michael, 2026-12-23: Brave retired). Destination pages are evidence sources; Ollama is the search provider.",
    metadata: {
      stage: "eyes-stage3",
      searchProvider: "ollama",
      implementsSearch: true,
      legacyExcludeFromCollect: true,
    },
  },
  {
    id: "brave_search",
    name: "Brave Search",
    sourceType: "api",
    kind: "web",
    capabilities: ["GENERAL_WEB_SEARCH"],
    enabled: true,
    supportsModes: ["live", "mixed"],
    outputDataKinds: ["LIVE"],
    requiresCredentials: true,
    credentialEnvVars: ["BRAVE_SEARCH_API_KEY"],
    trustWeight: 0.75,
    trustScore: heuristicTrust(
      0.75,
      "Live Brave Search API — Stage 3 GENERAL_WEB_SEARCH provider",
    ),
    credibility: "medium",
    description:
      "Genuine live web search via Brave Search API. Available only when BRAVE_SEARCH_API_KEY is set. Does not silently fall back to fixtures.",
    rateLimitNotes: "Brave Search free/paid tier rate limits; map HTTP 429 → RATE_LIMITED.",
    notes:
      "Stage 3 live GENERAL_WEB_SEARCH. Destination pages are evidence sources; Brave is the search provider.",
    metadata: {
      stage: "eyes-stage3",
      searchProvider: "brave",
      implementsSearch: true,
      legacyExcludeFromCollect: true,
    },
  },
  {
    id: "future_web_search",
    name: "Future web search adapter (placeholder)",
    sourceType: "api",
    kind: "web",
    capabilities: ["GENERAL_WEB_SEARCH"],
    enabled: false,
    supportsModes: ["live", "mixed"],
    outputDataKinds: ["LIVE"],
    requiresCredentials: true,
    credentialEnvVars: ["SEARCH_API_KEY"],
    trustWeight: 0.5,
    trustScore: heuristicTrust(
      0.5,
      "Disabled placeholder — Brave owns GENERAL_WEB_SEARCH in Stage 3",
    ),
    credibility: "unknown",
    description:
      "Disabled placeholder kept for Stage 2 DISABLED-rejection integrity. Production live search is brave_search.",
    metadata: {
      stage: "placeholder",
      implementsSearch: false,
      legacyExcludeFromCollect: true,
    },
  },
  {
    id: "test_cached_web_search",
    name: "Test: cached-only web search (integrity)",
    sourceType: "api",
    kind: "web",
    capabilities: ["GENERAL_WEB_SEARCH"],
    enabled: true,
    supportsModes: ["live", "mixed"],
    outputDataKinds: ["CACHED"],
    requiresCredentials: false,
    trustWeight: 0.4,
    trustScore: heuristicTrust(
      0.4,
      "Integrity fixture — CACHED output only; must never satisfy requireLive",
    ),
    credibility: "low",
    description:
      "Stage 2 integrity source: enabled GENERAL_WEB_SEARCH with CACHED output only.",
    metadata: {
      stage: "integrity-test",
      legacyExcludeFromCollect: true,
    },
  },
];

function assertUniqueIds(list: ResearchSourceDescriptor[]): void {
  const seen = new Set<string>();
  for (const s of list) {
    if (seen.has(s.id)) {
      throw new ResearchContractError(`Duplicate source ID in registry: ${s.id}`);
    }
    seen.add(s.id);
    if (!s.capabilities.length) {
      throw new ResearchContractError(
        `Source ${s.id} must declare at least one capability`,
      );
    }
    if (
      s.capabilities.includes("GENERAL_WEB_SEARCH") &&
      s.id === "web_wikipedia_childrens_lit"
    ) {
      throw new ResearchContractError(
        "Wikipedia page fetch must not advertise GENERAL_WEB_SEARCH",
      );
    }
  }
}

assertUniqueIds(DESCRIPTORS);

/** Canonical registry — the single source of truth. */
export const SOURCE_DESCRIPTOR_REGISTRY: readonly ResearchSourceDescriptor[] =
  DESCRIPTORS;

export function listSourceDescriptors(): ResearchSourceDescriptor[] {
  return [...SOURCE_DESCRIPTOR_REGISTRY];
}

export function getSourceDescriptor(
  id: string,
): ResearchSourceDescriptor | undefined {
  return SOURCE_DESCRIPTOR_REGISTRY.find((s) => s.id === id);
}

/**
 * Legacy ResearchSource[] always derived from canonical descriptors.
 * Never maintain a second hand-edited list.
 */
export function listLegacySources(): ResearchSource[] {
  return SOURCE_DESCRIPTOR_REGISTRY.filter((d) => !excludeFromLegacyCollect(d)).map(
    toLegacy,
  );
}

/**
 * Compat export: Array-like proxy that always reads from the canonical registry.
 * Mutating this array does NOT edit the registry (read-derived view).
 */
export const SOURCE_REGISTRY: ResearchSource[] = new Proxy([] as ResearchSource[], {
  get(_target, prop, _receiver) {
    void _target;
    void _receiver;
    const fresh = listLegacySources();
    if (prop === "length") return fresh.length;
    if (typeof prop === "string" && /^\d+$/.test(prop)) {
      return fresh[Number(prop)];
    }
    const value = Reflect.get(fresh, prop, fresh);
    return typeof value === "function" ? value.bind(fresh) : value;
  },
  set() {
    throw new ResearchContractError(
      "SOURCE_REGISTRY is a derived view — edit SOURCE_DESCRIPTOR_REGISTRY / DESCRIPTORS only",
    );
  },
});

/** Legacy getSource — derived from canonical descriptor. */
export function getSource(id: string): ResearchSource | undefined {
  const d = getSourceDescriptor(id);
  return d ? toLegacy(d) : undefined;
}

export function sourceSupportsCapability(
  source: ResearchSourceDescriptor,
  capability: ResearchCapability,
): boolean {
  return source.capabilities.includes(capability);
}

export function sourceSupportsMode(
  source: ResearchSourceDescriptor,
  mode: ResearchMode,
): boolean {
  return source.supportsModes.includes(mode);
}

export function getSourcesForCapability(
  capability: ResearchCapability,
): ResearchSourceDescriptor[] {
  return SOURCE_DESCRIPTOR_REGISTRY.filter((s) =>
    sourceSupportsCapability(s, capability),
  );
}

/**
 * Legacy mode filter — derived from descriptor supportsModes + enabled.
 * kind:"web" alone never implies GENERAL_WEB_SEARCH.
 */
export function sourcesForMode(mode: ResearchMode): ResearchSource[] {
  return SOURCE_DESCRIPTOR_REGISTRY.filter((d) => {
    if (excludeFromLegacyCollect(d)) return false;
    return sourceSupportsMode(d, mode);
  }).map(toLegacy);
}

export function assertRegistryIntegrity(): void {
  assertUniqueIds([...SOURCE_DESCRIPTOR_REGISTRY]);
}

/**
 * Prove ownership: descriptor IDs ⊆↔ legacy projection rules.
 * Returns false if a collectible descriptor is missing from listLegacySources.
 */
export function assertLegacyRegistryDerived(): void {
  const legacyIds = new Set(listLegacySources().map((s) => s.id));
  for (const d of SOURCE_DESCRIPTOR_REGISTRY) {
    if (excludeFromLegacyCollect(d)) {
      if (legacyIds.has(d.id)) {
        throw new ResearchContractError(
          `Legacy collect should exclude ${d.id} but it appeared in SOURCE_REGISTRY view`,
        );
      }
      continue;
    }
    if (!legacyIds.has(d.id)) {
      throw new ResearchContractError(
        `Canonical source ${d.id} missing from derived SOURCE_REGISTRY view`,
      );
    }
  }
  // Every legacy id must exist in canonical
  for (const id of legacyIds) {
    if (!getSourceDescriptor(id)) {
      throw new ResearchContractError(
        `Orphan legacy source ${id} — not in canonical descriptor registry`,
      );
    }
  }
}
