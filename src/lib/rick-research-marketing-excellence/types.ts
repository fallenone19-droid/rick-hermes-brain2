import type { MarketingPlatform } from "./contracts";

export type EvidenceKind = "fact" | "opinion";

export type EvidenceRef = {
  source: string;
  checked: string;
  kind: EvidenceKind;
};

export type TrendRadarItem = {
  id: string;
  platform: MarketingPlatform | "cross_platform";
  headline: string;
  whyItMatters: string;
  cheapTry: string;
  evidence: EvidenceRef[];
};

export type TrendRadarReport = {
  kind: string;
  roadmap_item: string;
  weekId: string;
  generatedAt: string;
  items: TrendRadarItem[];
  note: string;
};

export type TeardownCompetitorSlot = {
  rank: number;
  label: string;
  hook: string;
  coverNotes: string;
  priceNotes: string;
  pacingNotes: string;
  tagsVisible: string;
  postingCadence: string;
  reviewThemes: string;
  differentiator: string;
  evidence: EvidenceRef[];
  whyTheyWin: string;
};

export type CompetitorTeardown = {
  kind: string;
  roadmap_item: string;
  nicheId: string;
  nicheLabel: string;
  platform: MarketingPlatform;
  pickedAt: string;
  pickMethod: string;
  competitors: TeardownCompetitorSlot[];
  patternSummary: string;
  templateFromTeardown: string;
  reCheckBy: string;
};

export type PostMetricLine = {
  recordedAt: string;
  postId: string;
  platform: MarketingPlatform;
  nicheId: string;
  title: string;
  views: number | null;
  clicks: number | null;
  sales: number | null;
  conversionRate: number | null;
  notes: string;
  lesson: string;
};

export type WeeklyMarketingScorecard = {
  kind: string;
  roadmap_item: string;
  weekId: string;
  generatedAt: string;
  postsTracked: number;
  medianViews: number | null;
  previousMonthMedianViews: number | null;
  beatPreviousMonthMedian: boolean | null;
  wins: string[];
  flops: string[];
  rulesLearned: string[];
  label: string;
};
