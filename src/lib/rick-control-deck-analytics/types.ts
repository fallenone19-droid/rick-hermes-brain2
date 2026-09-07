/**
 * Control Deck Analytics Bridge Stage 1 — contracts.
 * READ-ONLY. No publish/spend/account mutation.
 */
export type ControlDeckConnectionStatus =
  | "CONNECTED"
  | "NOT_CONNECTED"
  | "DEGRADED"
  | "AUTH_REQUIRED"
  | "RATE_LIMITED"
  | "ERROR"
  | "UNKNOWN"
  | "UNAVAILABLE";

export type ControlDeckPlatform =
  | "Etsy"
  | "TikTok"
  | "YouTube"
  | "Facebook"
  | "KDP"
  | "Other";

export type UpstreamProvenance = {
  source: "LIVE_PLATFORM_DATA" | "MANUAL_INPUT" | "DERIVED" | "UNKNOWN";
  platform?: ControlDeckPlatform;
  retrievedAt?: string;
  recordId?: string;
};

export type ControlDeckBusiness = {
  id: string;
  name: string;
  platforms: ControlDeckPlatform[];
  /** Optional Rick entity mapping */
  rickEntityId?: string;
  /** Wife Creator Brand grouping prep */
  brandGroupId?: string;
};

export type ControlDeckMetricResult = {
  businessId: string;
  metricName: string;
  /** null = UNKNOWN (no data); 0 = confirmed zero */
  value: number | null;
  unit?: string;
  periodStart: string;
  periodEnd: string;
  platform?: ControlDeckPlatform;
  currency?: string;
  upstream: UpstreamProvenance;
  sourceRef: string;
  contentId?: string;
  productId?: string;
  campaignId?: string;
};

export type ControlDeckMetricQuery = {
  businessId?: string;
  metrics?: string[];
  periodStart: string;
  periodEnd: string;
  since?: string;
  platforms?: ControlDeckPlatform[];
  limit?: number;
};

export type ControlDeckPlatformHealth = {
  platform: ControlDeckPlatform;
  status: ControlDeckConnectionStatus;
  detail?: string;
};

export type ControlDeckHealth = {
  overall: ControlDeckConnectionStatus;
  platforms: ControlDeckPlatformHealth[];
  mode: "LIVE" | "FIXTURE" | "UNAVAILABLE";
  detail?: string;
};

export type SyncBounds = {
  maxBusinesses: number;
  maxDaysBack: number;
  maxRecords: number;
  timeoutMs: number;
  maxRetries: number;
  minIntervalMs: number;
};

export const DEFAULT_SYNC_BOUNDS: SyncBounds = {
  maxBusinesses: 10,
  maxDaysBack: 90,
  maxRecords: 500,
  timeoutMs: 15_000,
  maxRetries: 2,
  minIntervalMs: 60_000,
};

export type SyncRunStatus = {
  id: string;
  startedAt: string;
  completedAt?: string;
  lastAttempt: string;
  lastSuccess?: string;
  recordsReceived: number;
  recordsIngested: number;
  recordsRejected: number;
  recordsDuplicate: number;
  sourceErrors: string[];
  mode: "LIVE" | "FIXTURE" | "UNAVAILABLE";
  ok: boolean;
  detail?: string;
};

export type BrandGroupPrep = {
  id: string;
  label: string;
  members: Array<{
    role: "TIKTOK" | "YOUTUBE" | "MERCHANDISE" | "BRAND_DEALS" | "CREATOR_REVENUE";
    businessId?: string;
    platform?: ControlDeckPlatform;
  }>;
  note: string;
};

export interface ControlDeckAnalyticsAdapter {
  mode: "LIVE" | "FIXTURE" | "UNAVAILABLE";
  getBusinesses(): Promise<ControlDeckBusiness[]>;
  getMetrics(query: ControlDeckMetricQuery): Promise<ControlDeckMetricResult[]>;
  getConnectionHealth(): Promise<ControlDeckHealth>;
}
