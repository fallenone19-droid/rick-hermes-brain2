/**
 * Kids worksheets & activity printables — Etsy + Teachers Pay Teachers draft packages.
 * Draft only — live listing / upload remain DISABLED.
 */
export const KIDS_PRINTABLES_PIPELINE_SCHEMA =
  "rick_kids_printables_pipeline_v1" as const;

export const ROADMAP_ITEM = "michael-income-kids-printables-f12412" as const;

export const MARKETPLACE_SAFETY = {
  liveList: "DISABLED" as const,
  etsyPublish: "DISABLED" as const,
  tptUpload: "DISABLED" as const,
  retailerWrites: "DISABLED" as const,
};

export const A4_POINTS = { width: 595, height: 842 } as const;

/** US Letter at 72 dpi */
export const PAGE_POINTS = { width: 612, height: 792 } as const;

export type ArtProvenance =
  | "self_made"
  | "licensed"
  | "ollama_local"
  | "fixture";

export type BlockedArtProvider =
  | "openai"
  | "anthropic"
  | "midjourney"
  | "dalle"
  | "premium_cloud"
  | "cursor_cloud_image";

/** Pipeline 1 — structured worksheet pages (trace, count, match). */
export type WorksheetPageKind = "counting" | "tracing" | "matching" | "letter_match";

/** Pipeline 2 — activity pages (maze, connect, spot-difference style). */
export type ActivityPageKind = "maze" | "connect_dots" | "spot_pair";

export type PrintablePageAsset = {
  pageNumber: number;
  pipeline: "worksheet" | "activity" | "answer_key";
  kind: WorksheetPageKind | ActivityPageKind | "answer_key";
  provenance: ArtProvenance;
  provider?: string | null;
  model?: string | null;
  svgRelPath: string;
  contentSha256: string;
  /** True only if the page's own code checks passed (maze solvable, one matching pair, ...). */
  verified: boolean;
  verification: string;
};

export type TrademarkCheckStatus = "PASS" | "REVIEW_REQUIRED" | "BLOCKED";

export type TrademarkCheck = {
  status: TrademarkCheckStatus;
  title: string;
  subtitle?: string | null;
  matchedTerms: string[];
  checkedAt: string;
  note: string;
};

export type QualityCheckStatus = "PASS" | "FAIL";

export type QualityCheck = {
  status: QualityCheckStatus;
  checks: { id: string; pass: boolean; detail: string }[];
  checkedAt: string;
};

export type MarketplaceAiDisclosure = {
  schemaVersion: 1;
  aiGeneratedImages: boolean;
  aiGeneratedText: boolean;
  humanEdited: boolean;
  productionArtPolicy: "local_or_licensed_only";
  etsyStatement: string;
  tptStatement: string;
  recordedAt: string;
};

export type EtsyListingDraft = {
  schemaVersion: 1;
  platform: "etsy";
  title: string;
  description: string;
  tags: string[];
  suggestedPriceUsd: number;
  digitalDelivery: true;
  status: "DRAFT_NOT_LISTED";
};

export type TptListingDraft = {
  schemaVersion: 1;
  platform: "teachers_pay_teachers";
  title: string;
  description: string;
  gradeBands: string[];
  subjectTags: string[];
  suggestedPriceUsd: number;
  status: "DRAFT_NOT_LISTED";
};

export type KidsPrintableDraft = {
  schemaVersion: 1;
  draftId: string;
  theme: string;
  title: string;
  subtitle?: string | null;
  worksheetPageCount: number;
  activityPageCount: number;
  pages: PrintablePageAsset[];
  printablePdfRelPath: string;
  /** The same pages on A4 paper (centred, not stretched). Teachers and Etsy buyers outside the US print on A4. */
  printablePdfA4RelPath: string;
  coverPreviewPdfRelPath: string;
  /** Back panel, spine and front on one page. */
  coverWrapPdfRelPath: string;
  etsyListingRelPath: string;
  tptListingRelPath: string;
  trademark: TrademarkCheck;
  quality: QualityCheck;
  aiDisclosure: MarketplaceAiDisclosure;
  safety: typeof MARKETPLACE_SAFETY;
  gateId: string;
  createdAt: string;
};

export type KidsPrintablesPipelineRun = {
  schemaVersion: 1;
  kind: typeof KIDS_PRINTABLES_PIPELINE_SCHEMA;
  runId: string;
  roadmapItem: typeof ROADMAP_ITEM;
  taskId?: string | null;
  draftCount: number;
  drafts: KidsPrintableDraft[];
  batchId: string;
  batchMemberGateIds: string[];
  outputRootRel: string;
  safety: typeof MARKETPLACE_SAFETY;
  listAttempted: false;
  createdAt: string;
};

/** A sellable printable pack needs real bulk: below this the draft fails its quality check. */
export const KIDS_MIN_PACK_PAGES = 12 as const;
export const KIDS_MIN_WORKSHEET_PAGES = 5 as const;
export const KIDS_MIN_ACTIVITY_PAGES = 4 as const;

export type DefaultPackSpec = {
  theme: string;
  title: string;
  subtitle?: string;
  worksheetPages: number;
  activityPages: number;
};

export const DEFAULT_DRAFT_PACKS: readonly DefaultPackSpec[] = [
  {
    theme: "calm_counting",
    title: "Calm Counting Worksheets Pack",
    subtitle: "Numbers 1–10 for little learners",
    worksheetPages: 7,
    activityPages: 5,
  },
  {
    theme: "letter_friends",
    title: "Letter Friends Trace & Play",
    subtitle: "Tracing plus maze activities",
    worksheetPages: 6,
    activityPages: 6,
  },
  {
    theme: "nature_explorers",
    title: "Nature Explorers Printable Activities",
    subtitle: "Matching and connect-the-dots",
    worksheetPages: 5,
    activityPages: 7,
  },
] as const;
