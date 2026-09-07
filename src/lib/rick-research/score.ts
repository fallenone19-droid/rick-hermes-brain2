import type {
  DimensionScore,
  ExtractedSignal,
  OpportunityCard,
  ResearchSource,
  ScoreDimension,
} from "@/lib/rick-research/types";
import { identifyPatterns } from "@/lib/rick-research/extract";
import { heuristicScoreFromLegacy10 } from "@/lib/rick-research/normalize";

type DimDef = {
  dimension: ScoreDimension;
  signalKeys: string[];
  defaultScore: number;
  highLabel: string;
  midLabel: string;
  lowLabel: string;
};

const DIMS: DimDef[] = [
  {
    dimension: "demand",
    signalKeys: ["demand"],
    defaultScore: 5,
    highLabel: "High",
    midLabel: "Medium",
    lowLabel: "Low",
  },
  {
    dimension: "competition",
    signalKeys: ["competition"],
    defaultScore: 6,
    highLabel: "High",
    midLabel: "Medium",
    lowLabel: "Low",
  },
  {
    dimension: "production_cost",
    signalKeys: ["production_cost"],
    defaultScore: 5,
    highLabel: "High",
    midLabel: "Medium",
    lowLabel: "Low",
  },
  {
    dimension: "rpm_potential",
    signalKeys: ["monetization", "kids_policy"],
    defaultScore: 4,
    highLabel: "High",
    midLabel: "Medium",
    lowLabel: "Low",
  },
  {
    dimension: "repeatability",
    signalKeys: ["repeatability"],
    defaultScore: 7,
    highLabel: "Very High",
    midLabel: "High",
    lowLabel: "Medium",
  },
  {
    dimension: "ip_potential",
    signalKeys: ["ip_potential"],
    defaultScore: 6,
    highLabel: "Very High",
    midLabel: "High",
    lowLabel: "Medium",
  },
  {
    dimension: "merchandising",
    signalKeys: ["ip_potential"],
    defaultScore: 5,
    highLabel: "High",
    midLabel: "Medium",
    lowLabel: "Low",
  },
  {
    dimension: "book_spinoff",
    signalKeys: ["book_spinoff", "repeatability"],
    defaultScore: 6,
    highLabel: "Very High",
    midLabel: "High",
    lowLabel: "Medium",
  },
];

function labelFor(def: DimDef, score: number): string {
  if (score >= 7.5) return def.highLabel;
  if (score >= 5) return def.midLabel;
  return def.lowLabel;
}

function scoreDimension(
  def: DimDef,
  signals: ExtractedSignal[],
): DimensionScore {
  const related = signals.filter((s) => def.signalKeys.includes(s.key));
  let score = def.defaultScore;
  const evidenceSourceIds = [...new Set(related.map((s) => s.sourceId))];

  if (related.length) {
    const avgConf =
      related.reduce((sum, s) => sum + s.confidence, 0) / related.length;
    // Presence of signals nudges score; kids_policy soft-caps rpm
    if (def.dimension === "rpm_potential") {
      const policyHit = related.some((s) => s.key === "kids_policy");
      score = policyHit ? 3.5 + avgConf * 2 : 4 + avgConf * 4;
    } else if (def.dimension === "competition") {
      score = 5 + related.length * 1.2 + avgConf * 2;
    } else if (def.dimension === "production_cost") {
      const expensive = related.some((s) =>
        /expensive|time-consuming|illustrat/i.test(s.value),
      );
      score = expensive ? 7 : 4 + avgConf * 3;
    } else {
      score = def.defaultScore + related.length * 0.8 + avgConf * 2;
    }
  }

  score = Math.max(0, Math.min(10, Math.round(score * 10) / 10));
  const rationale =
    related.length === 0
      ? `No direct ${def.dimension} signals — used baseline ${def.defaultScore}/10 (low confidence).`
      : `Based on ${related.length} signal(s) for ${def.signalKeys.join(", ")}.`;

  return {
    dimension: def.dimension,
    label: labelFor(def, score),
    score,
    rationale,
    evidenceSourceIds,
    basis: "HEURISTIC",
    normalized: heuristicScoreFromLegacy10(
      score,
      `Dimension ${def.dimension} — HEURISTIC formula (not LIVE market data)`,
    ),
  };
}

/**
 * Score a niche into the locked opportunity card dimensions.
 * Invented metrics are forbidden — missing evidence → baseline + warning.
 */
export function scoreOpportunity(opts: {
  niche: string;
  lane?: string;
  signals: ExtractedSignal[];
  sources: ResearchSource[];
}): Omit<OpportunityCard, "recommendation" | "createdAt"> {
  const dimensions = DIMS.map((d) => scoreDimension(d, opts.signals));
  const patterns = identifyPatterns(opts.signals);
  const warnings: string[] = [];

  const okSources = opts.sources.filter((s) => s.kind !== "queue");
  if (okSources.every((s) => s.kind === "fixture")) {
    warnings.push(
      "Fixture-only run — scores are pattern estimates, not live market proof.",
    );
  }
  if (opts.signals.length < 4) {
    warnings.push("Sparse evidence — treat scores as directional only.");
  }
  if (!patterns.some((p) => p.pattern === "demand")) {
    warnings.push("No explicit demand signals found.");
  }

  // Long-term: favor IP, repeatability, book spinoff; penalize high competition + low RPM
  const get = (d: ScoreDimension) =>
    dimensions.find((x) => x.dimension === d)?.score ?? 5;
  const longTermScore = Math.max(
    0,
    Math.min(
      10,
      Math.round(
        (get("demand") * 0.18 +
          get("repeatability") * 0.16 +
          get("ip_potential") * 0.16 +
          get("book_spinoff") * 0.14 +
          get("merchandising") * 0.1 +
          get("rpm_potential") * 0.1 +
          (10 - get("competition")) * 0.08 +
          (10 - get("production_cost")) * 0.08) *
          10,
      ) / 10,
    ),
  );

  const confidence: OpportunityCard["confidence"] =
    warnings.length >= 2 ? "low" : warnings.length === 1 ? "medium" : "high";

  return {
    niche: opts.niche,
    lane: opts.lane,
    dimensions,
    longTermScore,
    longTermScoreBasis: heuristicScoreFromLegacy10(
      longTermScore,
      "Existing long-term opportunity scoring formula",
    ),
    confidence,
    sources: opts.sources,
    warnings,
  };
}
