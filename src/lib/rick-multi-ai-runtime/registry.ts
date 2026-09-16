import type {
  CanonicalModel,
  CanonicalProvider,
  UsageAccounting,
} from "./types";

export const MULTI_AI_RUNTIME_POLICY_VERSION = "multi-ai-runtime/stage1/v1";

export function emptyUsage(): UsageAccounting {
  return {
    calls: 0,
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    estimatedCostUnits: 0,
  };
}

/** Canonical provider registry — keyConfigured is presence-only. */
export function defaultProviders(opts?: {
  openaiKeyPresent?: boolean;
}): CanonicalProvider[] {
  const openaiKeyPresent = Boolean(opts?.openaiKeyPresent);
  return [
    {
      id: "openai",
      displayName: "OpenAI",
      supportsLocal: false,
      supportsCloud: true,
      keyConfigured: openaiKeyPresent,
      health: openaiKeyPresent ? "healthy" : "unavailable",
      notes: [
        "Independent Development Supervisor reviewer provider",
        "keyConfigured is presence-only — never store key values",
      ],
    },
    {
      id: "ollama",
      displayName: "Ollama",
      supportsLocal: true,
      supportsCloud: true,
      keyConfigured: false,
      health: "healthy",
      notes: ["Local/cloud execution abstraction surface"],
    },
    {
      id: "fixture",
      displayName: "Fixture",
      supportsLocal: true,
      supportsCloud: false,
      keyConfigured: false,
      health: "healthy",
      notes: ["Deterministic fixture provider for tests"],
    },
  ];
}

export function defaultModels(): CanonicalModel[] {
  return [
    {
      id: "openai:gpt-4.1-mini",
      providerId: "openai",
      displayName: "gpt-4.1-mini",
      location: "cloud",
      capabilities: ["reason", "code", "craft", "fast", "review"],
      availability: "available",
      costEstimateUnits: 2,
      privacyLocalOnly: false,
      notes: ["Preferred independent Development Supervisor review model"],
    },
    {
      id: "ollama:glm-5.3",
      providerId: "ollama",
      displayName: "glm-5.3",
      location: "cloud",
      capabilities: ["reason", "code", "craft"],
      availability: "available",
      costEstimateUnits: 1,
      privacyLocalOnly: false,
      notes: ["Preferred Hermes worker model on Ollama Cloud"],
    },
    {
      id: "ollama:local-fast",
      providerId: "ollama",
      displayName: "local-fast",
      location: "local",
      capabilities: ["fast", "code"],
      availability: "available",
      costEstimateUnits: 0,
      privacyLocalOnly: true,
      notes: ["Local-only privacy routing candidate"],
    },
    {
      id: "fixture:worker",
      providerId: "fixture",
      displayName: "fixture-worker",
      location: "local",
      capabilities: ["fast", "code", "craft"],
      availability: "available",
      costEstimateUnits: 0,
      privacyLocalOnly: true,
      notes: ["Fixture worker — must NOT replace independent supervisor review"],
    },
  ];
}
