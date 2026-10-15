/**
 * Etsy digital + printable draft pipeline — contracts.
 * Listing drafts only — live Etsy publish remains DISABLED until human Approve.
 */
export const ETSY_GATE_PIPELINE_SCHEMA = "rick_income_etsy_gate_v1" as const;

export const ROADMAP_ITEM = "income-etsy-gate" as const;

export const ETSY_DRAFT_COUNT = 3;

export const ETSY_SAFETY = {
  livePublish: "DISABLED" as const,
  liveListingCreate: "DISABLED" as const,
  shopWrites: "DISABLED" as const,
  adSpend: "DISABLED" as const,
};

export type EtsyProductFormat = "digital_download" | "printable_pdf";

export type ContentProvenance = "self_made" | "fixture";

export type EtsyListingDraft = {
  title: string;
  descriptionOutline: string[];
  tags: string[];
  priceBand: string;
  format: EtsyProductFormat;
  shippingNotes: string;
};

export type EtsyProductFile = {
  relPath: string;
  mime: string;
  contentSha256: string;
  byteLength: number;
  provenance: ContentProvenance;
};

export type EtsyDraftMockupPlan = {
  shots: string[];
  notes: string[];
};

export type EtsyDigitalDraft = {
  schemaVersion: 1;
  draftId: string;
  nicheKey: string;
  format: EtsyProductFormat;
  title: string;
  subtitle?: string | null;
  listing: EtsyListingDraft;
  productFiles: EtsyProductFile[];
  mockups: EtsyDraftMockupPlan;
  safety: typeof ETSY_SAFETY;
  gateId: string;
  humanReviewStatus: "PENDING";
  createdAt: string;
};

export type EtsyGatePipelineRun = {
  schemaVersion: 1;
  kind: typeof ETSY_GATE_PIPELINE_SCHEMA;
  runId: string;
  roadmapItem: typeof ROADMAP_ITEM;
  taskId?: string | null;
  draftCount: number;
  drafts: EtsyDigitalDraft[];
  batchId: string;
  batchMemberGateIds: string[];
  outputRootRel: string;
  safety: typeof ETSY_SAFETY;
  publishAttempted: false;
  createdAt: string;
};

export type DefaultEtsyDraftSpec = {
  nicheKey: string;
  format: EtsyProductFormat;
  title: string;
  subtitle?: string;
  listing: Omit<EtsyListingDraft, "format">;
  productFileBasenames: string[];
};

export const DEFAULT_ETSY_DRAFT_SPECS: readonly DefaultEtsyDraftSpec[] = [
  {
    nicheKey: "seller_fee_profit_sheet",
    format: "digital_download",
    title: "Etsy Order Fee & Profit Tracker",
    subtitle: "Draft — spreadsheet for fees, shipping, and net per order",
    listing: {
      title: "Etsy Order Fee & Profit Tracker | Seller Spreadsheet Digital Download",
      descriptionOutline: [
        "Track fees, shipping, and net profit per Etsy order",
        "For solo sellers and small shops",
        "Includes example rows and formula notes (open in Excel or Google Sheets)",
        "Instant digital download — no physical item shipped",
      ],
      tags: [
        "etsy seller",
        "profit tracker",
        "fee calculator",
        "spreadsheet",
        "digital download",
        "small business",
        "craft business",
        "bookkeeping",
        "order log",
        "seller tools",
        "instant download",
        "excel",
        "google sheets",
      ],
      priceBand: "Fixture $9.99–$14.99 — set after Michael approves draft",
      shippingNotes: "Digital: instant download after purchase.",
    },
    productFileBasenames: ["etsy-fee-profit-tracker.csv", "README.txt"],
  },
  {
    nicheKey: "listing_experiment_log",
    format: "digital_download",
    title: "Etsy Listing Experiment Log",
    subtitle: "Draft — A/B log, keywords, and weekly metrics notes",
    listing: {
      title: "Etsy Listing Experiment Log | SEO & A/B Tracker Digital Download",
      descriptionOutline: [
        "Log listing changes and what you measured",
        "Keyword column + hypothesis + result fields",
        "Pairs with fee tracker — not a generic budget planner",
        "Instant digital download",
      ],
      tags: [
        "etsy seo",
        "listing optimization",
        "seller spreadsheet",
        "keyword tracker",
        "digital download",
        "shop analytics",
        "experiment log",
        "etsy tips",
        "instant download",
        "small business",
        "craft seller",
        "workbook",
      ],
      priceBand: "Fixture $9.99–$14.99 — set after Michael approves draft",
      shippingNotes: "Digital: instant download.",
    },
    productFileBasenames: ["listing-experiment-log.csv", "README.txt"],
  },
  {
    nicheKey: "printable_punch_list",
    format: "printable_pdf",
    title: "Home Project Punch-List Planner",
    subtitle: "Draft — printable PDF worksheets (letter size)",
    listing: {
      title: "Home Project Punch-List Planner Printable PDF | Room-by-Room Checklist",
      descriptionOutline: [
        "Printable punch-list pages for renovations and move-ins",
        "Room sections + materials + done checkbox",
        "Print at home on US Letter — no bleed required for draft",
        "Personal use license in README (Michael reviews before publish)",
      ],
      tags: [
        "printable planner",
        "punch list",
        "home renovation",
        "checklist",
        "pdf download",
        "instant download",
        "room planner",
        "contractor helper",
        "diy home",
        "printable pdf",
        "organizer",
        "house project",
      ],
      priceBand: "Fixture $4.99–$9.99 — set after Michael approves draft",
      shippingNotes: "Digital printable PDF — customer prints at home.",
    },
    productFileBasenames: ["punch-list-planner.md", "LICENSE.txt", "README.txt"],
  },
] as const;
