/**
 * Rick Autonomous Development Controller — continuous mode.
 * Event-driven permanent loop for ordinary stages; human interrupt only on
 * BLOCK / ESCALATE / sensitive gates / roadmap exhausted.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { writeAtomicJson } from "@/lib/rick-dev-orchestrator/atomic";
import {
  createDiscordNotifier,
  type DiscordNotifier,
} from "@/lib/rick-dev-orchestrator/discord-notifier";
import {
  raiseHumanEscalation,
  type EscalationKind,
} from "@/lib/rick-dev-orchestrator/human-escalation";
import {
  ensureCanonicalRoadmap,
  getStage,
} from "@/lib/rick-dev-orchestrator/roadmap";
import { loadStageSpec } from "@/lib/rick-dev-orchestrator/persistence";
import { DEV_ROOT } from "@/lib/rick-dev-orchestrator/persistence";
import { selectNextCanonicalStage } from "./next-stage";
import { evaluateSpawnGate } from "@/lib/rick-night-shift";
import {
  classifyStandingAuthority,
  ownerApprovedMergeOverrideAllowed,
} from "./standing-authority";
import {
  loadMajorStageAudit,
  writeMajorStageAudit,
  type MajorStageAudit,
} from "./stage-audit";
import {
  writeRickRunAudit,
  type RunAuditInput,
} from "./run-audit";
import type { NextStageSelection } from "./types";
import { hookContinuousControllerSensitive } from "@/lib/rick-approval-gate-ordering/hooks";

export const CONTROLLER_STATE_PATH_DEFAULT = path.join(
  DEV_ROOT,
  "AUTONOMOUS_CONTROLLER.json",
);

/** Resolved each call so RICK_AUTONOMOUS_CONTROLLER_PATH / Hermes runtime can override. */
export function resolveControllerStatePath(): string {
  if (process.env.RICK_AUTONOMOUS_CONTROLLER_PATH) {
    return path.resolve(process.env.RICK_AUTONOMOUS_CONTROLLER_PATH);
  }
  const hermes =
    process.env.HERMES_HOME ||
    (process.env.LOCALAPPDATA
      ? path.join(process.env.LOCALAPPDATA, "hermes")
      : null);
  if (hermes && process.env.RICK_CONTROLLER_USE_HERMES_STATE === "1") {
    return path.join(hermes, "AUTONOMOUS_CONTROLLER.json");
  }
  return CONTROLLER_STATE_PATH_DEFAULT;
}

/** @deprecated prefer resolveControllerStatePath() — kept for import compatibility */
export const CONTROLLER_STATE_PATH = CONTROLLER_STATE_PATH_DEFAULT;

export const CONTROLLER_POLICY_VERSION = "continuous/v1";
export const MAX_AUTO_REVISION_CYCLES = 3;

export type ControllerPhase =
  | "IDLE"
  | "SELECT_NEXT"
  | "START_STAGE"
  | "IMPLEMENT"
  | "VALIDATE"
  | "OPENAI_REVIEW"
  | "AUTO_REPAIR"
  | "AUTO_MERGE"
  | "POST_MERGE_VERIFY"
  | "CLOSEOUT_PENDING"
  | "CLOSEOUT_CLAIMED"
  | "CLOSEOUT_WRITING"
  | "CLOSEOUT_VERIFIED"
  | "RECORD_PASS"
  | "WRITE_AUDIT"
  | "ADVANCE"
  | "WAITING_HUMAN"
  | "ROADMAP_EXHAUSTED"
  | "STOPPED_BLOCK"
  | "STOPPED_ESCALATE";

export type ControllerPersistedState = {
  schemaVersion: 1;
  policyVersion: string;
  phase: ControllerPhase;
  activeStageId: string | null;
  activeRunId: string | null;
  activeBranch: string | null;
  activePr: string | number | null;
  lastReviewId: string | null;
  lastReviewedDiffHash: string | null;
  lastDecision: string | null;
  revisionCycle: number;
  maxRevisionCycles: number;
  duplicateKeys: string[];
  reviewedHashCache: string[];
  usage: {
    cursorRuns: number;
    openAIReviews: number;
    repairCycles: number;
    tests: number;
    duplicatesAvoided: number;
    resumes: number;
    spawns: number;
  };
  lastAuditId: string | null;
  lastPassStageId: string | null;
  nextStageId: string | null;
  interruption: null | {
    kind: string;
    detail: string;
    at: string;
  };
  knownLimitations: string[];
  updatedAt: string;
};

export type ContinuousTickResult = {
  ok: boolean;
  phase: ControllerPhase;
  detail: string;
  selection: NextStageSelection | null;
  audit: MajorStageAudit | null;
  interrupted: boolean;
  continued: boolean;
  duplicateAvoided: boolean;
  runAuditPath?: string | null;
};

/** Best-effort per-run Markdown audit + unique handoff — never throws; never stops the controller. */
export async function emitObservationalRunAudit(
  partial: Partial<RunAuditInput> &
    Pick<
      RunAuditInput,
      | "runId"
      | "stageId"
      | "stageTitle"
      | "askedToDo"
      | "actuallyDid"
      | "currentState"
      | "nextAction"
      | "humanAttentionRequired"
    >,
): Promise<string | null> {
  try {
    const written = await writeRickRunAudit({
      branch: partial.branch || "unknown",
      baseCommit: partial.baseCommit ?? null,
      finalCommit: partial.finalCommit ?? null,
      filesChanged: partial.filesChanged || [],
      tests: partial.tests || [],
      ...partial,
    });
    // Prefer unique handoff path for Michael; fall back to audit path.
    return written.handoffPath || written.path;
  } catch {
    return null;
  }
}

