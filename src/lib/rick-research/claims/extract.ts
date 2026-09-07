/**
 * Stage 6 — deterministic claim extraction from ResearchEvidence.
 * Extracts REPORTED assertions; does not decide truth.
 */
import type {
  ClaimCategory,
  ClaimExtractionContext,
  ClaimExtractionResult,
  ClaimExtractionWarningCode,
  ResearchClaim,
  ResearchEvidence,
} from "@/lib/rick-research/types";
import { normalizeResearchClaim } from "@/lib/rick-research/normalize";
import { nowIso } from "@/lib/rick-research/ids";
import { claimSupportedByEvidence } from "@/lib/rick-research/claims/support";
import { classifySource, isCommunityClass } from "@/lib/rick-research/source-classify";

export const DEFAULT_MAX_CLAIMS_PER_EVIDENCE = 15;
export const HARD_MAX_CLAIMS_PER_EVIDENCE = 50;

function h(value: number, explanation: string) {
  return {
    value: Math.max(0, Math.min(1, Math.round(value * 100) / 100)),
    basis: "HEURISTIC" as const,
    explanation,
  };
}

function evidenceBody(ev: ResearchEvidence): string {
  return (ev.rawEvidence ?? ev.excerpt ?? "").trim();
}

function splitSentences(text: string): string[] {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return [];
  const primary = cleaned
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"'])/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 12);

  const out: string[] = [];
  for (const s of primary) {
    // Split compound "X and Y" when both sides look like distinct assertions
    const andParts = s.split(/\s+and\s+/i);
    if (
      andParts.length === 2 &&
      andParts[0]!.length >= 15 &&
      andParts[1]!.length >= 10 &&
      (/\$|\d+%|costs?|includes?|charges?|requires?|saves?/i.test(andParts[0]!) &&
        /\$|\d+%|costs?|includes?|charges?|requires?|saves?|users?/i.test(andParts[1]!))
    ) {
      const left = andParts[0]!.trim().replace(/[,;]+$/, "");
      let right = andParts[1]!.trim();
      // Reattach subject for "includes 10 users"
      if (/^(includes?|provides?|offers?|saves?)\b/i.test(right) && /\bplan\b/i.test(left)) {
        const subj = left.match(/\b((?:The |Our |A )?[A-Za-z0-9][\w\s-]{0,40}plan)\b/i)?.[1];
        if (subj && !new RegExp(`^${subj}`, "i").test(right)) {
          right = `${subj} ${right}`;
        }
      }
      out.push(left.endsWith(".") ? left : `${left}.`);
      out.push(right.endsWith(".") ? right : `${right}.`);
    } else {
      out.push(s);
    }
  }
  return out.filter((s) => s.length >= 12 && s.length <= 500);
}

function categorize(sentence: string): ClaimCategory {
  const s = sentence.toLowerCase();
  if (
    /\b(projected|projects|expect(?:ed|s)?|forecast|could reach|might reach|may reach|by 20\d{2})\b/i.test(
      s,
    )
  ) {
    return "FORECAST";
  }
  if (
    /\$\s?\d|\b\d+(?:\.\d+)?\s?(?:usd|eur|gbp)\b|\bper month\b|\b\/\s*month\b|\blisting fee\b|\btransaction fee\b/i.test(
      s,
    ) ||
    /\b(billing|discount|fee)\b/i.test(s) ||
    /\bsaves?\s+\d+%/i.test(s)
  ) {
    return "PRICE";
  }
  if (/\b\d{1,2}%|\b\d+(?:,\d{3})+(?:\.\d+)?\b|\bincreased \d/i.test(s) && !/\$/.test(s)) {
    return "NUMBER";
  }
  if (
    /\b(january|february|march|april|may|june|july|august|september|october|november|december)\b|\b20\d{2}\b|\beffective\b|\bas of\b/i.test(
      s,
    )
  ) {
    return "DATE";
  }
  if (
    /\b(must|required|eligible|prohibited|policy|terms|may qualify|unless|except)\b/i.test(
      s,
    )
  ) {
    return "POLICY";
  }
  if (/\b(includes?|features?|supports?|offers?|comes with)\b/i.test(s)) {
    return "FEATURE";
  }
  if (/\b(cheaper|more expensive|%\s*cheaper|compared to|versus|vs\.?)\b/i.test(s)) {
    return "COMPARISON";
  }
  if (
    /\b(terrible|hate|frustrat|annoying|love|best|worst|awful)\b/i.test(s) ||
    /\bi (stopped|quit|spend|spent|lost)\b/i.test(s)
  ) {
    if (/\bi (stopped|quit|spend|spent|lost|hate)\b/i.test(s)) return "CUSTOMER_PAIN";
    return "OPINION";
  }
  if (/\b(market|industry|tam|revenue)\b/i.test(s)) return "MARKET";
  if (/\b(trend|growing|rising)\b/i.test(s)) return "TREND";
  return "FACT";
}

