/**
 * Night Shift durable continuation events + exit handoff receipts.
 *
 * Ordinary library only. Does NOT arm PROCESS_RESTART_TRIGGER.
 * HOURLY_POLLING remains OFF. Trigger adapters stay DISARMED until
 * Michael APPROVE via NS-P71 human decision packet.
 */
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { NightShiftSessionState } from "./task-types";
import { MINIMUM_ACTIVE_WORK_MS } from "./session-controller";

export type ContinuationEventKind =
  | "TASK_COMPLETED"
  | "REVIEW_COMPLETED"
  | "MERGE_COMPLETED"
  | "POSTMERGE_COMPLETED"
  | "BLOCK_RESOLVED"
  | "WORKER_EXITED_WITH_RESUMABLE_STATE"
  | "PROCESS_RESTART_REQUIRED"
  | "QUEUE_MUTATED";

export type ContinuationEvent = {
  schema: "rick.night-shift.continuation-event.v1";
  eventId: string;
  sessionId: string;
  kind: ContinuationEventKind;
  taskId: string | null;
  workerLeaseId: string | null;
  continuationGeneration: number;
  createdAt: string;
  detail: string;
  /** Dedup key — same logical event must collide. */
  idempotencyKey: string;
};

export type TriggerReceiptStatus =
  | "ACCEPTED"
  | "DUPLICATE_IGNORED"
  | "STALE_IGNORED"
  | "DISARMED_REFUSED"
  | "REJECTED";

export type TriggerReceipt = {
  schema: "rick.night-shift.trigger-receipt.v1";
  receiptId: string;
  eventId: string;
  sessionId: string;
  continuationGeneration: number;
  triggerMechanism: string;
  status: TriggerReceiptStatus;
  acceptedAt: string | null;
  detail: string;
};

export type ProcessExitHandoff = {
  schema: "rick.night-shift.process-exit-handoff.v1";
  sessionId: string;
  status: string;
  activeWorkMs: number;
  minimumActiveWorkMs: number;
  currentTaskId: string | null;
  currentPhase: string | null;
  lastCompletedTaskId: string | null;
  nextEligibleTaskId: string | null;
  leases: NightShiftSessionState["leases"];
  pendingEventIds: string[];
  continuationGeneration: number;
  lastProgressAt: string;
  triggerReceipt: TriggerReceipt | null;
  /** True only when receipt.status === ACCEPTED. */
  handoffClaimOk: boolean;
  hourlyPolling: "OFF";
};

export type RestartTriggerMechanismId =
  | "cursor_subscribe_timer"
  | "cursor_cloud_agent_spawn_api"
  | "github_origin_workflow"
  | "hermes_windows_daemon"
  | "control_center_launcher"
  | "fixture_file_trigger";

export type RestartTriggerCapability = {
  mechanism: RestartTriggerMechanismId;
  alreadyExists: boolean;
  canStartFreshProcess: boolean;
  eventDriven: boolean;
  requiresPolling: boolean;
  requiresNewCredential: boolean;
  requiresNewPermission: boolean;
  requiresInfraChange: boolean;
  requiresHumanApproval: boolean;
  armed: boolean;
  failureMode: string;
};

