/**
 * Platform policy catalog + pre-submit compliance (not legal advice).
 * roadmap_item=michael-rick-platform-policy-watch-054eb7
 */

export const ROADMAP_ITEM = "michael-rick-platform-policy-watch-054eb7";

export type PlatformId =
  | "youtube"
  | "amazon_kdp"
  | "etsy"
  | "tiktok"
  | "meta_reels"
  | "merch_pod"
  | "apple_app_store"
  | "google_play"
  | "clipping";

export type PolicyConfidence = "high" | "medium" | "low" | "single_source";

export type PolicyRuleStatus = "CURRENT" | "STALE" | "CHANGED";

export type PolicyCatalogRule = {
  id: string;
  platform: PlatformId;
  summary: string;
  source: string;
  dateChecked: string;
  confidence: PolicyConfidence;
  recheckDays: number;
  /** Human-readable; enforced via signals and text heuristics in check.ts */
  preSubmit?: {
    blockSignals?: string[];
    reviewSignals?: string[];
    blockPatterns?: string[];
    reviewPatterns?: string[];
  };
};

export type PolicyCatalog = {
  schemaVersion: 1;
  catalogId: string;
  snapshotDate: string;
  rules: PolicyCatalogRule[];
};

export type PlatformPolicyCheckStatus = "PASS" | "REVIEW_REQUIRED" | "BLOCKED";

export type PlatformPolicyHit = {
  ruleId: string;
  platform: PlatformId;
  severity: "block" | "review";
  summary: string;
  matched: string;
};

export type PlatformPolicyPreSubmitInput = {
  platform: PlatformId;
  title: string;
  description?: string;
  tags?: string[];
  /** Explicit product signals (template farm, AI persona niche, etc.) */
  signals?: string[];
  usesAiContent?: boolean;
  aiDisclosurePresent?: boolean;
  /** Must never be true — evading limits is always blocked */
  multipleAccountsToEvadeLimits?: boolean;
  now?: Date;
};

export type PlatformPolicyPreSubmitResult = {
  schemaVersion: 1;
  roadmapItem: typeof ROADMAP_ITEM;
  platform: PlatformId;
  status: PlatformPolicyCheckStatus;
  catalogId: string;
  catalogSnapshotDate: string;
  checkedAt: string;
  hits: PlatformPolicyHit[];
  staleRuleIds: string[];
  note: string;
};

export type PlatformPolicyWatchReport = {
  schemaVersion: 1;
  roadmapItem: typeof ROADMAP_ITEM;
  ranAt: string;
  mode: "fixture" | "live";
  catalogId: string;
  rulesTotal: number;
  staleCount: number;
  dueForRecheck: string[];
  staleRuleIds: string[];
  platforms: PlatformId[];
  skillNoteWritten: boolean;
  statePath: string | null;
  note: string;
};
