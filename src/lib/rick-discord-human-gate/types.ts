/**
 * Discord Human Gate — durable authority contracts for Autonomous Roadmap MVP.
 * Discord message is NOT the authority record.
 * Channel: #ricks-approvals (ID must be verified; never invented).
 */

export const DISCORD_HUMAN_GATE_SCHEMA = "discord_human_gate_v1" as const;
export const HUMAN_GATE_CHANNEL_NAME = "#ricks-approvals" as const;
export const ALLOWED_GATED_ACTION_MERGE = "MERGE_APPROVED_PR" as const;
/** One-time roadmap ADVANCE_FROM → ADVANCE_TO only — never merge/spend/publish. */
export const ALLOWED_GATED_ACTION_ROADMAP_ADVANCE = "ADVANCE_ROADMAP" as const;
export const ROADMAP_TRANSITION_SCOPE =
  "ONLY_ADVANCE_FROM_TO_BOUND_ROADMAP_ITEMS" as const;

export type HumanGateStatus =
  | "PENDING"
  | "APPROVED"
  | "DENIED"
  | "STALE"
  | "CONSUMED"
  | "CANCELLED";

export type HumanGateType =
  | "PR_MERGE"
  | "ROADMAP_TRANSITION"
  | "AUTHORIZATION"
  | "DETAILS_ONLY"
  | "OTHER";

export type DiscordHumanGate = {
  /** Plain-English card written by the Supervisor for Michael. Older gates have none. */
  plain_summary?: import("./plain-card").PlainCard | null;
  risk_color?: "GREEN" | "AMBER" | "RED" | null;
  /** Files the change touches, for the Details fold. */
  changed_files?: string[] | null;
  schemaVersion: 1;
  kind: typeof DISCORD_HUMAN_GATE_SCHEMA;
  gate_id: string;
  gate_type: HumanGateType;
  roadmap_item: string | null;
  stage_id: string | null;
  task_id: string | null;
  run_id: string;
  requested_action: string;
  scope: string;
  pr_number: number | null;
  branch: string | null;
  bound_head: string | null;
  bound_diff_sha256: string | null;
  /** Pinned PR base ref at Supervisor/freeze time (e.g. main). */
  bound_base_ref?: string | null;
  /** Pinned PR base SHA at Supervisor/freeze time — EXACTLY 40 hex. */
  bound_base_sha?: string | null;
  /**
   * ROADMAP_TRANSITION only: exact completed roadmap state.
   * APPROVE authorizes ONLY ADVANCE_FROM → ADVANCE_TO.
   */
  advance_from?: string | null;
  /** ROADMAP_TRANSITION only: exact already-defined next roadmap item. */
  advance_to?: string | null;
  /** Optional evidence pointer for completed state (path/id) — not merge authority. */
  completed_evidence?: string | null;
  supervisor_review_id: string | null;
  supervisor_verdict: string | null;
  raw_external_verdict: string | null;
  normalized_internal_verdict: string | null;
  created_at: string;
  expires_at: string | null;
  status: HumanGateStatus;
  approved_by: string | null;
  /** Set when a base-only move kept Michael's earlier approval. */
  approval_carried_from?: string | null;
  /** `git patch-id --stable` of bound_base_sha..bound_head. */
  bound_patch_id?: string | null;
  approved_at: string | null;
  denied_at: string | null;
  stale_at: string | null;
  stale_reason: string | null;
  consumed_at: string | null;
  execution_receipt_id: string | null;
  discord_message_id: string | null;
  human_gate_channel_id: string | null;
  human_gate_channel_name: typeof HUMAN_GATE_CHANNEL_NAME;
  human_gate_channel_verified: boolean;
  /** Explicit TEST_ONLY wall fields — required when scope is TEST_ONLY. */
  non_production?: boolean;
  merge_forbidden?: boolean;
  authorizes_real_actions?: boolean;
  walls: {
    businessOperationsGate: "CLOSED";
    liveAuthorityDecisionD: "NOT_AUTHORIZED";
    authorityExpansion: "NO";
    autoUpdate: "NO";
    hourlyUnattendedPolling: "OFF";
  };
  supervisor_outcome?: string | null;
};

export type HumanGateChannelBinding = {
  human_gate_channel_name: typeof HUMAN_GATE_CHANNEL_NAME;
  human_gate_channel_id: string | null;
  human_gate_channel_verified: boolean;
  live_gate_dispatch:
    | "READY"
    | "WAITING_EXTERNAL_DEPENDENCY"
    | "WAITING_HUMAN"
    | "FAIL_CLOSED";
  blocker: string | null;
};

export type ExactRevalidateInput = {
  currentPr: number | null;
  currentRemoteHead: string | null;
  currentDiffSha256: string | null;
  supervisorApprovedHead: string | null;
  supervisorApprovedDiffSha256: string | null;
  supervisorVerdict: string | null;
  requiredTestsPass: boolean;
  branchChangedAfterApproval: boolean;
  scope?: string | null;
  /** Authoritative PR base from origin — REQUIRED before merge; never defaulted. */
  currentPrBaseRef: string | null;
  /** Pinned Supervisor-bound PR base — REQUIRED before merge. */
  pinnedPrBaseRef: string | null;
  /** Fresh provider PR base SHA — REQUIRED before merge. */
  currentPrBaseSha?: string | null;
  /** Pinned Supervisor-bound PR base SHA — REQUIRED before merge. */
  pinnedPrBaseSha?: string | null;
};

export type RevalidateResult =
  | { ok: true; gate: DiscordHumanGate }
  | { ok: false; reason: string; markStale: boolean };

export type DiscordGateInteraction =
  | "ALLOW"
  | "APPROVE"
  | "DENY"
  | "DETAILS";
