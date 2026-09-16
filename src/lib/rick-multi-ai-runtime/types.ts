/**
 * Multi-AI Runtime Stage 1 — types.
 * Model/provider access does NOT grant authority.
 */
export type ExecutionLocation = "local" | "cloud";

export type ProviderId = "openai" | "ollama" | "fixture";

export type ModelCapabilityTag =
  | "reason"
  | "code"
  | "craft"
  | "fast"
  | "vision"
  | "embed"
  | "review";

export type ProviderHealth = "healthy" | "degraded" | "unavailable" | "unknown";

export type ModelAvailability = "available" | "unavailable" | "unknown";

export type CanonicalProvider = {
  id: ProviderId;
  displayName: string;
  supportsLocal: boolean;
  supportsCloud: boolean;
  /** Presence-only — never store key material values here. */
  keyConfigured: boolean;
  health: ProviderHealth;
  notes: string[];
};

export type CanonicalModel = {
  id: string;
  providerId: ProviderId;
  displayName: string;
  location: ExecutionLocation;
  capabilities: ModelCapabilityTag[];
  availability: ModelAvailability;
  /** Relative estimate units — not a purchase action. */
  costEstimateUnits: number;
  privacyLocalOnly: boolean;
  notes: string[];
};

export type TaskRequirements = {
  taskId: string;
  requiredCapabilities: ModelCapabilityTag[];
  preferLocal?: boolean;
  requireLocalOnly?: boolean;
  /** Independent OpenAI Development Supervisor must remain available for review tasks. */
  requiresIndependentSupervisorReview?: boolean;
};

export type UsageAccounting = {
  calls: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCostUnits: number;
};

export type RoutingDecision = {
  selectedModelId: string | null;
  selectedProviderId: ProviderId | null;
  location: ExecutionLocation | null;
  matchedCapabilities: ModelCapabilityTag[];
  fallbackUsed: boolean;
  fallbackChain: string[];
  reason: string;
  blocked: boolean;
  blockers: string[];
};

export type RoutingReceipt = {
  receiptId: string;
  createdAt: string;
  taskId: string;
  requirements: TaskRequirements;
  decision: RoutingDecision;
  providerHealthSnapshot: Record<string, ProviderHealth>;
  modelAvailabilitySnapshot: Record<string, ModelAvailability>;
  usageDelta: UsageAccounting;
  /** Provenance: how the model was selected. */
  selectionProvenance: string[];
  failureProvenance: string[];
  /** Explicit: access ≠ authority. */
  grantsAuthority: false;
  bypassesApprovalGateOrdering: false;
  bypassesIdentityBoundary: false;
  bypassesMutationScope: false;
  bypassesActionVerification: false;
};

export type MultiAiRuntimeSnapshot = {
  providers: CanonicalProvider[];
  models: CanonicalModel[];
  usage: UsageAccounting;
  policyVersion: string;
};
