/**
 * Monitoring & Alerting Foundation — Stage 1 (ORDINARY) canonical types.
 * Internal health/status/events/alerts only. No live transport, no BOG open,
 * no credential mutation, no customer messaging.
 */

export type MonitoringSeverity =
  | "INFO"
  | "NOTICE"
  | "WARNING"
  | "ERROR"
  | "CRITICAL";

export type MonitoringEventType =
  | "SYSTEM_HEALTH"
  | "CONTROLLER_HEALTH"
  | "WORKER_HEALTH"
  | "JOB_STARTED"
  | "JOB_COMPLETED"
  | "JOB_FAILED"
  | "JOB_STALLED"
  | "WORKER_STALE"
  | "OPENAI_REVIEW_FAILED"
  | "OPENAI_REVIEW_REVISED"
  | "MERGE_FAILED"
  | "POST_MERGE_VERIFY_FAILED"
  | "SECURITY_GATE_BLOCK"
  | "AUTHORITY_GATE_BLOCK"
  | "BOG_BLOCK"
  | "RECONCILE_REQUIRED"
  | "TRANSPORT_STATUS_DEGRADED"
  | "SANDBOX_STATUS_DEGRADED"
  | "PERIMETER_STATUS_DEGRADED";

export const ALL_MONITORING_EVENT_TYPES: MonitoringEventType[] = [
  "SYSTEM_HEALTH",
  "CONTROLLER_HEALTH",
  "WORKER_HEALTH",
  "JOB_STARTED",
  "JOB_COMPLETED",
  "JOB_FAILED",
  "JOB_STALLED",
  "WORKER_STALE",
  "OPENAI_REVIEW_FAILED",
  "OPENAI_REVIEW_REVISED",
  "MERGE_FAILED",
  "POST_MERGE_VERIFY_FAILED",
  "SECURITY_GATE_BLOCK",
  "AUTHORITY_GATE_BLOCK",
  "BOG_BLOCK",
  "RECONCILE_REQUIRED",
  "TRANSPORT_STATUS_DEGRADED",
  "SANDBOX_STATUS_DEGRADED",
  "PERIMETER_STATUS_DEGRADED",
];

export type MonitoringEventStatus =
  | "ACTIVE"
  | "CLEARED"
  | "SUPERSEDED"
  | "IGNORED";

export type MonitoringProvenance =
  | "OBSERVED"
  | "INFERRED"
  | "STALE"
  | "UNKNOWN"
  | "FIXTURE";

export type FixtureLabel = "FIXTURE" | "FIXTURE_ONLY" | "NOT_LIVE";

export type AlertState =
  | "OPEN"
  | "ACKNOWLEDGED"
  | "RESOLVED"
  | "SUPPRESSED"
  | "RATE_LIMITED";

export type HealthLevel =
  | "HEALTHY"
  | "DEGRADED"
  | "UNHEALTHY"
  | "UNKNOWN"
  | "FIXTURE_HEALTHY"
  | "FIXTURE_DEGRADED";

export type NotificationChannelKind =
  | "INTERNAL_CONSOLE"
  | "INTERNAL_FILE"
  | "ALREADY_AUTHORIZED_DISCORD_ORCH"
  | "FIXTURE_SINK";

export type MonitoringEvent = {
  eventId: string;
  eventType: MonitoringEventType;
  severity: MonitoringSeverity;
  stageId: string;
  runId: string;
  taskId?: string;
  workerId?: string;
  source: string;
  observedAt: string;
  summary: string;
  evidenceRef?: string;
  dedupeKey: string;
  correlationId: string;
  status: MonitoringEventStatus;
  provenance: MonitoringProvenance;
  fixtureLabels?: FixtureLabel[];
};

export type EvidenceRecord = {
  evidenceId: string;
  summary: string;
  observedAt: string;
  provenance: MonitoringProvenance;
  source: string;
  details?: Record<string, unknown>;
  fixtureLabels?: FixtureLabel[];
};

export type AlertRecord = {
  alertId: string;
  dedupeKey: string;
  eventType: MonitoringEventType;
  severity: MonitoringSeverity;
  state: AlertState;
  count: number;
  firstSeenAt: string;
  lastSeenAt: string;
  summary: string;
  correlationId: string;
  stageId: string;
  runId: string;
  provenance: MonitoringProvenance;
  fixtureLabels?: FixtureLabel[];
  resolvedAt?: string;
  resolutionEventId?: string;
  cooldownUntil?: string;
  lastNotifiedAt?: string;
};

export type HealthComponent = {
  componentId: string;
  label: string;
  level: HealthLevel;
  provenance: MonitoringProvenance;
  evidenceRef?: string;
  observedAt?: string;
  summary: string;
  fixtureLabels?: FixtureLabel[];
};

export type HealthSummary = {
  overall: HealthLevel;
  provenance: MonitoringProvenance;
  components: HealthComponent[];
  liveHealthyCertified: false;
  fixtureHealthyCertifiesLive: false;
  generatedAt: string;
  notes: string[];
};

export type NotificationIntent = {
  intentId: string;
  channel: NotificationChannelKind;
  alertId: string;
  severity: MonitoringSeverity;
  summary: string;
  fixtureOnly: boolean;
  fixtureLabels?: FixtureLabel[];
  createdAt: string;
  createsCredentials: false;
  createsCustomerMessage: false;
};

export type MonitoringAuthorityStamp = {
  CLASSIFICATION: "ORDINARY_DEVELOPMENT";
  ORDINARY_BOUNDS: "INTERNAL_ONLY";
  BUSINESS_OPERATIONS_GATE: "CLOSED";
  GATE_OPEN_DECISION_C: "KEEP_CLOSED";
  LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED";
  TENANT_ISOLATION_VERIFIED: "NO";
  AUTHORITY_EXPANSION: "NO";
  LIVE_HEALTH_CERTIFIED_FROM_FIXTURE: "NO";
  CUSTOMER_MESSAGING: "NO";
  PRODUCTION_INFRA_MUTATION: "NO";
  CREDENTIAL_MUTATION: "NO";
  LIVE_TRANSPORT: "NO";
};

export type MonitoringReport = {
  reportId: string;
  generatedAt: string;
  stageId: string;
  runId: string;
  health: HealthSummary;
  openAlertCount: number;
  eventCount: number;
  authority: MonitoringAuthorityStamp;
  notes: string[];
  fixtureLabels?: FixtureLabel[];
};

export const STAGE_ID = "rick-monitoring-alerting-foundation-stage1" as const;

export const DEFAULT_DEDUPE_WINDOW_MS = 60_000;
export const DEFAULT_COOLDOWN_MS = 30_000;
export const DEFAULT_RATE_LIMIT_PER_WINDOW = 5;
export const DEFAULT_HISTORY_BOUND = 200;
export const DEFAULT_ALERT_QUEUE_BOUND = 100;

export const FIXTURE_LABELS: FixtureLabel[] = [
  "FIXTURE",
  "FIXTURE_ONLY",
  "NOT_LIVE",
];
