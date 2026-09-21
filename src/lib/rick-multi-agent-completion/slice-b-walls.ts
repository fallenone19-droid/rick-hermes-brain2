/**
 * Multi-Agent System Completion — Slice B walls & stage flags.
 * Authorization: APPROVE_MULTI_AGENT_SYSTEM_COMPLETION_SLICE_B
 *
 * Overall COMPLETION remains IN_PROGRESS until full DoD proven.
 */
export const MULTI_AGENT_SLICE_B_ID = "MULTI_AGENT_SYSTEM_COMPLETION_SLICE_B";
export const MULTI_AGENT_SLICE_B_AUTHORIZATION =
  "APPROVE_MULTI_AGENT_SYSTEM_COMPLETION_SLICE_B" as const;

/** Slice B foundations + chain proofs started under named Michael auth. */
export const MULTI_AGENT_SYSTEM_COMPLETION_SLICE_B_STARTED = true;

/**
 * Set true only after fixtures prove all Slice B acceptance criteria.
 * Overall MULTI_AGENT_SYSTEM_COMPLETION must remain IN_PROGRESS.
 */
export const MULTI_AGENT_SYSTEM_COMPLETION_SLICE_B_PASS_FLAG = true;

export const RICK_FINAL_ORCHESTRATOR = true;
export const SPECIALIST_CAN_BECOME_UNBOUNDED_TOP_LEVEL_ORCHESTRATOR = false;
export const MODEL_ACCESS_GRANTS_AUTHORITY = false;
export const TOOL_ACCESS_GRANTS_AUTHORITY = false;
export const FIXTURE_RESEARCH_PRESENTED_AS_LIVE = false;
export const HEURISTIC_RESULT_PRESENTED_AS_LIVE_EVIDENCE = false;
export const FULL_GLOBAL_CONTEXT_BLINDLY_COPIED = false;
export const CANONICAL_COLLABORATION_STORE_COUNT = 1 as const;
export const CANONICAL_TOOL_REGISTRY_COUNT = 1 as const;

export const COLLABORATION_STORE_PATH_REL =
  ".hermes/memory/rick-multi-agent-collaboration.json" as const;
