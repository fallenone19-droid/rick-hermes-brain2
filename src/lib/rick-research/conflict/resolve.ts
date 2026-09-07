/**
 * Stage 12 — conflict resolution (explainable reconciliation, not truth %).
 */
import type {
  ConflictResolution,
  ConflictStatus,
  CorroborationLevel,
  FreshnessAssessment,
  ResearchClaim,
  ResearchConflict,
  ResearchEvidence,
  ResearchMode,
  SourceCredibilityAssessment,
  EvidenceQualityAssessment,
  ClaimResolutionStatus,
} from "@/lib/rick-research/types";
import { nowIso } from "@/lib/rick-research/ids";
import { detectConflicts } from "@/lib/rick-research/conflict/detect";
import { compareClaims, extractNumericValue } from "@/lib/rick-research/conflict/compare";
import {
  classifySource,
  isCommunityClass,
  officialPlatformIdForHost,
  hostFromEvidence,
} from "@/lib/rick-research/source-classify";

export type ConflictResolutionContext = {
  runId: string;
  mode?: ResearchMode;
  claims: ResearchClaim[];
  evidence: ResearchEvidence[];
  sourceCredibility?: SourceCredibilityAssessment[];
  evidenceQuality?: EvidenceQualityAssessment[];
  freshness?: FreshnessAssessment[];
  allowFixture?: boolean;
  query?: string;
};

export type ConflictResolver = {
  resolve(
    conflict: ResearchConflict,
    context: ConflictResolutionContext,
  ): ConflictResolution;
};

function claimById(id: string, claims: ResearchClaim[]): ResearchClaim | undefined {
  return claims.find((c) => c.id === id);
}

function evidenceFor(
  claim: ResearchClaim,
  byId: Map<string, ResearchEvidence>,
): ResearchEvidence[] {
  return claim.evidenceIds
    .map((id) => byId.get(id))
    .filter((e): e is ResearchEvidence => !!e);
}

function isPrimaryOfficial(ev: ResearchEvidence): boolean {
  const host = hostFromEvidence(ev);
  const official = officialPlatformIdForHost(host);
  const cls = classifySource(ev, { officialPlatformId: official });
  return cls === "PRIMARY_OFFICIAL" || cls === "GOVERNMENT";
}

function isFixture(ev: ResearchEvidence): boolean {
  return ev.dataKind === "FIXTURE";
}

function publisherKey(ev: ResearchEvidence): string {
  try {
    if (ev.url) return new URL(ev.url).hostname.replace(/^www\./, "");
  } catch {
    /* ignore */
  }
  return ev.sourceName.toLowerCase();
}

/** Copied/syndicated pages share publisher — count once for independence. */
function independentPublisherCount(evidence: ResearchEvidence[]): number {
  return new Set(evidence.map(publisherKey)).size;
}

function freshnessClass(
  evidenceId: string,
  map: Map<string, FreshnessAssessment>,
): string {
  return map.get(evidenceId)?.freshnessClass ?? "UNKNOWN";
}

function credBand(
  evidenceId: string,
  map: Map<string, SourceCredibilityAssessment>,
): string {
  return map.get(evidenceId)?.band ?? "UNKNOWN";
}

function validateIds(
  resolution: ConflictResolution,
  claimIds: Set<string>,
  evidenceIds: Set<string>,
): ConflictResolution {
  const warnings = [...resolution.warnings];
  const preferred = (resolution.preferredClaimIds ?? []).filter((id) => {
    if (!claimIds.has(id)) {
      warnings.push(`Rejected unknown preferred claim ID: ${id}`);
      return false;
    }
    return true;
  });
  const superseded = (resolution.supersededClaimIds ?? []).filter((id) => {
    if (!claimIds.has(id)) {
      warnings.push(`Rejected unknown superseded claim ID: ${id}`);
      return false;
    }
    return true;
  });
  const supporting = resolution.supportingEvidenceIds.filter((id) => {
    if (!evidenceIds.has(id)) {
      warnings.push(`Rejected unknown evidence ID: ${id}`);
      return false;
    }
    return true;
  });
  // Anti-hallucination: rationale must not invent twitter/announcement facts
  const cleanRationale = resolution.rationale.filter((r) => {
    if (/\btwitter\b|\binvented\b/i.test(r) && !/evidence/i.test(r)) {
      warnings.push("Rejected rationale that may invent unsupported facts");
      return false;
    }
    return true;
  });
  return {
    ...resolution,
    preferredClaimIds: preferred.length ? preferred : undefined,
    supersededClaimIds: superseded.length ? superseded : undefined,
    supportingEvidenceIds: supporting,
    rationale: cleanRationale.length
      ? cleanRationale
      : ["Resolution rationale unavailable after validation"],
    warnings,
  };
}

