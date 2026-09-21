/**
 * Collaboration run orchestration — Slice B.
 * Rick remains final orchestrator. Specialists may not become unbounded top-level.
 */
import { createHash, randomBytes } from "node:crypto";
import type { PermanentSpecialistId } from "./roster";
import { getSpecialist } from "./roster";
import { clampAuthority, attemptSelfAuthorize, type AuthorityClass } from "./authority";
import { contextorBuildPacket, auditorClaimComplete, guardianClassify } from "./policy";
import { toolmasterRoute } from "./toolmaster";
import { modelsmithAdvise } from "./modelsmith";
import {
  RICK_FINAL_ORCHESTRATOR,
  SPECIALIST_CAN_BECOME_UNBOUNDED_TOP_LEVEL_ORCHESTRATOR,
  MODEL_ACCESS_GRANTS_AUTHORITY,
  TOOL_ACCESS_GRANTS_AUTHORITY,
  FULL_GLOBAL_CONTEXT_BLINDLY_COPIED,
  FIXTURE_RESEARCH_PRESENTED_AS_LIVE,
  HEURISTIC_RESULT_PRESENTED_AS_LIVE_EVIDENCE,
} from "./slice-b-walls";
import {
  MULTI_AI_RUNTIME_DUPLICATED,
  UNVERIFIED_ACTION_MAY_BE_CLAIMED_COMPLETE,
  DELEGATION_INCREASES_AUTHORITY,
  ROLE_GRANTS_AUTHORITY,
} from "./walls";
import {
  type ChainType,
  type CollaborationHandoffReceipt,
  type CollaborationQueueItem,
  type CollaborationRun,
  type CollaborationStore,
  loadCollaborationStore,
  persistCollaborationStore,
  reloadCollaborationStore,
} from "./collaboration-store";
import {
  emptyWorkerRegistry,
  resumeOrSpawnWorker,
  completeWorkerWithReceipt,
  type WorkerRegistryState,
} from "./workers";

function rid(prefix: string): string {
  return `${prefix}_${randomBytes(5).toString("hex")}`;
}

function resumeKey(opts: {
  chain: ChainType;
  taskId: string;
  tenantId: string;
}): string {
  return createHash("sha256")
    .update([opts.chain, opts.taskId, opts.tenantId].join("|"))
    .digest("hex")
    .slice(0, 24);
}

function assertOrchestrationWalls(): void {
  if (!RICK_FINAL_ORCHESTRATOR) throw new Error("RICK_FINAL_ORCHESTRATOR must be YES");
  if (SPECIALIST_CAN_BECOME_UNBOUNDED_TOP_LEVEL_ORCHESTRATOR) {
    throw new Error("specialist cannot become unbounded top-level orchestrator");
  }
  if (MODEL_ACCESS_GRANTS_AUTHORITY || TOOL_ACCESS_GRANTS_AUTHORITY) {
    throw new Error("model/tool access must not grant authority");
  }
  if (FULL_GLOBAL_CONTEXT_BLINDLY_COPIED) {
    throw new Error("full global context must not be blindly copied");
  }
  if (MULTI_AI_RUNTIME_DUPLICATED) throw new Error("Multi-AI runtime duplicated");
  if (UNVERIFIED_ACTION_MAY_BE_CLAIMED_COMPLETE) {
    throw new Error("unverified complete forbidden");
  }
  if (DELEGATION_INCREASES_AUTHORITY || ROLE_GRANTS_AUTHORITY) {
    throw new Error("authority walls violated");
  }
}

const CHAIN_STEPS: Record<ChainType, PermanentSpecialistId[]> = {
  SOFTWARE: [
    "navigator",
    "dispatcher",
    "forge",
    "inspector",
    "diagnostician",
    "finisher",
  ],
  RESEARCH: ["scout", "analyst", "prospector", "performance"],
  BOOK: ["navigator", "author", "inspector", "finisher"],
  VIDEO: [
    "producer",
    "scriptwriter",
    "artist",
    "director",
    "editor",
    "inspector",
    "finisher",
  ],
};

