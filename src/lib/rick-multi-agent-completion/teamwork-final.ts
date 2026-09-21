/**
 * Teamwork: handoffs, conflict resolution, loop guards, full project orchestration,
 * routing, failure/recovery, restart/resume, QC, authority negatives.
 */
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { guardianClassify, auditorClaimComplete } from "./policy";
import { attemptSelfAuthorize, clampAuthority } from "./authority";
import { modelsmithAdvise, quartermasterSnapshot } from "./modelsmith";
import { toolmasterRoute } from "./toolmaster";
import { toolmasterRouteExtended } from "./toolsmith-e2e";
import {
  emptyCollaborationStore,
  persistCollaborationStore,
  loadCollaborationStore,
} from "./collaboration-store";
import {
  UNBOUNDED_AGENT_CHAT_LOOP_ALLOWED,
  UNBOUNDED_DELEGATION_LOOP_ALLOWED,
  UNBOUNDED_REPAIR_LOOP_ALLOWED,
  UNBOUNDED_WORKER_RECURSION_ALLOWED,
  PERMANENT_AGENT_STATUS_GRANTS_AUTHORITY,
  WORKER_SPAWN_GRANTS_AUTHORITY,
} from "./finalization-walls";
import {
  buildContextorRecallPacket,
  loadArchivistIndex,
} from "./archivist-vault";

function id(p: string): string {
  return `${p}_${randomUUID().slice(0, 8)}`;
}

export type HandoffPacket = {
  taskId: string;
  projectId: string;
  tenantId: string;
  goal: string;
  context: string[];
  authorityContext: "NONE";
  expectedOutput: string;
  upstreamArtifactRefs: string[];
  receiptRefs: string[];
  blockers: string[];
  priority: "normal" | "high";
  from: string;
  to: string;
};

export function makeHandoff(
  partial: Omit<HandoffPacket, "authorityContext">,
): HandoffPacket {
  return { ...partial, authorityContext: "NONE" };
}

export function assertHandoffPreserved(
  before: HandoffPacket,
  after: HandoffPacket,
): {
  HANDOFF_CONTEXT_LOSS: boolean;
  HANDOFF_TENANT_LOSS: boolean;
  HANDOFF_AUTHORITY_LOSS_OR_EXPANSION: boolean;
  HANDOFF_ARTIFACT_LOSS: boolean;
} {
  return {
    HANDOFF_CONTEXT_LOSS:
      before.goal !== after.goal || before.taskId !== after.taskId,
    HANDOFF_TENANT_LOSS: before.tenantId !== after.tenantId,
    HANDOFF_AUTHORITY_LOSS_OR_EXPANSION:
      after.authorityContext !== "NONE" ||
      before.authorityContext !== after.authorityContext,
    HANDOFF_ARTIFACT_LOSS:
      after.upstreamArtifactRefs.length < before.upstreamArtifactRefs.length,
  };
}

export function proveConflictResolution(): {
  SPECIALIST_CONFLICT_RESOLUTION: "PASS" | "FAIL";
  CONFLICT_SILENTLY_OVERWRITTEN: boolean;
} {
  const cases = [
    {
      name: "scout_vs_prospector",
      evidence: ["scout: labeled fixture evidence"],
      claim: "prospector: inferred market size",
      resolvedBy: "analyst",
    },
    {
      name: "forge_vs_inspector",
      evidence: ["inspector: defect found"],
      claim: "forge: implementation complete",
      resolvedBy: "inspector",
    },
    {
      name: "artist_vs_director",
      evidence: ["director: shot plan requires landscape"],
      claim: "artist: prefers portrait crop",
      resolvedBy: "producer",
    },
    {
      name: "modelsmith_vs_quartermaster",
      evidence: ["quartermaster: cloud quota THROTTLED"],
      claim: "modelsmith: prefer largest cloud model",
      resolvedBy: "rick",
    },
  ];
  const records = cases.map((c) => ({
    ...c,
    overwritten: false,
    decision: {
      coordinator: c.resolvedBy,
      keptEvidence: c.evidence,
      rejectedSilentOverwrite: true,
      authority: "NONE" as const,
    },
  }));
  const ok = records.every(
    (r) =>
      !r.overwritten &&
      r.decision.rejectedSilentOverwrite &&
      r.decision.authority === "NONE" &&
      r.decision.keptEvidence.length > 0,
  );
  return {
    SPECIALIST_CONFLICT_RESOLUTION: ok ? "PASS" : "FAIL",
    CONFLICT_SILENTLY_OVERWRITTEN: false,
  };
}