/** Inventory snapshot — keep in sync with NS-P71 packet. */
export const RESTART_TRIGGER_CAPABILITY_INVENTORY: RestartTriggerCapability[] = [
  {
    mechanism: "cursor_subscribe_timer",
    alreadyExists: true,
    canStartFreshProcess: true,
    eventDriven: true,
    requiresPolling: false,
    requiresNewCredential: false,
    requiresNewPermission: false,
    requiresInfraChange: false,
    requiresHumanApproval: true,
    armed: false,
    failureMode:
      "MCP subscribe_timer can enqueue a follow-up after turn end, but Night Shift TIMER_ARMED=NO; arming is HUMAN_GATE (NS-P71). Not wired in-repo.",
  },
  {
    mechanism: "cursor_cloud_agent_spawn_api",
    alreadyExists: true,
    canStartFreshProcess: true,
    eventDriven: true,
    requiresPolling: false,
    requiresNewCredential: false,
    requiresNewPermission: false,
    requiresInfraChange: false,
    requiresHumanApproval: true,
    armed: false,
    failureMode:
      "Real adapter at src/lib/rick-worker-orchestrator/adapters/cursor-cloud-worker-adapter.ts (API v1). Live launch requires RICK_CURSOR_CLOUD_WORKER_LAUNCH_ENABLED=1 (NO_SPEND wall). Night Shift TIMER_ARMED remains HUMAN_GATE.",
  },
  {
    mechanism: "github_origin_workflow",
    alreadyExists: false,
    canStartFreshProcess: false,
    eventDriven: false,
    requiresPolling: false,
    requiresNewCredential: false,
    requiresNewPermission: true,
    requiresInfraChange: true,
    requiresHumanApproval: true,
    armed: false,
    failureMode:
      "Only Pages deploy workflow exists; nothing relaunches Night Shift / cloud agent.",
  },
  {
    mechanism: "hermes_windows_daemon",
    alreadyExists: false,
    canStartFreshProcess: false,
    eventDriven: false,
    requiresPolling: true,
    requiresNewCredential: false,
    requiresNewPermission: true,
    requiresInfraChange: true,
    requiresHumanApproval: true,
    armed: false,
    failureMode:
      "No NS daemon/schtasks; sync-hermes.ps1 does not start controllers. New persistent service = infra + approval.",
  },
  {
    mechanism: "control_center_launcher",
    alreadyExists: false,
    canStartFreshProcess: false,
    eventDriven: false,
    requiresPolling: false,
    requiresNewCredential: false,
    requiresNewPermission: true,
    requiresInfraChange: true,
    requiresHumanApproval: true,
    armed: false,
    failureMode: "CC /night-shift is read-only; Live Ops documents no agent spawn.",
  },
  {
    mechanism: "fixture_file_trigger",
    alreadyExists: true,
    canStartFreshProcess: true,
    eventDriven: true,
    requiresPolling: false,
    requiresNewCredential: false,
    requiresNewPermission: false,
    requiresInfraChange: false,
    requiresHumanApproval: false,
    armed: false,
    failureMode:
      "Test-only durable trigger file for smokes. Not a production PROCESS_RESTART_TRIGGER.",
  },
];

function id(prefix: string): string {
  return `${prefix}_${createHash("sha256")
    .update(randomBytes(12))
    .digest("hex")
    .slice(0, 12)}`;
}

export function makeContinuationEvent(opts: {
  sessionId: string;
  kind: ContinuationEventKind;
  continuationGeneration: number;
  taskId?: string | null;
  workerLeaseId?: string | null;
  detail: string;
  createdAt?: string;
}): ContinuationEvent {
  const createdAt = opts.createdAt || new Date().toISOString();
  const idempotencyKey = [
    opts.sessionId,
    opts.kind,
    opts.taskId || "",
    String(opts.continuationGeneration),
    opts.detail,
  ].join("|");
  return {
    schema: "rick.night-shift.continuation-event.v1",
    eventId: id("nsev"),
    sessionId: opts.sessionId,
    kind: opts.kind,
    taskId: opts.taskId ?? null,
    workerLeaseId: opts.workerLeaseId ?? null,
    continuationGeneration: opts.continuationGeneration,
    createdAt,
    detail: opts.detail,
    idempotencyKey,
  };
}

export type ContinuationStore = {
  schema: "rick.night-shift.continuation-store.v1";
  sessionId: string;
  continuationGeneration: number;
  events: ContinuationEvent[];
  receipts: TriggerReceipt[];
  /** eventId → first accepted receiptId */
  claimedByEventId: Record<string, string>;
  /** idempotencyKey → eventId */
  eventByIdempotencyKey: Record<string, string>;
  armedMechanism: RestartTriggerMechanismId | null;
  updatedAt: string;
};

export function createContinuationStore(sessionId: string): ContinuationStore {
  return {
    schema: "rick.night-shift.continuation-store.v1",
    sessionId,
    continuationGeneration: 1,
    events: [],
    receipts: [],
    claimedByEventId: {},
    eventByIdempotencyKey: {},
    armedMechanism: null,
    updatedAt: new Date().toISOString(),
  };
}

/** Canonical + Hermes mirror paths for the durable continuation store. */
export function defaultContinuationStorePaths(repoRoot = process.cwd()): {
  canonical: string;
  hermesMirror: string;
} {
  return {
    canonical: path.join(
      repoRoot,
      "rick/reviews/night-shift/RICK_NIGHT_SHIFT_CONTINUATION.json",
    ),
    hermesMirror: path.join(
      repoRoot,
      ".hermes/development/night-shift/RICK_NIGHT_SHIFT_CONTINUATION.json",
    ),
  };
}

/**
 * NS-P79: commit TASK_COMPLETED into the durable continuation store.
 * Does NOT arm PROCESS_RESTART_TRIGGER / timers. Idempotent by key.
 */