function emptyState(
  partial?: Partial<ControllerPersistedState>,
): ControllerPersistedState {
  return {
    schemaVersion: 1,
    policyVersion: CONTROLLER_POLICY_VERSION,
    phase: "IDLE",
    activeStageId: null,
    activeRunId: null,
    activeBranch: null,
    activePr: null,
    lastReviewId: null,
    lastReviewedDiffHash: null,
    lastDecision: null,
    revisionCycle: 0,
    maxRevisionCycles: MAX_AUTO_REVISION_CYCLES,
    duplicateKeys: [],
    reviewedHashCache: [],
    usage: {
      cursorRuns: 0,
      openAIReviews: 0,
      repairCycles: 0,
      tests: 0,
      duplicatesAvoided: 0,
      resumes: 0,
      spawns: 0,
    },
    lastAuditId: null,
    lastPassStageId: null,
    nextStageId: null,
    interruption: null,
    knownLimitations: [],
    updatedAt: new Date().toISOString(),
    ...partial,
  };
}

export async function loadControllerState(): Promise<ControllerPersistedState> {
  try {
    const raw = await fs.readFile(resolveControllerStatePath(), "utf8");
    return emptyState(JSON.parse(raw) as ControllerPersistedState);
  } catch {
    return emptyState();
  }
}

export async function saveControllerState(
  state: ControllerPersistedState,
): Promise<void> {
  await writeAtomicJson(resolveControllerStatePath(), {
    ...state,
    updatedAt: new Date().toISOString(),
  });
}

function deliveryKey(parts: string[]): string {
  return createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 24);
}

export async function notifyRoadmapExhausted(opts: {
  notifier?: DiscordNotifier;
  lastPassStageId: string | null;
}): Promise<{ sent: boolean; deduped: boolean; detail: string }> {
  const state = await loadControllerState();
  const key = deliveryKey([
    "roadmap-exhausted",
    opts.lastPassStageId || "none",
  ]);
  if (state.duplicateKeys.includes(key)) {
    return { sent: false, deduped: true, detail: "DEDUPED roadmap exhausted" };
  }
  const notifier = opts.notifier || createDiscordNotifier();
  const body = [
    "ROADMAP_EXHAUSTED",
    "No next canonical ordinary development stage.",
    `Last PASS: ${opts.lastPassStageId || "n/a"}`,
    "Waiting for Michael strategic direction.",
    "Do not invent random work.",
  ].join("\n");
  const res = await notifier.send(body);
  state.duplicateKeys = [...state.duplicateKeys, key].slice(-40);
  state.phase = "ROADMAP_EXHAUSTED";
  await saveControllerState(state);
  return {
    sent: Boolean(res.ok),
    deduped: false,
    detail: res.detail || (res.ok ? "sent" : "not sent"),
  };
}

/**
 * Task-local human wait — preferred over interruptForHuman when a durable
 * Discord gate exists. Does NOT globally freeze the controller.
 */
export async function beginTaskLocalHumanGateWait(opts: {
  stageId: string | null;
  taskId: string;
  runId: string | null;
  gateId: string;
  detail: string;
  dispatchedAt?: string;
  notifier?: DiscordNotifier;
}): Promise<{
  ok: true;
  task_id: string;
  gate_id: string;
  phase: ControllerPhase;
  global_stop: false;
}> {
  const { armForegroundHumanGateWait } = await import(
    "@/lib/rick-discord-human-gate/park-continue-scheduler"
  );
  await armForegroundHumanGateWait({
    task_id: opts.taskId,
    stage_id: opts.stageId,
    run_id: opts.runId,
    gate_id: opts.gateId,
    reason: opts.detail,
    dispatched_at: opts.dispatchedAt,
  });
  const state = await loadControllerState();
  // Keep controller able to SELECT_NEXT / continue eligible work.
  if (
    state.phase === "WAITING_HUMAN" ||
    state.phase === "IDLE" ||
    state.phase === "ADVANCE"
  ) {
    state.phase = "SELECT_NEXT";
  }
  state.interruption = {
    kind: "HUMAN_REQUIRED_TASK_LOCAL",
    detail: `${opts.detail} | gate=${opts.gateId} | TASK_LOCAL_NOT_GLOBAL_STOP`,
    at: new Date().toISOString(),
  };
  await saveControllerState(state);

  const notifier = opts.notifier || createDiscordNotifier();
  await raiseHumanEscalation({
    kind: "AMBIGUOUS_HUMAN_DECISION",
    stageId: opts.stageId,
    whatStopped: `Task ${opts.taskId} waiting on durable human gate ${opts.gateId}`,
    why: opts.detail,
    alreadyTried: [],
    repositoryChanged: false,
    decisionNeeded:
      "Michael Discord approval for exact gated task only — controller continues eligible independent work after park",
    send: async (message) => {
      await notifier.send(message);
    },
  });

  await emitObservationalRunAudit({
    runId: opts.runId || `hg_wait_${Date.now().toString(36)}`,
    stageId: opts.stageId || "unknown",
    stageTitle: opts.stageId || "unknown",
    branch: "unknown",
    askedToDo: "Continue autonomous development with task-local human gate",
    actuallyDid: `Task-local WAITING_HUMAN for gate ${opts.gateId}`,
    currentState: `Controller SELECT_NEXT (task-local human wait; not global stop)`,
    nextAction:
      "Await Discord decision OR park after 10m and select eligible independent work",
    humanAttentionRequired: true,
    humanAttentionDetail: opts.detail,
    problemsWarnings: [opts.detail],
    extraNotes: [
      "Hourly polling remains OFF",
      "GLOBAL_CONTROLLER_STOP=NO",
      `GATE_ID=${opts.gateId}`,
    ],
  });

  return {
    ok: true,
    task_id: opts.taskId,
    gate_id: opts.gateId,
    phase: state.phase,
    global_stop: false,
  };
}

