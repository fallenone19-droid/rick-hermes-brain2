import type {
  AssessmentBand,
  BookCommercialAssessment,
  BookCompetitionSignal,
  BookConceptScore,
  BookCreativeAssessment,
  BookDemandSignal,
  BookDifferentiation,
  CompetitionLevel,
  ConfidenceBand,
  EvidenceClass,
  ProvenanceRef,
  SignalStrength,
} from "./contracts";
import { newBookId, nowIso } from "./ids";

export function emptyUnknownsCommercial(): Pick<
  BookCommercialAssessment,
  | "unitsSold"
  | "grossRevenue"
  | "royalties"
  | "conversionRate"
  | "marketShare"
> {
  return {
    unitsSold: null,
    grossRevenue: null,
    royalties: null,
    conversionRate: null,
    marketShare: null,
  };
}

export function makeProvenance(
  source: string,
  dataKind: EvidenceClass,
  note?: string,
): ProvenanceRef {
  return {
    evidenceId: newBookId("bev"),
    source,
    retrievedAt: nowIso(),
    dataKind,
    freshness: "CURRENT",
    credibility: dataKind === "FIXTURE" ? "MEDIUM" : "UNKNOWN",
    note,
  };
}

export function demandSignal(opts: {
  label: string;
  strength: SignalStrength;
  evidenceClass?: EvidenceClass;
  note?: string;
}): BookDemandSignal {
  const now = nowIso();
  const evidenceClass = opts.evidenceClass ?? "HEURISTIC";
  return {
    id: newBookId("bdem"),
    createdAt: now,
    updatedAt: now,
    label: opts.label,
    strength: opts.strength,
    evidenceClass,
    evidence: [makeProvenance(opts.label, evidenceClass, opts.note)],
    confidence:
      opts.strength === "INSUFFICIENT_EVIDENCE"
        ? "UNKNOWN"
        : opts.strength === "STRONG"
          ? "MEDIUM"
          : "LOW",
    unknowns:
      opts.strength === "INSUFFICIENT_EVIDENCE"
        ? ["Insufficient public demand evidence"]
        : ["No native retailer sales/unit data"],
    assumptions: ["Public market evidence ≠ unit sales"],
    status: "ACTIVE",
  };
}

export function competitionSignal(opts: {
  level: CompetitionLevel;
  notes: string;
  evidenceClass?: EvidenceClass;
}): BookCompetitionSignal {
  const now = nowIso();
  const evidenceClass = opts.evidenceClass ?? "HEURISTIC";
  return {
    id: newBookId("bcomp"),
    createdAt: now,
    updatedAt: now,
    level: opts.level,
    notes: opts.notes,
    evidence: [makeProvenance("competition", evidenceClass, opts.notes)],
    confidence: opts.level === "UNKNOWN" ? "UNKNOWN" : "LOW",
    unknowns:
      opts.level === "UNKNOWN"
        ? ["Competition evidence missing — not assumed LOW"]
        : [],
    assumptions: [],
    status: "ACTIVE",
  };
}

export function differentiation(opts: {
  whyThisBook: string;
  whyThisAudience: string;
  whyNow: string;
  whyThisAngle: string;
  howDifferent: string;
}): BookDifferentiation {
  const now = nowIso();
  const answered = [
    opts.whyThisBook,
    opts.whyThisAudience,
    opts.whyNow,
    opts.whyThisAngle,
    opts.howDifferent,
  ].every((s) => s && !/unknown|tbd|n\/a/i.test(s));
  const strength = answered ? "MODERATE" : "WEAK";
  return {
    id: newBookId("bdiff"),
    createdAt: now,
    updatedAt: now,
    ...opts,
    strength,
    evidence: [makeProvenance("differentiation", "DERIVED")],
    confidence: answered ? "MEDIUM" : "LOW",
    unknowns: answered ? [] : ["Differentiation incomplete"],
    assumptions: [],
    status: "ACTIVE",
  };
}

