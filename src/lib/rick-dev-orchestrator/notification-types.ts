/**
 * Development Orchestrator notifications — Stage 1 inbox + Stage 2 Discord fields.
 * Notify only on STOP results. Silent while RUNNING / ordinary PASS.
 * Separate from contracts StageRun (runId/stageId) — adapter maps at notify time.
 */

/** Results that must notify Michael (STOP conditions). */
export const NOTIFY_STOP_RESULTS = [
  "REVIEW_REQUIRED",
  "FAIL",
  "BLOCKED",
  "EXTERNAL_SETUP_REQUIRED",
  "MONEY_GATE",
  "HARDWARE_GATE",
  "HUMAN_ACTION_REQUIRED",
  /** Recoverable provider/usage-limit pauses — never a FAIL. */
  "PAUSED_RECOVERABLE",
  "USAGE_LIMIT",
  "PROVIDER_QUOTA_EXHAUSTED",
  "RATE_LIMITED",
] as const;

export type NotifyStopResult = (typeof NOTIFY_STOP_RESULTS)[number];

/**
 * Discord BUILD ALERT check fields.
 * Smoke/Audit: PASS | FAIL | NOT_REQUIRED (never invent PASS; never use NOT_RUN).
 * Security/Autonomy: PASS | FAIL when evidence exists; NOT_AVAILABLE / UNKNOWN otherwise.
 */
export type CheckResult =
  | "PASS"
  | "FAIL"
  | "SKIPPED"
  | "UNKNOWN"
  | "NOT_REQUIRED"
  | "NOT_AVAILABLE";

export type OrchestratorNotificationPayload = {
  stage: string;
  result: NotifyStopResult;
  stopReason: string;
  smokeResult: CheckResult;
  auditResult: CheckResult;
  securityResult: CheckResult;
  autonomyResult: CheckResult;
  chatgptReviewNeeded: boolean;
  stopPacketPath: string;
  stageRunId: string;
  notifiedAt: string;
  /** Persistent cross-run Discord dedupe key (stageId|hash|type|destination). */
  deliveryKey?: string;
  /** Canonical STOP packet content hash (excludes volatile path/timestamps). */
  stopPacketHash?: string;
  /** Stage 2 extensions */
  automatedReviewResult?: string | null;
  humanActionRequired?: boolean;
  branch?: string | null;
  prUrl?: string | null;
  lane?: string | null;
  stageResult?: string | null;
  nextStageEligibility?: string | null;
};

export type DiscordDeliveryMode =
  | "FIXTURE"
  | "WEBHOOK"
  | "GATEWAY_UNAVAILABLE"
  | "NOT_CONFIGURED";

export type NotificationDeliveryAttempt = {
  at: string;
  channel: "discord";
  mode: DiscordDeliveryMode;
  ok: boolean;
  detail: string;
};

export type NotificationDispatchResult = {
  sent: boolean;
  silent: boolean;
  reason:
    | "SENT"
    | "SILENT_RUNNING"
    | "SILENT_NON_STOP"
    | "DEDUPED"
    | "INVALID_RUN";
  notificationId?: string;
  payload?: OrchestratorNotificationPayload;
  discord?: {
    mode: DiscordDeliveryMode;
    ok: boolean;
    detail: string;
  };
};

export type StoredNotification = {
  id: string;
  payload: OrchestratorNotificationPayload;
  channel: "inbox" | "attention" | "file" | "discord";
  createdAt: string;
  acknowledged: boolean;
  deliveryAttempts?: NotificationDeliveryAttempt[];
  /** Denormalized for fast persistent dedupe across restarts. */
  deliveryKey?: string;
};