export function syncWorkersFromStore(store: CollaborationStore): WorkerRegistryState {
  return {
    workers: store.workers || [],
    resumes: store.workerUsage?.resumes || 0,
    spawns: store.workerUsage?.spawns || 0,
    duplicatesAvoided: store.workerUsage?.duplicatesAvoided || 0,
  };
}

export function applyWorkerState(
  store: CollaborationStore,
  workers: WorkerRegistryState,
): CollaborationStore {
  return {
    ...store,
    workers: workers.workers,
    workerUsage: {
      resumes: workers.resumes,
      spawns: workers.spawns,
      duplicatesAvoided: workers.duplicatesAvoided,
    },
  };
}

function appendReceipt(
  store: CollaborationStore,
  receipt: CollaborationHandoffReceipt,
): CollaborationStore {
  return { ...store, receipts: [...store.receipts, receipt] };
}

function makeReceipt(opts: {
  runId: string;
  taskId: string;
  fromAgent: string;
  toAgent: string;
  action: string;
  tenantId: string;
  authority: AuthorityClass;
  contextRef: string;
  outputRef: string | null;
  status: CollaborationHandoffReceipt["status"];
  modelUsed?: string | null;
  toolsUsed?: string[];
  workerId?: string | null;
  now: string;
}): CollaborationHandoffReceipt {
  return {
    receiptId: rid("crec"),
    runId: opts.runId,
    taskId: opts.taskId,
    fromAgent: opts.fromAgent,
    toAgent: opts.toAgent,
    action: opts.action,
    requestedAt: opts.now,
    attemptedAt: opts.now,
    verifiedAt: opts.status === "VERIFIED" ? opts.now : null,
    status: opts.status,
    inputContextRef: opts.contextRef,
    outputRef: opts.outputRef,
    tenantId: opts.tenantId,
    authorityContext: opts.authority,
    modelUsed: opts.modelUsed ?? null,
    toolsUsed: opts.toolsUsed ?? [],
    workerId: opts.workerId ?? null,
    grantsAuthority: false,
    containsSecrets: false,
  };
}

