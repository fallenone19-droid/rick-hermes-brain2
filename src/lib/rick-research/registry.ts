/**
 * Rick Eyes Stage 2 — capability-based source registry.
 * Capability declared ≠ adapter available.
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

/**
 * Canonical descriptors. IDs are stable.
 * Accurate claims only:
 * - Fixtures → FIXTURE output; fixture/mixed modes
 * - Wikipedia URL fetch → PAGE_FETCH only (NOT GENERAL_WEB_SEARCH)
 * - future_web_search → declared GENERAL_WEB_SEARCH but disabled + needs credentials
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
      "Placeholder — disabled until Stage 3 chooses a provider",
    ),
    credibility: "unknown",
    description:
      "Registered for capability routing tests. Disabled; needs credentials. Not a real search provider yet.",
    metadata: { stage: "placeholder", implementsSearch: false },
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
    // Accuracy guard: PAGE_FETCH-only sources must not claim search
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

/** Canonical registry — descriptors. */
export const SOURCE_DESCRIPTOR_REGISTRY: readonly ResearchSourceDescriptor[] =
  DESCRIPTORS;

/** Legacy Phase 2 ResearchSource[] derived from descriptors (compat). */
export const SOURCE_REGISTRY: ResearchSource[] = DESCRIPTORS.filter(
  // Keep pipeline sources; exclude disabled placeholders from default collect lists
  (d) => d.id !== "future_web_search",
).map((d) => ({
  id: d.id,
  name: d.name,
  url: d.url,
  kind: d.kind,
  credibility: d.credibility,
  notes: d.notes,
  sourceType: d.sourceType,
}));

export function listSourceDescriptors(): ResearchSourceDescriptor[] {
  return [...SOURCE_DESCRIPTOR_REGISTRY];
}

export function getSourceDescriptor(
  id: string,
): ResearchSourceDescriptor | undefined {
  return SOURCE_DESCRIPTOR_REGISTRY.find((s) => s.id === id);
}

/** Legacy getSource — Phase 2 ResearchSource shape. */
export function getSource(id: string): ResearchSource | undefined {
  const d = getSourceDescriptor(id);
  if (!d || d.id === "future_web_search") {
    // Still allow lookup of placeholder for router tests via descriptor API
    if (d) {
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
    return SOURCE_REGISTRY.find((s) => s.id === id);
  }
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
 * Legacy mode filter — uses registry descriptors.
 * Excludes disabled placeholders from collect pipeline.
 */
export function sourcesForMode(mode: ResearchMode): ResearchSource[] {
  return SOURCE_DESCRIPTOR_REGISTRY.filter((d) => {
    if (!d.enabled) return false;
    if (d.id === "future_web_search") return false;
    return sourceSupportsMode(d, mode);
  }).map((d) => ({
    id: d.id,
    name: d.name,
    url: d.url,
    kind: d.kind,
    credibility: d.credibility,
    notes: d.notes,
    sourceType: d.sourceType,
  }));
}

/** Validate registry integrity (for tests). Throws on duplicate IDs. */
export function assertRegistryIntegrity(): void {
  assertUniqueIds([...SOURCE_DESCRIPTOR_REGISTRY]);
}
