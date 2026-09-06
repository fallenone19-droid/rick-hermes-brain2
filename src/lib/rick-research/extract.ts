import type { CollectedDoc, ExtractedSignal } from "@/lib/rick-research/types";
import { credibilityWeight } from "@/lib/rick-research/credibility";

const KEYWORD_PATTERNS: Array<{ key: string; re: RegExp }> = [
  { key: "demand", re: /\b(demand|popular|search interest|audience|parents? want)\b/i },
  { key: "competition", re: /\b(competition|crowded|saturated|many creators|oversupply)\b/i },
  { key: "monetization", re: /\b(monetiz|rpm|affiliate|subscription|etsy|course|ebook|pricing)\b/i },
  { key: "repeatability", re: /\b(series|template|repeatable|format|evergreen)\b/i },
  { key: "ip_potential", re: /\b(character|franchise|brand|ip|merch|spin-?off)\b/i },
  { key: "kids_policy", re: /\b(coppa|youtube kids|made for kids|policy|advertis)\b/i },
  { key: "production_cost", re: /\b(illustrat|production|cost|time-consuming|expensive|cheap|low effort)\b/i },
  { key: "book_spinoff", re: /\b(picture book|storybook|kindle|kdp|print)\b/i },
];

/** Extract structured signals from collected docs (heuristic, no LLM). */
export function extractSignals(docs: CollectedDoc[]): ExtractedSignal[] {
  const signals: ExtractedSignal[] = [];
  for (const doc of docs) {
    const weight = credibilityWeight(doc.sourceId);
    for (const { key, re } of KEYWORD_PATTERNS) {
      const match = doc.text.match(re);
      if (!match) continue;
      const idx = match.index ?? 0;
      const snippet = doc.text.slice(Math.max(0, idx - 40), idx + 120).trim();
      signals.push({
        key,
        value: snippet || match[0],
        sourceId: doc.sourceId,
        confidence: Math.min(1, 0.35 + weight * 0.55),
      });
    }
    // Title-level niche hint
    if (doc.title.trim()) {
      signals.push({
        key: "source_title",
        value: doc.title.trim(),
        sourceId: doc.sourceId,
        confidence: weight * 0.5,
      });
    }
  }
  return signals;
}

/** Collapse duplicate keys keeping highest-confidence evidence. */
export function identifyPatterns(
  signals: ExtractedSignal[],
): Array<{ pattern: string; evidence: ExtractedSignal[]; strength: number }> {
  const byKey = new Map<string, ExtractedSignal[]>();
  for (const s of signals) {
    const list = byKey.get(s.key) ?? [];
    list.push(s);
    byKey.set(s.key, list);
  }
  const patterns: Array<{
    pattern: string;
    evidence: ExtractedSignal[];
    strength: number;
  }> = [];
  for (const [key, evidence] of byKey) {
    if (key === "source_title") continue;
    const strength =
      evidence.reduce((sum, e) => sum + e.confidence, 0) /
      Math.max(1, evidence.length);
    patterns.push({ pattern: key, evidence, strength });
  }
  return patterns.sort((a, b) => b.strength - a.strength);
}
