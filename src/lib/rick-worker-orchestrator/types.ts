/**
 * Generic worker orchestrator contracts.
 * Scheduler owns durable truth; Cursor is one replaceable WorkerAdapter.
 */

export const AUTO_REPAIR_MAX_CYCLES = 3;

export type RoadmapTaskState =
  | "READY"
  | "RUNNING"
  | "WAITING_HUMAN_FOREGROUND"
  | "PARKED_AWAITING_HUMAN"
  | "APPROVED_PENDING_RESUME"
  | "BLOCKED_DEPENDENCY"
  | "AWAITING_INSPECTION"
  | "DONE"
  | "FAILED_RETRYABLE"
  | "ESCALATED";

export type WorkerJobState =
  | "QUEUED"
  | "LAUNCHING"
  | "RUNNING"
  | "SUCCEEDED"
  | "FAILED_RETRYABLE"
  | "FAILED_TERMINAL"
  | "CANCELLED"
  | "UNKNOWN_RECONCILE_REQUIRED";

export type SchedulerEventKind =
  | "CONTROLLER_STARTUP"
  | "WORKER_RUN_FINISHED"
  | "HUMAN_GATE_APPROVED"
  | "HUMAN_GATE_DENIED"
  | "HUMAN_GATE_DEADLINE"
  | "ROADMAP_TASK_CREATED"
  | "DEPENDENCY_SATISFIED"
  | "WORKER_RETRYABLE_FAILURE"
  | "ACTIVATION_RECONCILE"
  | "INSTALL_RECONCILE"
  | "LIVENESS_TICK"
  | "NO_COMPATIBLE_WORKER_AVAILABLE"
  | "SAFETY_STOP"
  | "SELECTED_ONLY";

export type RoadmapTask = {
  schemaVersion: 1;
  kind: "roadmap_task_v1";
  task_id: string;
  roadmap_item: string;
  title: string;
  state: RoadmapTaskState;
  priority: number;
  depends_on: string[];
  blocked_reason: string | null;
  active_worker_job_id: string | null;
  gate_id: string | null;
  repair_cycles: number;
  input_hash: string | null;
  assigned_permanent_ai_id: string | null;
  created_at: string;
  updated_at: string;
  finished_at: string | null;
  last_error: string | null;
  idempotency_key: string | null;
  /** Set on tasks the loop doctor made from Michael's roadmap inbox. */
  added_by?: string | null;
  added_at?: string | null;
  inbox_id?: string | null;
  /** Rick's report card for the landed work (grade A-F and two plain lines). Written by the report-card backfill and the doctor. */
  /** How many times the task went back to READY because its landed work graded below a C. */
  quality_redos?: number | null;
  report_card?: { pr: number; grade: string; score: number; did_well: string; improve: string; at: string } | null;
};

export type WorkerJob = {
  schemaVersion: 1;
  kind: "worker_job_v1";
  worker_job_id: string;
  task_id: string;
  roadmap_item: string;
  worker_adapter: string;
  worker_provider: string;
  worker_agent_id: string | null;
  provider_run_id: string | null;
  requested_at: string;
  started_at: string | null;
  finished_at: string | null;
  state: WorkerJobState;
  attempt: number;
  input_hash: string | null;
  task_bind: string | null;
  result_metadata: Record<string, unknown> | null;
  failure_metadata: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
  idempotency_key: string;
  /** Reliability plan Fix 1: every job carries its own hard deadline, written when it is created. The job cannot move it. */
  deadline_at?: string;
  /** Last REAL progress event (branch pushed, pull request opened), written by the doctor. "Still running" never counts. */
  last_progress_at?: string | null;
};

export type SchedulerEvent = {
  schemaVersion: 1;
  kind: "scheduler_event_v1";
  event_id: string;
  event_kind: SchedulerEventKind;
  task_id: string | null;
  worker_job_id: string | null;
  gate_id: string | null;
  detail: string;
  created_at: string;
  payload: Record<string, unknown>;
};

export type LaunchRequest = {
  task: RoadmapTask;
  prompt_text: string;
  idempotency_key: string;
  preferred_agent_id?: string | null;
  repo_url?: string | null;
  starting_ref?: string | null;
  /** Cursor cloud model. Cheap Composer 2.5 unless the scheduler upgrades it. */
  cursor_model?: { id: string; params?: Array<{ id: string; value: string }> };
  /** Bound after durable worker job create — required by local-process. */
  worker_job_id?: string;
  attempt_id?: string;
  result_location?: string;
  timeout_ms?: number;
  workdir?: string;
};

/** Durable noninteractive worker launch / completion record. */
export type WorkerLaunchRecord = {
  schemaVersion: 1;
  kind: "worker_launch_record_v1";
  TASK_ID: string;
  WORKER_JOB_ID: string;
  ATTEMPT_ID: string;
  BASE: string | null;
  RESULT_LOCATION: string;
  TIMEOUT: number;
  PROVIDER: string;
  EXECUTABLE: string;
  PROCESS_ID: number | null;
  STARTED_AT: string;
  FINISHED_AT: string | null;
  EXIT_CODE: number | null;
  RESULT_STATUS: "RUNNING" | "SUCCEEDED" | "FAILED" | "TIMEOUT" | "CRASHED";
  provider_run_id: string;
  argv: string[];
  prompt_file: string | null;
  workdir: string | null;
  node_runtime: Record<string, unknown> | null;
};

export type LaunchResult = {
  ok: boolean;
  worker_agent_id: string | null;
  provider_run_id: string | null;
  state: WorkerJobState;
  error_type: string | null;
  error_message: string | null;
  raw_status: string | null;
};

export type ObserveResult = {
  ok: boolean;
  worker_agent_id: string | null;
  provider_run_id: string | null;
  provider_status: string | null;
  terminal: boolean;
  succeeded: boolean | null;
  error_type: string | null;
  error_message: string | null;
  metadata: Record<string, unknown>;
};

export type NormalizedWorkerResult = {
  worker_job_id: string;
  task_id: string;
  succeeded: boolean;
  retryable: boolean;
  summary: string;
  provider_run_id: string | null;
  worker_agent_id: string | null;
  metadata: Record<string, unknown>;
};

export type PermanentAiIdentity = {
  id: string;
  name: string;
  role: string;
  logical_role: "ORCHESTRATOR_AI" | "SPECIALIST" | null;
  capabilities: string[];
  preferred_worker: string | null;
  preferred_model: string | null;
  availability: "idle" | "working" | "degraded" | "offline";
  current_assignment: string | null;
  state: string;
  health: string;
  memory_context_ref: string | null;
  routing_metadata: Record<string, unknown>;
};