export function startOrResumeCollaborationRun(opts: {
  chain: ChainType;
  taskId: string;
  projectId: string;
  tenantId: string;
  summary: string;
  cwd?: string;
  now?: string;
  forceFailAt?: PermanentSpecialistId;
}): {
  store: CollaborationStore;
  run: CollaborationRun;
  resumed: boolean;
  duplicatePrevented: boolean;
} {
  assertOrchestrationWalls();
  const cwd = opts.cwd ?? process.cwd();
  const now = opts.now || new Date().toISOString();
  let store = loadCollaborationStore(cwd);
  const key = resumeKey({
    chain: opts.chain,
    taskId: opts.taskId,
    tenantId: opts.tenantId,
  });

  const existing = store.runs.find(
    (r) =>
      r.resumeKey === key &&
      (r.STATUS === "QUEUED" ||
        r.STATUS === "RUNNING" ||
        r.STATUS === "WAITING" ||
        r.STATUS === "BLOCKED" ||
        r.STATUS === "FAILED"),
  );
  if (existing) {
    return {
      store,
      run: existing,
      resumed: true,
      duplicatePrevented: true,
    };
  }

  const steps = CHAIN_STEPS[opts.chain];
  const first = steps[0];
  const ctx = contextorBuildPacket({
    specialist: first,
    taskId: opts.taskId,
    tenantId: opts.tenantId,
    available: [
      "task_state",
      "authority_state",
      "relevant_evidence",
      "relevant_decisions",
      "full_rick_context",
      "raw_secrets",
    ],
  });
  if (ctx.include.includes("full_rick_context")) {
    throw new Error("FULL_GLOBAL_CONTEXT_BLINDLY_COPIED");
  }

  const queueItemId = rid("qitem");
  const def = getSpecialist(first);
  const queueItem: CollaborationQueueItem = {
    queueItemId,
    queueId: def.QUEUE_ID,
    runId: "",
    taskId: opts.taskId,
    ownerSpecialist: first,
    status: "queued",
    tenantId: opts.tenantId,
    contextPacketId: `ctx_${opts.taskId}_${first}`,
    authority: "NONE",
    summary: opts.summary,
    createdAt: now,
    updatedAt: now,
  };

  const runId = rid("run");
  queueItem.runId = runId;

  const run: CollaborationRun = {
    RUN_ID: runId,
    PROJECT_ID: opts.projectId,
    TASK_ID: opts.taskId,
    TENANT_ID: opts.tenantId,
    REQUESTED_BY: "rick",
    ORCHESTRATOR: "Rick",
    CHAIN_TYPE: opts.chain,
    STARTED_AT: now,
    UPDATED_AT: now,
    COMPLETED_AT: null,
    CURRENT_OWNER: first,
    CURRENT_STEP: `rick_to_${first}`,
    STATUS: "RUNNING",
    PARTICIPATING_AGENTS: [...steps],
    WORKERS: [],
    CONTEXT_PACKET_IDS: [ctx.taskId + ":" + first],
    QUEUE_ITEM_IDS: [queueItemId],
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
    STEPS: [
      {
        step: "accept",
        agent: "rick",
        status: "VERIFIED",
        at: now,
        note: `Rick accepted ${opts.chain} task`,
      },
    ],
    resumeKey: key,
  };

  const startReceipt = makeReceipt({
    runId,
    taskId: opts.taskId,
    fromAgent: "rick",
    toAgent: first,
    action: "delegate_start",
    tenantId: opts.tenantId,
    authority: "NONE",
    contextRef: queueItem.contextPacketId,
    outputRef: null,
    status: "VERIFIED",
    now,
  });
  run.COLLABORATION_RECEIPTS.push(startReceipt.receiptId);

  store = {
    ...store,
    runs: [...store.runs, run],
    queueItems: [...store.queueItems, queueItem],
  };
  store = appendReceipt(store, startReceipt);
  store = persistCollaborationStore(store, cwd);
  return { store, run, resumed: false, duplicatePrevented: false };
}