export function resolveConflict(
  conflict: ResearchConflict,
  context: ConflictResolutionContext,
): ConflictResolution {
  const claimsById = new Map(context.claims.map((c) => [c.id, c]));
  const evidenceById = new Map(context.evidence.map((e) => [e.id, e]));
  const freshById = new Map(
    (context.freshness ?? []).map((f) => [f.evidenceId, f]),
  );
  const credById = new Map(
    (context.sourceCredibility ?? [])
      .filter((c) => c.evidenceId)
      .map((c) => [c.evidenceId!, c]),
  );

  const claimIds = new Set(
    conflict.claimIds ?? [conflict.claimAId, conflict.claimBId],
  );
  const allEvidenceIds = new Set(context.evidence.map((e) => e.id));

  const a = claimById(conflict.claimAId, context.claims);
  const b = claimById(conflict.claimBId, context.claims);
  if (!a || !b) {
    return {
      status: "INSUFFICIENT_EVIDENCE",
      rationale: ["One or both claims missing from context — cannot resolve"],
      supportingEvidenceIds: [],
      warnings: ["Unknown claim ID in conflict"],
      resolvedAt: nowIso(),
    };
  }

  const mode = context.mode ?? "live";
  const allowFixture =
    context.allowFixture === true || mode === "fixture" || mode === "mixed";

  let evA = evidenceFor(a, evidenceById);
  let evB = evidenceFor(b, evidenceById);

  // Fixture exclusion in live mode
  if (!allowFixture) {
    evA = evA.filter((e) => !isFixture(e));
    evB = evB.filter((e) => !isFixture(e));
    if (
      (a.evidenceIds.every((id) => {
        const e = evidenceById.get(id);
        return e && isFixture(e);
      })) ||
      (b.evidenceIds.every((id) => {
        const e = evidenceById.get(id);
        return e && isFixture(e);
      }))
    ) {
      // If one side is only fixture, strip it from resolution influence
    }
  }

  if (conflict.status === "NOT_ACTUALLY_CONFLICTING") {
    return validateIds(
      {
        status: "NOT_ACTUALLY_CONFLICTING",
        rationale: [
          "Claims are not actually conflicting after scope comparison",
          ...(conflict.warnings ?? []),
        ],
        supportingEvidenceIds: [
          ...new Set([...a.evidenceIds, ...b.evidenceIds]),
        ],
        warnings: conflict.warnings ?? [],
        resolvedAt: nowIso(),
      },
      claimIds,
      allEvidenceIds,
    );
  }

  if (conflict.status === "INSUFFICIENT_EVIDENCE") {
    return validateIds(
      {
        status: "INSUFFICIENT_EVIDENCE",
        rationale: [
          "Evidence too weak (e.g. snippets only) to reconcile",
        ],
        supportingEvidenceIds: [],
        warnings: conflict.warnings ?? [],
        evidenceNeeds: ["Stronger page-verified primary source"],
        resolvedAt: nowIso(),
      },
      claimIds,
      allEvidenceIds,
    );
  }

  const comparison = compareClaims(a, b);
  if (!comparison.comparable) {
    return validateIds(
      {
        status: "NOT_ACTUALLY_CONFLICTING",
        rationale: [
          "Scope/region/tier/currency/methodology differs — not a direct conflict",
          ...comparison.warnings,
        ],
        supportingEvidenceIds: [
          ...new Set([...a.evidenceIds, ...b.evidenceIds]),
        ],
        warnings: comparison.warnings,
        resolvedAt: nowIso(),
      },
      claimIds,
      allEvidenceIds,
    );
  }

  // Forecasts: usually unresolved
  if (
    conflict.conflictType === "FORECAST" ||
    a.category === "FORECAST" ||
    b.category === "FORECAST"
  ) {
    return validateIds(
      {
        status: "UNRESOLVED",
        rationale: [
          "These are competing forecasts",
          "Methodology not reconciled",
          "Rick will not average forecast values",
        ],
        supportingEvidenceIds: [
          ...new Set([...a.evidenceIds, ...b.evidenceIds]),
        ],
        warnings: ["Forecast disagreement is not automatically an error"],
        resolvedAt: nowIso(),
        corroboration: "NONE",
      },
      claimIds,
      allEvidenceIds,
    );
  }

  // Sentiment already handled at detect — belt and suspenders
  if (
    (a.category === "OPINION" || b.category === "OPINION") &&
    conflict.conflictType === "SEMANTIC"
  ) {
    return validateIds(
      {
        status: "NOT_ACTUALLY_CONFLICTING",
        rationale: [
          "Different experiences/opinions — not a single factual truth to pick",
        ],
        supportingEvidenceIds: [
          ...new Set([...a.evidenceIds, ...b.evidenceIds]),
        ],
        warnings: [],
        resolvedAt: nowIso(),
      },
      claimIds,
      allEvidenceIds,
    );
  }

  const primaryA = evA.some(isPrimaryOfficial);
  const primaryB = evB.some(isPrimaryOfficial);
  const retrievedA = evA.map((e) => e.retrievedAt).sort().slice(-1)[0];
  const retrievedB = evB.map((e) => e.retrievedAt).sort().slice(-1)[0];
  const newerA =
    retrievedA && retrievedB ? retrievedA > retrievedB : false;
  const newerB =
    retrievedA && retrievedB ? retrievedB > retrievedA : false;

  const freshA = evA.map((e) => freshnessClass(e.id, freshById));
  const freshB = evB.map((e) => freshnessClass(e.id, freshById));
  const aStale = freshA.includes("STALE") || freshA.includes("AGING");
  const bStale = freshB.includes("STALE") || freshB.includes("AGING");
  const aFresh = freshA.includes("FRESH");
  const bFresh = freshB.includes("FRESH");

  const purposeSensitive =
    conflict.conflictType === "PRICE" ||
    conflict.conflictType === "POLICY" ||
    conflict.conflictType === "NUMERIC" ||
    conflict.conflictType === "TEMPORAL" ||
    a.category === "PRICE" ||
    a.category === "POLICY" ||
    b.category === "PRICE" ||
    b.category === "POLICY";

  // Temporal / both primary official — newer official supersedes for CURRENT use
  if (
    purposeSensitive &&
    primaryA &&
    primaryB &&
    (conflict.conflictType === "TEMPORAL" || newerA || newerB)
  ) {
    const preferA = newerA || (aFresh && bStale);
    const preferB = newerB || (bFresh && aStale);
    if (preferA !== preferB) {
      const preferred = preferA ? a : b;
      const superseded = preferA ? b : a;
      const preferredEv = preferA ? evA : evB;
      return validateIds(
        {
          status: "RESOLVED",
          preferredClaimIds: [preferred.id],
          supersededClaimIds: [superseded.id],
          rationale: [
            "Both sources refer to the same scope",
            "The newer official source supersedes the older official source for current use",
            `Current evidence: ${preferred.text}`,
            `Historical evidence: ${superseded.text}`,
            "The older value remains historically valid — not marked FALSE",
            `Freshness considered: preferred retrieved ${preferA ? retrievedA : retrievedB}; superseded ${preferA ? retrievedB : retrievedA}`,
            "Stage 5: both classified as primary/official for this purpose",
          ],
          supportingEvidenceIds: preferredEv.map((e) => e.id),
          warnings: [
            "Historical claim retained as HISTORICALLY_SUPPORTED / SUPERSEDED_FOR_CURRENT_USE",
          ],
          resolvedAt: nowIso(),
          corroboration: "STRONG_PRIMARY_SUPPORT",
        },
        claimIds,
        allEvidenceIds,
      );
    }
  }

  // Current primary vs older secondary
  if (purposeSensitive && (primaryA || primaryB) && !(primaryA && primaryB)) {
    const primaryClaim = primaryA ? a : b;
    const secondaryClaim = primaryA ? b : a;
    const primaryEv = primaryA ? evA : evB;
    const secondaryEv = primaryA ? evB : evA;
    const primaryRetrieved = primaryEv.map((e) => e.retrievedAt).sort().slice(-1)[0];
    const secondaryRetrieved = secondaryEv
      .map((e) => e.retrievedAt)
      .sort()
      .slice(-1)[0];
    const primaryIsCurrent =
      !primaryRetrieved ||
      !secondaryRetrieved ||
      primaryRetrieved >= secondaryRetrieved ||
      freshnessClass(primaryEv[0]?.id ?? "", freshById) === "FRESH";

    // Newer weak secondary must NOT auto-win
    if (!primaryIsCurrent && secondaryRetrieved && primaryRetrieved && secondaryRetrieved > primaryRetrieved) {
      // Secondary is newer but weaker — do not resolve to secondary
      return validateIds(
        {
          status: "UNRESOLVED",
          rationale: [
            "Newer secondary/weak source does not automatically outweigh older primary/official evidence",
            `Primary/official: ${primaryClaim.text}`,
            `Secondary: ${secondaryClaim.text}`,
            "Freshness alone is not sufficient for resolution (Stage 11 rule)",
          ],
          supportingEvidenceIds: [
            ...primaryEv.map((e) => e.id),
            ...secondaryEv.map((e) => e.id),
          ],
          warnings: [
            "REFRESH_NEEDED may help if primary source can be re-fetched",
          ],
          refreshNeeded: true,
          evidenceNeeds: ["Current official primary source page"],
          resolvedAt: nowIso(),
        },
        claimIds,
        allEvidenceIds,
      );
    }

    if (primaryIsCurrent) {
      return validateIds(
        {
          status: "RESOLVED",
          preferredClaimIds: [primaryClaim.id],
          supersededClaimIds: [secondaryClaim.id],
          rationale: [
            "Current primary pricing/policy source supersedes older secondary report",
            `Current: ${primaryClaim.text}`,
            `Historical/older report: ${secondaryClaim.text}`,
            "Authority for this purpose favors primary/official documentation",
            "Secondary claim retained historically — not FALSE",
          ],
          supportingEvidenceIds: primaryEv.map((e) => e.id),
          warnings: [],
          resolvedAt: nowIso(),
          corroboration: "STRONG_PRIMARY_SUPPORT",
        },
        claimIds,
        allEvidenceIds,
      );
    }
  }

  // Product quality: company marketing does not auto-win
  if (
    a.category === "OPINION" ||
    /\bbest\b/i.test(a.text + b.text) ||
    context.query?.toLowerCase().includes("quality")
  ) {
    const companyA = evA.some((e) => classifySource(e) === "COMPANY");
    const companyB = evB.some((e) => classifySource(e) === "COMPANY");
    if (companyA !== companyB) {
      return validateIds(
        {
          status: "UNRESOLVED",
          rationale: [
            "Company marketing does not automatically defeat independent evidence for product quality/sentiment",
            "Stage 5 contextual credibility: primary source advantage is purpose-specific",
          ],
          supportingEvidenceIds: [
            ...new Set([...a.evidenceIds, ...b.evidenceIds]),
          ],
          warnings: [],
          resolvedAt: nowIso(),
        },
        claimIds,
        allEvidenceIds,
      );
    }
  }

  // Copied sources: do not majority-win
  const pubsA = independentPublisherCount(evA);
  const pubsB = independentPublisherCount(evB);
  if (evA.length >= 3 && pubsA <= 1 && primaryB) {
    return validateIds(
      {
        status: "LIKELY_RESOLVED",
        preferredClaimIds: [b.id],
        supersededClaimIds: [a.id],
        rationale: [
          "Multiple pages appear to share the same publisher/syndication — not independent corroboration",
          "Prefer the independent primary/official source",
          `Preferred: ${b.text}`,
        ],
        supportingEvidenceIds: evB.map((e) => e.id),
        warnings: [
          "Copied/syndicated sources counted with limited independence",
        ],
        resolvedAt: nowIso(),
        corroboration: "LIMITED",
      },
      claimIds,
      allEvidenceIds,
    );
  }
  if (evB.length >= 3 && pubsB <= 1 && primaryA) {
    return validateIds(
      {
        status: "LIKELY_RESOLVED",
        preferredClaimIds: [a.id],
        supersededClaimIds: [b.id],
        rationale: [
          "Multiple pages appear to share the same publisher/syndication — not independent corroboration",
          "Prefer the independent primary/official source",
          `Preferred: ${a.text}`,
        ],
        supportingEvidenceIds: evA.map((e) => e.id),
        warnings: [
          "Copied/syndicated sources counted with limited independence",
        ],
        resolvedAt: nowIso(),
        corroboration: "LIMITED",
      },
      claimIds,
      allEvidenceIds,
    );
  }

  // Default unresolved — explain
  const na = extractNumericValue(a.text);
  const nb = extractNumericValue(b.text);
  return validateIds(
    {
      status: "UNRESOLVED",
      rationale: [
        "Sources genuinely disagree with matching scope",
        `Claim A: ${a.text}${na != null ? ` (value ${na})` : ""}`,
        `Claim B: ${b.text}${nb != null ? ` (value ${nb})` : ""}`,
        "No decisive primary/freshness/scope evidence to prefer one claim",
        "Rick will not average numeric values",
        `Credibility bands: A=${evA.map((e) => credBand(e.id, credById)).join(",") || "n/a"}; B=${evB.map((e) => credBand(e.id, credById)).join(",") || "n/a"}`,
      ],
      supportingEvidenceIds: [
        ...new Set([...a.evidenceIds, ...b.evidenceIds]),
      ],
      warnings: [],
      evidenceNeeds: purposeSensitive
        ? ["Current official primary source for this scope"]
        : undefined,
      refreshNeeded: aStale || bStale,
      resolvedAt: nowIso(),
      corroboration: "NONE",
    },
    claimIds,
    allEvidenceIds,
  );
}

