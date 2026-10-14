/**
 * ONE canonical permanent-agent registry (Slice A).
 * Extends existing Stage-1 team + Multi-AI runtime — does not duplicate them.
 */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import {
  LOCKED_PERMANENT_ROSTER,
  PERMANENT_AGENT_COUNT,
  type PermanentSpecialistDef,
  type PermanentSpecialistId,
} from "./roster";
import {
  CAPABILITY_INVENTORY,
  capabilitiesOwnedBy,
  capabilityCoverage,
} from "./capabilities";
import {
  CANONICAL_AGENT_REGISTRY_COUNT,
  MULTI_AGENT_AUTHORIZATION,
  MULTI_AGENT_SLICE_ID,
  MULTI_AGENT_SYSTEM_COMPLETION,
  MULTI_AGENT_SYSTEM_COMPLETION_STARTED,
  PERMANENT_AGENT_IDENTITY_DURABLE,
} from "./walls";

export type AgentQueueStatus =
  | "assignment"
  | "queued"
  | "working"
  | "waiting"
  | "blocked"
  | "review"
  | "complete"
  | "cancelled"
  | "reconcile-required";

export type RegistryAgentRecord = {
  DURABLE_AGENT_ID: string;
  DISPLAY_NAME: string;
  ROLE: string;
  SPECIALIST_ID: PermanentSpecialistId;
  RESPONSIBILITIES: string[];
  OWNED_CAPABILITIES: string[];
  DURABLE_QUEUE: string;
  QUEUE_STATUS: AgentQueueStatus;
  QUEUE_DEPTH: number;
  DURABLE_STATE: "REGISTERED" | "IDLE" | "QUEUED" | "WORKING" | "BLOCKED" | "FAILED";
  DURABLE_MEMORY_NAMESPACE: string;
  TENANT_CONTEXT_BINDING: "REQUIRED_WHEN_PRESENT";
  PREFERRED_MODELS: string[];
  PREFERRED_PROVIDERS: string[];
  PREFERRED_TOOLS: string[];
  COLLABORATION_RULES: string[];
  WORKER_SPAWN_POLICY: string;
  WORKER_LIMITS: { maxConcurrent: number };
  RESUME_BEFORE_SPAWN: true;
  DUPLICATE_PREVENTION: true;
  RECEIPTS: string[];
  HEALTH_STATUS: "HEALTHY" | "DEGRADED" | "UNKNOWN";
  ESCALATION_TO_RICK: true;
  DEFAULT_AUTHORITY: "NONE";
  IDENTITY_HASH: string;
  INCOME_AREA_MANAGER_FOR?: string;
  MANAGER_POLICY?: PermanentSpecialistDef["MANAGER_POLICY"];
};

export type CanonicalAgentRegistry = {
  version: 1;
  registryId: "canonical_permanent_agent_registry";
  CANONICAL_AGENT_REGISTRY_COUNT: 1;
  authorization: typeof MULTI_AGENT_AUTHORIZATION;
  sliceId: typeof MULTI_AGENT_SLICE_ID;
  MULTI_AGENT_SYSTEM_COMPLETION_STARTED: boolean;
  MULTI_AGENT_SYSTEM_COMPLETION: typeof MULTI_AGENT_SYSTEM_COMPLETION;
  PERMANENT_AGENT_IDENTITY_DURABLE: true;
  PERMANENT_AGENT_COUNT: number;
  agents: RegistryAgentRecord[];
  capabilityCoverage: ReturnType<typeof capabilityCoverage>;
  foundations: {
    multiAiRuntime: string;
    permanentAgentTeam: string;
    agentCollaboration: string;
    workers: string;
  };
  updatedAt: string;
};

const STORE_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-multi-agent-registry.json",
);

function identityHash(def: PermanentSpecialistDef): string {
  return createHash("sha256")
    .update(
      [
        def.DURABLE_AGENT_ID,
        def.SPECIALIST_ID,
        def.DISPLAY_NAME,
        def.MEMORY_NAMESPACE,
        def.QUEUE_ID,
      ].join("|"),
    )
    .digest("hex")
    .slice(0, 24);
}

