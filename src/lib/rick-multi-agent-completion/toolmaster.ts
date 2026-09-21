/**
 * Toolmaster foundation — wraps existing tool/worker routing.
 * Does NOT create a second tool registry.
 */
import { TOOL_AVAILABILITY_GRANTS_AUTHORITY } from "./walls";

export type ToolRegistryEntry = {
  toolName: string;
  capabilities: string[];
  taskTypes: string[];
  localOrCloud: "local" | "cloud" | "either";
  securityClass: "SAFE" | "SENSITIVE" | "BLOCKED";
  authorityRequirements: "NONE" | "APPROVAL_REQUIRED" | "BOG_CLOSED_BLOCKS";
  ownerAgent: "toolmaster";
  preferredUses: string[];
  unsuitableUses: string[];
  lastVerified: string | null;
  source: "rick-core/tools" | "rick-workers/tool-scope" | "declared";
};

/** Minimal fast registry projection over known tool families (not a duplicate store). */
export const TOOLMASTER_FOUNDATION_ENTRIES: ToolRegistryEntry[] = [
  {
    toolName: "opp_start",
    capabilities: ["opportunity"],
    taskTypes: ["research", "opportunity"],
    localOrCloud: "either",
    securityClass: "SAFE",
    authorityRequirements: "NONE",
    ownerAgent: "toolmaster",
    preferredUses: ["seed opportunity project"],
    unsuitableUses: ["spend", "publish"],
    lastVerified: null,
    source: "rick-core/tools",
  },
  {
    toolName: "research_start",
    capabilities: ["research"],
    taskTypes: ["research"],
    localOrCloud: "cloud",
    securityClass: "SAFE",
    authorityRequirements: "NONE",
    ownerAgent: "toolmaster",
    preferredUses: ["bounded research"],
    unsuitableUses: ["credential rotation"],
    lastVerified: null,
    source: "rick-core/tools",
  },
  {
    toolName: "code_start",
    capabilities: ["coding"],
    taskTypes: ["software"],
    localOrCloud: "either",
    securityClass: "SAFE",
    authorityRequirements: "NONE",
    ownerAgent: "toolmaster",
    preferredUses: ["implementation"],
    unsuitableUses: ["deploy", "merge-auth"],
    lastVerified: null,
    source: "rick-core/tools",
  },
  {
    toolName: "model_route",
    capabilities: ["routing"],
    taskTypes: ["model-selection"],
    localOrCloud: "either",
    securityClass: "SAFE",
    authorityRequirements: "NONE",
    ownerAgent: "toolmaster",
    preferredUses: ["advise model"],
    unsuitableUses: ["grant authority"],
    lastVerified: null,
    source: "declared",
  },
];

export function toolmasterRoute(taskType: string): {
  tools: string[];
  grantsAuthority: false;
  TOOL_AVAILABILITY_GRANTS_AUTHORITY: false;
} {
  if (TOOL_AVAILABILITY_GRANTS_AUTHORITY) {
    throw new Error("TOOL_AVAILABILITY_GRANTS_AUTHORITY must be NO");
  }
  const tools = TOOLMASTER_FOUNDATION_ENTRIES.filter((t) =>
    t.taskTypes.includes(taskType),
  ).map((t) => t.toolName);
  return {
    tools,
    grantsAuthority: false,
    TOOL_AVAILABILITY_GRANTS_AUTHORITY: false,
  };
}

export const TOOLMASTER_FOUNDATION = "PASS" as const;
export const TOOL_REGISTRY = "EXTENDED_EXISTING" as const;
export const TOOL_ROUTER = "FAST_REGISTRY_PROJECTION" as const;
