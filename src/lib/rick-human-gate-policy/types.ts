/**
 * Rick Human-Gate Policy — type contracts.
 * SSOT for what Discord-Approves vs what Rick may do alone.
 */

export const HUMAN_GATE_POLICY_SCHEMA = "rick_human_gate_policy_v1" as const;
export const HUMAN_GATE_POLICY_VERSION = "1.0.0" as const;

/** Categories that REQUIRE Discord APPROVE before execution. */
export type GatedPolicyKind =
  | "LAND_ON_MAIN"
  | "SPEND_MONEY"
  | "PUBLIC_OUTSIDE_WORLD"
  | "SPEAK_AS_MICHAEL"
  | "RICK_OWN_POWERS"
  | "DESTRUCTIVE_IRREVERSIBLE"
  | "MICHAEL_PC_SYSTEM"
  | "ROADMAP_DIRECTION"
  | "UNKNOWN_FAIL_CLOSED";

/** Actions Rick may do alone (always logged to Control Center activity). */
export type AlonePolicyKind =
  | "BREAK_GOALS_INTO_TASKS"
  | "CODE_BRANCH_PR_TEST_SUPERVISOR"
  | "RESEARCH_DRAFTS_NOTES"
  | "VAULT_CREATE_UPDATE"
  | "SYNC_RECOVERY_RERUN";

export type PolicyKind = GatedPolicyKind | AlonePolicyKind;

export type PolicyVerdict = "REQUIRES_GATE" | "ALONE";

export type ClassifyHumanGateActionInput = {
  /** Explicit kind when known (preferred). */
  actionKind?: string | null;
  toolName?: string | null;
  actionId?: string | null;
  requestedAction?: string | null;
  textBlob?: string | null;
  args?: Record<string, unknown> | null;
};

export type ClassifyHumanGateActionResult = {
  schemaVersion: 1;
  kind: typeof HUMAN_GATE_POLICY_SCHEMA;
  policyVersion: typeof HUMAN_GATE_POLICY_VERSION;
  verdict: PolicyVerdict;
  policyKind: PolicyKind;
  /** True when no explicit/matched kind — fail-closed to REQUIRES_GATE. */
  unknownFailClosed: boolean;
  reasons: string[];
  evidence: string[];
};

export type QuietHoursConfig = {
  timezone: "America/Indianapolis";
  /** Inclusive start hour in local TZ (22 = 22:00). */
  startHour: 22;
  /** Exclusive end hour in local TZ (7 = 07:00). */
  endHour: 7;
};

export type QuietHoursSnapshot = {
  timezone: QuietHoursConfig["timezone"];
  startHour: QuietHoursConfig["startHour"];
  endHour: QuietHoursConfig["endHour"];
  nowIso: string;
  localTimeLabel: string;
  inQuietHours: boolean;
  /** Next local 07:00 flush instant (ISO). */
  nextFlushAtIso: string;
};

export type HumanGateQueueItem = {
  schemaVersion: 1;
  kind: "rick_human_gate_quiet_queue_item_v1";
  queue_id: string;
  gate_id: string;
  policy_kind: GatedPolicyKind;
  enqueued_at: string;
  reason: "QUIET_HOURS";
  status: "QUEUED" | "FLUSHED" | "DROPPED";
  flushed_at: string | null;
  batch_id: string | null;
};

export type HumanGateBatchMember = {
  gate_id: string;
  pr_number: number | null;
  branch: string | null;
  bound_head: string | null;
  bound_base_ref: string | null;
  bound_base_sha: string | null;
  bound_diff_sha256: string | null;
  supervisor_review_id: string | null;
  supervisor_verdict: string | null;
  roadmap_item: string | null;
  stage_id: string | null;
  run_id: string | null;
};

export type HumanGateBatch = {
  schemaVersion: 1;
  kind: "rick_human_gate_batch_v1";
  batch_id: string;
  policy_kind: GatedPolicyKind;
  member_gate_ids: string[];
  members: HumanGateBatchMember[];
  created_at: string;
  status:
    | "QUEUED_QUIET_HOURS"
    | "READY_TO_POST"
    | "POSTED"
    | "APPROVED"
    | "PARTIAL"
    | "DENIED"
    | "CANCELLED";
  discord_message_id: string | null;
  posted_at: string | null;
  approved_by: string | null;
  approved_at: string | null;
  /** Members dropped at Approve revalidation (must be re-gated separately). */
  dropped_gate_ids: string[];
  drop_reasons: Record<string, string>;
};

export type AloneActivityRecord = {
  schemaVersion: 1;
  kind: "rick_human_gate_alone_activity_v1";
  activity_id: string;
  policy_kind: AlonePolicyKind;
  summary: string;
  detail: Record<string, unknown> | null;
  logged_at: string;
};

export type PolicyDocumentSection = {
  id: string;
  title: string;
  verdict: PolicyVerdict;
  items: string[];
};

export type HumanGatePolicyDocument = {
  schemaVersion: 1;
  kind: typeof HUMAN_GATE_POLICY_SCHEMA;
  policyVersion: typeof HUMAN_GATE_POLICY_VERSION;
  title: string;
  unknownDefault: "REQUIRES_GATE";
  quietHours: QuietHoursConfig;
  batching: {
    sameKindOnly: true;
    oneApproveCoversListedSet: true;
    failedRevalidationDropsOnlyThatItem: true;
  };
  sections: PolicyDocumentSection[];
};
