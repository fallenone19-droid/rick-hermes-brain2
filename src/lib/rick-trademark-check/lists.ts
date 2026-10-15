import markTerms from "./data/mark-terms-v1.json";
import type { TrademarkListSource } from "./contracts";

export type MarkTermEntry = {
  term: string;
  sources: TrademarkListSource[];
};

export type MarkTermsBundle = {
  schemaVersion: number;
  snapshotDate: string;
  note: string;
  entries: MarkTermEntry[];
};

let cached: MarkTermsBundle | null = null;

export function loadMarkTermsBundle(): MarkTermsBundle {
  if (!cached) {
    cached = markTerms as MarkTermsBundle;
  }
  return cached;
}

export function allListSources(): TrademarkListSource[] {
  return ["uspto", "etsy", "amazon"];
}