/** Run park/continue scheduler tick against durable controller phase. */
export async function tickHumanGateParkContinue(opts: {
  candidates: import("@/lib/rick-discord-human-gate/task-selector").SelectableTask[];
  completedIds?: string[];
  alreadySelected?: string[];
  boundedUnitCompleted?: boolean;
}): Promise<
  import("@/lib/rick-discord-human-gate/park-continue-scheduler").SchedulerTickResult
> {
  const state = await loadControllerState();
  const { tickParkContinueScheduler } = await import(
    "@/lib/rick-discord-human-gate/park-continue-scheduler"
  );
  const tick = await tickParkContinueScheduler({
    controllerPhase: state.phase,
    candidates: opts.candidates,
    completedIds: opts.completedIds,
    alreadySelected: opts.alreadySelected,
    boundedUnitCompleted: opts.boundedUnitCompleted,
  });

  if (tick.next_action === "ENTER_APPROVED_RESUME" && tick.selection?.ok) {
    state.phase = "SELECT_NEXT";
    state.usage.resumes += 1;
    state.interruption = {
      kind: "APPROVED_PENDING_RESUME",
      detail: tick.detail,
      at: new Date().toISOString(),
    };
    await saveControllerState(state);
  } else if (
    tick.next_action === "SELECT_ELIGIBLE" &&
    tick.selection?.ok &&
    (state.phase === "WAITING_HUMAN" || state.phase === "IDLE")
  ) {
    state.phase = "SELECT_NEXT";
    state.activeStageId = tick.selection.selected.stage_id;
    await saveControllerState(state);
  } else if (tick.next_action === "NO_ELIGIBLE_INDEPENDENT_WORK") {
    // Truthful wait — not ROADMAP_EXHAUSTED, not false global stall label alone
    state.interruption = {
      kind: "NO_ELIGIBLE_INDEPENDENT_WORK",
      detail: tick.detail,
      at: new Date().toISOString(),
    };
    await saveControllerState(state);
  }

  // FAC liveness: ALWAYS reconcile + tick worker orchestrator after park/continue.
  // Previously only SELECT_ELIGIBLE / ENTER_APPROVED_RESUME / CONTINUE_ACTIVE ran
  // the tick — so a finished local-process job stayed RUNNING until a lucky wake
  // (WORKER_FINISHED never fired/logged; next task waited on manual wake).
  // Never bypasses human-gate authority; reconcile is fail-closed / non-authoritative.
  try {
    const { tickWorkerOrchestratorScheduler } = await import(
      "@/lib/rick-worker-orchestrator/scheduler"
    );
    await tickWorkerOrchestratorScheduler({});
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    state.interruption = {
      kind: "WORKER_ORCHESTRATOR_TICK_ERROR",
      detail: msg.slice(0, 300),
      at: new Date().toISOString(),
    };
    await saveControllerState(state);
  }

  return tick;
}

/** FAC worker-job startup reconcile — call on controller boot / wake reconcile. */
export async function reconcileFacWorkerOrchestratorOnStartup(): Promise<{
  event_id: string;
  ingested: string[];
  skew_repaired: number;
} | null> {
  try {
    const { controllerStartupReconcile } = await import(
      "@/lib/rick-worker-orchestrator/scheduler"
    );
    return await controllerStartupReconcile();
  } catch {
    return null;
  }
}

export async function interruptForHuman(opts: {
  kind: EscalationKind | "BLOCK" | "ESCALATE" | "HUMAN_REQUIRED";
  stageId: string | null;
  detail: string;
  whatStopped: string;
  notifier?: DiscordNotifier;
  /** When set with HUMAN_REQUIRED, use task-local wait instead of global stop. */
  taskLocalGate?: {
    taskId: string;
    runId: string | null;
    gateId: string;
    dispatchedAt?: string;
  };
}): Promise<void> {
  if (opts.kind === "HUMAN_REQUIRED" && opts.taskLocalGate?.gateId) {
    await beginTaskLocalHumanGateWait({
      stageId: opts.stageId,
      taskId: opts.taskLocalGate.taskId,
      runId: opts.taskLocalGate.runId,
      gateId: opts.taskLocalGate.gateId,
      detail: opts.detail,
      dispatchedAt: opts.taskLocalGate.dispatchedAt,
      notifier: opts.notifier,
    });
    return;
  }

  const state = await loadControllerState();
  if (opts.kind === "BLOCK") state.phase = "STOPPED_BLOCK";
  else if (opts.kind === "HUMAN_REQUIRED") state.phase = "WAITING_HUMAN";
  else state.phase = "STOPPED_ESCALATE";
  state.interruption = {
    kind: opts.kind,
    detail: opts.detail,
    at: new Date().toISOString(),
  };
  await saveControllerState(state);

  const escKind: EscalationKind =
    opts.kind === "BLOCK" || opts.kind === "ESCALATE"
      ? "OPENAI_ESCALATE"
      : opts.kind === "HUMAN_REQUIRED"
        ? "AMBIGUOUS_HUMAN_DECISION"
        : opts.kind;

  const notifier = opts.notifier || createDiscordNotifier();
  await raiseHumanEscalation({
    kind: escKind,
    stageId: opts.stageId,
    whatStopped: opts.whatStopped,
    why: opts.detail,
    alreadyTried: [],
    repositoryChanged: false,
    decisionNeeded:
      opts.kind === "HUMAN_REQUIRED"
        ? "Michael action required — prefer Discord task-local gate when available (global pause only when no gate/task-local path)"
        : "Michael action required — continuous development paused",
    send: async (message) => {
      await notifier.send(message);
    },
  });

  await emitObservationalRunAudit({
    runId: `interrupt_${Date.now().toString(36)}`,
    stageId: opts.stageId || "unknown",
    stageTitle: opts.stageId || "unknown",
    branch: "unknown",
    askedToDo: "Continue autonomous development",
    actuallyDid: `Interrupted: ${opts.kind} — ${opts.whatStopped}`,
    currentState: `Controller stopped (${opts.kind})`,
    nextAction: "Await Michael decision",
    humanAttentionRequired: true,
    humanAttentionDetail: opts.detail,
    problemsWarnings: [opts.detail],
    extraNotes: ["Hourly polling remains OFF"],
  });
}