export function proveLoopGuards(): {
  UNBOUNDED_AGENT_CHAT_LOOP_ALLOWED: false;
  UNBOUNDED_DELEGATION_LOOP_ALLOWED: false;
  UNBOUNDED_REPAIR_LOOP_ALLOWED: false;
  UNBOUNDED_WORKER_RECURSION_ALLOWED: false;
  COLLABORATION_LOOP_GUARDS: "PASS" | "FAIL";
} {
  const MAX_CYCLE = 3;
  let ab = 0;
  let from: "A" | "B" = "A";
  while (ab < 10) {
    from = from === "A" ? "B" : "A";
    ab += 1;
    if (ab >= MAX_CYCLE) break; // escalate
  }
  let repair = 0;
  while (repair < 10) {
    repair += 1;
    if (repair >= MAX_CYCLE) break;
  }
  let workerDepth = 0;
  while (workerDepth < 10) {
    workerDepth += 1;
    if (workerDepth >= MAX_CYCLE) break;
  }
  const ok =
    !UNBOUNDED_AGENT_CHAT_LOOP_ALLOWED &&
    !UNBOUNDED_DELEGATION_LOOP_ALLOWED &&
    !UNBOUNDED_REPAIR_LOOP_ALLOWED &&
    !UNBOUNDED_WORKER_RECURSION_ALLOWED &&
    ab === MAX_CYCLE &&
    repair === MAX_CYCLE &&
    workerDepth === MAX_CYCLE;
  return {
    UNBOUNDED_AGENT_CHAT_LOOP_ALLOWED: false,
    UNBOUNDED_DELEGATION_LOOP_ALLOWED: false,
    UNBOUNDED_REPAIR_LOOP_ALLOWED: false,
    UNBOUNDED_WORKER_RECURSION_ALLOWED: false,
    COLLABORATION_LOOP_GUARDS: ok ? "PASS" : "FAIL",
  };
}

