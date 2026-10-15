export const LOCAL_SITES_PROPOSALS_ROADMAP_ITEM = "income-local-sites-proposals";
export const LOCAL_SITES_PROPOSALS_SOURCE = "01 Human/Goals.md";

export type PricingTierId = "starter" | "standard" | "premium" | "monitor" | "care" | "plus";

export type SetupPricingTier = {
  id: "starter" | "standard" | "premium";
  label: string;
  setupUsd: number;
  /** websites.md 2B founding price (first 3 clients); Michael decides who gets it. */
  foundingSetupUsd?: number;
  summary: string;
  includes: string[];
};

export type CarePricingTier = {
  id: "monitor" | "care" | "plus";
  label: string;
  monthlyUsd: number;
  /** websites.md 2B founding care price, charged for `foundingMonths` months. */
  foundingMonthlyUsd?: number;
  foundingMonths?: number;
  summary: string;
  permittedUpdates: string;
  monitoring: string;
  maintenance: string;
};

export type PricingTestMatrix = {
  schemaVersion: 1;
  roadmapItem: string;
  taskId?: string;
  updatedAt: string;
  authorityNote: string;
  setupTiers: SetupPricingTier[];
  careTiers: CarePricingTier[];
  contractNote: string;
};

export type SenderProfile = {
  schemaVersion: 1;
  senderName: string;
  senderEmail: string;
  senderPhone: string;
  physicalAddressLines: string[];
  optOutLine: string;
};

export type OutreachTarget = {
  prospectId: string;
  recipientName: string;
  recipientEmail: string;
  siteObservation: string;
  recommendedSetupTierId: SetupPricingTier["id"];
  recommendedCareTierId: CarePricingTier["id"];
};

export type OutreachBatchSpec = {
  schemaVersion: 1;
  roadmapItem: string;
  batchId: string;
  status: "draft_for_michael_approval";
  sendPolicy: "michael_sends_manually_only";
  targets: OutreachTarget[];
};

export type CanSpamEmailDraft = {
  prospectId: string;
  to: string;
  subject: string;
  bodyPlain: string;
  canSpamChecks: {
    realSender: boolean;
    physicalAddress: boolean;
    optOutHonored: boolean;
    subjectNotMisleading: boolean;
  };
};

export type BuildProposalsResult = {
  status: "OK" | "FAIL";
  outputDir: string;
  batchId: string | null;
  built: string[];
  error?: string;
};
