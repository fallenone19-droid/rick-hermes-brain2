/**
 * Stage 7 — synthesis support / anti-hallucination validators.
 * Does not determine objective truth.
 */
import type {
  ResearchClaim,
  ResearchEvidence,
  SynthesizedStatement,
  SynthesizedStatementKind,
} from "@/lib/rick-research/types";

export function extractMaterialNumbers(text: string): string[] {
  const matches = text.match(/\$?\d[\d,]*(?:\.\d+)?(?:%|B|M|K)?/gi) ?? [];
  return matches.map((n) => n.replace(/,/g, "").toLowerCase());
}

const STOP = new Set([
  "the",
  "and",
  "for",
  "with",
  "that",
  "this",
  "from",
  "are",
  "was",
  "were",
  "retrieved",
  "sources",
  "report",
  "reports",
  "several",
  "multiple",
  "describe",
  "between",
  "range",
  "differing",
  "figures",
  "similar",
  "claims",
  "pricing",
  "official",
  "documentation",
  "company",
  "product",
  "offers",
  "includes",
  "feature",
  "across",
  "these",
  "present",
  "may",
]);

function softTokens(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^\w\s%$/-]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 2)
    .filter((t) => !STOP.has(t));
}

/**
 * Does the statement's substance appear in the linked claims?
 * Rejects invented numbers and unsupported factual insertions.
 */
export function statementSupportedByClaims(
  statementText: string,
  kind: SynthesizedStatementKind,
  claims: ResearchClaim[],
): { ok: boolean; reason?: string } {
  if (kind === "UNKNOWN") {
    return { ok: true };
  }
  if (!claims.length) {
    return { ok: false, reason: "No supporting claims" };
  }

  const claimCorpus = claims.map((c) => c.text).join(" \n ");
  const claimNorm = claimCorpus.toLowerCase();

  if (
    /\b(definitely|absolutely true|verified true|is true|truth probability|94\.?\d*%\s*true)\b/i.test(
      statementText,
    )
  ) {
    return { ok: false, reason: "Forbidden truth-certainty language" };
  }

  if (
    /\b(most|all|every|generally|typically)\s+(etsy\s+)?sellers?\b/i.test(
      statementText,
    ) &&
    claims.every(
      (c) =>
        c.category === "CUSTOMER_PAIN" ||
        c.category === "OPINION" ||
        /\bone (user|seller) reports/i.test(c.text),
    )
  ) {
    return {
      ok: false,
      reason: "Community overgeneralization not supported",
    };
  }

  const stmtNums = extractMaterialNumbers(statementText);
  const claimNums = new Set(extractMaterialNumbers(claimCorpus));

  for (const n of stmtNums) {
    if (claimNums.has(n)) continue;
    const bare = n.replace(/^\$/, "");
    const variants = [bare, `$${bare}`, `${bare}%`, `${bare}b`, `${bare}m`];
    if (variants.some((v) => claimNums.has(v) || claimNorm.includes(v))) {
      continue;
    }
    return {
      ok: false,
      reason: `Invented or unsupported number ${n} not in supporting claims`,
    };
  }

  const negRe = /\b(does not|do not|don't|doesn't|never|no longer)\b/i;
  if (negRe.test(claimCorpus) && !negRe.test(statementText)) {
    const m = claimCorpus.match(
      /\b(?:does not|do not|don't|doesn't|never)\s+([\w\s-]{3,40}?)(?:\.|,|;|$)/i,
    );
    if (m?.[1]) {
      const phraseWords = m[1]
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .filter((w) => w.length > 3);
      const stmtL = statementText.toLowerCase();
      if (
        phraseWords.some((w) => stmtL.includes(w)) &&
        /\b(charges?|includes?|requires?|allows?|provides?)\b/i.test(
          statementText,
        ) &&
        !negRe.test(statementText)
      ) {
        return {
          ok: false,
          reason: "Possible negation flip vs supporting claims",
        };
      }
    }
  }

  if (
    /\b(could|may|might|projected|expect)\b/i.test(claimCorpus) &&
    /\bwill reach\b/i.test(statementText) &&
    !/\b(could|may|might|projected|expect)\b/i.test(statementText)
  ) {
    return { ok: false, reason: "Uncertainty stripped to certainty" };
  }

  const tokens = softTokens(statementText);
  if (tokens.length >= 4) {
    const hits = tokens.filter((t) => claimNorm.includes(t)).length;
    const minRatio = kind === "SUPPORTED_INFERENCE" ? 0.15 : 0.25;
    if (hits / tokens.length < minRatio) {
      if (
        kind === "SUPPORTED_INFERENCE" &&
        softTokens(claimCorpus).some((t) =>
          statementText.toLowerCase().includes(t),
        )
      ) {
        // ok — continue to novel-term checks for SUMMARY only
      } else if (
        /\b(differ|disagree|range|between|insufficient|does not establish|anecdotal)\b/i.test(
          statementText,
        )
      ) {
        // meta disagreement language
      } else {
        return {
          ok: false,
          reason: `Insufficient claim overlap (${hits}/${tokens.length})`,
        };
      }
    }
  }

  // Reject clearly invented compliance/certification claims
  if (kind === "SUMMARY" || kind === "REPORTED_PATTERN") {
    const suspicious =
      /\b(hipaa|soc\s*2|gdpr|iso\s*27001|fedramp|pci-dss|compliant|compliance|certified|guarantees?\s+99)\b/i;
    if (suspicious.test(statementText) && !suspicious.test(claimCorpus)) {
      return {
        ok: false,
        reason: "Unsupported novel compliance/certification claim not in supporting claims",
      };
    }
  }

  return { ok: true };
}

export function validateSynthesizedStatement(
  statement: Pick<
    SynthesizedStatement,
    "text" | "kind" | "claimIds" | "evidenceIds"
  >,
  claimsById: Map<string, ResearchClaim>,
  evidenceById: Map<string, ResearchEvidence>,
): { ok: boolean; reason?: string } {
  if (statement.kind !== "UNKNOWN") {
    if (!statement.claimIds?.length) {
      return { ok: false, reason: "Non-UNKNOWN statement requires claimIds" };
    }
    if (!statement.evidenceIds?.length) {
      return { ok: false, reason: "Non-UNKNOWN statement requires evidenceIds" };
    }
  }

  for (const id of statement.claimIds) {
    if (!claimsById.has(id)) {
      return { ok: false, reason: `Unknown claim ID ${id}` };
    }
  }
  for (const id of statement.evidenceIds) {
    if (!evidenceById.has(id)) {
      return { ok: false, reason: `Unknown evidence ID ${id}` };
    }
  }

  const claims = statement.claimIds
    .map((id) => claimsById.get(id)!)
    .filter(Boolean);
  return statementSupportedByClaims(statement.text, statement.kind, claims);
}
