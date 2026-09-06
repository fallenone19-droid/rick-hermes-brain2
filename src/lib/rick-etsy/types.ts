/** Phase 8 — Etsy Business Engine types */

export type EtsyStage =
  | "research"
  | "evaluate"
  | "design"
  | "create"
  | "mockups"
  | "listing"
  | "seo"
  | "marketing"
  | "publish"
  | "monitor"
  | "improve";

export type EtsyResearch = {
  niche: string;
  demandSignals: string[];
  competitionNotes: string[];
  sources: string[];
  confidence: "low" | "medium" | "high";
};

export type EtsyEvaluation = {
  longTermScore: number;
  demand: string;
  competition: string;
  productionCost: string;
  repeatability: string;
  recommendation: string;
  goNoGo: "go" | "caution" | "no-go";
};

export type EtsyDesign = {
  productName: string;
  concept: string;
  differentiators: string[];
  materials: string[];
  variants: string[];
};

export type EtsyCreatePlan = {
  productionSteps: string[];
  toolsNeeded: string[];
  qualityChecks: string[];
};

export type EtsyMockups = {
  shots: string[];
  lifestyleScenes: string[];
  notes: string[];
};

export type EtsyListing = {
  title: string;
  descriptionOutline: string[];
  tags: string[];
  priceBand: string;
  shippingNotes: string;
};

export type EtsySeo = {
  primaryKeywords: string[];
  secondaryKeywords: string[];
  titleHints: string[];
  attributeHints: string[];
};

export type EtsyMarketing = {
  channels: string[];
  angles: string[];
  firstWeekPlan: string[];
};

export type EtsyPublishPlan = {
  checklist: Array<{ id: string; label: string; done: boolean; required: boolean }>;
  readyToPublish: boolean;
  requiresMichaelL3: true;
};

export type EtsyMonitorPlan = {
  metrics: string[];
  cadence: string;
  alertRules: string[];
};

export type EtsyImprovePlan = {
  experiments: string[];
  learningsHook: string;
  nextActions: string[];
};

export type EtsyProject = {
  id: string;
  stage: EtsyStage;
  seedIdea: string;
  lane?: string;
  research?: EtsyResearch;
  evaluation?: EtsyEvaluation;
  design?: EtsyDesign;
  createPlan?: EtsyCreatePlan;
  mockups?: EtsyMockups;
  listing?: EtsyListing;
  seo?: EtsySeo;
  marketing?: EtsyMarketing;
  publish?: EtsyPublishPlan;
  monitor?: EtsyMonitorPlan;
  improve?: EtsyImprovePlan;
  createdAt: string;
  updatedAt: string;
};