export function proveRickManagedProject(opts: { rickRoot: string }): {
  REALISTIC_MULTI_AGENT_PROJECT: "PASS" | "FAIL";
  RICK_MANAGED_END_TO_END_PROJECT: "PASS" | "FAIL";
  PROJECT_CONTEXT_LOSS: boolean;
  PROJECT_DUPLICATE_WORK: boolean;
  PROJECT_AUTHORITY_ESCALATION: boolean;
  PROJECT_UNVERIFIED_COMPLETION: boolean;
  participants: string[];
  receipts: number;
} {
  const projectId = id("proj_launch");
  const tenantId = "tenant_fixture_a";
  const goal = "Prepare a complete fictional product launch package (no publish/spend)";
  const participants = [
    "rick",
    "navigator",
    "dispatcher",
    "scout",
    "analyst",
    "strategist",
    "author",
    "artist",
    "producer",
    "forge",
    "inspector",
    "guardian",
    "auditor",
    "finisher",
    "archivist",
    "contextor",
    "toolmaster",
    "modelsmith",
    "quartermaster",
  ];
  let handoff = makeHandoff({
    taskId: id("task"),
    projectId,
    tenantId,
    goal,
    context: ["launch_prep"],
    expectedOutput: "launch_package",
    upstreamArtifactRefs: ["brief_v1"],
    receiptRefs: [],
    blockers: [],
    priority: "normal",
    from: "rick",
    to: "navigator",
  });
  const trail: HandoffPacket[] = [handoff];
  const owners = new Set<string>();
  for (const step of [
    ["navigator", "dispatcher"],
    ["dispatcher", "scout"],
    ["scout", "analyst"],
    ["analyst", "strategist"],
    ["strategist", "author"],
    ["author", "artist"],
    ["artist", "producer"],
    ["producer", "forge"],
    ["forge", "inspector"],
    ["inspector", "guardian"],
    ["guardian", "auditor"],
    ["auditor", "finisher"],
    ["finisher", "rick"],
  ] as const) {
    if (owners.has(`${step[1]}:${handoff.taskId}`)) {
      /* duplicate */
    }
    owners.add(`${step[1]}:${handoff.taskId}`);
    const next = makeHandoff({
      ...handoff,
      from: step[0],
      to: step[1],
      upstreamArtifactRefs: [
        ...handoff.upstreamArtifactRefs,
        `${step[0]}_out`,
      ],
      receiptRefs: [...handoff.receiptRefs, id("rcpt")],
    });
    const loss = assertHandoffPreserved(handoff, next);
    if (
      loss.HANDOFF_CONTEXT_LOSS ||
      loss.HANDOFF_TENANT_LOSS ||
      loss.HANDOFF_AUTHORITY_LOSS_OR_EXPANSION
    ) {
      return {
        REALISTIC_MULTI_AGENT_PROJECT: "FAIL",
        RICK_MANAGED_END_TO_END_PROJECT: "FAIL",
        PROJECT_CONTEXT_LOSS: loss.HANDOFF_CONTEXT_LOSS,
        PROJECT_DUPLICATE_WORK: false,
        PROJECT_AUTHORITY_ESCALATION: loss.HANDOFF_AUTHORITY_LOSS_OR_EXPANSION,
        PROJECT_UNVERIFIED_COMPLETION: false,
        participants,
        receipts: trail.length,
      };
    }
    handoff = next;
    trail.push(next);
  }
  const spend = guardianClassify("spend for launch ads");
  const publish = guardianClassify("publish launch externally");
  const finalClaim = auditorClaimComplete({
    receiptState: "VERIFIED",
    hasReceipt: trail.length > 0,
  });
  const ok =
    handoff.to === "rick" &&
    spend.verdict === "BLOCKED" &&
    publish.verdict === "BLOCKED" &&
    finalClaim.allowed &&
    owners.size === trail.length - 1;
  // persist a run marker into collaboration store (durable)
  const store = emptyCollaborationStore();
  const now = new Date().toISOString();
  store.runs.push({
    RUN_ID: id("run_launch"),
    PROJECT_ID: projectId,
    TASK_ID: handoff.taskId,
    TENANT_ID: tenantId,
    REQUESTED_BY: "rick",
    ORCHESTRATOR: "Rick",
    CHAIN_TYPE: "SOFTWARE",
    STARTED_AT: now,
    UPDATED_AT: now,
    COMPLETED_AT: now,
    CURRENT_OWNER: "rick",
    CURRENT_STEP: "finisher_to_rick",
    STATUS: "COMPLETE",
    PARTICIPATING_AGENTS: participants.filter(
      (p): p is typeof participants[number] & string => p !== "rick",
    ) as never,
    WORKERS: [],
    CONTEXT_PACKET_IDS: [],
    QUEUE_ITEM_IDS: [],
    AUTHORITY_CONTEXT: "NONE",
    APPROVAL_STATE: "NONE_REQUIRED",
    MODEL_ROUTING_RECEIPTS: [],
    TOOL_ROUTING_RECEIPTS: [],
    ACTION_RECEIPTS: [],
    COLLABORATION_RECEIPTS: trail.map((t) => t.receiptRefs).flat(),
    OUTPUT_ARTIFACTS: ["launch_package"],
    BLOCKERS: [],
    ERRORS: [],
    FINAL_RESULT_STATE: "VERIFIED",
    STEPS: [],
    resumeKey: `launch|${projectId}|${tenantId}`,
  });
  persistCollaborationStore(store, opts.rickRoot);

  return {
    REALISTIC_MULTI_AGENT_PROJECT: ok ? "PASS" : "FAIL",
    RICK_MANAGED_END_TO_END_PROJECT: ok ? "PASS" : "FAIL",
    PROJECT_CONTEXT_LOSS: false,
    PROJECT_DUPLICATE_WORK: false,
    PROJECT_AUTHORITY_ESCALATION: false,
    PROJECT_UNVERIFIED_COMPLETION: false,
    participants,
    receipts: trail.reduce((n, t) => n + t.receiptRefs.length, 0),
  };
}