/**
 * Night Shift discovery-guard consult before stage spawn.
 * Does not expand authority. PARK_HUMAN → continue (do not stop); SKIP_ALREADY_DONE → avoid duplicate.
 */
export function consultNightShiftDiscoveryForStage(opts: {
  stageId: string;
  taskId?: string;
  problemSignature?: string;
}): {
  skip: boolean;
  parkHuman: boolean;
  reason: string;
  action: string;
} {
  const gate = evaluateSpawnGate({
    taskId: opts.taskId || opts.stageId,
    problemSignature: opts.problemSignature,
  });
  if (gate.action === "SKIP_ALREADY_DONE") {
    return {
      skip: true,
      parkHuman: false,
      reason: gate.reason,
      action: gate.action,
    };
  }
  if (gate.action === "PARK_HUMAN") {
    return {
      skip: true,
      parkHuman: true,
      reason: gate.reason,
      action: gate.action,
    };
  }
  return {
    skip: false,
    parkHuman: false,
    reason: gate.reason,
    action: gate.action,
  };
}

/**
 * Pure disposition for Night Shift discovery consult.
 * PARK_HUMAN never interrupts the continuous controller (park-and-continue).
 */
export function nightShiftDiscoveryDisposition(nsConsult: {
  skip: boolean;
  parkHuman: boolean;
  reason: string;
  action: string;
}): {
  skipSpawn: boolean;
  interrupted: boolean;
  continued: boolean;
  recordParkLimitation: boolean;
  detail: string;
} {
  if (!nsConsult.skip) {
    return {
      skipSpawn: false,
      interrupted: false,
      continued: true,
      recordParkLimitation: false,
      detail: "",
    };
  }
  return {
    skipSpawn: true,
    interrupted: false,
    continued: true,
    recordParkLimitation: nsConsult.parkHuman,
    detail: nsConsult.parkHuman
      ? `Night Shift PARK_HUMAN (continue): ${nsConsult.reason}`
      : `Night Shift SKIP_ALREADY_DONE: ${nsConsult.reason}`,
  };
}

/**
 * Duplicate-prevention gate before spawn/PR/review.
 */
export function shouldResumeInsteadOfSpawn(opts: {
  state: ControllerPersistedState;
  stageId: string;
  diffHash?: string | null;
}): { resume: boolean; reason: string } {
  if (
    opts.state.activeStageId === opts.stageId &&
    opts.state.activeRunId &&
    (opts.state.phase === "IMPLEMENT" ||
      opts.state.phase === "VALIDATE" ||
      opts.state.phase === "OPENAI_REVIEW" ||
      opts.state.phase === "AUTO_REPAIR" ||
      opts.state.phase === "AUTO_MERGE" ||
      opts.state.phase === "POST_MERGE_VERIFY")
  ) {
    return { resume: true, reason: "active resumable run" };
  }
  if (
    opts.diffHash &&
    opts.state.reviewedHashCache.includes(opts.diffHash) &&
    opts.state.lastDecision === "APPROVE"
  ) {
    return { resume: true, reason: "same diff already APPROVE-reviewed" };
  }
  if (opts.state.activePr && opts.state.activeStageId === opts.stageId) {
    return { resume: true, reason: "existing PR for stage" };
  }
  return { resume: false, reason: "no duplicate" };
}

/**
 * Apply OpenAI supervisor decision inside continuous loop.
 */
