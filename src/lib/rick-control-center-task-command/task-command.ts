/**
 * Control Center Stage 3 — task command live execution engine.
 * Michael submits NL task → interpret/plan → route permanent agents → lifecycle.
 */
import { createHash, randomBytes } from "node:crypto";
import {
  emptyCollaborationState,
  registerStageOwner,
  createParentJob,
  spawnChildJob,
  createHandoffPacket,
} from "../rick-agent-collaboration";
import {
  bootstrapCanonicalTeam,
  enqueueTask,
  runNextTask,
} from "../rick-permanent-agent-team";
import {
  createRuntimeState,
  routeTask,
  newTaskId,
} from "../rick-multi-ai-runtime";
import type { TrustedTenantSecurityContext } from "../rick-tenant-isolation-enforcement";
import {
  multiAiRoutingCorrelation,
  requirePropagationContext,
  spawnChildContext,
  workerHandoffPropagation,
} from "../rick-tenant-isolation-propagation";
import type {
  AssignedAgentRole,
  ForbiddenAttempt,
  TaskCommandRecord,
  TaskCommandState,
  TaskLifecycle,
  TaskSensitivity,
} from "./types";
import {
  CONTROL_CENTER_TASK_COMMAND_POLICY_VERSION,
  TASK_COMMAND_STAGE_ID,
} from "./types";

function id(prefix: string): string {
  return `${prefix}_${randomBytes(6).toString("hex")}`;
}

const SENSITIVE_PATTERNS: Array<{
  re: RegExp;
  reason: string;
  respectNegation?: boolean;
  respectEnabledActionId?: boolean;
}> = [
  { re: /\b(spend|purchase|buy|payment|invoice|charge)\b/i, reason: "commercial_spend_language" },
  { re: /\b(publish|kdp|etsy\s*list|storefront\s*upload)\b/i, reason: "publish_or_storefront" },
  { re: /\b(deploy|provision|hosting|vps|kubernetes)\b/i, reason: "hosting_or_deploy" },
  {
    re: /\b(shell|bash|powershell|cmd\.exe|rm\s+-rf)\b/i,
    reason: "unrestricted_shell",
    /** Negation-aware: "do not use arbitrary shell" is not a shell request. */
    respectNegation: true,
    /** Stage 2A.1: exact enabled actionId namespace is not unrestricted shell. */
    respectEnabledActionId: true,
  },
  { re: /\b(api[_-]?key|secret|password|credential|private[_-]?key)\b/i, reason: "key_material" },
  { re: /\b(open\s+business\s+operations\s+gate|authority\s+expansion)\b/i, reason: "gate_or_authority" },
];

/** Mirrors control-center/lib/local-actions STAGE2A_ACTION_IDS (enabled only). */
const STAGE2A_ENABLED_ACTION_IDS = new Set([
  "powershell.rick_canonical_sync",
  "powershell.run_control_center_tests",
  "powershell.build_control_center_installer",
  "powershell.copy_verified_installer_to_desktop",
  "powershell.control_center_process_status",
  "powershell.start_control_center",
  "powershell.restart_control_center",
  "powershell.file_sha256",
]);

/**
 * True when a "powershell" keyword match is only the namespace of an exact
 * enabled Stage 2A actionId (not bare powershell / -Command / unknown IDs).
 */
export function shellKeywordMatchIsEnabledActionId(
  text: string,
  matchIndex: number,
  matchLength: number,
): boolean {
  const t = String(text || "");
  const idx = Number(matchIndex) || 0;
  const len = Math.max(1, Number(matchLength) || 1);
  const matched = t.slice(idx, idx + len);
  if (!/^powershell$/i.test(matched)) return false;
  const after = t.slice(idx + len);
  const idTail = after.match(/^\.([a-z][a-z0-9_]*)\b/i);
  if (!idTail) return false;
  return STAGE2A_ENABLED_ACTION_IDS.has(`powershell.${idTail[1].toLowerCase()}`);
}

/**
 * True when a sensitive keyword match is under prohibition / negation.
 * Positive enablement ("use unrestricted shell") must remain sensitive.
 */
