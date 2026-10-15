import type { MarkTermEntry } from "./lists";
import type { TrademarkField, TrademarkHit, TrademarkListSource } from "./contracts";

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** True when `term` appears in `text` (multi-word substring; single-word uses boundaries). */
export function termAppearsIn(text: string, term: string): boolean {
  const hay = text.toLowerCase();
  const t = term.toLowerCase().trim();
  if (!t) return false;
  if (t.includes(" ")) {
    return hay.includes(t);
  }
  return new RegExp(`\\b${escapeRegex(t)}\\b`, "i").test(hay);
}

export function findHitsInText(
  text: string,
  field: TrademarkField,
  entries: MarkTermEntry[],
  keywordIndex?: number,
): TrademarkHit[] {
  const hits: TrademarkHit[] = [];
  if (!text.trim()) return hits;
  for (const entry of entries) {
    if (!termAppearsIn(text, entry.term)) continue;
    hits.push({
      term: entry.term,
      sources: [...entry.sources],
      field,
      keywordIndex,
      matchedIn: text,
    });
  }
  return hits;
}

export function mergeHits(hits: TrademarkHit[]): TrademarkHit[] {
  const byKey = new Map<string, TrademarkHit>();
  for (const h of hits) {
    const key = `${h.field}|${h.keywordIndex ?? ""}|${h.term}`;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, { ...h, sources: [...h.sources] });
      continue;
    }
    const sources = new Set<TrademarkListSource>([
      ...existing.sources,
      ...h.sources,
    ]);
    existing.sources = [...sources];
  }
  return [...byKey.values()].sort((a, b) =>
    a.term.localeCompare(b.term) || a.field.localeCompare(b.field),
  );
}

export function uniqueMatchedTerms(hits: TrademarkHit[]): string[] {
  const terms = new Set<string>();
  for (const h of hits) terms.add(h.term);
  return [...terms].sort((a, b) => a.localeCompare(b));
}
