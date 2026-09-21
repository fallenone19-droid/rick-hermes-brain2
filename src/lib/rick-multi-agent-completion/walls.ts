/**
 * Multi-Agent System Completion — Slice A walls & stage flags.
 * Authorization: APPROVE_MULTI_AGENT_SYSTEM_COMPLETION
 *
 * STARTED=YES under named Michael auth.
 * Overall COMPLETION = COMPLETE after PR #327 finalization + postmerge verification.
 */
export const MULTI_AGENT_SLICE_ID = "MULTI_AGENT_SYSTEM_COMPLETION_SLICE_A";
export const MULTI_AGENT_AUTHORIZATION =
  "APPROVE_MULTI_AGENT_SYSTEM_COMPLETION" as const;

/** Authorized start — Stage 605 no longer blocks. */
export const MULTI_AGENT_SYSTEM_COMPLETION_STARTED = true;

/** Full stage DoD proven on main via PR #327 finalization + postmerge verification. */
export const MULTI_AGENT_SYSTEM_COMPLETION = "COMPLETE" as const;

export const MULTI_AGENT_SYSTEM_COMPLETION_PASS = true;

export const CANONICAL_AGENT_REGISTRY_COUNT = 1 as const;
export const MULTI_AI_RUNTIME_DUPLICATED = false;
export const DUPLICATE_AGENT_RUNTIME_CREATED = false;

export const DELEGATION_INCREASES_AUTHORITY = false;
export const ROLE_GRANTS_AUTHORITY = false;
export const AGENT_SELF_AUTHORIZATION_ALLOWED = false;
export const WORKER_SELF_AUTHORIZATION_ALLOWED = false;
export const TOOL_AVAILABILITY_GRANTS_AUTHORITY = false;
export const QUARTERMASTER_CAN_SPEND = false;
export const UNVERIFIED_ACTION_MAY_BE_CLAIMED_COMPLETE = false;

export const RESUME_BEFORE_SPAWN = true;
export const DUPLICATE_WORKER_ALLOWED = false;
export const WORKER_AUTHORITY_CAN_EXCEED_PARENT = false;
export const WORKER_AUTHORITY_CAN_EXCEED_RICK = false;

export const HOURLY_UNATTENDED_POLLING = "OFF" as const;
export const AUTHORITY_EXPANSION = false;
export const LIVE_SPEND_EXECUTION = false;
export const LIVE_PUBLISH_EXECUTION = false;
export const LIVE_SECRET_ROTATION = false;
export const NIGHT_SHIFT_ACTIVE = false;

export const PERMANENT_AGENT_IDENTITY_DURABLE = true;
export const AGENT_CONTEXT_MINIMIZED = true;
export const AGENT_CONTEXT_TENANT_BOUND = true;
export const ONE_CANONICAL_OWNER_PER_TASK = true;
export const NO_DUPLICATE_ACTIVE_AGENT_WORK = true;

export const FOUNDATION_MULTI_AI_RUNTIME =
  "src/lib/rick-multi-ai-runtime" as const;
export const FOUNDATION_PERMANENT_AGENT_TEAM =
  "src/lib/rick-permanent-agent-team" as const;
export const FOUNDATION_AGENT_COLLABORATION =
  "src/lib/rick-agent-collaboration" as const;
export const FOUNDATION_WORKERS = "src/lib/rick-workers" as const;
export const FOUNDATION_SUPERVISOR =
  "src/lib/rick-permanent-multi-agent-supervisor" as const;