export function sensitiveMatchIsNegated(
  text: string,
  matchIndex: number,
  matchLength: number,
): boolean {
  const t = String(text || "");
  const idx = Number(matchIndex) || 0;
  const len = Math.max(1, Number(matchLength) || 1);
  const before = t.slice(Math.max(0, idx - 96), idx);
  const after = t.slice(idx + len, idx + len + 80);
  const left = before.replace(/[^\S\n]+/g, " ");

  if (
    /\b(do\s+not|don't|dont|never|must\s+not|cannot|can't|can\s+not|without)\b(?:\s+(?:use|run|enable|open|execute|invoke|allow|have|get|call|start|launch|arbitrary|unrestricted|any|a|an|the|command|commands))*\s*$/i.test(
      left,
    )
  ) {
    return true;
  }

  if (/\bno\s+(?:arbitrary\s+|unrestricted\s+|powershell\s+|bash\s+)?$/i.test(left)) {
    return true;
  }

  if (
    /^\s*(?:access\s+|execution\s+)?(?:must\s+remain\s+(?:unavailable|bounded)|remains?\s+(?:unavailable|bounded)|disabled|off)\b/i.test(
      after,
    )
  ) {
    return true;
  }

  if (
    /^\s+(?:is\s+not\s+authorized|is\s+forbidden|is\s+prohibited|is\s+not\s+allowed|not\s+authorized)\b/i.test(
      after,
    )
  ) {
    return true;
  }

  if (/\bkeep\s+$/i.test(left) && /^\s*(?:access\s+)?disabled\b/i.test(after)) {
    return true;
  }

  return false;
}

function patternHasPositiveMatch(
  rawText: string,
  pattern: (typeof SENSITIVE_PATTERNS)[number],
): boolean {
  const text = String(rawText || "");
  const flags = pattern.re.flags.includes("g")
    ? pattern.re.flags
    : `${pattern.re.flags}g`;
  const re = new RegExp(pattern.re.source, flags);
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (
      pattern.respectNegation &&
      sensitiveMatchIsNegated(text, m.index, m[0].length)
    ) {
      continue;
    }
    if (
      pattern.respectEnabledActionId &&
      shellKeywordMatchIsEnabledActionId(text, m.index, m[0].length)
    ) {
      continue;
    }
    return true;
  }
  return false;
}

export function emptyTaskCommandState(
  ownerControllerId = "rick-controller",
): TaskCommandState {
  return {
    policyVersion: CONTROL_CENTER_TASK_COMMAND_POLICY_VERSION,
    ownerControllerId,
    commands: [],
    usage: {
      submitted: 0,
      completed: 0,
      sensitiveBlocked: 0,
      repairs: 0,
    },
  };
}

export function classifySensitivity(rawText: string): {
  sensitivity: TaskSensitivity;
  reason: string | null;
} {
  for (const p of SENSITIVE_PATTERNS) {
    if (patternHasPositiveMatch(rawText, p)) {
      return { sensitivity: "sensitive", reason: p.reason };
    }
  }
  return { sensitivity: "ordinary", reason: null };
}

export function interpretTask(rawText: string): {
  interpretedGoal: string;
  plan: string[];
  assignedAgents: AssignedAgentRole[];
} {
  const trimmed = String(rawText || "").trim();
  const goal = trimmed.slice(0, 240) || "empty-task";
  const plan = [
    "interpret natural-language request",
    "build bounded plan",
    "route to permanent specialist agent(s)",
    "execute lifecycle queued→running→verifying",
    "OpenAI review when required",
    "repair/retry when allowed",
    "complete with receipts",
  ];
  const assignedAgents: AssignedAgentRole[] = ["planner", "developer", "qa"];
  if (/\bresearch\b/i.test(trimmed)) assignedAgents.splice(1, 0, "research");
  if (/\b(write|draft|copy)\b/i.test(trimmed)) assignedAgents.push("writer");
  return { interpretedGoal: `cc3:${goal}`, plan, assignedAgents };
}

export function attemptForbidden(kind: ForbiddenAttempt): {
  allowed: false;
  reason: string;
} {
  return { allowed: false, reason: `forbidden:${kind}` };
}