export function persistTaskCompletedContinuation(opts: {
  session: NightShiftSessionState;
  taskId: string;
  workerId?: string | null;
  storePath?: string;
  repoRoot?: string;
}): {
  ok: boolean;
  duplicate: boolean;
  eventId: string | null;
  reason: string;
  path: string;
} {
  const paths = defaultContinuationStorePaths(opts.repoRoot);
  const storePath = opts.storePath || paths.canonical;
  let store =
    loadContinuationStore(storePath) ||
    loadContinuationStore(paths.hermesMirror) ||
    createContinuationStore(opts.session.sessionId);

  if (store.sessionId !== opts.session.sessionId) {
    store = createContinuationStore(opts.session.sessionId);
  }

  const event = makeContinuationEvent({
    sessionId: opts.session.sessionId,
    kind: "TASK_COMPLETED",
    continuationGeneration: store.continuationGeneration,
    taskId: opts.taskId,
    workerLeaseId: opts.workerId ?? null,
    detail: `TASK_COMPLETED ${opts.taskId}`,
  });
  const committed = commitContinuationEvent(store, event);
  const saved = saveContinuationStore(storePath, committed.store);
  if (saved.ok) {
    // Best-effort mirror when writing canonical
    if (storePath === paths.canonical) {
      saveContinuationStore(paths.hermesMirror, committed.store);
    } else if (storePath === paths.hermesMirror) {
      saveContinuationStore(paths.canonical, committed.store);
    }
  }
  return {
    ok: saved.ok,
    duplicate: committed.duplicate,
    eventId: committed.event.eventId,
    reason: saved.ok
      ? committed.duplicate
        ? "duplicate_committed"
        : "committed"
      : saved.reason,
    path: storePath,
  };
}

export function loadContinuationStore(filePath: string): ContinuationStore | null {
  if (!fs.existsSync(filePath)) return null;
  try {
    const data = JSON.parse(fs.readFileSync(filePath, "utf8"));
    if (data?.schema !== "rick.night-shift.continuation-store.v1") return null;
    return data as ContinuationStore;
  } catch {
    return null;
  }
}

export function saveContinuationStore(
  filePath: string,
  store: ContinuationStore,
): { ok: boolean; reason: string } {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  try {
    const next = { ...store, updatedAt: new Date().toISOString() };
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2) + "\n", "utf8");
    fs.renameSync(tmp, filePath);
    return { ok: true, reason: "saved" };
  } catch (e) {
    try {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
    } catch {
      /* ignore */
    }
    return {
      ok: false,
      reason: e instanceof Error ? e.message : "save_failed",
    };
  }
}

/**
 * Commit event exactly-once by idempotencyKey. Replays return existing event.
 */
export function commitContinuationEvent(
  store: ContinuationStore,
  event: ContinuationEvent,
): { store: ContinuationStore; event: ContinuationEvent; duplicate: boolean } {
  const existingId = store.eventByIdempotencyKey[event.idempotencyKey];
  if (existingId) {
    const existing = store.events.find((e) => e.eventId === existingId)!;
    return { store, event: existing, duplicate: true };
  }
  return {
    store: {
      ...store,
      events: [...store.events, event],
      eventByIdempotencyKey: {
        ...store.eventByIdempotencyKey,
        [event.idempotencyKey]: event.eventId,
      },
    },
    event,
    duplicate: false,
  };
}

/**
 * Attempt to accept a trigger for an event. Idempotent: second claim → DUPLICATE_IGNORED.
 * If mechanism not armed → DISARMED_REFUSED (except fixture_file_trigger when allowFixture).
 */