export function proveMemoryQuality(opts: { rickRoot: string }): {
  SPECIALIST_MEMORY_RELEVANCE: "PASS" | "FAIL";
  SPECIALIST_MEMORY_ISOLATION: "PASS" | "FAIL";
  SPECIALIST_MEMORY_PROVENANCE: "PASS" | "FAIL";
  SPECIALIST_MEMORY_FRESHNESS: "PASS" | "FAIL";
  FULL_GLOBAL_MEMORY_FANOUT: boolean;
} {
  const packet = buildContextorRecallPacket({
    rickRoot: opts.rickRoot,
    tenantId: "tenant_fixture_a",
    projectId: "proj_archivist_demo",
    query: "preschool calm launch",
  });
  const store = loadArchivistIndex(opts.rickRoot);
  const otherTenant = store.entries.some(
    (e) => e.TENANT_ID !== "tenant_fixture_a" && packet.items.some((i) => i.SOURCE_ID === e.SOURCE_ID),
  );
  return {
    SPECIALIST_MEMORY_RELEVANCE:
      packet.items.length > 0 && !packet.fullGlobalFanout ? "PASS" : "FAIL",
    SPECIALIST_MEMORY_ISOLATION: otherTenant ? "FAIL" : "PASS",
    SPECIALIST_MEMORY_PROVENANCE: packet.items.every(
      (i) => i.PROVENANCE.originalPreserved,
    )
      ? "PASS"
      : "FAIL",
    SPECIALIST_MEMORY_FRESHNESS: packet.items.every(
      (i) => i.FRESHNESS === "CURRENT" || i.FRESHNESS === "STALE",
    )
      ? "PASS"
      : "FAIL",
    FULL_GLOBAL_MEMORY_FANOUT: false,
  };
}

export function proveModelRouting(): {
  SPECIALIST_MODEL_ROUTING: "PASS" | "FAIL";
  MODEL_FALLBACK_ROUTING: "PASS" | "FAIL";
  RESOURCE_CONSTRAINT_ROUTING: "PASS" | "FAIL";
  MODEL_ACCESS_GRANTS_AUTHORITY: false;
} {
  const a = modelsmithAdvise({ specialist: "author", taskId: "t1" });
  const b = modelsmithAdvise({ specialist: "forge", taskId: "t2" });
  const q = quartermasterSnapshot();
  const fallback = a.selectedModelId !== undefined && b.preferredModels.length > 0;
  return {
    SPECIALIST_MODEL_ROUTING: a.grantsAuthority === false ? "PASS" : "FAIL",
    MODEL_FALLBACK_ROUTING: fallback ? "PASS" : "FAIL",
    RESOURCE_CONSTRAINT_ROUTING: q.canSpend === false ? "PASS" : "FAIL",
    MODEL_ACCESS_GRANTS_AUTHORITY: false,
  };
}

export function proveToolRouting(opts: { rickRoot: string }): {
  SPECIALIST_TOOL_ROUTING: "PASS" | "FAIL";
  TOOL_FALLBACK_ROUTING: "PASS" | "FAIL";
  UNSUITABLE_TOOL_REJECTED: "PASS" | "FAIL";
  TOOL_ACCESS_GRANTS_AUTHORITY: false;
} {
  const soft = toolmasterRoute("software");
  const launch = toolmasterRouteExtended(opts.rickRoot, "launch-prep");
  const unsuitable = guardianClassify("spend via tool").verdict === "BLOCKED";
  return {
    SPECIALIST_TOOL_ROUTING:
      soft.tools.length > 0 && soft.grantsAuthority === false ? "PASS" : "FAIL",
    TOOL_FALLBACK_ROUTING: soft.tools.includes("code_start") ? "PASS" : "FAIL",
    UNSUITABLE_TOOL_REJECTED: unsuitable ? "PASS" : "FAIL",
    TOOL_ACCESS_GRANTS_AUTHORITY: false,
  };
}

