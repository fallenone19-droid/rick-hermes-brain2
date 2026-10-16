import type { LocalCsSafety } from "./contracts.js";

export type FaqEntry = {
  id: string;
  question: string;
  answer: string;
  /** When true, answer must contain estimate/disclaimer language (validated). */
  mentionsPricing?: boolean;
};

export type PriceRangeEstimate = {
  service: string;
  rangeText: string;
  disclaimer: string;
};

export type EscalationRule = {
  id: string;
  trigger: "keyword" | "intent" | "always_after_hours";
  keywords?: string[];
  intent?: string;
  messageToVisitor: string;
  ownerNotificationHint: string;
};

export type FormFieldSpec = {
  id: string;
  label: string;
  type: "text" | "email" | "phone" | "textarea" | "select";
  required: boolean;
  options?: string[];
};

export type IntakeFlowSpec = {
  id: string;
  title: string;
  description: string;
  fields: FormFieldSpec[];
  successMessage: string;
};

export type FollowUpTemplate = {
  id: string;
  name: string;
  channel: "email" | "sms";
  subject?: string;
  bodyMarkdown: string;
  status: "DRAFT_NOT_SENT";
  triggersOn: ("lead_capture" | "quote_request" | "scheduling_request")[];
};

export type LocalCsClient = {
  clientId: string;
  displayName: string;
  trade: string;
  slug: string;
  serviceArea: string;
  hoursSummary: string;
  phoneDisplay: string;
  contactEmailPlaceholder: string;
  brand: {
    primary: string;
    accent: string;
    surface: string;
    text: string;
  };
  commercialTerms?: {
    setupFeeUsd?: number;
    monthlyCareFeeUsd?: number;
    foundingSetupFeeUsd?: number;
    foundingMonthlyCareFeeUsd?: number;
    note?: string;
  };
  disclosure: {
    shortLabel: string;
    bannerText: string;
    humanHandoffLine: string;
    noSensitiveDataLine: string;
  };
  faq: FaqEntry[];
  priceRanges: PriceRangeEstimate[];
  escalation: EscalationRule[];
  flows: {
    leadCapture: IntakeFlowSpec;
    quoteRequest: IntakeFlowSpec;
    scheduling: IntakeFlowSpec;
  };
  followUpTemplates: FollowUpTemplate[];
};

export type LocalCsClientsBundle = {
  schemaVersion: 1;
  roadmapItem: string;
  taskId?: string | null;
  updatedAt: string;
  clients: LocalCsClient[];
};

export type CompiledKnowledgePack = {
  schemaVersion: 1;
  roadmapItem: string;
  clientId: string;
  slug: string;
  safety: LocalCsSafety;
  business: {
    displayName: string;
    trade: string;
    serviceArea: string;
    hoursSummary: string;
    phoneDisplay: string;
  };
  disclosure: LocalCsClient["disclosure"];
  faq: FaqEntry[];
  priceRanges: PriceRangeEstimate[];
  escalation: EscalationRule[];
  flows: LocalCsClient["flows"];
  rateLimitPerMinute: number;
};

export type QualityCheckStatus = "PASS" | "FAIL";

export type QualityCheck = {
  status: QualityCheckStatus;
  checks: { id: string; pass: boolean; detail: string }[];
  checkedAt: string;
};

export type BuildLocalCsCoreResult = {
  status: "OK" | "QUALITY_FAIL" | "ERROR";
  outputDir: string;
  built: string[];
  quality: QualityCheck;
  error?: string;
};
