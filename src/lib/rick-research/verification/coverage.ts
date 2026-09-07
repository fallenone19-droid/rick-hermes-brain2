/**
 * Stage 13 — subquestion coverage assessment (plan vs actual evidence).
 * Completeness / coverage — not objective truth.
 */
import type {
  EvidenceCoverageKind,
  ResearchClaim,
  ResearchEvidence,
  ResearchPlan,
  ResearchPurpose,
  ResearchRun,
  ResearchSynthesis,
  SourceCredibilityAssessment,
  SourceClass,
  SubquestionCoverageStatus,
  VerifiedSubquestionCoverage,
} from "@/lib/rick-research/types";
import { countDistinctSources } from "@/lib/rick-research/synthesis/synthesize";

const PRIMARY_CLASSES: Set<SourceClass> = new Set([
  "PRIMARY_OFFICIAL",
  "GOVERNMENT",
]);

const COMMUNITY_CLASSES: Set<SourceClass> = new Set([
  "COMMUNITY",
  "FORUM",
  "SOCIAL",
]);

export function isPrimarySourceClass(cls: SourceClass | undefined): boolean {
  return !!cls && PRIMARY_CLASSES.has(cls);
}

export function isCommunitySourceClass(cls: SourceClass | undefined): boolean {
  return !!cls && COMMUNITY_CLASSES.has(cls);
}

function purposeToCategories(purpose?: ResearchPurpose): string[] {
  if (!purpose) return [];
  switch (purpose) {
    case "PRICING":
      return ["PRICE", "NUMERIC"];
    case "POLICY":
      return ["POLICY"];
    case "CUSTOMER_PAIN":
      return ["CUSTOMER_PAIN", "OPINION"];
    case "PRODUCT_FEATURE":
      return ["FEATURE"];
    case "TREND":
      return ["TREND", "FORECAST"];
    case "MARKET_SIZE":
      return ["MARKET_SIZE", "NUMERIC", "FORECAST"];
    case "HISTORICAL":
      return ["DATE"];
    default:
      return [];
  }
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/\W+/)
    .filter((t) => t.length > 3)
    .map((t) => t.replace(/s$/, "")) // crude singularize fees→fee
    .filter((t) => !["what", "when", "where", "which", "with", "this", "that", "have", "from", "about", "current", "platform"].includes(t));
}

function matchClaimsToSubquestion(
  question: string,
  purpose: ResearchPurpose | undefined,
  claims: ResearchClaim[],
): ResearchClaim[] {
  const cats = purposeToCategories(purpose);
  if (cats.length) {
    const byCat = claims.filter((c) =>
      cats.includes((c.category ?? "").toUpperCase()),
    );
    if (byCat.length) return byCat;
  }

  const tokens = tokenize(question).slice(0, 10);
  if (!tokens.length) return [];
  return claims.filter((c) => {
    const t = c.text.toLowerCase().replace(/s\b/g, "");
    return tokens.some((tok) => t.includes(tok));
  });
}

function coverageKindForEvidence(
  evs: ResearchEvidence[],
  claims: ResearchClaim[],
  credibility: SourceCredibilityAssessment[] | undefined,
): EvidenceCoverageKind {
  if (evs.length === 0 && claims.length === 0) return "NONE";

  const byEvCred = new Map(
    (credibility ?? [])
      .filter((a) => a.evidenceId)
      .map((a) => [a.evidenceId!, a]),
  );

  const searchOnly =
    evs.length > 0 &&
    evs.every((e) => e.metadata?.evidenceKind === "SEARCH_RESULT");
  if (searchOnly) return "SEARCH_ONLY";

  const pageEvs = evs.filter(
    (e) =>
      e.metadata?.evidenceKind === "PAGE_CONTENT" || !e.metadata?.evidenceKind,
  );
  if (pageEvs.length === 0 && claims.length) return "SEARCH_ONLY";

  const hasPrimary = pageEvs.some((e) => {
    const cls = byEvCred.get(e.id)?.sourceClass;
    return isPrimarySourceClass(cls);
  });

  const byId = new Map(evs.map((e) => [e.id, e]));
  const counts = countDistinctSources(
    pageEvs.map((e) => e.id),
    byId,
  );

  if (hasPrimary && counts.distinctSourceCount >= 1) {
    return "PRIMARY_SOURCE_VERIFIED";
  }
  if (counts.distinctSourceCount >= 2) return "MULTI_SOURCE";
  if (pageEvs.length > 0) return "PAGE_VERIFIED";
  if (claims.length) return "SEARCH_ONLY";
  return "NONE";
}