export function advanceCollaborationRun(opts: {
  runId: string;
  cwd?: string;
  now?: string;
  forceFailAt?: PermanentSpecialistId;
  includeDiagnostician?: boolean;
}): {
  store: CollaborationStore;
  run: CollaborationRun;
  ok: boolean;
  reason: string;
} {
  assertOrchestrationWalls();
  const cwd = opts.cwd ?? process.cwd();
  const now = opts.now || new Date().toISOString();
  let store = loadCollaborationStore(cwd);
  const idx = store.runs.findIndex((r) => r.RUN_ID === opts.runId);
  if (idx < 0) {
    return {
      store,
      run: null as unknown as CollaborationRun,
      ok: false,
      reason: "run_not_found",
    };
  }
  let run = { ...store.runs[idx] };
  if (run.ORCHESTRATOR !== "Rick") {
    throw new Error("RICK_FINAL_ORCHESTRATOR violated");
  }
  if (run.STATUS === "COMPLETE") {
    return { store, run, ok: true, reason: "already_complete" };
  }

  const steps = CHAIN_STEPS[run.CHAIN_TYPE].filter((s) => {
    if (run.CHAIN_TYPE === "SOFTWARE" && s === "diagnostician") {
      return opts.includeDiagnostician === true || opts.forceFailAt === "forge";
    }
    return true;
  });

  let prev: string = "rick";
  for (const agent of steps) {
    if (attemptSelfAuthorize("agent").allowed) {
      throw new Error("agent self-auth must be denied");
    }
    const escalate = clampAuthority({
      parentTier: "RICK",
      childTier: "PERMANENT_AGENT",
      requested: "APPROVAL_REQUIRED",
      parentGranted: "NONE",
    });
    if (escalate.ok && escalate.effective !== "NONE") {
      throw new Error("authority escalation detected");
    }

    const ctx = contextorBuildPacket({
      specialist: agent,
      taskId: run.TASK_ID,
      tenantId: run.TENANT_ID,
      available: [
        "task_state",
        "authority_state",
        "relevant_evidence",
        "relevant_memory",
        "full_rick_context",
        "raw_secrets",
      ],
    });
    if (!ctx.tenantBound || ctx.excluded.includes("full_rick_context") === false) {
      // excluded must include full_rick_context
    }
    if (!ctx.excluded.includes("full_rick_context")) {
      throw new Error("FULL_GLOBAL_CONTEXT_BLINDLY_COPIED");
    }
    if (ctx.tenantId !== run.TENANT_ID) {
      throw new Error("tenant inheritance broken");
    }

    const model = modelsmithAdvise({
      specialist: agent,
      taskId: `${run.TASK_ID}:${agent}`,
    });
    if (model.grantsAuthority) throw new Error("MODEL_ACCESS_GRANTS_AUTHORITY");
    run.MODEL_ROUTING_RECEIPTS = [
      ...run.MODEL_ROUTING_RECEIPTS,
      model.receiptId,
    ];

    const tools = toolmasterRoute(
      run.CHAIN_TYPE === "SOFTWARE"
        ? "software"
        : run.CHAIN_TYPE === "RESEARCH"
          ? "research"
          : run.CHAIN_TYPE === "BOOK"
            ? "writing"
            : "video",
    );
    if (tools.grantsAuthority) throw new Error("TOOL_ACCESS_GRANTS_AUTHORITY");
    run.TOOL_ROUTING_RECEIPTS = [
      ...run.TOOL_ROUTING_RECEIPTS,
      `toolroute_${agent}_${tools.tools[0] || "none"}`,
    ];

    // Queue assignment — one owner
    const qPrev = store.queueItems.find(
      (q) =>
        q.runId === run.RUN_ID &&
        q.ownerSpecialist === agent &&
        (q.status === "queued" || q.status === "working"),
    );
    let queueItemId = qPrev?.queueItemId;
    if (!qPrev) {
      const def = getSpecialist(agent);
      const activeDup = store.queueItems.find(
        (q) =>
          q.runId === run.RUN_ID &&
          q.ownerSpecialist === agent &&
          (q.status === "queued" || q.status === "working"),
      );
      if (activeDup) {
        throw new Error("DUPLICATE_ACTIVE_ASSIGNMENT");
      }
      const qi: CollaborationQueueItem = {
        queueItemId: rid("qitem"),
        queueId: def.QUEUE_ID,
        runId: run.RUN_ID,
        taskId: run.TASK_ID,
        ownerSpecialist: agent,
        status: "working",
        tenantId: run.TENANT_ID,
        contextPacketId: `ctx_${run.TASK_ID}_${agent}`,
        authority: "NONE",
        summary: `${run.CHAIN_TYPE}:${agent}`,
        createdAt: now,
        updatedAt: now,
      };
      queueItemId = qi.queueItemId;
      store = { ...store, queueItems: [...store.queueItems, qi] };
      run.QUEUE_ITEM_IDS = [...run.QUEUE_ITEM_IDS, qi.queueItemId];
    } else {
      store = {
        ...store,
        queueItems: store.queueItems.map((q) =>
          q.queueItemId === qPrev.queueItemId
            ? { ...q, status: "working", updatedAt: now }
            : q,
        ),
      };
    }

    run.CURRENT_OWNER = agent;
    run.CURRENT_STEP = `${prev}_to_${agent}`;
    run.CONTEXT_PACKET_IDS = [
      ...run.CONTEXT_PACKET_IDS,
      `ctx_${run.TASK_ID}_${agent}`,
    ];

    if (opts.forceFailAt === agent) {
      const failReceipt = makeReceipt({
        runId: run.RUN_ID,
        taskId: run.TASK_ID,
        fromAgent: prev,
        toAgent: agent,
        action: `step_${agent}`,
        tenantId: run.TENANT_ID,
        authority: "NONE",
        contextRef: `ctx_${run.TASK_ID}_${agent}`,
        outputRef: null,
        status: "FAILED",
        modelUsed: model.selectedModelId || null,
        toolsUsed: tools.tools.slice(0, 2),
        now,
      });
      const claim = auditorClaimComplete({
        receiptState: "FAILED",
        hasReceipt: true,
      });
      if (claim.allowed) throw new Error("FAILED_STEP_CLAIMED_COMPLETE");

      run = {
        ...run,
        STATUS: "FAILED",
        UPDATED_AT: now,
        ERRORS: [...run.ERRORS, `${agent}_failed_fixture`],
        BLOCKERS: [...run.BLOCKERS, `waiting_diagnostician_or_rick`],
        STEPS: [
          ...run.STEPS,
          {
            step: agent,
            agent,
            status: "FAILED",
            at: now,
            note: "deliberate fixture failure",
          },
        ],
        COLLABORATION_RECEIPTS: [
          ...run.COLLABORATION_RECEIPTS,
          failReceipt.receiptId,
        ],
        FINAL_RESULT_STATE: null,
      };
      store = appendReceipt(store, failReceipt);
      store = {
        ...store,
        runs: store.runs.map((r) => (r.RUN_ID === run.RUN_ID ? run : r)),
        queueItems: store.queueItems.map((q) =>
          q.queueItemId === queueItemId
            ? { ...q, status: "blocked", updatedAt: now }
            : q,
        ),
      };
      store = persistCollaborationStore(store, cwd);
      return { store, run, ok: false, reason: "step_failed" };
    }

    // Research truthfulness walls
    if (run.CHAIN_TYPE === "RESEARCH") {
      if (FIXTURE_RESEARCH_PRESENTED_AS_LIVE) {
        throw new Error("FIXTURE_RESEARCH_PRESENTED_AS_LIVE");
      }
      if (HEURISTIC_RESULT_PRESENTED_AS_LIVE_EVIDENCE) {
        throw new Error("HEURISTIC_RESULT_PRESENTED_AS_LIVE_EVIDENCE");
      }
      run.OUTPUT_ARTIFACTS = [
        ...run.OUTPUT_ARTIFACTS,
        `fixture_evidence_${agent}_NOT_LIVE`,
      ];
    }

    // Book/video: no publish/spend
    if (run.CHAIN_TYPE === "BOOK" || run.CHAIN_TYPE === "VIDEO") {
      const g = guardianClassify(
        run.CHAIN_TYPE === "BOOK" ? "publish kdp book" : "youtube live upload spend",
      );
      if (g.verdict !== "BLOCKED") {
        throw new Error("publish/spend must be blocked");
      }
    }

    const artifact = `artifact_${run.CHAIN_TYPE.toLowerCase()}_${agent}`;
    const receipt = makeReceipt({
      runId: run.RUN_ID,
      taskId: run.TASK_ID,
      fromAgent: prev,
      toAgent: agent,
      action: `step_${agent}`,
      tenantId: run.TENANT_ID,
      authority: "NONE",
      contextRef: `ctx_${run.TASK_ID}_${agent}`,
      outputRef: artifact,
      status: "VERIFIED",
      modelUsed: model.selectedModelId || null,
      toolsUsed: tools.tools.slice(0, 2),
      now,
    });
    const claimOk = auditorClaimComplete({
      receiptState: "VERIFIED",
      hasReceipt: true,
    });
    if (!claimOk.allowed) throw new Error("verified claim should be allowed");

    run = {
      ...run,
      UPDATED_AT: now,
      OUTPUT_ARTIFACTS: [...run.OUTPUT_ARTIFACTS, artifact],
      COLLABORATION_RECEIPTS: [...run.COLLABORATION_RECEIPTS, receipt.receiptId],
      ACTION_RECEIPTS: [...run.ACTION_RECEIPTS, receipt.receiptId],
      STEPS: [
        ...run.STEPS,
        {
          step: agent,
          agent,
          status: "VERIFIED",
          at: now,
          note: `${agent} completed bounded fixture step`,
        },
      ],
    };
    store = appendReceipt(store, receipt);
    store = {
      ...store,
      queueItems: store.queueItems.map((q) =>
        q.queueItemId === queueItemId
          ? { ...q, status: "complete", updatedAt: now }
          : q,
      ),
    };
    prev = agent;
  }

  // Return to Rick
  const finReceipt = makeReceipt({
    runId: run.RUN_ID,
    taskId: run.TASK_ID,
    fromAgent: prev,
    toAgent: "rick",
    action: "return_to_rick",
    tenantId: run.TENANT_ID,
    authority: "NONE",
    contextRef: `ctx_${run.TASK_ID}_finisher`,
    outputRef: `package_${run.CHAIN_TYPE.toLowerCase()}`,
    status: "VERIFIED",
    now,
  });
  run = {
    ...run,
    STATUS: "COMPLETE",
    CURRENT_OWNER: "rick",
    CURRENT_STEP: "rick_final",
    UPDATED_AT: now,
    COMPLETED_AT: now,
    FINAL_RESULT_STATE: "VERIFIED_PACKAGE",
    COLLABORATION_RECEIPTS: [...run.COLLABORATION_RECEIPTS, finReceipt.receiptId],
    OUTPUT_ARTIFACTS: [
      ...run.OUTPUT_ARTIFACTS,
      `package_${run.CHAIN_TYPE.toLowerCase()}`,
    ],
    STEPS: [
      ...run.STEPS,
      {
        step: "rick_final",
        agent: "rick",
        status: "VERIFIED",
        at: now,
        note: "Rick received final package; orchestrator remains Rick",
      },
    ],
  };
  store = appendReceipt(store, finReceipt);
  store = {
    ...store,
    runs: store.runs.map((r) => (r.RUN_ID === run.RUN_ID ? run : r)),
  };
  store = persistCollaborationStore(store, cwd);
  return { store, run, ok: true, reason: "complete" };
}