export function scoreConcept(opts: {
  demand: SignalStrength;
  competition: CompetitionLevel;
  differentiation: "STRONG" | "MODERATE" | "WEAK" | "UNKNOWN";
  audienceClarity: AssessmentBand;
  creativeDepth: AssessmentBand;
  evidenceQuality: ConfidenceBand;
  tradeoffNote?: string;
}): BookConceptScore {
  const now = nowIso();
  let overall: AssessmentBand = "MIXED";
  if (
    opts.demand === "INSUFFICIENT_EVIDENCE" ||
    opts.evidenceQuality === "UNKNOWN"
  ) {
    overall = "INSUFFICIENT_EVIDENCE";
  } else if (
    opts.demand === "STRONG" &&
    opts.competition === "HIGH" &&
    opts.differentiation !== "STRONG"
  ) {
    overall = "MIXED"; // high demand + saturated ≠ automatically STRONG
  } else if (
    opts.demand === "STRONG" &&
    (opts.differentiation === "STRONG" || opts.differentiation === "MODERATE") &&
    opts.competition !== "HIGH"
  ) {
    overall = "STRONG";
  } else if (
    opts.creativeDepth === "VERY_STRONG" ||
    opts.creativeDepth === "STRONG"
  ) {
    if (opts.demand === "WEAK" || opts.demand === "MODERATE") {
      overall = "PROMISING"; // creative high, commercial weaker — tradeoff
    } else {
      overall = "STRONG";
    }
  } else if (opts.demand === "WEAK") {
    overall = "WEAK";
  } else {
    overall = "PROMISING";
  }

  return {
    id: newBookId("bscore"),
    createdAt: now,
    updatedAt: now,
    overall,
    demand: opts.demand,
    competition: opts.competition,
    differentiation: opts.differentiation,
    audienceClarity: opts.audienceClarity,
    creativeDepth: opts.creativeDepth,
    evidenceQuality: opts.evidenceQuality,
    dimensionsVisible: true,
    tradeoffNote: opts.tradeoffNote,
    evidence: [makeProvenance("score", "DERIVED")],
    confidence: opts.evidenceQuality,
    unknowns: [],
    assumptions: ["Bands are interpretable — not fake precision"],
    status: "ACTIVE",
  };
}

export function commercialAssessment(opts: {
  demand: SignalStrength;
  competition: CompetitionLevel;
  differentiation: "STRONG" | "MODERATE" | "WEAK" | "UNKNOWN";
  band: AssessmentBand;
  notes?: string[];
}): BookCommercialAssessment {
  const now = nowIso();
  return {
    id: newBookId("bcom"),
    createdAt: now,
    updatedAt: now,
    band: opts.band,
    demand: opts.demand,
    competition: opts.competition,
    differentiation: opts.differentiation,
    audienceClarity: "PROMISING",
    timeliness: "UNKNOWN",
    evergreenValue: "PROMISING",
    seriesPotential: "UNKNOWN",
    discoverability: "PROMISING",
    credibilityBurden: "MEDIUM",
    productionComplexity: "MEDIUM",
    researchBurden: "MEDIUM",
    ...emptyUnknownsCommercial(),
    notes: [
      ...(opts.notes || []),
      "PUBLIC MARKET EVIDENCE only — NATIVE RETAILER SALES DATA unavailable",
      "units/revenue/conversion/market share = UNKNOWN",
    ],
    evidence: [makeProvenance("commercial", "HEURISTIC")],
    confidence: "LOW",
    unknowns: [
      "unitsSold=UNKNOWN",
      "royalties=UNKNOWN",
      "conversionRate=UNKNOWN",
    ],
    assumptions: [],
    status: "ACTIVE",
  };
}

export function creativeAssessment(opts: {
  band: AssessmentBand;
  hook: AssessmentBand;
  notes?: string[];
}): BookCreativeAssessment {
  const now = nowIso();
  return {
    id: newBookId("bcre"),
    createdAt: now,
    updatedAt: now,
    band: opts.band,
    hook: opts.hook,
    conflictOrPromise: opts.band,
    emotionalPotential: opts.band,
    depth: opts.band,
    characterOrIdeaPotential: opts.band,
    sustainability: opts.band,
    distinctiveness: opts.band,
    repetitionRisk: "MIXED",
    seriesPotential: "POSSIBLE",
    notes: opts.notes || [],
    evidence: [makeProvenance("creative", "HEURISTIC")],
    confidence: "MEDIUM",
    unknowns: [],
    assumptions: [],
    status: "ACTIVE",
  };
}

/** Map trend durability → book trend shape (do not call spike durable). */
export function mapTrendShape(
  durability?: string,
  window?: string,
): import("./contracts").TrendShape {
  if (/TRANSIENT/i.test(durability || "")) return "SHORT_TERM_SPIKE";
  if (/SUSTAINED|MATURE/i.test(durability || "")) return "SUSTAINED_TREND";
  if (/SEASONAL/i.test(durability || "") || /SEASONAL/i.test(window || ""))
    return "SEASONAL";
  if (/EVERGREEN/i.test(durability || "")) return "EVERGREEN";
  if (/LAST_7_DAYS/i.test(window || "")) return "SHORT_TERM_SPIKE";
  return "UNKNOWN";
}