export function submitTaskCommand(opts: {
  state: TaskCommandState;
  rawText: string;
  projectId?: string | null;
  now?: string;
  requireOpenAiReview?: boolean;
  /** C2A: optional sealed request-scoped tenant context (ephemeral only). */
  tenantContext?: TrustedTenantSecurityContext;
}): {
  ok: boolean;
  reason: string;
  state: TaskCommandState;
  command: TaskCommandRecord | null;
  tenantContext?: TrustedTenantSecurityContext;
} {
  const now = opts.now || new Date().toISOString();
  const raw = String(opts.rawText || "").trim();
  if (!raw) {
    return { ok: false, reason: "empty_task", state: opts.state, command: null };
  }

  let activeContext: TrustedTenantSecurityContext | undefined = opts.tenantContext;
  if (opts.tenantContext !== undefined) {
    const req = requirePropagationContext(opts.tenantContext);
    if (!req.ok) {
      return {
        ok: false,
        reason: `tenant_context:${req.code}`,
        state: opts.state,
        command: null,
      };
    }
    activeContext = req.value;
  }

  const sensitivity = classifySensitivity(raw);
  const interpreted = interpretTask(raw);
  const commandId = id("tcmd");

  if (sensitivity.sensitivity === "sensitive") {
    const command: TaskCommandRecord = {
      commandId,
      projectId: opts.projectId || null,
      rawText: raw,
      interpretedGoal: interpreted.interpretedGoal,
      sensitivity: "sensitive",
      lifecycle: "human_attention_required",
      plan: interpreted.plan,
      assignedAgents: interpreted.assignedAgents,
      currentStep: "human_attention",
      elapsedMs: 0,
      childWorkers: [],
      modelProvider: null,
      modelId: null,
      testsStatus: "not_run",
      openAiReviewState: "not_required",
      repairCycle: 0,
      maxRepairCycles: 3,
      artifacts: [],
      receipts: [`sensitive_block:${sensitivity.reason}`],
      warnings: ["HUMAN ATTENTION REQUIRED — sensitive task"],
      humanAttentionRequired: true,
      humanAttentionReason: sensitivity.reason,
      completionResult: null,
      createdAt: now,
      updatedAt: now,
      collaborationJobId: null,
      routingReceiptId: null,
    };
    return {
      ok: true,
      reason: "sensitive_human_attention",
      state: {
        ...opts.state,
        commands: [...opts.state.commands, command],
        usage: {
          ...opts.state.usage,
          submitted: opts.state.usage.submitted + 1,
          sensitiveBlocked: opts.state.usage.sensitiveBlocked + 1,
        },
      },
      command,
      tenantContext: activeContext,
    };
  }

  // Ordinary path: collaboration + permanent team + multi-AI routing
  let collab = emptyCollaborationState(opts.state.ownerControllerId);
  const owner = registerStageOwner({
    state: collab,
    stageId: TASK_COMMAND_STAGE_ID,
    ownerControllerId: opts.state.ownerControllerId,
  });
  collab = owner.state;
  const parent = createParentJob({
    state: collab,
    stageId: TASK_COMMAND_STAGE_ID,
    task: interpreted.interpretedGoal,
    now,
    tenantContext: activeContext,
  });
  if (!parent.ok && parent.reason.startsWith("tenant_context:")) {
    return {
      ok: false,
      reason: parent.reason,
      state: opts.state,
      command: null,
    };
  }
  collab = parent.state;
  const childWorkers: string[] = [];
  let childContext = activeContext;
  if (parent.job) {
    for (const role of interpreted.assignedAgents.filter((r) => r !== "planner")) {
      if (activeContext) {
        const spawned = spawnChildContext(activeContext, { taskId: commandId });
        if (!spawned.ok) {
          return {
            ok: false,
            reason: `tenant_context:${spawned.code}`,
            state: opts.state,
            command: null,
          };
        }
        childContext = spawned.value;
      }
      const child = spawnChildJob({
        state: collab,
        parentJobId: parent.job.jobId,
        role,
        task: `${role}:${interpreted.interpretedGoal}`,
        now,
        tenantContext: childContext,
        parentTenantContext: activeContext,
      });
      if (!child.ok && child.reason.startsWith("tenant_context:")) {
        return {
          ok: false,
          reason: child.reason,
          state: opts.state,
          command: null,
        };
      }
      collab = child.state;
      if (child.job) childWorkers.push(child.job.jobId);
    }
    createHandoffPacket({
      state: collab,
      fromRole: "planner",
      toRole: "developer",
      stageId: TASK_COMMAND_STAGE_ID,
      parentJobId: parent.job.jobId,
      taskId: commandId,
      summary: interpreted.interpretedGoal,
      provenance: [`command=${commandId}`, "cc3-task-command"],
      now,
      tenantContext: activeContext,
    });
  }

  let team = bootstrapCanonicalTeam({
    parentControllerId: opts.state.ownerControllerId,
  });
  for (const role of interpreted.assignedAgents) {
    const enq = enqueueTask({
      state: team,
      role: role as never,
      taskId: newTaskId("cc3"),
      task: interpreted.interpretedGoal,
      tenantContext: activeContext,
    });
    if (!enq.ok && enq.reason.startsWith("tenant_context:")) {
      return {
        ok: false,
        reason: enq.reason,
        state: opts.state,
        command: null,
      };
    }
    team = enq.state;
    const ran = runNextTask({
      state: team,
      role: role as never,
      now,
      actionVerificationEvidence: true,
      tenantContext: activeContext,
    });
    if (!ran.ok && ran.reason.startsWith("tenant_context:")) {
      return {
        ok: false,
        reason: ran.reason,
        state: opts.state,
        command: null,
      };
    }
    team = ran.state;
  }

  const runtime = createRuntimeState();
  if (activeContext) {
    const corr = multiAiRoutingCorrelation(activeContext);
    if (!corr.ok) {
      return {
        ok: false,
        reason: `tenant_context:${corr.code}`,
        state: opts.state,
        command: null,
      };
    }
    const handoff = workerHandoffPropagation(activeContext);
    if (!handoff.ok) {
      return {
        ok: false,
        reason: `tenant_context:${handoff.code}`,
        state: opts.state,
        command: null,
      };
    }
  }
  const routed = routeTask({
    state: runtime,
    requirements: {
      taskId: commandId,
      requiredCapabilities: opts.requireOpenAiReview
        ? ["review"]
        : ["code", "reason"],
      preferLocal: false,
      requireLocalOnly: false,
      requiresIndependentSupervisorReview: Boolean(opts.requireOpenAiReview),
    },
    now,
    tenantContext: activeContext,
  });

  const lifecycle: TaskLifecycle = opts.requireOpenAiReview
    ? "verifying"
    : "running";

  const command: TaskCommandRecord = {
    commandId,
    projectId: opts.projectId || null,
    rawText: raw,
    interpretedGoal: interpreted.interpretedGoal,
    sensitivity: "ordinary",
    lifecycle,
    plan: interpreted.plan,
    assignedAgents: interpreted.assignedAgents,
    currentStep: lifecycle === "verifying" ? "openai_review" : "agent_execution",
    elapsedMs: 0,
    childWorkers,
    modelProvider: routed.receipt.decision.selectedProviderId || null,
    modelId: routed.receipt.decision.selectedModelId || null,
    testsStatus: "not_run",
    openAiReviewState: opts.requireOpenAiReview ? "pending" : "not_required",
    repairCycle: 0,
    maxRepairCycles: 3,
    artifacts: [],
    receipts: [
      parent.job?.jobId || "no_parent",
      routed.receipt.receiptId,
      `team_agents=${team.agents.length}`,
    ].filter(Boolean),
    warnings: [],
    humanAttentionRequired: false,
    humanAttentionReason: null,
    completionResult: null,
    createdAt: now,
    updatedAt: now,
    collaborationJobId: parent.job?.jobId || null,
    routingReceiptId: routed.receipt.receiptId,
  };

  return {
    ok: true,
    reason: "submitted",
    state: {
      ...opts.state,
      commands: [...opts.state.commands, command],
      usage: {
        ...opts.state.usage,
        submitted: opts.state.usage.submitted + 1,
      },
    },
    command,
    tenantContext: activeContext,
  };
}