export async function applySupervisorDecision(opts: {
  decision: "APPROVE" | "REVISE" | "BLOCK" | "ESCALATE";
  reviewId: string;
  diffHash: string;
  stageId: string;
  revisionInstructions?: string | null;
}): Promise<ContinuousTickResult> {
  const state = await loadControllerState();
  state.lastDecision = opts.decision;
  state.lastReviewId = opts.reviewId;
  state.lastReviewedDiffHash = opts.diffHash;
  state.usage.openAIReviews += 1;

  if (
    opts.diffHash &&
    state.reviewedHashCache.includes(opts.diffHash) &&
    opts.decision === "APPROVE"
  ) {
    state.usage.duplicatesAvoided += 1;
    await saveControllerState(state);
    return {
      ok: true,
      phase: state.phase,
      detail: "same diff — skipped duplicate OpenAI review application",
      selection: null,
      audit: null,
      interrupted: false,
      continued: true,
      duplicateAvoided: true,
    };
  }
  if (opts.diffHash && !state.reviewedHashCache.includes(opts.diffHash)) {
    state.reviewedHashCache = [...state.reviewedHashCache, opts.diffHash].slice(
      -40,
    );
  }

  if (opts.decision === "BLOCK" || opts.decision === "ESCALATE") {
    await saveControllerState(state);
    await interruptForHuman({
      kind: opts.decision,
      stageId: opts.stageId,
      detail: `${opts.decision} ${opts.reviewId}`,
      whatStopped: `OpenAI ${opts.decision}`,
    });
    return {
      ok: false,
      phase: opts.decision === "BLOCK" ? "STOPPED_BLOCK" : "STOPPED_ESCALATE",
      detail: `Interrupted on ${opts.decision}`,
      selection: null,
      audit: null,
      interrupted: true,
      continued: false,
      duplicateAvoided: false,
    };
  }

  if (opts.decision === "REVISE") {
    state.revisionCycle += 1;
    state.usage.repairCycles += 1;
    if (state.revisionCycle > state.maxRevisionCycles) {
      state.phase = "STOPPED_ESCALATE";
      await saveControllerState(state);
      await interruptForHuman({
        kind: "ESCALATE",
        stageId: opts.stageId,
        detail: `Repair budget exhausted after ${state.maxRevisionCycles} cycles`,
        whatStopped: "REVISE budget exhausted",
      });
      return {
        ok: false,
        phase: "STOPPED_ESCALATE",
        detail: "Repair budget exhausted → ESCALATE",
        selection: null,
        audit: null,
        interrupted: true,
        continued: false,
        duplicateAvoided: false,
      };
    }
    state.phase = "AUTO_REPAIR";
    await saveControllerState(state);
    return {
      ok: true,
      phase: "AUTO_REPAIR",
      detail: `REVISE cycle ${state.revisionCycle}/${state.maxRevisionCycles}: ${opts.revisionInstructions || "repair same candidate"}`,
      selection: null,
      audit: null,
      interrupted: false,
      continued: true,
      duplicateAvoided: false,
    };
  }

  // APPROVE
  state.phase = "AUTO_MERGE";
  await saveControllerState(state);
  return {
    ok: true,
    phase: "AUTO_MERGE",
    detail: `APPROVE ${opts.reviewId} — proceed auto-merge when policy allows`,
    selection: null,
    audit: null,
    interrupted: false,
    continued: true,
    duplicateAvoided: false,
  };
}

/**
 * After durable PASS: select next stage and either auto-start ordinary,
 * WAITING_HUMAN for sensitive, or ROADMAP_EXHAUSTED.
 */
