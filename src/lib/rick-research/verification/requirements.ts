/**
 * Stage 13 — evaluate Stage 8 EvidenceRequirements & stop criteria against run.
 */
import type {
  EvidenceRequirement,
  FreshnessAssessment,
  HistoricalReuseDecision,
  ResearchEvidence,
  ResearchPlan,
  ResearchPurpose,
  ResearchRequirementResult,
  ResearchRun,
  SourceClass,
  SourceCredibilityAssessment,
} from "@/lib/rick-research/types";
import { countDistinctSources } from "@/lib/rick-research/synthesis/synthesize";
import {
  isCommunitySourceClass,
  isPrimarySourceClass,
} from "@/lib/rick-research/verification/coverage";

function purposeMatches(
  purpose: ResearchPurpose,
  claimPurpose: string | undefined,
  evidenceQuery: string,
): boolean {
  const hay = `${claimPurpose ?? ""} ${evidenceQuery}`.toLowerCase();
  if (purpose === "PRICING") return /pric|fee|cost|\$|%/.test(hay);
  if (purpose === "POLICY") return /polic|rule|require|guideline|terms/.test(hay);
  if (purpose === "CUSTOMER_PAIN")
    return /pain|frustrat|complain|hate|problem|issue|seller/.test(hay);
  if (purpose === "TREND") return /trend|viral|popular|now|current/.test(hay);
  if (purpose === "HISTORICAL") return /histor|founded|launch|previously|past/.test(hay);
  return true; // GENERAL and others — soft match
}

function evidenceForRequirement(
  req: EvidenceRequirement,
  run: ResearchRun,
): ResearchEvidence[] {
  const claims = run.extractedClaims ?? [];
  const byId = new Map((run.evidence ?? []).map((e) => [e.id, e]));
  const matchedClaimEv = claims
    .filter((c) => {
      const cat = (c.category ?? "").toUpperCase();
      if (req.purpose === "PRICING" && (cat === "PRICE" || cat === "NUMERIC"))
        return true;
      if (req.purpose === "POLICY" && cat === "POLICY") return true;
      if (req.purpose === "CUSTOMER_PAIN" && cat === "CUSTOMER_PAIN") return true;
      if (req.purpose === "PRODUCT_FEATURE" && cat === "FEATURE") return true;
      return purposeMatches(req.purpose, c.category, c.text);
    })
    .flatMap((c) => c.evidenceIds);

  const ids = new Set(matchedClaimEv);
  // Also include evidence whose query/purpose soft-matches
  for (const e of run.evidence ?? []) {
    if (purposeMatches(req.purpose, undefined, `${e.query} ${e.title} ${e.excerpt ?? ""}`)) {
      ids.add(e.id);
    }
  }

  return [...ids]
    .map((id) => byId.get(id))
    .filter(Boolean) as ResearchEvidence[];
}

function credFor(
  evidenceId: string,
  assessments: SourceCredibilityAssessment[] | undefined,
): SourceCredibilityAssessment | undefined {
  return assessments?.find((a) => a.evidenceId === evidenceId);
}

function freshnessFor(
  evidenceId: string,
  assessments: FreshnessAssessment[] | undefined,
): FreshnessAssessment | undefined {
  return assessments?.find((a) => a.evidenceId === evidenceId);
}

function reuseFor(
  evidenceId: string,
  decisions: HistoricalReuseDecision[] | undefined,
): HistoricalReuseDecision | undefined {
  return decisions?.find((d) => d.evidenceId === evidenceId);
}

function requiresCurrent(req: EvidenceRequirement): boolean {
  const f = (req.freshnessRequirement ?? "").toLowerCase();
  if (/current|fresh|live|now/.test(f)) return true;
  return (
    req.purpose === "PRICING" ||
    req.purpose === "POLICY" ||
    req.purpose === "TREND"
  );
}

function requiresHistorical(req: EvidenceRequirement): boolean {
  return (
    req.purpose === "HISTORICAL" ||
    /histor/.test((req.freshnessRequirement ?? "").toLowerCase())
  );
}

function wantsPrimary(req: EvidenceRequirement, plan: ResearchPlan): boolean {
  if (req.preferredSourceClasses?.some(isPrimarySourceClass)) return true;
  return (plan.stopCriteria.requirePrimarySourceFor ?? []).includes(req.purpose);
}

function wantsCommunity(req: EvidenceRequirement): boolean {
  return (
    req.purpose === "CUSTOMER_PAIN" ||
    !!req.preferredSourceClasses?.some(isCommunitySourceClass)
  );
}

/**
 * Evaluate a single Stage 8 evidence requirement against the run.
 */