function isUsefulSentence(s: string): boolean {
  const words = s.split(/\s+/).filter(Boolean);
  // Allow short quantitative/policy assertions (e.g. "Annual billing saves 20%.")
  const hasQuant = /\$|\d+%|\d+\s*users?/i.test(s);
  if (words.length < 4 && !hasQuant) return false;
  if (words.length < 3) return false;
  if (/^(click|subscribe|cookie|sign up|menu|home)\b/i.test(s)) return false;
  // Prefer sentences that look like assertions
  return (
    /\b(is|are|was|were|costs?|charges?|includes?|requires?|does not|do not|reports?|projected|expect|saves?|provides?|offers?|may|must|eligible|prohibited|spend|spent|lost|stopped|quit|hate)\b/i.test(
      s,
    ) || /\$|\d+%/.test(s)
  );
}

function scopeCommunityFirsthand(sentence: string, sourceClass: string): string {
  if (!isCommunityClass(sourceClass as never) && sourceClass !== "FORUM" && sourceClass !== "SOCIAL" && sourceClass !== "COMMUNITY") {
    // still check first-person
  }
  const firstPerson = /\bI\b|\bmy\b|\bI'm\b|\bI've\b/i.test(sentence);
  if (!firstPerson) return sentence;

  // Do not generalize anecdotes
  let scoped = sentence.replace(/^\s*/, "");
  if (!/^one (user|seller|person|customer) reports/i.test(scoped)) {
    // Normalize leading "I ..."
    scoped = scoped.replace(/^I\b/i, "One user reports they");
    if (!/^One user reports/i.test(scoped)) {
      scoped = `One user reports: ${sentence}`;
    }
  }
  // Soften universalizing language if present (should already be first-person)
  return scoped;
}

function rewriteCompanyAttribution(sentence: string, sourceName: string): string {
  // Keep source-attributed for marketing-style absolute claims
  if (
    /\b(best|guarantees?|increases? revenue|saves? customers)\b/i.test(sentence) &&
    !/\b(source|company|we say|reports)\b/i.test(sentence)
  ) {
    return `${sourceName} states: ${sentence}`;
  }
  return sentence;
}

function preserveForecastAttribution(sentence: string): string {
  const s = sentence.trim();
  // Keep could/may/might/projected — never strengthen to bare "will"
  if (/\b(could|might|may)\s+reach\b/i.test(s)) {
    if (/\bthe source\b/i.test(s)) return s;
    return `The source states: ${s}`;
  }
  if (
    /\b(projected|projects|expect(?:ed|s)?|forecast)\b/i.test(s) &&
    !/\b(source|projects that|the source)\b/i.test(s)
  ) {
    if (/^the (market|industry)\b/i.test(s)) {
      return `The source projects that ${s.charAt(0).toLowerCase()}${s.slice(1)}`;
    }
    return `The source states: ${s}`;
  }
  return s;
}

