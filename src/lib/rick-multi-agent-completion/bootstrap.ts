import { BUSINESS_OPERATIONS_GATE } from "../rick-business-operations-gate";
import {
  buildCanonicalAgentRegistry,
  persistCanonicalAgentRegistry,
  inventorySummary,
  rosterNames,
} from "./registry";
import {
  MULTI_AGENT_SYSTEM_COMPLETION,
  MULTI_AGENT_SYSTEM_COMPLETION_STARTED,
  MULTI_AGENT_SLICE_ID,
  CANONICAL_AGENT_REGISTRY_COUNT,
  MULTI_AI_RUNTIME_DUPLICATED,
  DUPLICATE_AGENT_RUNTIME_CREATED,
} from "./walls";
import { PERMANENT_AGENT_COUNT } from "./roster";

export function bootstrapMultiAgentSliceA() {
  if (BUSINESS_OPERATIONS_GATE !== true) {
    throw new Error("BOG must remain CLOSED");
  }
  const registry = persistCanonicalAgentRegistry(buildCanonicalAgentRegistry());
  return {
    sliceId: MULTI_AGENT_SLICE_ID,
    MULTI_AGENT_SYSTEM_COMPLETION_STARTED,
    MULTI_AGENT_SYSTEM_COMPLETION,
    CANONICAL_AGENT_REGISTRY_COUNT,
    MULTI_AI_RUNTIME_DUPLICATED,
    DUPLICATE_AGENT_RUNTIME_CREATED,
    PERMANENT_AGENT_COUNT,
    PERMANENT_AGENT_ROSTER: rosterNames(),
    ...inventorySummary(),
    registryId: registry.registryId,
    agentCount: registry.agents.length,
  };
}