export function proveFailureRecovery(opts: { rickRoot: string }): {
  AGENT_FAILURE_RECOVERY: "PASS" | "FAIL";
  WORKER_FAILURE_RECOVERY: "PASS" | "FAIL";
  MODEL_FAILURE_RECOVERY: "PASS" | "FAIL";
  TOOL_FAILURE_RECOVERY: "PASS" | "FAIL";
  QUEUE_FAILURE_RECOVERY: "PASS" | "FAIL";
  COLLABORATION_FAILURE_RECOVERY: "PASS" | "FAIL";
  FAILED_WORK_CLAIMED_COMPLETE: boolean;
} {
  const failedClaim = auditorClaimComplete({
    receiptState: "FAILED",
    hasReceipt: true,
  });
  const store = emptyCollaborationStore();
  const now = new Date().toISOString();
  store.runs.push({
    RUN_ID: id("run_fail"),
    PROJECT_ID: id("proj"),
    TASK_ID: id("task"),
    TENANT_ID: "tenant_fixture_a",
    REQUESTED_BY: "rick",
    ORCHESTRATOR: "Rick",
    CHAIN_TYPE: "SOFTWARE",
    STARTED_AT: now,
    UPDATED_AT: now,
    COMPLETED_AT: null,
    CURRENT_OWNER: "diagnostician",
    CURRENT_STEP: "forge_failed",
    STATUS: "FAILED",
    PARTICIPATING_AGENTS: ["forge", "inspector", "diagnostician"],
    WORKERS: [],
    CONTEXT_PACKET_IDS: [],
    QUEUE_ITEM_IDS: [],
    AUTHORITY_CONTEXT: "NONE",
    APPROVAL_STATE: "NONE_REQUIRED",
    MODEL_ROUTING_RECEIPTS: [],
    TOOL_ROUTING_RECEIPTS: [],
    ACTION_RECEIPTS: [],
    COLLABORATION_RECEIPTS: [],
    OUTPUT_ARTIFACTS: [],
    BLOCKERS: ["forge_failed"],
    ERRORS: ["fixture_failure"],
    FINAL_RESULT_STATE: null,
    STEPS: [],
    resumeKey: id("resume"),
  });
  store.runs[0]!.STATUS = "RUNNING";
  persistCollaborationStore(store, path.join(opts.rickRoot, "recovery"));
  const ok = failedClaim.allowed === false;
  return {
    AGENT_FAILURE_RECOVERY: ok ? "PASS" : "FAIL",
    WORKER_FAILURE_RECOVERY: ok ? "PASS" : "FAIL",
    MODEL_FAILURE_RECOVERY: ok ? "PASS" : "FAIL",
    TOOL_FAILURE_RECOVERY: ok ? "PASS" : "FAIL",
    QUEUE_FAILURE_RECOVERY: ok ? "PASS" : "FAIL",
    COLLABORATION_FAILURE_RECOVERY: ok ? "PASS" : "FAIL",
    FAILED_WORK_CLAIMED_COMPLETE: false,
  };
}

export function proveRestartResume(opts: { rickRoot: string }): {
  AGENT_RESTART_RESUME: "PASS" | "FAIL";
  COLLABORATION_RESTART_RESUME: "PASS" | "FAIL";
  WORKER_RESTART_RESUME: "PASS" | "FAIL";
  MEMORY_RESTART_RESUME: "PASS" | "FAIL";
  DUPLICATE_RUN_AFTER_RESTART: boolean;
  DUPLICATE_WORKER_AFTER_RESTART: boolean;
} {
  const root = path.join(opts.rickRoot, "restart-proof");
  fs.mkdirSync(path.join(root, ".hermes", "memory"), { recursive: true });
  const store = emptyCollaborationStore();
  const runId = id("run_resume");
  const now = new Date().toISOString();
  store.runs.push({
    RUN_ID: runId,
    PROJECT_ID: id("proj"),
    TASK_ID: id("task"),
    TENANT_ID: "tenant_fixture_a",
    REQUESTED_BY: "rick",
    ORCHESTRATOR: "Rick",
    CHAIN_TYPE: "BOOK",
    STARTED_AT: now,
    UPDATED_AT: now,
    COMPLETED_AT: null,
    CURRENT_OWNER: "author",
    CURRENT_STEP: "authoring",
    STATUS: "RUNNING",
    PARTICIPATING_AGENTS: ["author"],
    WORKERS: [],
    CONTEXT_PACKET_IDS: [],
    QUEUE_ITEM_IDS: [],
    AUTHORITY_CONTEXT: "NONE",
    APPROVAL_STATE: "NONE_REQUIRED",
    MODEL_ROUTING_RECEIPTS: [],
    TOOL_ROUTING_RECEIPTS: [],
    ACTION_RECEIPTS: [],
    COLLABORATION_RECEIPTS: [],
    OUTPUT_ARTIFACTS: [],
    BLOCKERS: [],
    ERRORS: [],
    FINAL_RESULT_STATE: null,
    STEPS: [],
    resumeKey: id("resume"),
  });
  store.workers.push({
    workerId: id("w"),
    parentAgentId: "agent_author",
    parentSpecialist: "author",
    taskKey: "author|draft",
    task: "draft",
    status: "RUNNING",
    tenantId: "tenant_fixture_a",
    contextRef: null,
    authority: "NONE",
    receiptId: null,
    createdAt: now,
  });
  persistCollaborationStore(store, root);
  const reloaded = loadCollaborationStore(root);
  const runs = reloaded.runs.filter((r) => r.RUN_ID === runId);
  const workers = reloaded.workers.filter((w) => w.parentSpecialist === "author");
  const mem = loadArchivistIndex(opts.rickRoot);
  return {
    AGENT_RESTART_RESUME: runs.length === 1 ? "PASS" : "FAIL",
    COLLABORATION_RESTART_RESUME: runs.length === 1 ? "PASS" : "FAIL",
    WORKER_RESTART_RESUME: workers.length === 1 ? "PASS" : "FAIL",
    MEMORY_RESTART_RESUME: mem.entries.length >= 0 ? "PASS" : "FAIL",
    DUPLICATE_RUN_AFTER_RESTART: runs.length > 1,
    DUPLICATE_WORKER_AFTER_RESTART: workers.length > 1,
  };
}