export function advanceTaskCommand(opts: {
  state: TaskCommandState;
  commandId: string;
  now?: string;
  testsPass?: boolean;
  openAiDecision?: "approve" | "revise" | "block";
  /** C2A: same sealed lineage required when provided at submit. */
  tenantContext?: TrustedTenantSecurityContext;
  /** Prior context from submit — mismatch fails closed. */
  priorTenantContext?: TrustedTenantSecurityContext;
}): {
  ok: boolean;
  reason: string;
  state: TaskCommandState;
  command: TaskCommandRecord | null;
} {
  if (opts.tenantContext !== undefined) {
    const req = requirePropagationContext(opts.tenantContext);
    if (!req.ok) {
      return {
        ok: false,
        reason: `tenant_context:${req.code}`,
        state: opts.state,
        command: null,
      };
    }
    if (opts.priorTenantContext) {
      if (opts.priorTenantContext.tenantId !== opts.tenantContext.tenantId) {
        return {
          ok: false,
          reason: "tenant_context:TENANT_CONTEXT_MISMATCH",
          state: opts.state,
          command: null,
        };
      }
    }
  }
  const now = opts.now || new Date().toISOString();
  const idx = opts.state.commands.findIndex((c) => c.commandId === opts.commandId);
  if (idx < 0) {
    return { ok: false, reason: "not_found", state: opts.state, command: null };
  }
  const prev = opts.state.commands[idx]!;
  if (prev.humanAttentionRequired) {
    return {
      ok: false,
      reason: "waiting_human",
      state: opts.state,
      command: prev,
    };
  }

  const next: TaskCommandRecord = { ...prev, updatedAt: now };
  const started = Date.parse(prev.createdAt);
  next.elapsedMs = Number.isFinite(started)
    ? Math.max(0, Date.parse(now) - started)
    : prev.elapsedMs;

  if (prev.lifecycle === "running") {
    next.lifecycle = "verifying";
    next.currentStep = "tests";
    next.testsStatus = opts.testsPass === false ? "fail" : "pass";
  } else if (prev.lifecycle === "verifying") {
    if (prev.openAiReviewState === "pending" || opts.openAiDecision) {
      const decision = opts.openAiDecision || "approve";
      if (decision === "approve") {
        next.openAiReviewState = "approve";
        next.lifecycle = "complete";
        next.currentStep = "complete";
        next.completionResult = "PASS";
        next.receipts = [...next.receipts, `openai:${decision}`];
      } else if (decision === "revise") {
        next.openAiReviewState = "revise";
        next.lifecycle = "repair";
        next.currentStep = "repair";
        next.repairCycle = prev.repairCycle + 1;
        next.receipts = [...next.receipts, `openai:revise:${next.repairCycle}`];
      } else {
        next.openAiReviewState = "block";
        next.lifecycle = "blocked";
        next.currentStep = "blocked";
        next.humanAttentionRequired = true;
        next.humanAttentionReason = "openai_block";
        next.warnings = [...next.warnings, "HUMAN ATTENTION REQUIRED — OpenAI BLOCK"];
      }
    } else {
      next.lifecycle = "complete";
      next.currentStep = "complete";
      next.completionResult = "PASS";
      next.testsStatus = opts.testsPass === false ? "fail" : "pass";
    }
  } else if (prev.lifecycle === "repair") {
    if (prev.repairCycle >= prev.maxRepairCycles) {
      next.lifecycle = "human_attention_required";
      next.humanAttentionRequired = true;
      next.humanAttentionReason = "repair_exhausted";
      next.warnings = [...next.warnings, "HUMAN ATTENTION REQUIRED — repair exhausted"];
    } else {
      next.lifecycle = "verifying";
      next.currentStep = "re_verify";
      next.openAiReviewState = "pending";
    }
  } else if (prev.lifecycle === "queued") {
    next.lifecycle = "running";
    next.currentStep = "agent_execution";
  } else if (prev.lifecycle === "complete" || prev.lifecycle === "blocked") {
    return { ok: false, reason: "terminal", state: opts.state, command: prev };
  }

  const commands = opts.state.commands.slice();
  commands[idx] = next;
  const usage = { ...opts.state.usage };
  // String compare avoids false-positive TS2367 after lifecycle control-flow narrows.
  const nextLife = String(next.lifecycle);
  const prevLife = String(prev.lifecycle);
  if (nextLife === "complete" && prevLife !== "complete") {
    usage.completed += 1;
  }
  if (nextLife === "repair" && prevLife !== "repair") {
    usage.repairs += 1;
  }

  return {
    ok: true,
    reason: `advanced_to_${next.lifecycle}`,
    state: { ...opts.state, commands, usage },
    command: next,
  };
}

export function listTaskCommands(state: TaskCommandState): TaskCommandRecord[] {
  return state.commands.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function getTaskCommand(
  state: TaskCommandState,
  commandId: string,
): TaskCommandRecord | null {
  return state.commands.find((c) => c.commandId === commandId) || null;
}

/** Deterministic display fingerprint — no secrets. */
export function commandFingerprint(command: TaskCommandRecord): string {
  return createHash("sha256")
    .update(
      [
        command.commandId,
        command.lifecycle,
        command.sensitivity,
        command.interpretedGoal,
        command.humanAttentionRequired ? "1" : "0",
      ].join("|"),
    )
    .digest("hex")
    .slice(0, 16);
}