function normalizeClaimText(sentence: string, ev: ResearchEvidence): string {
  let text = sentence.trim();
  // Strip trailing citation junk lightly
  text = text.replace(/\s+/g, " ");

  const sourceClass = classifySource(ev);
  if (isCommunityClass(sourceClass) || sourceClass === "FORUM") {
    text = scopeCommunityFirsthand(text, sourceClass);
  }

  if (categorize(sentence) === "FORECAST") {
    text = preserveForecastAttribution(text);
  }

  if (sourceClass === "COMPANY" || sourceClass === "PRIMARY_OFFICIAL") {
    // Only re-attribute marketing hyperbole, not plain pricing facts
    if (categorize(sentence) === "OPINION" || /\bbest\b|\bguarantees?\b/i.test(sentence)) {
      text = rewriteCompanyAttribution(text, ev.sourceName || "The company");
    }
  }

  // Never strip negation / uncertainty / temporal words — leave as in source
  return text;
}

function findExcerpt(corpus: string, sentence: string): string {
  const idx = corpus.indexOf(sentence);
  if (idx >= 0) {
    const start = Math.max(0, idx - 20);
    const end = Math.min(corpus.length, idx + sentence.length + 20);
    return corpus.slice(start, end).trim();
  }
  // Strip trailing period added by compound split
  const bare = sentence.replace(/[.!?]+$/g, "").trim();
  const iBare = corpus.indexOf(bare);
  if (iBare >= 0) {
    return corpus
      .slice(iBare, Math.min(corpus.length, iBare + Math.min(bare.length + 40, 280)))
      .trim();
  }
  // Fuzzy: significant prefix without punctuation noise
  const softNeedle = bare.replace(/[^\w\s.%$/-]/g, "").slice(0, 60);
  const softCorpus = corpus.replace(/[^\w\s.%$/-]/g, " ");
  // Prefer contiguous match of first ~6 content tokens
  const toks = bare.split(/\s+/).filter(Boolean).slice(0, 6);
  if (toks.length >= 3) {
    const probe = toks.join(" ");
    const i3 = corpus.indexOf(probe);
    if (i3 >= 0) {
      return corpus.slice(i3, Math.min(corpus.length, i3 + Math.min(sentence.length + 40, 280))).trim();
    }
  }
  const needle = sentence.slice(0, 80);
  const i2 = corpus.indexOf(needle);
  if (i2 >= 0) {
    return corpus
      .slice(i2, Math.min(corpus.length, i2 + Math.min(sentence.length, 280)))
      .trim();
  }
  // Fall back to a short corpus window containing overlapping tokens
  void softNeedle;
  void softCorpus;
  return bare.slice(0, 280);
}

function claimDedupeKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9%$]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\b(is|are|the|a|an|of|to|for|monthly|per month|\/month)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function relevanceScore(claimText: string, query?: string) {
  if (!query?.trim()) return undefined;
  const qTokens = query
    .toLowerCase()
    .split(/\W+/)
    .filter((t) => t.length > 3);
  if (!qTokens.length) return undefined;
  const c = claimText.toLowerCase();
  const hits = qTokens.filter((t) => c.includes(t)).length;
  return h(hits / qTokens.length, "HEURISTIC token overlap with query");
}

/**
 * Extract reported claims from a single evidence object.
 * Does not mutate the evidence.
 */