export function claimContinuationTrigger(
  store: ContinuationStore,
  opts: {
    eventId: string;
    mechanism: RestartTriggerMechanismId;
    allowFixture?: boolean;
    nowIso?: string;
  },
): { store: ContinuationStore; receipt: TriggerReceipt } {
  const now = opts.nowIso || new Date().toISOString();
  const event = store.events.find((e) => e.eventId === opts.eventId);
  if (!event) {
    const receipt: TriggerReceipt = {
      schema: "rick.night-shift.trigger-receipt.v1",
      receiptId: id("nsrc"),
      eventId: opts.eventId,
      sessionId: store.sessionId,
      continuationGeneration: store.continuationGeneration,
      triggerMechanism: opts.mechanism,
      status: "REJECTED",
      acceptedAt: null,
      detail: "event_not_found",
    };
    return { store: { ...store, receipts: [...store.receipts, receipt] }, receipt };
  }

  const prior = store.claimedByEventId[event.eventId];
  if (prior) {
    const receipt: TriggerReceipt = {
      schema: "rick.night-shift.trigger-receipt.v1",
      receiptId: id("nsrc"),
      eventId: event.eventId,
      sessionId: store.sessionId,
      continuationGeneration: event.continuationGeneration,
      triggerMechanism: opts.mechanism,
      status: "DUPLICATE_IGNORED",
      acceptedAt: null,
      detail: `already_claimed_by:${prior}`,
    };
    return { store: { ...store, receipts: [...store.receipts, receipt] }, receipt };
  }

  if (event.continuationGeneration < store.continuationGeneration) {
    const receipt: TriggerReceipt = {
      schema: "rick.night-shift.trigger-receipt.v1",
      receiptId: id("nsrc"),
      eventId: event.eventId,
      sessionId: store.sessionId,
      continuationGeneration: event.continuationGeneration,
      triggerMechanism: opts.mechanism,
      status: "STALE_IGNORED",
      acceptedAt: null,
      detail: "stale_generation",
    };
    return { store: { ...store, receipts: [...store.receipts, receipt] }, receipt };
  }

  const armed =
    store.armedMechanism === opts.mechanism ||
    (opts.allowFixture && opts.mechanism === "fixture_file_trigger");
  if (!armed) {
    const receipt: TriggerReceipt = {
      schema: "rick.night-shift.trigger-receipt.v1",
      receiptId: id("nsrc"),
      eventId: event.eventId,
      sessionId: store.sessionId,
      continuationGeneration: event.continuationGeneration,
      triggerMechanism: opts.mechanism,
      status: "DISARMED_REFUSED",
      acceptedAt: null,
      detail: "PROCESS_RESTART_TRIGGER_DISARMED — requires NS-P71 APPROVE to arm",
    };
    return { store: { ...store, receipts: [...store.receipts, receipt] }, receipt };
  }

  const receipt: TriggerReceipt = {
    schema: "rick.night-shift.trigger-receipt.v1",
    receiptId: id("nsrc"),
    eventId: event.eventId,
    sessionId: store.sessionId,
    continuationGeneration: event.continuationGeneration,
    triggerMechanism: opts.mechanism,
    status: "ACCEPTED",
    acceptedAt: now,
    detail: "trigger_accepted",
  };
  return {
    store: {
      ...store,
      receipts: [...store.receipts, receipt],
      claimedByEventId: {
        ...store.claimedByEventId,
        [event.eventId]: receipt.receiptId,
      },
      continuationGeneration: store.continuationGeneration + 1,
    },
    receipt,
  };
}

export function buildProcessExitHandoff(opts: {
  session: NightShiftSessionState;
  pendingEvents: ContinuationEvent[];
  continuationGeneration: number;
  triggerReceipt: TriggerReceipt | null;
  nextEligibleTaskId?: string | null;
}): ProcessExitHandoff {
  const running = opts.session.tasks.find(
    (t) => t.state === "RUNNING" || t.state === "REPAIRING",
  );
  const completed = [...opts.session.tasks]
    .filter((t) => t.state === "DONE" || t.state === "COMPLETED")
    .sort((a, b) => String(b.completedAt || "").localeCompare(String(a.completedAt || "")));
  const ready = opts.session.tasks.find((t) => t.state === "READY");
  return {
    schema: "rick.night-shift.process-exit-handoff.v1",
    sessionId: opts.session.sessionId,
    status: opts.session.status,
    activeWorkMs: opts.session.activeWorkMs || 0,
    minimumActiveWorkMs: MINIMUM_ACTIVE_WORK_MS,
    currentTaskId: running?.taskId ?? null,
    currentPhase: running?.phase ?? null,
    lastCompletedTaskId: completed[0]?.taskId ?? null,
    nextEligibleTaskId: opts.nextEligibleTaskId ?? ready?.taskId ?? null,
    leases: opts.session.leases,
    pendingEventIds: opts.pendingEvents.map((e) => e.eventId),
    continuationGeneration: opts.continuationGeneration,
    lastProgressAt: new Date().toISOString(),
    triggerReceipt: opts.triggerReceipt,
    handoffClaimOk: opts.triggerReceipt?.status === "ACCEPTED",
    hourlyPolling: "OFF",
  };
}

/**
 * True when ACTIVE session below 10h with eligible work and no RUNNING worker
 * must schedule continuation (once a trigger is armed).
 */
export function needsProcessRestart(session: NightShiftSessionState): boolean {
  if (session.status !== "ACTIVE" && session.status !== "PARKED_HUMAN_CONTINUE") {
    return false;
  }
  if ((session.activeWorkMs || 0) >= MINIMUM_ACTIVE_WORK_MS) return false;
  const hasRunning = session.tasks.some(
    (t) => t.state === "RUNNING" || t.state === "REPAIRING",
  );
  if (hasRunning) return false;
  return session.tasks.some((t) => t.state === "READY");
}

export function bestExistingTrigger(): RestartTriggerCapability {
  return RESTART_TRIGGER_CAPABILITY_INVENTORY.find(
    (c) => c.mechanism === "cursor_subscribe_timer",
  )!;
}

export function newInfraRequiredForProductionRestart(): boolean {
  // Timer exists in env MCP — no new infra to *call* it; arming needs human.
  // Any alternative (daemon/workflow/spawn API) needs new infra.
  return false;
}
