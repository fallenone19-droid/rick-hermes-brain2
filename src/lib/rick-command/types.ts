/** Phase 15 — Rick Command Center types */

export type CommandDomain =
  | "etsy"
  | "youtube"
  | "books"
  | "apps"
  | "businesses"
  | "websites"
  | "research"
  | "ailab"
  | "learn"
  | "hybrid"
  | "autonomy";

export type ProjectStatus = "active" | "paused" | "blocked" | "done";

export type CommandProject = {
  id: string;
  name: string;
  domain: CommandDomain;
  status: ProjectStatus;
  summary: string;
  nextStep: string;
  confidence: "low" | "medium" | "high";
  inventedMetrics: false;
  updatedAt: string;
};

export type MarketIntelItem = {
  id: string;
  niche: string;
  signal: string;
  source: string;
  confidence: "low" | "medium" | "high";
  inventedMetrics: false;
  createdAt: string;
};

export type CommandRecommendation = {
  id: string;
  projectId?: string;
  title: string;
  rationale: string[];
  priority: "high" | "medium" | "low";
  inventedMetrics: false;
  createdAt: string;
};

export type CommandBrief = {
  id: string;
  generatedAt: string;
  headline: string;
  lines: string[];
  projectCount: number;
  intelCount: number;
  recommendationCount: number;
  inventedMetricsForbidden: true;
};

export type CommandPolicy = {
  id: string;
  title: string;
  rules: string[];
};

export type CommandSnapshot = {
  projectCount: number;
  activeCount: number;
  intelCount: number;
  recommendationCount: number;
  briefCount: number;
  inventedMetricsForbidden: true;
  lastBriefAt?: string;
};