export function extractClaimsFromEvidence(
  evidence: ResearchEvidence,
  ctx: ClaimExtractionContext = {},
): ClaimExtractionResult {
  const extractedAt = nowIso();
  const warnings: string[] = [];
  const warningCodes: ClaimExtractionWarningCode[] = [];
  const maxClaims = Math.min(
    HARD_MAX_CLAIMS_PER_EVIDENCE,
    ctx.maxClaims ?? DEFAULT_MAX_CLAIMS_PER_EVIDENCE,
  );

  if (!evidence?.id) {
    return {
      evidenceId: evidence?.id ?? "",
      claims: [],
      warnings: ["INVALID_EVIDENCE"],
      warningCodes: ["INVALID_EVIDENCE"],
      extractionMethod: "DETERMINISTIC",
      extractedAt,
    };
  }

  const isSearch =
    evidence.metadata?.evidenceKind === "SEARCH_RESULT" ||
    (!!evidence.metadata?.searchProvider &&
      evidence.metadata?.evidenceKind !== "PAGE_CONTENT");

  if (isSearch) {
    warnings.push(
      "SEARCH_SNIPPET_NOT_PAGE_VERIFIED — claims from snippets are not page-verified",
    );
    warningCodes.push("SEARCH_SNIPPET_NOT_PAGE_VERIFIED");
  }

  const body = evidenceBody(evidence);
  if (!body) {
    warnings.push("NO_EXTRACTABLE_CLAIMS");
    warningCodes.push("NO_EXTRACTABLE_CLAIMS");
    return {
      evidenceId: evidence.id,
      claims: [],
      warnings,
      warningCodes,
      extractionMethod: "DETERMINISTIC",
      extractedAt,
    };
  }

  const sentences = splitSentences(body).filter(isUsefulSentence);
  const claims: ResearchClaim[] = [];
  const seen = new Set<string>();
  let rejected = 0;

  for (const sentence of sentences) {
    if (claims.length >= maxClaims) break;

    const category = categorize(sentence);
    let text = normalizeClaimText(sentence, evidence);

    // Forecast: preserve "could/may/might/projected" — do not strengthen to "will"
    if (category === "FORECAST") {
      text = text.replace(/\bwill reach\b/gi, (m) =>
        /\bcould|may|might|projected|expect/i.test(sentence) ? "could reach" : m,
      );
      // If source used could/may, ensure claim keeps it
      if (/\bcould reach\b/i.test(sentence) && !/\bcould reach\b/i.test(text)) {
        text = sentence.trim();
        if (!/\bthe source\b/i.test(text)) {
          text = `The source states: ${text}`;
        }
      }
    }

    const sourceText = findExcerpt(body, sentence);
    const support = claimSupportedByEvidence(text, sourceText, evidence);
    if (!support.ok) {
      // Try with original sentence as claim text (more faithful)
      const support2 = claimSupportedByEvidence(sentence, sourceText, evidence);
      if (!support2.ok) {
        rejected += 1;
        continue;
      }
      text = normalizeClaimText(sentence, evidence);
    }

    const key = claimDedupeKey(text);
    if (seen.has(key)) {
      warningCodes.push("DEDUPLICATED_CLAIMS");
      continue;
    }
    // Near-dup: monthly cost is $29 ≈ costs $29/month
    let nearDup = false;
    for (const k of seen) {
      const numsA = key.match(/\$?\d+/g)?.join(",") ?? "";
      const numsB = k.match(/\$?\d+/g)?.join(",") ?? "";
      if (numsA && numsA === numsB && key.length > 8 && k.length > 8) {
        const shorter = key.length < k.length ? key : k;
        const longer = key.length < k.length ? k : key;
        if (longer.includes(shorter.slice(0, Math.min(12, shorter.length)))) {
          nearDup = true;
          break;
        }
      }
    }
    if (nearDup) {
      warningCodes.push("DEDUPLICATED_CLAIMS");
      continue;
    }
    seen.add(key);

    const extractionConfidence = h(
      isSearch ? 0.55 : 0.82,
      isSearch
        ? "Extraction fidelity from search snippet (not truth)"
        : "Extraction fidelity from fetched page text (not truth)",
    );

    try {
      const claim = normalizeResearchClaim({
        runId: evidence.runId,
        text,
        kind: "reported",
        evidenceIds: [evidence.id],
        extractionConfidence,
        category,
        sourceText,
        truthStatus: "NOT_EVALUATED",
        relevanceToQuery: relevanceScore(text, ctx.query ?? evidence.query),
        metadata: {
          evidenceKind: evidence.metadata?.evidenceKind,
          searchSnippet: isSearch,
          extractionMethod: "DETERMINISTIC",
        },
      });
      claims.push(claim);
    } catch {
      rejected += 1;
      warningCodes.push("VALIDATION_REJECTED");
    }
  }

  if (rejected > 0) {
    warnings.push(`${rejected} candidate sentence(s) rejected by support/validation`);
  }

  if (claims.length === 0) {
    warnings.push("NO_EXTRACTABLE_CLAIMS");
    if (!warningCodes.includes("NO_EXTRACTABLE_CLAIMS")) {
      warningCodes.push("NO_EXTRACTABLE_CLAIMS");
    }
  }

  return {
    evidenceId: evidence.id,
    claims,
    warnings: [...new Set(warnings)],
    warningCodes: [...new Set(warningCodes)],
    extractionMethod: "DETERMINISTIC",
    extractedAt,
  };
}