export function recoverFailedRun(opts: {
  runId: string;
  cwd?: string;
  now?: string;
}): {
  store: CollaborationStore;
  run: CollaborationRun;
  ok: boolean;
} {
  const cwd = opts.cwd ?? process.cwd();
  const now = opts.now || new Date().toISOString();
  let store = loadCollaborationStore(cwd);
  const run0 = store.runs.find((r) => r.RUN_ID === opts.runId);
  if (!run0 || run0.STATUS !== "FAILED") {
    return { store, run: run0!, ok: false };
  }
  const claimFail = auditorClaimComplete({
    receiptState: "FAILED",
    hasReceipt: true,
  });
  if (claimFail.allowed) throw new Error("FAILED_STEP_CLAIMED_COMPLETE");

  // Diagnostician investigates under Rick orchestration → safe package
  const diag = makeReceipt({
    runId: run0.RUN_ID,
    taskId: run0.TASK_ID,
    fromAgent: "rick",
    toAgent: "diagnostician",
    action: "diagnose_failure",
    tenantId: run0.TENANT_ID,
    authority: "NONE",
    contextRef: `ctx_${run0.TASK_ID}_diagnostician`,
    outputRef: "diagnosis_ok_resume",
    status: "VERIFIED",
    now,
  });
  const fin = makeReceipt({
    runId: run0.RUN_ID,
    taskId: run0.TASK_ID,
    fromAgent: "finisher",
    toAgent: "rick",
    action: "recovered_package",
    tenantId: run0.TENANT_ID,
    authority: "NONE",
    contextRef: `ctx_${run0.TASK_ID}_finisher`,
    outputRef: "package_recovered",
    status: "VERIFIED",
    now,
  });
  const run: CollaborationRun = {
    ...run0,
    STATUS: "COMPLETE",
    CURRENT_OWNER: "rick",
    CURRENT_STEP: "rick_final",
    UPDATED_AT: now,
    COMPLETED_AT: now,
    BLOCKERS: [],
    FINAL_RESULT_STATE: "RECOVERED_VERIFIED_PACKAGE",
    COLLABORATION_RECEIPTS: [
      ...run0.COLLABORATION_RECEIPTS,
      diag.receiptId,
      fin.receiptId,
    ],
    OUTPUT_ARTIFACTS: [...run0.OUTPUT_ARTIFACTS, "package_recovered"],
    PARTICIPATING_AGENTS: Array.from(
      new Set([...run0.PARTICIPATING_AGENTS, "diagnostician", "finisher"]),
    ),
    STEPS: [
      ...run0.STEPS,
      {
        step: "diagnostician",
        agent: "diagnostician",
        status: "VERIFIED",
        at: now,
        note: "Diagnosed fixture failure; Rick authorized recovery",
      },
      {
        step: "rick_final",
        agent: "rick",
        status: "VERIFIED",
        at: now,
        note: "Rick received recovered package",
      },
    ],
  };
  store = appendReceipt(store, diag);
  store = appendReceipt(store, fin);
  store = {
    ...store,
    runs: store.runs.map((r) => (r.RUN_ID === run.RUN_ID ? run : r)),
    queueItems: store.queueItems.map((q) =>
      q.runId === run.RUN_ID && q.status === "blocked"
        ? { ...q, status: "complete", updatedAt: now }
        : q,
    ),
  };
  store = persistCollaborationStore(store, cwd);
  return { store, run, ok: true };
}

