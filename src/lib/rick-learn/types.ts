/** Phase 14 — Learn from results types */

export type LearnDomain =
  | "etsy"
  | "youtube"
  | "books"
  | "apps"
  | "businesses";

export type LearnOutcome = "success" | "partial" | "fail" | "unknown";

export type LearnRecord = {
  id: string;
  domain: LearnDomain;
  action: string;
  result: string;
  outcome?: LearnOutcome;
  metrics?: Record<string, string | number>;
  confidence: "low" | "medium" | "high";
  inventedMetrics: false;
  createdAt: string;
};

export type LearnMeasurement = {
  id: string;
  recordId: string;
  domain: LearnDomain;
  outcome: LearnOutcome;
  score: number; // 0..1 fixture score from stated metrics only
  notes: string[];
  inventedMetrics: false;
  createdAt: string;
};

export type LearnLesson = {
  id: string;
  domain: LearnDomain;
  measurementId: string;
  lesson: string;
  appliesTo: string[];
  createdAt: string;
};

export type LearnStrategy = {
  domain: LearnDomain;
  version: number;
  principles: string[];
  nextFocus: string;
  updatedAt: string;
  sourceLessonIds: string[];
};

export type LearnNextAction = {
  domain: LearnDomain;
  action: string;
  rationale: string[];
  strategyVersion: number;
  createdAt: string;
};

export type LearnPolicy = {
  id: string;
  title: string;
  rules: string[];
};

export type LearnSnapshot = {
  recordCount: number;
  measurementCount: number;
  lessonCount: number;
  strategyCount: number;
  domains: LearnDomain[];
  inventedMetricsForbidden: true;
  lastRecordAt?: string;
};