/**
 * Extract claims across a run's evidence.
 * Prefers PAGE_CONTENT over SEARCH_RESULT for the same destination URL.
 * Cross-source contradictions remain as separate claims.
 */
export function extractClaimsFromEvidenceList(
  evidence: ResearchEvidence[],
  ctx: ClaimExtractionContext = {},
): {
  claims: ResearchClaim[];
  results: ClaimExtractionResult[];
  warnings: string[];
} {
  const byUrl = new Map<string, ResearchEvidence[]>();
  for (const ev of evidence) {
    const key = (ev.url ?? ev.id).toLowerCase();
    const list = byUrl.get(key) ?? [];
    list.push(ev);
    byUrl.set(key, list);
  }

  const skipSearchIds = new Set<string>();
  for (const [, list] of byUrl) {
    const hasPage = list.some((e) => e.metadata?.evidenceKind === "PAGE_CONTENT");
    if (hasPage) {
      for (const e of list) {
        if (e.metadata?.evidenceKind === "SEARCH_RESULT") skipSearchIds.add(e.id);
      }
    }
  }

  const results: ClaimExtractionResult[] = [];
  const claims: ResearchClaim[] = [];
  const warnings: string[] = [];

  for (const ev of evidence) {
    if (ev.dataKind === "UNKNOWN" && !evidenceBody(ev)) continue;
    if (skipSearchIds.has(ev.id)) {
      results.push({
        evidenceId: ev.id,
        claims: [],
        warnings: [
          "Skipped snippet extraction — PAGE_CONTENT exists for same URL (page preferred)",
        ],
        warningCodes: [],
        extractionMethod: "DETERMINISTIC",
        extractedAt: nowIso(),
      });
      continue;
    }
    const result = extractClaimsFromEvidence(ev, ctx);
    results.push(result);
    claims.push(...result.claims);
    warnings.push(...result.warnings.map((w) => `[${ev.id}] ${w}`));
  }

  return { claims, results, warnings };
}

/** Reject a candidate claim that cites unknown evidence or fails support. */
export function validateExtractedClaim(
  claim: Omit<ResearchClaim, "id" | "createdAt"> & { id?: string },
  evidenceById: Map<string, ResearchEvidence>,
): ResearchClaim {
  if (!claim.evidenceIds?.length) {
    throw new Error("VALIDATION_REJECTED: empty evidenceIds");
  }
  for (const id of claim.evidenceIds) {
    if (!evidenceById.has(id)) {
      throw new Error(`VALIDATION_REJECTED: unknown evidence ID ${id}`);
    }
  }
  const primary = evidenceById.get(claim.evidenceIds[0]!)!;
  const excerpt = claim.sourceText ?? claim.text;
  const support = claimSupportedByEvidence(claim.text, excerpt, primary);
  if (!support.ok) {
    throw new Error(`VALIDATION_REJECTED: ${support.reason}`);
  }
  return normalizeResearchClaim({
    ...claim,
    truthStatus: "NOT_EVALUATED",
    kind: claim.kind ?? "reported",
  });
}

export type ClaimExtractor = {
  extract(
    evidence: ResearchEvidence,
    context: ClaimExtractionContext,
  ): Promise<ClaimExtractionResult> | ClaimExtractionResult;
};

/** Deterministic extractor implementing the ClaimExtractor interface. */
export const deterministicClaimExtractor: ClaimExtractor = {
  extract: (evidence, context) => extractClaimsFromEvidence(evidence, context),
};