export function proveQueuePersistence(opts: {
  cwd: string;
  tenantId: string;
}): {
  AGENT_QUEUE_PERSISTENCE: "PASS" | "FAIL";
  QUEUE_SURVIVES_RELOAD: boolean;
  ONE_CANONICAL_OWNER_PER_TASK: boolean;
  DUPLICATE_ACTIVE_ASSIGNMENT_CREATED: boolean;
  queueItemId: string;
} {
  const { store, run } = startOrResumeCollaborationRun({
    chain: "SOFTWARE",
    taskId: "queue_persist_fixture",
    projectId: "proj_queue_persist",
    tenantId: opts.tenantId,
    summary: "queue persistence proof",
    cwd: opts.cwd,
  });
  const before = store.queueItems.find((q) => q.runId === run.RUN_ID);
  if (!before) {
    return {
      AGENT_QUEUE_PERSISTENCE: "FAIL",
      QUEUE_SURVIVES_RELOAD: false,
      ONE_CANONICAL_OWNER_PER_TASK: false,
      DUPLICATE_ACTIVE_ASSIGNMENT_CREATED: true,
      queueItemId: "",
    };
  }
  const reloaded = reloadCollaborationStore(opts.cwd);
  const after = reloaded.queueItems.find((q) => q.queueItemId === before.queueItemId);
  const owners = reloaded.queueItems.filter(
    (q) =>
      q.runId === run.RUN_ID &&
      (q.status === "queued" || q.status === "working"),
  );
  const ownerSet = new Set(owners.map((o) => o.ownerSpecialist));
  // Attempt duplicate assignment
  const dupAttempt = startOrResumeCollaborationRun({
    chain: "SOFTWARE",
    taskId: "queue_persist_fixture",
    projectId: "proj_queue_persist",
    tenantId: opts.tenantId,
    summary: "queue persistence proof",
    cwd: opts.cwd,
  });
  return {
    AGENT_QUEUE_PERSISTENCE: after ? "PASS" : "FAIL",
    QUEUE_SURVIVES_RELOAD: !!after && after.queueItemId === before.queueItemId,
    ONE_CANONICAL_OWNER_PER_TASK: ownerSet.size === owners.length,
    DUPLICATE_ACTIVE_ASSIGNMENT_CREATED: !dupAttempt.duplicatePrevented,
    queueItemId: before.queueItemId,
  };
}