export function evaluateEvidenceRequirement(
  req: EvidenceRequirement,
  run: ResearchRun,
  plan: ResearchPlan,
): ResearchRequirementResult {
  const rationale: string[] = [];
  const warnings: string[] = [];
  const required = req.required !== false;
  const candidates = evidenceForRequirement(req, run);
  const byId = new Map((run.evidence ?? []).map((e) => [e.id, e]));

  // Fixture safety: LIVE run cannot satisfy with FIXTURE evidence
  const liveMode = run.mode === "live";
  const usable = candidates.filter((e) => {
    if (liveMode && e.dataKind === "FIXTURE") {
      warnings.push(
        `Fixture evidence ${e.id} excluded from live requirement ${req.id}`,
      );
      return false;
    }
    return true;
  });

  // Search-only downgrade for critical current requirements
  const pageVerified = usable.filter(
    (e) => e.metadata?.evidenceKind === "PAGE_CONTENT" || !e.metadata?.evidenceKind,
  );
  const searchOnly = usable.filter(
    (e) => e.metadata?.evidenceKind === "SEARCH_RESULT",
  );

  const counts = countDistinctSources(
    usable.map((e) => e.id),
    byId,
  );

  const minDistinct =
    req.minimumDistinctSources ??
    plan.stopCriteria.minimumDistinctSources ??
    1;

  const classes: SourceClass[] = usable
    .map((e) => credFor(e.id, run.sourceCredibilityAssessments)?.sourceClass)
    .filter(Boolean) as SourceClass[];

  let status: ResearchRequirementResult["status"] = "UNMET";

  if (usable.length === 0) {
    rationale.push("No matching non-excluded evidence found for this requirement");
    status = "UNMET";
    return {
      requirementId: req.id,
      purpose: req.purpose,
      description: req.description,
      status,
      required,
      distinctSourceCount: 0,
      evidenceIds: [],
      warnings,
      rationale,
    };
  }

  // Freshness / reuse
  if (requiresCurrent(req)) {
    const staleOrRefresh = usable.filter((e) => {
      const fr = freshnessFor(e.id, run.freshnessAssessments);
      const ru = reuseFor(e.id, run.historicalReuseDecisions);
      if (ru?.decision === "REFRESH_REQUIRED") return true;
      if (fr?.freshnessClass === "STALE") return true;
      return false;
    });
    const hasFresh = usable.some((e) => {
      const fr = freshnessFor(e.id, run.freshnessAssessments);
      const ru = reuseFor(e.id, run.historicalReuseDecisions);
      if (ru?.decision === "REFRESH_REQUIRED" || ru?.decision === "DO_NOT_REUSE")
        return false;
      if (!fr) return true; // no assessment — do not auto-fail (may be current fetch)
      return (
        fr.freshnessClass === "FRESH" ||
        fr.freshnessClass === "AGING" ||
        fr.freshnessClass === "TIMELESS"
      );
    });
    if (!hasFresh && staleOrRefresh.length) {
      rationale.push(
        "Currentness requirement not met — only STALE / REFRESH_REQUIRED evidence",
      );
      warnings.push("STALE_CRITICAL_EVIDENCE");
      status = "UNMET";
      return {
        requirementId: req.id,
        purpose: req.purpose,
        description: req.description,
        status,
        required,
        distinctSourceCount: counts.distinctSourceCount,
        evidenceIds: usable.map((e) => e.id),
        warnings,
        rationale,
      };
    }
    if (usable.some((e) => reuseFor(e.id, run.historicalReuseDecisions)?.decision === "REUSE_WITH_WARNING")) {
      warnings.push("Historical evidence reused with warning for this requirement");
    }
  }

  if (requiresHistorical(req)) {
    const ok = usable.some((e) => {
      const ru = reuseFor(e.id, run.historicalReuseDecisions);
      if (ru?.decision === "REUSE" || ru?.decision === "REUSE_WITH_WARNING")
        return true;
      const fr = freshnessFor(e.id, run.freshnessAssessments);
      return fr?.freshnessClass === "TIMELESS" || !ru;
    });
    if (!ok && usable.length === 0) {
      status = "UNMET";
      rationale.push("Historical requirement unmet");
    }
  }

  // Primary source
  if (wantsPrimary(req, plan)) {
    const hasPrimary = usable.some((e) =>
      isPrimarySourceClass(
        credFor(e.id, run.sourceCredibilityAssessments)?.sourceClass,
      ),
    );
    if (!hasPrimary) {
      rationale.push(
        `PRIMARY_OFFICIAL required for ${req.purpose} — not found among ${usable.length} evidence item(s)`,
      );
      warnings.push("MISSING_REQUIRED_PRIMARY_SOURCE");
      // Quantity of blogs does not override
      if (classes.every((c) => c === "BLOG" || c === "COMMUNITY" || c === "FORUM" || c === "AGGREGATOR" || c === "UNKNOWN")) {
        rationale.push(
          "Secondary/community sources present but do not satisfy primary-source requirement",
        );
      }
      status = "UNMET";
      return {
        requirementId: req.id,
        purpose: req.purpose,
        description: req.description,
        status,
        required,
        distinctSourceCount: counts.distinctSourceCount,
        evidenceIds: usable.map((e) => e.id),
        warnings,
        rationale,
      };
    }
    rationale.push("Primary/official source class present for requirement");
  }

  // Community / firsthand for customer pain
  if (wantsCommunity(req)) {
    const communityCount = usable.filter((e) =>
      isCommunitySourceClass(
        credFor(e.id, run.sourceCredibilityAssessments)?.sourceClass,
      ),
    ).length;
    const minComm = req.minimumDistinctSources ?? 2;
    if (communityCount < Math.min(minComm, 1)) {
      rationale.push(
        `Customer-pain/community evidence required — found ${communityCount} community-class source(s)`,
      );
      warnings.push("INSUFFICIENT_COMMUNITY_EVIDENCE");
      status = "UNMET";
      return {
        requirementId: req.id,
        purpose: req.purpose,
        description: req.description,
        status,
        required,
        distinctSourceCount: counts.distinctSourceCount,
        evidenceIds: usable.map((e) => e.id),
        warnings,
        rationale,
      };
    }
    rationale.push(`Community/firsthand sources: ${communityCount}`);
  }

  // Search-only cannot fully meet critical current requirements
  if (
    required &&
    requiresCurrent(req) &&
    pageVerified.length === 0 &&
    searchOnly.length > 0
  ) {
    rationale.push(
      "Critical current requirement supported by SEARCH_RESULT only — not page-verified",
    );
    warnings.push("SEARCH_ONLY_SUPPORT");
    status = "PARTIAL";
    return {
      requirementId: req.id,
      purpose: req.purpose,
      description: req.description,
      status,
      required,
      distinctSourceCount: counts.distinctSourceCount,
      evidenceIds: usable.map((e) => e.id),
      warnings,
      rationale,
    };
  }

  // Distinct sources
  if (counts.distinctSourceCount < minDistinct) {
    rationale.push(
      `Distinct sources ${counts.distinctSourceCount} < required ${minDistinct} (search+page same URL count once; syndication collapsed)`,
    );
    warnings.push("INSUFFICIENT_DISTINCT_SOURCES");
    status = "PARTIAL";
    return {
      requirementId: req.id,
      purpose: req.purpose,
      description: req.description,
      status,
      required,
      distinctSourceCount: counts.distinctSourceCount,
      evidenceIds: usable.map((e) => e.id),
      warnings,
      rationale,
    };
  }

  // Credibility / quality soft checks
  const lowCred = usable.filter((e) => {
    const b = credFor(e.id, run.sourceCredibilityAssessments)?.band;
    return b === "LOW";
  });
  if (lowCred.length === usable.length && usable.length > 0) {
    warnings.push("LOW_SOURCE_CREDIBILITY");
    rationale.push("All matching sources are LOW credibility — coverage weak");
    status = "PARTIAL";
    return {
      requirementId: req.id,
      purpose: req.purpose,
      description: req.description,
      status,
      required,
      distinctSourceCount: counts.distinctSourceCount,
      evidenceIds: usable.map((e) => e.id),
      warnings,
      rationale,
    };
  }

  const lowQuality = (run.evidenceQualityAssessments ?? []).filter(
    (q) =>
      usable.some((e) => e.id === q.evidenceId) &&
      (q.band === "LOW" || q.verifiability.value < 0.3),
  );
  if (lowQuality.length === usable.length && usable.length > 0 && required) {
    warnings.push("LOW_EVIDENCE_QUALITY");
    rationale.push("Matching evidence quality is LOW");
    status = "PARTIAL";
    return {
      requirementId: req.id,
      purpose: req.purpose,
      description: req.description,
      status,
      required,
      distinctSourceCount: counts.distinctSourceCount,
      evidenceIds: usable.map((e) => e.id),
      warnings,
      rationale,
    };
  }

  status = "MET";
  rationale.push(
    `Requirement met: ${counts.distinctSourceCount} distinct source(s), ${usable.length} evidence item(s)`,
  );

  return {
    requirementId: req.id,
    purpose: req.purpose,
    description: req.description,
    status,
    required,
    distinctSourceCount: counts.distinctSourceCount,
    evidenceIds: usable.map((e) => e.id),
    warnings,
    rationale,
  };
}

export function evaluateAllRequirements(
  run: ResearchRun,
  plan: ResearchPlan,
): ResearchRequirementResult[] {
  return (plan.evidenceRequirements ?? []).map((req) =>
    evaluateEvidenceRequirement(req, run, plan),
  );
}
