import type { MarkTermEntry } from "./lists";
import type { TrademarkField, TrademarkHit, TrademarkListSource } from "./contracts";

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Text as a screen should read it: lower case, accents removed (Pokémon = pokemon), symbols and punctuation turned into spaces,
 * possessives joined (Disney's = disneys), spaces collapsed.
 */
export function normalizeForScreen(text: string): string {
  return String(text ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['\u2019]s\b/g, "s")
    .replace(/[\u2122\u00ae\u00a9]/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/**
 * Dictionary words that are also marks. They match only as a whole word (or with a plural s), so "marvelous" and "frozen" inside
 * other words do not trip the screen, while a distinctive coined mark such as "disney" also catches "Disneyland" and "DisneyPlus".
 */
const WHOLE_WORD_ONLY = new Set(["frozen", "marvel", "yeti", "nike", "lego", "bluey", "xerox", "velcro", "crocs", "yankees"]);

/** True when `term` appears in `text`. Accents, punctuation, spacing and compound forms are handled (see normalizeForScreen). */
export function termAppearsIn(text: string, term: string): boolean {
  const hay = normalizeForScreen(text);
  const t = normalizeForScreen(term);
  if (!t || !hay) return false;
  if (t.includes(" ")) {
    // "mickey mouse" also as mickey-mouse (already spaced) and MickeyMouse (spaces removed).
    return ` ${hay} `.includes(` ${t} `) || hay.replace(/ /g, "").includes(t.replace(/ /g, ""));
  }
  // A coined mark (5+ letters, not a dictionary word) matches at the start of any word: disney -> disneyland, pokemon -> pokemongo.
  const prefixOk = t.length >= 5 && !WHOLE_WORD_ONLY.has(t);
  return new RegExp(`(^| )${escapeRegex(t)}${prefixOk ? "[a-z0-9]*" : "s?"}( |$)`).test(hay);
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