export function buildRegistryAgent(
  def: PermanentSpecialistDef,
): RegistryAgentRecord {
  return {
    DURABLE_AGENT_ID: def.DURABLE_AGENT_ID,
    DISPLAY_NAME: def.DISPLAY_NAME,
    ROLE: def.ROLE,
    SPECIALIST_ID: def.SPECIALIST_ID,
    RESPONSIBILITIES: def.RESPONSIBILITIES,
    OWNED_CAPABILITIES: capabilitiesOwnedBy(def.SPECIALIST_ID).map(
      (c) => c.CAPABILITY_ID,
    ),
    DURABLE_QUEUE: def.QUEUE_ID,
    QUEUE_STATUS: "queued",
    QUEUE_DEPTH: 0,
    DURABLE_STATE: "REGISTERED",
    DURABLE_MEMORY_NAMESPACE: def.MEMORY_NAMESPACE,
    TENANT_CONTEXT_BINDING: "REQUIRED_WHEN_PRESENT",
    PREFERRED_MODELS: def.MANAGER_POLICY
      ? [def.MANAGER_POLICY.PREFERRED_MODEL_ID, ...def.PREFERRED_MODELS]
      : def.PREFERRED_MODELS,
    PREFERRED_PROVIDERS: def.MANAGER_POLICY
      ? [def.MANAGER_POLICY.PREFERRED_MODEL_PROVIDER, "openai-compatible"]
      : ["ollama-cloud", "openai-compatible"],
    PREFERRED_TOOLS: def.PREFERRED_TOOLS,
    COLLABORATION_RULES: [
      "task-correlated handoffs only",
      "no uncontrolled chatter loops",
      "escalate to Rick",
      "delegation never increases authority",
    ],
    WORKER_SPAWN_POLICY: def.WORKER_SPAWN_POLICY,
    WORKER_LIMITS: def.WORKER_LIMITS,
    RESUME_BEFORE_SPAWN: true,
    DUPLICATE_PREVENTION: true,
    RECEIPTS: [],
    HEALTH_STATUS: "HEALTHY",
    ESCALATION_TO_RICK: true,
    DEFAULT_AUTHORITY: "NONE",
    IDENTITY_HASH: identityHash(def),
    ...(def.INCOME_AREA_MANAGER_FOR
      ? {
          INCOME_AREA_MANAGER_FOR: def.INCOME_AREA_MANAGER_FOR,
          MANAGER_POLICY: def.MANAGER_POLICY,
        }
      : {}),
  };
}

export function buildCanonicalAgentRegistry(): CanonicalAgentRegistry {
  if (CANONICAL_AGENT_REGISTRY_COUNT !== 1) {
    throw new Error("CANONICAL_AGENT_REGISTRY_COUNT must be 1");
  }
  if (!MULTI_AGENT_SYSTEM_COMPLETION_STARTED) {
    throw new Error("MULTI_AGENT_SYSTEM_COMPLETION_STARTED must be YES for Slice A");
  }
  if (!PERMANENT_AGENT_IDENTITY_DURABLE) {
    throw new Error("PERMANENT_AGENT_IDENTITY_DURABLE must be YES");
  }
  const agents = LOCKED_PERMANENT_ROSTER.map(buildRegistryAgent);
  if (agents.length !== PERMANENT_AGENT_COUNT) {
    throw new Error("roster/count mismatch");
  }
  // Identity uniqueness
  const ids = new Set(agents.map((a) => a.DURABLE_AGENT_ID));
  if (ids.size !== agents.length) throw new Error("duplicate durable agent ids");

  return {
    version: 1,
    registryId: "canonical_permanent_agent_registry",
    CANONICAL_AGENT_REGISTRY_COUNT: 1,
    authorization: MULTI_AGENT_AUTHORIZATION,
    sliceId: MULTI_AGENT_SLICE_ID,
    MULTI_AGENT_SYSTEM_COMPLETION_STARTED: true,
    MULTI_AGENT_SYSTEM_COMPLETION,
    PERMANENT_AGENT_IDENTITY_DURABLE: true,
    PERMANENT_AGENT_COUNT,
    agents,
    capabilityCoverage: capabilityCoverage(),
    foundations: {
      multiAiRuntime: "src/lib/rick-multi-ai-runtime",
      permanentAgentTeam: "src/lib/rick-permanent-agent-team",
      agentCollaboration: "src/lib/rick-agent-collaboration",
      workers: "src/lib/rick-workers",
    },
    updatedAt: new Date().toISOString(),
  };
}

export function persistCanonicalAgentRegistry(
  registry: CanonicalAgentRegistry = buildCanonicalAgentRegistry(),
): CanonicalAgentRegistry {
  fs.mkdirSync(path.dirname(STORE_PATH), { recursive: true });
  fs.writeFileSync(STORE_PATH, `${JSON.stringify(registry, null, 2)}\n`, "utf8");
  return registry;
}

export function loadCanonicalAgentRegistry(): CanonicalAgentRegistry {
  try {
    const raw = fs.readFileSync(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw) as CanonicalAgentRegistry;
    if (parsed.registryId !== "canonical_permanent_agent_registry") {
      throw new Error("invalid registry id");
    }
    return parsed;
  } catch {
    return persistCanonicalAgentRegistry();
  }
}

export function getAgentDetail(
  specialistId: PermanentSpecialistId,
): RegistryAgentRecord | null {
  const reg = loadCanonicalAgentRegistry();
  return reg.agents.find((a) => a.SPECIALIST_ID === specialistId) || null;
}

export function rosterNames(): string[] {
  return LOCKED_PERMANENT_ROSTER.map((r) => r.DISPLAY_NAME);
}

export function inventorySummary() {
  return {
    CAPABILITY_INVENTORY_COUNT: CAPABILITY_INVENTORY.length,
    ...capabilityCoverage(),
    PERMANENT_AGENT_COUNT,
    PERMANENT_AGENT_ROSTER: rosterNames(),
  };
}