export function applyResolutionToConflict(
  conflict: ResearchConflict,
  resolution: ConflictResolution,
): ResearchConflict {
  const status: ConflictStatus = resolution.status;
  return {
    ...conflict,
    status,
    resolution: resolution.rationale.join(" "),
    resolutionObject: resolution,
    updatedAt: nowIso(),
    warnings: [
      ...(conflict.warnings ?? []),
      ...resolution.warnings,
    ],
  };
}

/** Map resolution onto per-claim contextual statuses (never TRUE/FALSE). */
export function claimStatusesFromResolution(
  resolution: ConflictResolution,
): Record<string, ClaimResolutionStatus> {
  const out: Record<string, ClaimResolutionStatus> = {};
  for (const id of resolution.preferredClaimIds ?? []) {
    out[id] =
      resolution.status === "RESOLVED"
        ? "CURRENTLY_SUPPORTED"
        : "CURRENTLY_SUPPORTED";
  }
  for (const id of resolution.supersededClaimIds ?? []) {
    out[id] = "SUPERSEDED_FOR_CURRENT_USE";
  }
  if (resolution.status === "UNRESOLVED") {
    for (const id of [
      ...(resolution.preferredClaimIds ?? []),
      ...(resolution.supersededClaimIds ?? []),
    ]) {
      out[id] = "DISPUTED";
    }
  }
  return out;
}

export function detectAndResolveConflicts(
  context: ConflictResolutionContext,
): {
  conflicts: ResearchConflict[];
  claimResolutionStatuses: Record<string, ClaimResolutionStatus>;
} {
  const detected = detectConflicts(context.claims, {
    runId: context.runId,
    mode: context.mode,
    evidence: context.evidence,
    sourceCredibility: context.sourceCredibility,
    allowFixture: context.allowFixture,
  });
  const conflicts: ResearchConflict[] = [];
  let claimResolutionStatuses: Record<string, ClaimResolutionStatus> = {};
  for (const c of detected) {
    const resolution = resolveConflict(c, context);
    const applied = applyResolutionToConflict(c, resolution);
    conflicts.push(applied);
    claimResolutionStatuses = {
      ...claimResolutionStatuses,
      ...claimStatusesFromResolution(resolution),
    };
  }
  return { conflicts, claimResolutionStatuses };
}

export const conflictResolver: ConflictResolver = {
  resolve: resolveConflict,
};