function statusFromKind(
  kind: EvidenceCoverageKind,
  distinctSourceCount: number,
  lowCredOnly: boolean,
  priority: VerifiedSubquestionCoverage["priority"],
): SubquestionCoverageStatus {
  if (kind === "NONE") return "UNANSWERED";
  if (kind === "SEARCH_ONLY") return "WEAK";
  if (lowCredOnly && (priority === "CRITICAL" || priority === "HIGH")) {
    return "WEAK";
  }
  if (kind === "PAGE_VERIFIED") {
    return distinctSourceCount >= 1 ? "PARTIAL" : "WEAK";
  }
  if (kind === "MULTI_SOURCE") {
    return distinctSourceCount >= 2 ? "COVERED" : "PARTIAL";
  }
  if (kind === "PRIMARY_SOURCE_VERIFIED") {
    return "STRONGLY_COVERED";
  }
  return "PARTIAL";
}

export function isSubquestionSufficientlyCovered(
  status: SubquestionCoverageStatus,
): boolean {
  return status === "COVERED" || status === "STRONGLY_COVERED" || status === "PARTIAL";
}

/**
 * PARTIAL is enough for non-blocking on HIGH when requirements are otherwise met;
 * CRITICAL prefers COVERED+ but PARTIAL alone yields warning not always block —
 * gate.ts treats UNANSWERED/WEAK as blocking for critical.
 */
export function isSubquestionStronglyCovered(
  status: SubquestionCoverageStatus,
): boolean {
  return status === "COVERED" || status === "STRONGLY_COVERED";
}

export function assessSubquestionCoverage(
  run: ResearchRun,
  plan?: ResearchPlan,
): VerifiedSubquestionCoverage[] {
  const p = plan ?? run.researchPlan;
  if (!p?.subquestions?.length) return [];

  const claims = run.extractedClaims ?? [];
  const evidence = run.evidence ?? [];
  const byId = new Map(evidence.map((e) => [e.id, e]));
  const syntheses = run.syntheses ?? [];
  const credibility = run.sourceCredibilityAssessments;

  return p.subquestions.map((sq) => {
    const matched = matchClaimsToSubquestion(sq.question, sq.purpose, claims);
    const prior = run.subquestionCoverage?.find(
      (c) => c.subquestionId === sq.id,
    );
    const claimIds = [
      ...new Set([...matched.map((c) => c.id), ...(prior?.claimIds ?? [])]),
    ];
    const evidenceIds = [
      ...new Set([
        ...matched.flatMap((c) => c.evidenceIds),
        ...(prior?.evidenceIds ?? []),
      ]),
    ].filter((id) => byId.has(id));

    const evs = evidenceIds
      .map((id) => byId.get(id)!)
      .filter(Boolean) as ResearchEvidence[];

    const counts = countDistinctSources(evidenceIds, byId);
    const kind = coverageKindForEvidence(
      evs,
      claimIds.map((id) => claims.find((c) => c.id === id)!).filter(Boolean),
      credibility,
    );

    const credBands = (credibility ?? [])
      .filter((a) => a.evidenceId && evidenceIds.includes(a.evidenceId))
      .map((a) => a.band);
    const lowCredOnly =
      credBands.length > 0 &&
      credBands.every((b) => b === "LOW" || b === "UNKNOWN");

    const synthesisIds = syntheses
      .filter((s: ResearchSynthesis) =>
        s.sourceClaimIds.some((id) => claimIds.includes(id)),
      )
      .map((s) => s.id);

    const warnings: string[] = [];
    if (kind === "SEARCH_ONLY") {
      warnings.push("SEARCH_SNIPPET_NOT_PAGE_VERIFIED — search-only support");
    }
    if (lowCredOnly) {
      warnings.push("Supporting sources are LOW/UNKNOWN credibility");
    }
    if (prior?.notes?.length) warnings.push(...prior.notes);

    const status = statusFromKind(
      kind,
      counts.distinctSourceCount,
      lowCredOnly,
      sq.priority,
    );

    return {
      subquestionId: sq.id,
      priority: sq.priority,
      question: sq.question,
      status,
      coverageKind: kind,
      evidenceIds,
      claimIds,
      synthesisIds,
      distinctSourceCount: counts.distinctSourceCount,
      warnings,
    };
  });
}