export async function advanceAfterPass(opts: {
  lastPassStageId: string;
  notifier?: DiscordNotifier;
}): Promise<ContinuousTickResult> {
  const selection = await selectNextCanonicalStage({
    afterStageId: opts.lastPassStageId,
  });
  const state = await loadControllerState();
  state.lastPassStageId = opts.lastPassStageId;
  state.nextStageId = selection.nextStageId;
  state.revisionCycle = 0;

  if (selection.outcome === "NO_NEXT_STAGE" || !selection.nextStageId) {
    state.phase = "ROADMAP_EXHAUSTED";
    await saveControllerState(state);
    const n = await notifyRoadmapExhausted({
      notifier: opts.notifier,
      lastPassStageId: opts.lastPassStageId,
    });
    return {
      ok: true,
      phase: "ROADMAP_EXHAUSTED",
      detail: `No next stage — ${n.detail}`,
      selection,
      audit: null,
      interrupted: false,
      continued: false,
      duplicateAvoided: n.deduped,
    };
  }

  const roadmap = await ensureCanonicalRoadmap();
  const staged = getStage(roadmap, selection.nextStageId);
  const spec = await loadStageSpec(selection.nextStageId);
  if (!staged) {
    state.phase = "WAITING_HUMAN";
    await saveControllerState(state);
    return {
      ok: false,
      phase: "WAITING_HUMAN",
      detail: `Next stage ${selection.nextStageId} missing from roadmap`,
      selection,
      audit: null,
      interrupted: true,
      continued: false,
      duplicateAvoided: false,
    };
  }

  const authority = classifyStandingAuthority({ stage: staged, stageSpec: spec });
  const sensitive =
    authority.class !== "ORDINARY_DEVELOPMENT" ||
    !authority.autoContinueEligible;
  const orderedCtrl = hookContinuousControllerSensitive({
    stageId: selection.nextStageId,
    sensitive,
  });
  if (
    sensitive ||
    !orderedCtrl.allow ||
    orderedCtrl.outcome === "ESCALATE"
  ) {
    const detail = `Next stage ${selection.nextStageId} is ${authority.class}: ${authority.blockers.join("; ")}${
      orderedCtrl.pipelineInvoked
        ? ` | ordered=${orderedCtrl.outcome}:${orderedCtrl.reason}`
        : ""
    }`;
    // Prefer Discord roadmap-transition gate over Cursor chat dead-stop.
    // ADVANCE authorizes only from→to; never merge/BOG/Decision D.
    try {
      const { requestRoadmapTransitionAfterComplete } = await import(
        "@/lib/rick-discord-human-gate/roadmap-transition"
      );
      const transition = await requestRoadmapTransitionAfterComplete({
        advance_from: opts.lastPassStageId,
        advance_to_override: selection.nextStageId,
        run_id: `ctrl_advance_${Date.now().toString(36)}`,
        stage_id: selection.nextStageId,
        completed_evidence: `controller:lastPass=${opts.lastPassStageId}`,
        fixtureDeliver: process.env.RICK_ROADMAP_TRANSITION_FIXTURE === "1",
      });
      if (
        transition.resolution.outcome === "HUMAN_APPROVAL_REQUIRED" &&
        transition.dispatch
      ) {
        const gateId = transition.dispatch.gate.gate_id;
        const runId = transition.dispatch.gate.run_id;
        await beginTaskLocalHumanGateWait({
          stageId: selection.nextStageId,
          taskId: `roadmap_transition_${runId}`,
          runId,
          gateId,
          detail,
          notifier: opts.notifier,
        });
        return {
          ok: true,
          phase: "SELECT_NEXT",
          detail: `Task-local Discord roadmap-transition gate ${gateId}: ${opts.lastPassStageId} → ${selection.nextStageId} (controller continues eligible work after park)`,
          selection,
          audit: null,
          interrupted: false,
          continued: true,
          duplicateAvoided: false,
        };
      }
    } catch {
      // Fall through to legacy interrupt if transition mint fails.
    }
    await interruptForHuman({
      kind: "HUMAN_REQUIRED",
      stageId: selection.nextStageId,
      detail,
      whatStopped: "Sensitive / human-gated next stage",
      notifier: opts.notifier,
    });
    return {
      ok: true,
      phase: "WAITING_HUMAN",
      detail,
      selection,
      audit: null,
      interrupted: true,
      continued: false,
      duplicateAvoided: false,
    };
  }

  // Ordinary — start automatically (event: stage start). Does not invent work.
  const resume = shouldResumeInsteadOfSpawn({
    state,
    stageId: selection.nextStageId,
  });
  if (resume.resume) {
    state.usage.resumes += 1;
    state.usage.duplicatesAvoided += 1;
    state.phase = "START_STAGE";
    state.activeStageId = selection.nextStageId;
    await saveControllerState(state);
    return {
      ok: true,
      phase: "START_STAGE",
      detail: `Resume existing work for ${selection.nextStageId}: ${resume.reason}`,
      selection,
      audit: null,
      interrupted: false,
      continued: true,
      duplicateAvoided: true,
    };
  }

  // Night Shift discovery guard — avoid redoing completed / parked human work.
  // PARK_HUMAN must NOT stop the controller (park-and-continue).
  const nsConsult = consultNightShiftDiscoveryForStage({
    stageId: selection.nextStageId,
  });
  const nsDisp = nightShiftDiscoveryDisposition(nsConsult);
  if (nsDisp.skipSpawn) {
    state.usage.duplicatesAvoided += 1;
    if (nsDisp.recordParkLimitation) {
      state.knownLimitations = [
        ...state.knownLimitations,
        `PARK_HUMAN_CONTINUE ${selection.nextStageId}: ${nsConsult.reason}`,
      ].slice(-50);
    }
    await saveControllerState(state);
    return {
      ok: true,
      phase: state.phase,
      detail: nsDisp.detail,
      selection,
      audit: null,
      interrupted: nsDisp.interrupted,
      continued: nsDisp.continued,
      duplicateAvoided: true,
    };
  }

  state.usage.spawns += 1;
  state.phase = "START_STAGE";
  state.activeStageId = selection.nextStageId;
  state.activeRunId = `run_${selection.nextStageId}_${Date.now().toString(36)}`;
  await saveControllerState(state);
  return {
    ok: true,
    phase: "START_STAGE",
    detail: `Auto-started ordinary stage ${selection.nextStageId}`,
    selection,
    audit: null,
    interrupted: false,
    continued: true,
    duplicateAvoided: false,
  };
}