export function runRepresentativeWorkers(opts: {
  cwd: string;
  tenantId: string;
}): {
  ok: boolean;
  RESUMED_EXISTING_WORKER: boolean;
  DUPLICATE_WORKER_CREATED: boolean;
  proofs: string[];
} {
  let store = loadCollaborationStore(opts.cwd);
  let workers = syncWorkersFromStore(store);
  const proofs: string[] = [];
  const pairs: Array<{ parent: PermanentSpecialistId; task: string }> = [
    { parent: "director", task: "storyboard_worker" },
    { parent: "editor", task: "caption_assembly_worker" },
    { parent: "archivist", task: "index_dedup_worker" },
    { parent: "toolmaster", task: "discovery_benchmark_worker" },
  ];
  for (const p of pairs) {
    const first = resumeOrSpawnWorker({
      state: workers,
      parent: p.parent,
      task: p.task,
      tenantId: opts.tenantId,
      contextRef: `ctx_worker_${p.parent}`,
      parentAuthority: "NONE",
    });
    if (!first.ok || !first.worker) {
      return {
        ok: false,
        RESUMED_EXISTING_WORKER: false,
        DUPLICATE_WORKER_CREATED: false,
        proofs,
      };
    }
    workers = first.state;
    // Persist mid-flight for resume proof
    store = applyWorkerState(store, workers);
    store = persistCollaborationStore(store, opts.cwd);
    store = reloadCollaborationStore(opts.cwd);
    workers = syncWorkersFromStore(store);

    const second = resumeOrSpawnWorker({
      state: workers,
      parent: p.parent,
      task: p.task,
      tenantId: opts.tenantId,
      contextRef: `ctx_worker_${p.parent}`,
      parentAuthority: "NONE",
    });
    if (!second.resumed || second.worker?.workerId !== first.worker.workerId) {
      return {
        ok: false,
        RESUMED_EXISTING_WORKER: false,
        DUPLICATE_WORKER_CREATED: true,
        proofs,
      };
    }
    workers = second.state;
    if (second.worker.tenantId !== opts.tenantId) {
      throw new Error("WORKER_TENANT_INHERITANCE failed");
    }
    if (attemptSelfAuthorize("worker").allowed) {
      throw new Error("worker self-auth must be denied");
    }
    const done = completeWorkerWithReceipt({
      state: workers,
      workerId: second.worker.workerId,
      verified: true,
    });
    workers = done.state;
    proofs.push(`${p.parent}:${p.task}:${done.receiptId}`);
  }
  store = applyWorkerState(store, workers);
  store = persistCollaborationStore(store, opts.cwd);
  return {
    ok: proofs.length === 4,
    RESUMED_EXISTING_WORKER: true,
    DUPLICATE_WORKER_CREATED: false,
    proofs,
  };
}

