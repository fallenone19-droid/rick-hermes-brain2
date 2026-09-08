/**
 * Terminology canon — spelling / capitalization / hyphenation.
 */
import type { BookBlueprint } from "./stage2-contracts";
import type { TerminologyEntry } from "./stage3-contracts";
import { baseMeta } from "./continuity";

function termEntry(
  bp: BookBlueprint,
  bookId: string,
  term: string,
  category: string,
): TerminologyEntry {
  return {
    ...baseMeta({
      prefix: "bterm",
      bookId,
      blueprintId: bp.id,
      source: bp.source,
      confidence: "HIGH",
    }),
    term,
    canonicalSpelling: term,
    category,
    capitalization: term,
    hyphenation: term.includes("-") ? "hyphenated" : "none",
    aliasesForbidden: [],
  };
}

export function buildTerminology(
  bp: BookBlueprint,
  bookId: string,
): TerminologyEntry[] {
  const terms: TerminologyEntry[] = [];
  const seen = new Set<string>();
  const add = (t: string, cat: string) => {
    const key = t.trim();
    if (!key || seen.has(key.toLowerCase())) return;
    seen.add(key.toLowerCase());
    terms.push(termEntry(bp, bookId, key, cat));
  };
  for (const c of bp.characters || []) add(c.workingName, "character");
  for (const s of bp.settings || []) add(s.location, "place");
  // Pull multi-word Title Case tokens from premise/hook as candidate tech/magic terms
  const blob = `${bp.premise} ${bp.hook} ${bp.workingTitle}`;
  for (const m of blob.matchAll(/\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)+)\b/g)) {
    add(m[1], "proper_noun");
  }
  return terms;
}

export function detectTerminologyDrift(
  entries: TerminologyEntry[],
  candidate: string,
): TerminologyEntry | null {
  const compact = candidate.replace(/[\s_-]/g, "").toLowerCase();
  for (const e of entries) {
    const canonCompact = e.canonicalSpelling.replace(/[\s_-]/g, "").toLowerCase();
    if (
      compact === canonCompact &&
      candidate !== e.canonicalSpelling
    ) {
      return e;
    }
  }
  return null;
}
