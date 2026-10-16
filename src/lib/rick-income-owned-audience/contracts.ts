/**
 * Owned email list + newsletter drafts (extends income-newsletter-draft).
 * ESP sync, send, and live signup pages stay DISABLED until Michael's gate.
 */
export const OWNED_AUDIENCE_SCHEMA = "rick_income_owned_audience_v1" as const;

export const ROADMAP_ITEM = "michael-income-owned-audience-2caff8" as const;

/** Base newsletter-draft roadmap id (extended here, not re-implemented elsewhere). */
export const NEWSLETTER_DRAFT_ROADMAP_ITEM = "income-newsletter-draft" as const;

export const OWNED_AUDIENCE_CTA_MARKER = "owned-audience-cta-v1" as const;

export const OWNED_AUDIENCE_SAFETY = {
  espSync: "DISABLED" as const,
  sendNewsletter: "DISABLED" as const,
  liveSignupPage: "DISABLED" as const,
  importBuyerEmails: "DISABLED" as const,
};

export type SignupUrlKind = "FIXTURE" | "LIVE";

export type OwnedAudienceListSpec = {
  schemaVersion: 1;
  listId: string;
  displayName: string;
  signupUrl: string;
  signupUrlKind: SignupUrlKind;
  doubleOptIn: boolean;
  physicalAddressPlaceholder: string;
  ctaMarker: typeof OWNED_AUDIENCE_CTA_MARKER;
  safety: typeof OWNED_AUDIENCE_SAFETY;
};

export const DEFAULT_FIXTURE_LIST: OwnedAudienceListSpec = {
  schemaVersion: 1,
  listId: "rick_primary_fixture",
  displayName: "Runelock builder updates (fixture)",
  signupUrl: "https://example.invalid/rick-owned-audience-signup-fixture",
  signupUrlKind: "FIXTURE",
  doubleOptIn: true,
  physicalAddressPlaceholder: "[Michael's CAN-SPAM postal address — set before live send]",
  ctaMarker: OWNED_AUDIENCE_CTA_MARKER,
  safety: OWNED_AUDIENCE_SAFETY,
};

export type IncomeProductKind =
  | "kids_printables"
  | "etsy_gate"
  | "kids_puzzle_template"
  | "activity_book"
  | "local_site_demo"
  | "local_site_proposal";

export type ProductCtaRegistryEntry = {
  productKind: IncomeProductKind;
  productId: string;
  title: string;
  mustIncludeListCta: true;
};

export type NewsletterIssueDraft = {
  schemaVersion: 1;
  issueNumber: number;
  subject: string;
  previewText: string;
  markdown: string;
  listId: string;
  safety: typeof OWNED_AUDIENCE_SAFETY;
  status: "DRAFT_NOT_SENT";
  createdAt: string;
};

export type ProductCtaAuditRow = {
  productKind: IncomeProductKind;
  productId: string;
  pass: boolean;
  detail: string;
};

export type OwnedAudienceBootstrapRun = {
  schemaVersion: 1;
  kind: typeof OWNED_AUDIENCE_SCHEMA;
  runId: string;
  roadmapItem: typeof ROADMAP_ITEM;
  newsletterDraftRoadmapItem: typeof NEWSLETTER_DRAFT_ROADMAP_ITEM;
  taskId?: string | null;
  list: OwnedAudienceListSpec;
  newsletterIssues: NewsletterIssueDraft[];
  productRegistry: ProductCtaRegistryEntry[];
  ctaAudit: ProductCtaAuditRow[];
  ctaAuditPass: boolean;
  outputRootRel: string;
  safety: typeof OWNED_AUDIENCE_SAFETY;
  createdAt: string;
};
