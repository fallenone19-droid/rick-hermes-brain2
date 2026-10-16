import {
  DEFAULT_CATALOG,
  buildRoute,
  filterCatalog,
  pickLane,
} from "@/lib/rick-models/workflow";
import type { ModelCapability } from "@/lib/rick-models/types";
import type { StepModelRecommendation } from "./types";

const TIER_RANK: Record<string, number> = {
  free: 0,
  low: 1,
  medium: 2,
  high: 3,
};

function cheapestAdequate(
  capability: ModelCapability,
  preferLocal: boolean,
  allowPremium: boolean,
): { id: string; name: string; location: "local" | "cloud"; costTier: string } | null {
  let pool = filterCatalog(DEFAULT_CATALOG, {
    capability,
    healthyOnly: true,
  });
  if (!allowPremium) {
    pool = pool.filter((m) => m.costTier !== "high");
  }
  if (preferLocal) {
    const local = pool.filter((m) => m.location === "local");
    if (local.length) pool = local;
  }
  pool.sort((a, b) => TIER_RANK[a.costTier] - TIER_RANK[b.costTier]);
  const hit = pool[0];
  if (!hit) return null;
  return {
    id: hit.id,
    name: hit.name,
    location: hit.location,
    costTier: hit.costTier,
  };
}

/**
 * Cheapest adequate model for one pipeline step (local/Ollama first).
 * ADVICE ONLY: no router calls this. It is used by the monthly report's wording and by people asking "what should this step use?".
 */
export function recommendStepModel(opts: {
  step: string;
  intentKind?: string;
  requiredCapability?: ModelCapability;
  premiumRequested?: boolean;
  mode?: "local" | "cloud" | "demo";
}): StepModelRecommendation {
  const mode = opts.mode ?? "local";
  const premium = Boolean(opts.premiumRequested);
  const lane = pickLane({ mode, intentKind: opts.intentKind });
  const cap =
    opts.requiredCapability ??
    (lane.includes("code")
      ? "code"
      : lane.includes("fast")
        ? "fast"
        : lane.includes("craft")
          ? "craft"
          : "reason");

  const route = buildRoute({
    catalog: DEFAULT_CATALOG,
    preferences: [],
    mode,
    intentKind: opts.intentKind,
    taskHint: opts.step,
  });

  const cheap = cheapestAdequate(cap, mode !== "cloud", premium);
  if (cheap && !premium) {
    return {
      advisoryOnly: true,
      model: cheap.name,
      modelId: cheap.id,
      location: cheap.location,
      costTier: cheap.costTier as StepModelRecommendation["costTier"],
      lane,
      reason: `Cheapest adequate ${cap} on ${cheap.location} for step=${opts.step}`,
      premiumEscalation: false,
    };
  }

  const primary = DEFAULT_CATALOG.find((m) => m.id === route.modelId);
  return {
    advisoryOnly: true,
    model: route.model,
    modelId: route.modelId,
    location: route.location,
    costTier: (primary?.costTier ?? "medium") as StepModelRecommendation["costTier"],
    lane,
    reason: premium
      ? `Premium requested — ${route.reason}`
      : `No cheaper local match — ${route.reason}`,
    premiumEscalation: premium,
  };
}
