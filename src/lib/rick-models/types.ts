/** Phase 11 — Model Manager types */

import type { ModelLane, ModelRoute } from "@/lib/rick-core/types";

export type ModelLocation = "cloud" | "local";

export type ModelCapability =
  | "reason"
  | "code"
  | "craft"
  | "fast"
  | "vision"
  | "embed";

export type ModelHealthStatus =
  | "available"
  | "degraded"
  | "offline"
  | "unknown"
  | "fixture";

export type CatalogModel = {
  id: string;
  name: string;
  location: ModelLocation;
  provider: string;
  capabilities: ModelCapability[];
  lanes: ModelLane[];
  costTier: "free" | "low" | "medium" | "high";
  health: ModelHealthStatus;
  notes: string[];
};

export type ModelPreference = {
  id: string;
  lane?: ModelLane;
  modelId: string;
  /** Sticky until cleared — never a permanent single-model lock. */
  sticky: boolean;
  permanentLock: false;
  setAt: string;
  reason: string;
};

export type RoutingPolicy = {
  id: string;
  title: string;
  rules: string[];
};

export type RouteAlternative = {
  modelId: string;
  model: string;
  location: ModelLocation;
  lane: ModelLane;
  reason: string;
};

export type ManagerRoute = ModelRoute & {
  modelId: string;
  location: ModelLocation;
  alternatives: RouteAlternative[];
  policyIds: string[];
  neverPermanentlyTied: true;
  preferredOverride?: string;
  createdAt: string;
};

export type HealthReport = {
  checkedAt: string;
  fixtureMode: true;
  results: Array<{
    modelId: string;
    health: ModelHealthStatus;
    note: string;
  }>;
  summary: string;
};

export type ModelManagerSnapshot = {
  catalogCount: number;
  cloudCount: number;
  localCount: number;
  preferenceCount: number;
  recentRouteCount: number;
  policies: RoutingPolicy[];
  neverPermanentlyTied: true;
  lastHealthAt?: string;
};
