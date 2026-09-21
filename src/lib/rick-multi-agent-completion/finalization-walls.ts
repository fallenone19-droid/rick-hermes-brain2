/**
 * Multi-Agent System Completion — FINALIZATION walls.
 * Authorization: APPROVE_MULTI_AGENT_SYSTEM_COMPLETION_FINALIZATION
 *
 * Overall MULTI_AGENT_SYSTEM_COMPLETION stays IN_PROGRESS until human merge
 * + postmerge prove 23/23. Candidate may be YES when readiness gates pass.
 */
export const MULTI_AGENT_FINALIZATION_ID =
  "MULTI_AGENT_SYSTEM_COMPLETION_FINALIZATION" as const;
export const MULTI_AGENT_FINALIZATION_AUTHORIZATION =
  "APPROVE_MULTI_AGENT_SYSTEM_COMPLETION_FINALIZATION" as const;

export const MULTI_AGENT_SYSTEM_COMPLETION_FINALIZATION_STARTED = true;

/**
 * Set true only after fixtures prove Archivist + Toolsmith + 32/32 + teamwork.
 * Does NOT flip overall COMPLETION to PASS.
 */
export const MULTI_AGENT_SYSTEM_COMPLETION_FINALIZATION_PASS_FLAG = true;

/** Candidate for completion — still IN_PROGRESS until merge/postmerge. */
export const MULTI_AGENT_SYSTEM_COMPLETION_CANDIDATE = true;

export const ARCHIVIST_HOURLY_POLLING = "OFF" as const;
export const ARCHIVIST_FULL_VAULT_RESCAN_REQUIRED_FOR_NORMAL_RECALL = false;

export const TOOLSMITH_CAN_SELF_AUTHORIZE = false;
export const TOOLSMITH_TOOL_ACCESS_GRANTS_AUTHORITY = false;

export const UNBOUNDED_AGENT_CHAT_LOOP_ALLOWED = false;
export const UNBOUNDED_DELEGATION_LOOP_ALLOWED = false;
export const UNBOUNDED_REPAIR_LOOP_ALLOWED = false;
export const UNBOUNDED_WORKER_RECURSION_ALLOWED = false;

export const PERMANENT_AGENT_STATUS_GRANTS_AUTHORITY = false;
export const WORKER_SPAWN_GRANTS_AUTHORITY = false;

export const ARCHIVIST_INDEX_PATH_REL =
  ".hermes/memory/rick-archivist-index.json" as const;
export const TOOLSMITH_GAPS_PATH_REL =
  ".hermes/memory/rick-toolsmith-gaps.json" as const;
export const READINESS_MATRIX_PATH_REL =
  ".hermes/memory/rick-multi-agent-readiness.json" as const;
