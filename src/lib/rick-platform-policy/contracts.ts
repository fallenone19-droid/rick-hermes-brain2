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
  /** Facts about the submission; the check turns them into signals (see facts.ts). */
  facts?: import("./facts").SubmissionFacts;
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

/** One official rule page, fetched and compared with the last time we looked. */
export type PolicyPageCheck = {
  url: string;
  ruleIds: string[];
  /** FIRST_SEEN: no earlier copy to compare. UNCHANGED/CHANGED: text hash against the last run. UNREADABLE: blocked, error or nearly empty. UNSTABLE: two fetches a moment apart gave different text (ads, timestamps, tokens), so the page cannot be compared; a person must re-read it. */
  status: "FIRST_SEEN" | "UNCHANGED" | "CHANGED" | "UNREADABLE" | "UNSTABLE";
  textHash: string | null;
  chars: number;
  fetchedAt: string;
};

export type PlatformPolicyWatchReport = {
  schemaVersion: 1;
  roadmapItem: typeof ROADMAP_ITEM;
  ranAt: string;
  /** When a LIVE pass last really fetched at least one page. Fixture passes and passes with no network carry it forward unchanged. */
  lastLiveAt?: string | null;
  /** When a live pass last TRIED (even if every page was blocked): the weekly check does not retry a failed attempt for 6 hours. */
  lastAttemptAt?: string | null;
  mode: "fixture" | "live";
  catalogId: string;
  rulesTotal: number;
  staleCount: number;
  dueForRecheck: string[];
  staleRuleIds: string[];
  platforms: PlatformId[];
  /** Live mode only: what was really fetched and compared. Empty in fixture mode (nothing is fetched). */
  pageChecks: PolicyPageCheck[];
  /** Rules whose source page text changed and that nobody has re-read yet. Stays here, run after run, until a person bumps the rule's dateChecked. */
  changedRuleIds: string[];
  pendingReview: { ruleId: string; since: string }[];
  skillNoteWritten: boolean;
  statePath: string | null;
  note: string;
};
