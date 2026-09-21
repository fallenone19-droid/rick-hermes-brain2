/**
 * Modelsmith + Quartermaster foundations — wrap Multi-AI runtime / hybrid.
 * MULTI_AI_RUNTIME_DUPLICATED = NO
 */
import {
  createRuntimeState,
  routeTask,
  assertNoAuthorityGrant,
} from "../rick-multi-ai-runtime";
import type { ModelCapabilityTag } from "../rick-multi-ai-runtime";
import {
  MULTI_AI_RUNTIME_DUPLICATED,
  QUARTERMASTER_CAN_SPEND,
} from "./walls";
import type { PermanentSpecialistId } from "./roster";
import { getSpecialist } from "./roster";

export const MODELSMITH_FOUNDATION = "PASS" as const;
export const QUARTERMASTER_FOUNDATION = "PASS" as const;

const LANE_CAPS: Record<string, ModelCapabilityTag[]> = {
  planning: ["reason"],
  routing: ["fast"],
  craft: ["craft"],
  ops: ["fast"],
  memory: ["reason"],
  docs: ["craft"],
  context: ["fast"],
  coding: ["code"],
  research: ["reason"],
  analysis: ["reason"],
  verify: ["review"],
  debug: ["code", "reason"],
  security: ["review"],
  policy: ["review"],
  audit: ["review"],
  writing: ["craft"],
  visual: ["vision", "craft"],
  video: ["craft"],
  strategy: ["reason"],
  marketing: ["craft"],
};

export function modelsmithAdvise(opts: {
  specialist: PermanentSpecialistId;
  taskId: string;
}): {
  preferredModels: string[];
  selectedModelId: string | null;
  grantsAuthority: false;
  receiptId: string;
} {
  if (MULTI_AI_RUNTIME_DUPLICATED) {
    throw new Error("MULTI_AI_RUNTIME_DUPLICATED must be NO");
  }
  const def = getSpecialist(opts.specialist);
  const lane = def.PREFERRED_MODELS[0] || "fast";
  const caps = LANE_CAPS[lane] || (["fast"] as ModelCapabilityTag[]);
  const state = createRuntimeState();
  const { receipt } = routeTask({
    state,
    requirements: {
      taskId: opts.taskId,
      requiredCapabilities: caps,
    },
  });
  assertNoAuthorityGrant(receipt);
  return {
    preferredModels: def.PREFERRED_MODELS,
    selectedModelId: receipt.decision.selectedModelId,
    grantsAuthority: false,
    receiptId: receipt.receiptId,
  };
}

export type ResourceSnapshot = {
  gpu: "UNKNOWN" | "AVAILABLE" | "SATURATED";
  cpu: "UNKNOWN" | "AVAILABLE" | "SATURATED";
  ram: "UNKNOWN" | "AVAILABLE" | "SATURATED";
  storage: "UNKNOWN" | "AVAILABLE" | "LOW";
  apiQuotas: "UNKNOWN" | "OK" | "THROTTLED";
  tokenBudget: "UNKNOWN" | "OK" | "LOW";
  placementAdvice: "local" | "cloud" | "either";
  canSpend: false;
};

export function quartermasterSnapshot(): ResourceSnapshot {
  if (QUARTERMASTER_CAN_SPEND) {
    throw new Error("QUARTERMASTER_CAN_SPEND must be NO");
  }
  return {
    gpu: "UNKNOWN",
    cpu: "UNKNOWN",
    ram: "UNKNOWN",
    storage: "UNKNOWN",
    apiQuotas: "UNKNOWN",
    tokenBudget: "UNKNOWN",
    placementAdvice: "either",
    canSpend: false,
  };
}