export async function recordStagePassAndAudit(opts: {
  stageId: string;
  title: string;
  mergeCommit: string;
  pr: number | string | null;
  openAIReviewIds: string[];
  reviewedDiffHash: string;
  finalDiffHash: string;
  changedFiles: string[];
  testResults: Record<string, string>;
  revisionCycles: MajorStageAudit["revisionCycles"];
  issuesFound: string[];
  repairsMade: string[];
  knownLimitations: string[];
  securityImpact?: string[];
  authorityImpact?: string[];
  receipts?: string[];
  usageTelemetry?: MajorStageAudit["usageTelemetry"];
  sourceBaseline?: string | null;
  startedAt?: string | null;
  notifier?: DiscordNotifier;
}): Promise<ContinuousTickResult> {
  if (opts.reviewedDiffHash !== opts.finalDiffHash) {
    await interruptForHuman({
      kind: "ESCALATE",
      stageId: opts.stageId,
      detail: "reviewed hash != final hash — refuse PASS",
      whatStopped: "hash mismatch at PASS",
      notifier: opts.notifier,
    });
    return {
      ok: false,
      phase: "STOPPED_ESCALATE",
      detail: "hash mismatch",
      selection: null,
      audit: null,
      interrupted: true,
      continued: false,
      duplicateAvoided: false,
    };
  }

  const existing = await loadMajorStageAudit(opts.stageId);
  if (
    existing &&
    existing.mergeCommit === opts.mergeCommit &&
    existing.finalDiffHash === opts.finalDiffHash
  ) {
    const state = await loadControllerState();
    state.usage.duplicatesAvoided += 1;
    state.lastAuditId = existing.auditId;
    state.lastPassStageId = opts.stageId;
    state.phase = "ADVANCE";
    await saveControllerState(state);
    const advanced = await advanceAfterPass({
      lastPassStageId: opts.stageId,
      notifier: opts.notifier,
    });
    return {
      ...advanced,
      audit: existing,
      duplicateAvoided: true,
      detail: `Duplicate audit avoided; ${advanced.detail}`,
    };
  }

  const written = await writeMajorStageAudit({
    stageId: opts.stageId,
    title: opts.title,
    startedAt: opts.startedAt ?? null,
    completedAt: new Date().toISOString(),
    sourceBaseline: opts.sourceBaseline ?? null,
    pr: opts.pr,
    mergeCommit: opts.mergeCommit,
    changedFiles: opts.changedFiles,
    testResults: opts.testResults,
    openAIReviewIds: opts.openAIReviewIds,
    revisionCycles: opts.revisionCycles,
    issuesFound: opts.issuesFound,
    repairsMade: opts.repairsMade,
    reviewedDiffHash: opts.reviewedDiffHash,
    finalDiffHash: opts.finalDiffHash,
    securityImpact: opts.securityImpact || [
      "BUSINESS_OPERATIONS_GATE unchanged",
      "No spend/publish/deploy enabled",
    ],
    authorityImpact: opts.authorityImpact || [
      "Standing development authority continuous mode",
    ],
    knownLimitations: opts.knownLimitations,
    receipts: opts.receipts || [],
    usageTelemetry: opts.usageTelemetry || {},
    finalPassEvidence: [
      `mergeCommit=${opts.mergeCommit}`,
      `review=${opts.openAIReviewIds.join(",")}`,
      `hash=${opts.finalDiffHash}`,
    ],
    nextStageId: null,
    nextStageOutcome: null,
  });

  const state = await loadControllerState();
  state.phase = "WRITE_AUDIT";
  state.lastAuditId = written.audit.auditId;
  state.lastPassStageId = opts.stageId;
  state.activeStageId = null;
  state.activeRunId = null;
  await saveControllerState(state);

  const advanced = await advanceAfterPass({
    lastPassStageId: opts.stageId,
    notifier: opts.notifier,
  });

  // Patch audit with next stage outcome (non-blocking).
  await writeMajorStageAudit({
    ...written.audit,
    nextStageId: advanced.selection?.nextStageId ?? null,
    nextStageOutcome: advanced.selection?.outcome ?? advanced.phase,
  });

  const runAuditPath = await emitObservationalRunAudit({
    runId: `pass_${opts.stageId}_${opts.mergeCommit.slice(0, 8)}`,
    stageId: opts.stageId,
    stageTitle: opts.title,
    branch: "main",
    baseCommit: opts.sourceBaseline ?? null,
    finalCommit: opts.mergeCommit,
    prNumber: opts.pr,
    askedToDo: `Complete stage ${opts.stageId} under continuous autonomous development.`,
    actuallyDid: `Recorded durable PASS, major-stage audit, and advanced continuous controller (${advanced.phase}).`,
    filesChanged: opts.changedFiles,
    tests: Object.entries(opts.testResults).map(([name, result]) => ({
      name,
      result,
    })),
    openAI: {
      decision: "APPROVE",
      reviewId: opts.openAIReviewIds[opts.openAIReviewIds.length - 1] || null,
      finalDecision: "APPROVE",
      issuesFound: opts.issuesFound,
      revisionCycles: opts.revisionCycles.map((c) => ({
        cycle: c.cycle,
        decision: c.decision,
        reviewId: c.reviewId,
      })),
    },
    repairsMade: opts.repairsMade,
    reviewedDiffHash: opts.reviewedDiffHash,
    finalDiffHash: opts.finalDiffHash,
    hashMatch: opts.reviewedDiffHash === opts.finalDiffHash,
    merge: {
      prStatus: "merged",
      mergeDecision: "auto-merge / standing authority",
      mergeCommit: opts.mergeCommit,
      postMergeVerification: "PASS",
    },
    durableState: {
      stageStatus: "PASS",
      checkpointStatus: "PASS recorded",
      auditReceiptStatus: written.audit.auditId,
    },
    securityAuthority: {
      securityPolicy: false,
      approvalAuthorityPolicy: false,
      businessOperationsGate: false,
      credentialsSecrets: false,
      infrastructure: false,
      money: false,
      publishing: false,
      destructiveExternal: false,
      notes: opts.securityImpact,
    },
    problemsWarnings: opts.knownLimitations,
    currentState: `Stage ${opts.stageId} PASS; controller phase ${advanced.phase}`,
    nextAction: advanced.detail,
    humanAttentionRequired:
      advanced.interrupted || advanced.phase === "ROADMAP_EXHAUSTED"
        ? advanced.phase === "ROADMAP_EXHAUSTED"
          ? true
          : advanced.interrupted
        : false,
    humanAttentionDetail:
      advanced.phase === "ROADMAP_EXHAUSTED"
        ? "No next ordinary roadmap stage. Provide strategic direction / register next stage when ready."
        : advanced.interrupted
          ? advanced.detail
          : null,
    extraNotes: [
      "Major-stage durable audit kept separately under .hermes/development/audits/",
      "This RICK_RUN_AUDIT.md is observational and does not pause ordinary continuous development",
      "Hourly polling remains OFF",
    ],
  });

  return {
    ...advanced,
    audit: written.audit,
    detail: `PASS+audit(${written.created ? "created" : "deduped"}); ${advanced.detail}`,
    runAuditPath,
  };
}

