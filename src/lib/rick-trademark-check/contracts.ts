/**
 * Trademark / brand-term screen for listing copy (not legal clearance).
 * roadmap_item=goal-trademark-check-on-titles-keywords-and-niches-us
 */

export const ROADMAP_ITEM = "goal-trademark-check-on-titles-keywords-and-niches-us";

export type TrademarkListSource = "uspto" | "etsy" | "amazon";

export type TrademarkCheckStatus = "PASS" | "REVIEW_REQUIRED" | "BLOCKED";

export type TrademarkField = "title" | "subtitle" | "niche" | "keyword";

export type TrademarkHit = {
  term: string;
  sources: TrademarkListSource[];
  field: TrademarkField;
  /** Keyword index when field is keyword */
  keywordIndex?: number;
  matchedIn: string;
};

export type ListingTrademarkCheckInput = {
  title: string;
  subtitle?: string | null;
  niche?: string | null;
  keywords?: string[];
  now?: Date;
};

export type ListingTrademarkCheckResult = {
  schemaVersion: 1;
  roadmapItem: typeof ROADMAP_ITEM;
  status: TrademarkCheckStatus;
  title: string;
  subtitle: string | null;
  niche: string | null;
  keywords: string[];
  matchedTerms: string[];
  hits: TrademarkHit[];
  sourcesChecked: TrademarkListSource[];
  listSnapshotDate: string;
  checkedAt: string;
  note: string;
  liveUsptoEnabled: false;
};
