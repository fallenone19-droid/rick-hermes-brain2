/**
 * OpenAI Supervisor buyer lens — "would this get good reviews?"
 * roadmap_item=goal-supervisor-openai-reviews-it-as-a-buyer-would-wo
 *
 * Live OpenAI buyer review ships switched OFF unless RICK_BUYER_SUPERVISOR_LIVE=1.
 */

import type { ProductFacts } from "@/lib/rick-product-quality/bars";

export const ROADMAP_ITEM =
  "goal-supervisor-openai-reviews-it-as-a-buyer-would-wo";

export type BuyerSupervisorVerdict = "APPROVE" | "REVISE" | "DROP";

export type BuyerRubricCheckId =
  | "clarity"
  | "scope"
  | "platform_policy"
  | "trademark"
  | "assets"
  | "ai_disclosure"
  | "downloads"
  | "reviews_honesty"
  | "buyer_bar";

export type BuyerRubricCheck = {
  id: BuyerRubricCheckId;
  pass: boolean;
  detail: string;
};

export type BuyerListingReviewInput = {
  productId: string;
  title: string;
  descriptionLines: string[];
  tags: string[];
  whatsNotIncluded?: string[];
  fileTypes?: string[];
  aiDisclosure?: string | null;
  assetProvenanceNote?: string | null;
  niche?: string | null;
  /** When set, drives platform-policy pre-submit rules (defaults to Etsy). */
  platform?:
    | "youtube"
    | "amazon_kdp"
    | "etsy"
    | "tiktok"
    | "meta_reels"
    | "merch_pod"
    | "apple_app_store"
    | "google_play"
    | "clipping";
  /** When set, hard buyer bars from `rick-product-quality` must pass for APPROVE. */
  productFacts?: ProductFacts | null;
  /**
   * The folder a buyer would receive. When set (with productType) the review OPENS the files and builds the
   * product facts itself, ignoring any facts typed in by the pipeline.
   */
  productDir?: string | null;
  productType?: ProductFacts["type"] | null;
  /** Pipelines may pass the puzzle count from their manifest; it is capped by the real page count. */
  manifestPuzzleCount?: number | null;
  /**
   * Judge the listing TEXT only (no product to open). The result then says so and can never be read as a product
   * approval. Used by the evals, which grade a model's listing copy.
   */
  copyOnly?: boolean;
  now?: Date;
};

export type BuyerDeterministicResult = {
  schemaVersion: 1;
  roadmapItem: typeof ROADMAP_ITEM;
  productId: string;
  title: string;
  checks: BuyerRubricCheck[];
  trademarkStatus: "PASS" | "REVIEW_REQUIRED" | "BLOCKED";
  suggestedVerdict: BuyerSupervisorVerdict;
  /** "product" = the real files were opened. "copy_only" = text only; not a product approval. */
  basis: "product" | "copy_only" | "nothing_inspected";
  shopperConcerns: string[];
  requiredFixes: string[];
  contentHash: string;
  evaluatedAt: string;
  note: string;
};

export type BuyerSupervisorReviewResult = {
  schemaVersion: 1;
  roadmapItem: typeof ROADMAP_ITEM;
  productId: string;
  verdict: BuyerSupervisorVerdict;
  summary: string;
  shopperConcerns: string[];
  requiredFixes: string[];
  deterministic: BuyerDeterministicResult;
  reviewId: string;
  provider: "fixture-buyer-supervisor" | "openai-buyer-supervisor" | "deterministic-only";
  model: string;
  contentHash: string;
  reviewedAt: string;
  liveOpenAiEnabled: boolean;
};