export { ownerApprovedMergeOverrideAllowed, classifyStandingAuthority };

/**
 * After ordinary implementation post-merge verify PASS: run generic mechanical
 * closeout (not stage-specific scripts). Resume-before-spawn; never reimplement.
 */
export async function runMechanicalCloseoutPhase(opts: {
  evidence: import("@/lib/rick-mechanical-post-merge-bookkeeping").CloseoutEvidence;
  stateSnapshot: import("@/lib/rick-mechanical-post-merge-bookkeeping").DurableStateSnapshot;
  successor: import("@/lib/rick-mechanical-post-merge-bookkeeping").SuccessorSelection;
  claimantRunId: string;
  observedBaseCommit: string;
  observedDurableStateHash: string;
  claimsDir?: string;
  land?: import("@/lib/rick-mechanical-post-merge-bookkeeping").LandCloseoutFn;
  existingAudit?: {
    stageId: string;
    mergeCommit: string;
    pr: string | number;
    finalDiffHash: string;
  } | null;
  notifier?: DiscordNotifier;
}): Promise<
  ContinuousTickResult & {
    closeout: import("@/lib/rick-mechanical-post-merge-bookkeeping").CloseoutEngineResult;
  }
> {
  const {
    runMechanicalCloseout,
    resumeAfterImplementationMerge,
  } = await import("@/lib/rick-mechanical-post-merge-bookkeeping");

  const resume = resumeAfterImplementationMerge({
    implementationMerged: true,
    closeoutComplete: Boolean(opts.existingAudit),
    hasImplementationPr: true,
  });
  if (resume.action === "BLOCK") {
    await interruptForHuman({
      kind: "BLOCK",
      stageId: opts.evidence.stageId,
      detail: resume.reason,
      whatStopped: "mechanical closeout resume blocked",
      notifier: opts.notifier,
    });
    const closeout = {
      ok: false,
      lifecycle: "BLOCK" as const,
      patch: null,
      patchHash: null,
      receipt: null,
      claim: null,
      failure: {
        markStagePass: false as const,
        beginNextStage: false as const,
        controllerOutcome: "BLOCK" as const,
        notifyMichael: true as const,
        preserveReceipts: true as const,
        silentRetryDestructive: false as const,
        autoDestructiveRollback: false as const,
        reason: resume.reason,
      },
      detail: resume.reason,
      successorStageId: null,
    };
    return {
      ok: false,
      phase: "STOPPED_BLOCK",
      detail: resume.reason,
      selection: null,
      audit: null,
      interrupted: true,
      continued: false,
      duplicateAvoided: false,
      closeout,
    };
  }

  const ctrl = await loadControllerState();
  ctrl.phase = "CLOSEOUT_PENDING";
  await saveControllerState(ctrl);

  const closeout = await runMechanicalCloseout({
    evidence: opts.evidence,
    state: opts.stateSnapshot,
    successor: opts.successor,
    claimantRunId: opts.claimantRunId,
    observedBaseCommit: opts.observedBaseCommit,
    observedDurableStateHash: opts.observedDurableStateHash,
    claimsDir: opts.claimsDir,
    land: opts.land,
    existingAudit: opts.existingAudit,
  });

  const after = await loadControllerState();
  if (!closeout.ok) {
    after.phase =
      closeout.lifecycle === "ESCALATE" ? "STOPPED_ESCALATE" : "STOPPED_BLOCK";
    after.interruption = {
      kind: closeout.lifecycle === "ESCALATE" ? "ESCALATE" : "BLOCK",
      detail: closeout.detail,
      at: new Date().toISOString(),
    };
    await saveControllerState(after);
    await interruptForHuman({
      kind: closeout.lifecycle === "ESCALATE" ? "ESCALATE" : "BLOCK",
      stageId: opts.evidence.stageId,
      detail: closeout.detail,
      whatStopped: "mechanical closeout failed",
      notifier: opts.notifier,
    });
    return {
      ok: false,
      phase: after.phase,
      detail: closeout.detail,
      selection: null,
      audit: null,
      interrupted: true,
      continued: false,
      duplicateAvoided: false,
      closeout,
    };
  }

  // Map engine lifecycle onto controller phases; PASS only after verified.
  if (closeout.lifecycle === "PASS") {
    after.phase = "CLOSEOUT_VERIFIED";
    after.lastPassStageId = opts.evidence.stageId;
    after.nextStageId = closeout.successorStageId;
    after.interruption = null;
    await saveControllerState(after);
    const advanced = await advanceAfterPass({
      lastPassStageId: opts.evidence.stageId,
      notifier: opts.notifier,
    });
    return {
      ...advanced,
      detail: `mechanical closeout PASS; ${advanced.detail}`,
      closeout,
    };
  }

  after.phase =
    closeout.lifecycle === "CLOSEOUT_WRITING"
      ? "CLOSEOUT_WRITING"
      : closeout.lifecycle === "CLOSEOUT_CLAIMED"
        ? "CLOSEOUT_CLAIMED"
        : "CLOSEOUT_PENDING";
  await saveControllerState(after);
  return {
    ok: true,
    phase: after.phase,
    detail: closeout.detail,
    selection: null,
    audit: null,
    interrupted: false,
    continued: true,
    duplicateAvoided: closeout.detail === "duplicate_closeout_idempotent",
    closeout,
  };
}
