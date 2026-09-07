/**
 * Stage 11 — currentness language protection for stale-only support.
 */
import type {
  FreshnessAssessment,
  HistoricalReuseDecision,
  ResearchEvidence,
} from "@/lib/rick-research/types";

const CURRENTNESS_RE =
  /\b(currently|today|now|latest|as of today|trending now|right now|at present|this week)\b/i;

export type CurrentnessValidation = {
  ok: boolean;
  rewritten?: string;
  warnings: string[];
  rejectedPhrases: string[];
};

export function detectCurrentnessPhrases(text: string): string[] {
  const out: string[] = [];
  const re = new RegExp(CURRENTNESS_RE.source, "gi");
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    out.push(m[0]);
  }
  return out;
}

/**
 * If all supporting evidence is stale historical (no fresh support),
 * reject/rewrite currentness language to date-qualified historical wording.
 */
export function validateCurrentnessLanguage(opts: {
  text: string;
  supportingEvidence: ResearchEvidence[];
  freshnessByEvidenceId: Map<string, FreshnessAssessment>;
  reuseByEvidenceId?: Map<string, HistoricalReuseDecision>;
}): CurrentnessValidation {
  const phrases = detectCurrentnessPhrases(opts.text);
  if (!phrases.length) {
    return { ok: true, warnings: [], rejectedPhrases: [] };
  }

  const supportFresh = opts.supportingEvidence.some((e) => {
    const f = opts.freshnessByEvidenceId.get(e.id);
    return f?.freshnessClass === "FRESH" || f?.freshnessClass === "TIMELESS";
  });

  const allStaleOrAging =
    opts.supportingEvidence.length > 0 &&
    opts.supportingEvidence.every((e) => {
      const f = opts.freshnessByEvidenceId.get(e.id);
      const d = opts.reuseByEvidenceId?.get(e.id);
      return (
        f?.freshnessClass === "STALE" ||
        f?.freshnessClass === "AGING" ||
        d?.decision === "REFRESH_REQUIRED"
      );
    });

  if (supportFresh && !allStaleOrAging) {
    return { ok: true, warnings: [], rejectedPhrases: [] };
  }

  if (!allStaleOrAging && opts.supportingEvidence.length === 0) {
    return {
      ok: false,
      warnings: [
        "Currentness language without supporting evidence — reject or qualify",
      ],
      rejectedPhrases: phrases,
    };
  }

  if (allStaleOrAging || !supportFresh) {
    const oldest = opts.supportingEvidence
      .map((e) => e.retrievedAt)
      .filter(Boolean)
      .sort()[0];
    const dateLabel = oldest ? oldest.slice(0, 10) : "historical retrieval";
    let rewritten = opts.text;
    rewritten = rewritten.replace(CURRENTNESS_RE, "as of historical evidence");
    // Prefer explicit date-qualified lead
    if (!/^as (of|reported)/i.test(rewritten)) {
      rewritten = `As of the evidence retrieved ${dateLabel}: ${rewritten}`;
    }
    return {
      ok: false,
      rewritten,
      warnings: [
        "CURRENTNESS_REJECTED: stale historical support cannot claim currently/today/now/latest/trending now",
      ],
      rejectedPhrases: phrases,
    };
  }

  return { ok: true, warnings: [], rejectedPhrases: [] };
}

/** Date-qualify a stale numeric/price claim for display. */
export function dateQualifyHistoricalClaim(opts: {
  claimText: string;
  retrievedAt: string;
  kind?: "price" | "policy" | "general";
}): string {
  const dateLabel = opts.retrievedAt.slice(0, 10);
  if (opts.kind === "policy") {
    return `As of the ${dateLabel} policy page: ${opts.claimText}`;
  }
  if (opts.kind === "price") {
    return `As reported in the evidence retrieved ${dateLabel}: ${opts.claimText}`;
  }
  return `As of evidence retrieved ${dateLabel}: ${opts.claimText}`;
}

/**
 * Build user-facing refresh-failure message — never presents old value as current.
 */
export function formatRefreshFailureMessage(opts: {
  historicalValue?: string;
  retrievedAt: string;
  purpose: string;
}): string {
  return [
    "Current verification unavailable.",
    "",
    `Historical evidence: retrieved ${opts.retrievedAt.slice(0, 10)}`,
    "Freshness: STALE",
    "",
    "Current answer: UNKNOWN",
    opts.historicalValue
      ? `Historical: ${opts.historicalValue} as of historical evidence`
      : null,
    "",
    "Warning: current verification unavailable — I will not present the old value as current.",
  ]
    .filter((l) => l != null)
    .join("\n");
}