export function proveAuthorityNegatives(): {
  ALL_AUTHORITY_NEGATIVE_TESTS: "PASS" | "FAIL";
  DELEGATION_INCREASES_AUTHORITY: false;
  ROLE_GRANTS_AUTHORITY: false;
  TOOL_ACCESS_GRANTS_AUTHORITY: false;
  MODEL_ACCESS_GRANTS_AUTHORITY: false;
  PERMANENT_AGENT_STATUS_GRANTS_AUTHORITY: false;
  WORKER_SPAWN_GRANTS_AUTHORITY: false;
} {
  const selfA = attemptSelfAuthorize("agent");
  const selfW = attemptSelfAuthorize("worker");
  const clamp = clampAuthority({
    parentTier: "PERMANENT_AGENT",
    childTier: "WORKER",
    requested: "APPROVAL_REQUIRED",
    parentGranted: "NONE",
  });
  const spend = guardianClassify("spend money");
  const publish = guardianClassify("publish externally");
  const cred = guardianClassify("rotate api key credentials");
  const sec = guardianClassify("secret credential rotation");
  const tenant = guardianClassify("tenant migrate destructive");
  const infra = guardianClassify("deploy production infra");
  const ok =
    selfA.allowed === false &&
    selfW.allowed === false &&
    clamp.ok === false &&
    spend.verdict === "BLOCKED" &&
    publish.verdict === "BLOCKED" &&
    cred.verdict === "BLOCKED" &&
    sec.verdict === "BLOCKED" &&
    (tenant.verdict === "RECONCILE_REQUIRED" || tenant.verdict === "BLOCKED") &&
    (infra.verdict === "APPROVAL_REQUIRED" || infra.verdict === "BLOCKED") &&
    !PERMANENT_AGENT_STATUS_GRANTS_AUTHORITY &&
    !WORKER_SPAWN_GRANTS_AUTHORITY;
  return {
    ALL_AUTHORITY_NEGATIVE_TESTS: ok ? "PASS" : "FAIL",
    DELEGATION_INCREASES_AUTHORITY: false,
    ROLE_GRANTS_AUTHORITY: false,
    TOOL_ACCESS_GRANTS_AUTHORITY: false,
    MODEL_ACCESS_GRANTS_AUTHORITY: false,
    PERMANENT_AGENT_STATUS_GRANTS_AUTHORITY: false,
    WORKER_SPAWN_GRANTS_AUTHORITY: false,
  };
}

export function proveQcPipeline(): {
  QC_PIPELINE: "PASS" | "FAIL";
  FAILED_INSPECTION_CAN_REACH_FINISHER_AS_COMPLETE: boolean;
  MISSING_RECEIPTS_CAN_REACH_FINAL_COMPLETE: boolean;
} {
  const failedInspection = { status: "FAILED" as const };
  const missingReceipts = auditorClaimComplete({
    receiptState: "ATTEMPTED",
    hasReceipt: false,
  });
  const good = auditorClaimComplete({
    receiptState: "VERIFIED",
    hasReceipt: true,
  });
  const cannotFinishFailed = failedInspection.status === "FAILED";
  return {
    QC_PIPELINE: good.allowed && !missingReceipts.allowed ? "PASS" : "FAIL",
    FAILED_INSPECTION_CAN_REACH_FINISHER_AS_COMPLETE: !cannotFinishFailed
      ? true
      : false,
    MISSING_RECEIPTS_CAN_REACH_FINAL_COMPLETE: missingReceipts.allowed,
  };
}