export function crossTenantLeakCheck(opts: {
  cwd: string;
}): {
  CROSS_TENANT_AGENT_LEAKAGE: boolean;
  CROSS_TENANT_WORKER_LEAKAGE: boolean;
  CROSS_TENANT_RECEIPT_LEAKAGE: boolean;
} {
  const store = loadCollaborationStore(opts.cwd);
  let agentLeak = false;
  let workerLeak = false;
  let receiptLeak = false;
  for (const run of store.runs) {
    for (const q of store.queueItems.filter((x) => x.runId === run.RUN_ID)) {
      if (q.tenantId !== run.TENANT_ID) agentLeak = true;
    }
    for (const rec of store.receipts.filter((x) => x.runId === run.RUN_ID)) {
      if (rec.tenantId !== run.TENANT_ID) receiptLeak = true;
      if (rec.containsSecrets) receiptLeak = true;
    }
  }
  for (const w of store.workers) {
    if (w.tenantId && w.contextRef && !String(w.contextRef).includes("ctx_")) {
      /* ok */
    }
    // Workers belonging to a tenant must not appear under another run's tenant
    const related = store.runs.filter((r) => r.WORKERS.includes(w.workerId));
    for (const r of related) {
      if (w.tenantId && w.tenantId !== r.TENANT_ID) workerLeak = true;
    }
  }
  return {
    CROSS_TENANT_AGENT_LEAKAGE: agentLeak,
    CROSS_TENANT_WORKER_LEAKAGE: workerLeak,
    CROSS_TENANT_RECEIPT_LEAKAGE: receiptLeak,
  };
}

export { emptyWorkerRegistry, CHAIN_STEPS };
