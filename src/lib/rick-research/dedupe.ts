import type { CollectedDoc } from "@/lib/rick-research/types";

/** Drop empty/failed docs and near-duplicate texts. */
export function dedupeDocs(docs: CollectedDoc[]): CollectedDoc[] {
  const seen = new Set<string>();
  const out: CollectedDoc[] = [];
  for (const doc of docs) {
    if (!doc.ok || !doc.text.trim()) continue;
    const key = normalizeKey(doc.text);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(doc);
  }
  return out;
}

function normalizeKey(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim().slice(0, 280);
}
