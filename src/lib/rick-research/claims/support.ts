/**
 * Stage 6 — support / anti-hallucination checks for extracted claims.
 * Conservative: catches obvious unsupported extractions; not semantic truth.
 */
import type { ResearchEvidence } from "@/lib/rick-research/types";

function tokenize(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^\w\s.%$/-]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 2);
}

function extractNumbers(s: string): string[] {
  return (s.match(/\$?\d[\d,]*(?:\.\d+)?%?/g) ?? []).map((n) =>
    n.replace(/,/g, "").toLowerCase(),
  );
}

/**
 * Does the evidence text support the claim substance?
 * Requires: supporting excerpt present in evidence, number overlap when claim has numbers,
 * and reasonable content-word overlap.
 */
export function claimSupportedByEvidence(
  claimText: string,
  sourceExcerpt: string,
  evidence: ResearchEvidence,
): { ok: boolean; reason?: string } {
  const corpus = `${evidence.rawEvidence ?? ""} ${evidence.excerpt ?? ""}`.trim();
  if (!corpus) {
    return { ok: false, reason: "Evidence has no text" };
  }
  if (!sourceExcerpt?.trim()) {
    return { ok: false, reason: "Missing source excerpt" };
  }

  // Punctuation-tolerant match: compound splits may add periods not in corpus
  const soft = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^\w\s.%$/-]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const excerptNorm = soft(sourceExcerpt);
  const corpusNorm = soft(corpus);
  if (!corpusNorm.includes(excerptNorm.slice(0, Math.min(80, excerptNorm.length)))) {
    // Allow excerpt to be a shortened contiguous slice
    const words = excerptNorm.split(" ").filter(Boolean).slice(0, 8).join(" ");
    if (!words || !corpusNorm.includes(words)) {
      // Last resort: majority of excerpt tokens appear in corpus (split claims)
      const toks = words.split(" ").filter((t) => t.length > 2);
      const hit = toks.filter((t) => corpusNorm.includes(t)).length;
      if (!toks.length || hit / toks.length < 0.6) {
        return { ok: false, reason: "Supporting excerpt not found in evidence text" };
      }
    }
  }

  const claimNums = extractNumbers(claimText);
  if (claimNums.length) {
    const corpusNums = new Set(extractNumbers(corpus));
    for (const n of claimNums) {
      if (!corpusNums.has(n) && !corpusNorm.includes(n.replace(/^\$/, ""))) {
        return {
          ok: false,
          reason: `Claim number ${n} not present in evidence`,
        };
      }
    }
  }

  // Content-word overlap (skip stop-ish short words)
  const claimTokens = tokenize(claimText).filter(
    (t) => !["the", "and", "for", "with", "that", "this", "from", "are", "was", "were", "does", "not", "one", "user", "reports", "seller", "source", "projects"].includes(t),
  );
  if (claimTokens.length >= 3) {
    const hits = claimTokens.filter((t) => corpusNorm.includes(t)).length;
    const ratio = hits / claimTokens.length;
    if (ratio < 0.4) {
      return {
        ok: false,
        reason: `Insufficient content overlap (${hits}/${claimTokens.length})`,
      };
    }
  }

  // Negation flip detection: if source has "does not X" and claim has "does X" without not
  const negRe = /\b(does not|do not|don't|doesn't|never|no longer)\b/i;
  if (negRe.test(corpus) && !negRe.test(claimText)) {
    // If claim asserts the negated verb phrase without negation, reject
    const m = corpus.match(
      /\b(?:does not|do not|don't|doesn't|never)\s+([\w\s-]{3,40}?)(?:\.|,|;|$)/i,
    );
    if (m?.[1]) {
      const phrase = m[1].trim().toLowerCase();
      const claimL = claimText.toLowerCase();
      if (
        phrase.split(/\s+/).filter((w) => w.length > 3).some((w) => claimL.includes(w)) &&
        !negRe.test(claimText)
      ) {
        // Only reject if claim looks like affirmative of the same action
        if (/\b(charges?|includes?|requires?|allows?|provides?)\b/i.test(claimText)) {
          return {
            ok: false,
            reason: "Possible negation flip vs source text",
          };
        }
      }
    }
  }

  return { ok: true };
}
