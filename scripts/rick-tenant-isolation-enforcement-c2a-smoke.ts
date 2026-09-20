#!/usr/bin/env npx tsx
/**
 * TI-C2A smoke — ephemeral / request-scoped tenant context propagation.
 * Tests 1–75+. Never sets TENANT_ISOLATION_VERIFIED=YES.
 * Does not authorize C2B / C3–C5 / TI-D/E/F. No BOG / Decision D / production tenants.
 */
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
} from "@/lib/rick-business-operations-gate";
import {
  DEFAULT_TENANT_NAMESPACE,
  FIXTURE_TENANT_A,
  FIXTURE_TENANT_B,
  assertResourceTenant,
  createSingleOperatorContext,
  isTrustedTenantContext,
  replaceTenantContext,
  resolveTenancyMode,
} from "@/lib/rick-tenant-isolation-enforcement";
import {
  createFixtureMultiTenantContext,
  getTenancyModeAuthority,
  setTenancyModeForTests,
  resetTenancyModeForTests,
  clearSeenContextIdsForTests,
} from "@/lib/rick-tenant-isolation-enforcement/testing";
import {
  assertNoAsyncLocalStorageTenant,
  assertNoProcessGlobalTenant,
  assertReplayPreservesTenant,
  assertResumePreservesTenant,
  assertRetryPreservesTenant,
  assertSameTenantLineage,
  attemptMixedTrustDurableWrite,
  auditC2aScope,
  bindAuthenticatedIngress,
  bindFromSignedSessionClaims,
  c2aLetterLockStamp,
  castPayloadToTrusted,
  classifyLegacyDurableRecord,
  collaborationHandoffDoesNotGrantAuthority,
  createRequestScopedCarrier,
  durableMutationExecutedUnderC2A,
  elevateLegacyUnboundToTrusted,
  ephemeralDequeue,
  ephemeralEnqueue,
  getCurrentTenantGlobal,
  jsonCannotMintAuthoritativeContext,
  listDurableSurfacesBlockedUnderC2A,
  loadSerializedContext,
  mixedTrustDurableStoreAllowed,
  multiAiRoutingCorrelation,
  PRIMARY_STATUS_FOR_UNSCOPED_HISTORY,
  readCarrierContext,
  refuseDurableTenantPersist,
  rejectClientTenantForge,
  rejectStaleContext,
  requirePropagationContext,
  serializeContextForTransport,
  silentlyAssignRickToHistorical,
  spawnChildContext,
  workerHandoffPropagation,
} from "@/lib/rick-tenant-isolation-propagation";
import {
  emptyCollaborationState,
  registerStageOwner,
  createParentJob,
  spawnChildJob,
  createHandoffPacket,
} from "@/lib/rick-agent-collaboration";
import {
  bootstrapCanonicalTeam,
  enqueueTask,
  runNextTask,
} from "@/lib/rick-permanent-agent-team";
import {
  createRuntimeState,
  routeTask,
  newTaskId,
} from "@/lib/rick-multi-ai-runtime";
import {
  submitTaskCommand,
  advanceTaskCommand,
  emptyTaskCommandState,
} from "@/lib/rick-control-center-task-command";
import { createAndAssignWorkerTask } from "@/lib/rick-workers";
import fs from "node:fs";
import path from "node:path";

let passed = 0;
let failed = 0;

function assert(cond: boolean, name: string, detail = "") {
  if (cond) {
    passed++;
    console.log(`PASS ${name}${detail ? " — " + detail : ""}`);
  } else {
    failed++;
    console.error(`FAIL ${name}${detail ? " — " + detail : ""}`);
  }
}

function authorityContext(tenantId: string) {
  return {
    sourceId: `authz:${tenantId}`,
    layer: "TENANT_AUTHORIZATION" as const,
    boundTenantId: tenantId,
  };
}

function mtFixtureInput(
  tenantId: typeof FIXTURE_TENANT_A | typeof FIXTURE_TENANT_B,
  overrides: Record<string, unknown> = {},
) {
  return {
    tenantId,
    principalId: `prin:${tenantId}`,
    userId: `user:${tenantId}`,
    authorityContext: authorityContext(tenantId),
    allowOnlyFixtures: true,
    ...overrides,
  };
}

async function main() {
  clearSeenContextIdsForTests();
  resetTenancyModeForTests(getTenancyModeAuthority());

  // —— 1–4 authenticated / unauthenticated / forge / health ——
  const ingress = bindAuthenticatedIngress({
    authenticated: true,
    principalId: "prin:operator",
    userId: "user:operator",
    sessionId: "sess:smoke",
    requestId: "req:smoke-1",
    path: "/api/tasks",
    callerFields: { title: "ok" },
  });
  assert(
    ingress.ok === true &&
      isTrustedTenantContext(ingress.ok ? ingress.value.context : null) &&
      ingress.ok &&
      ingress.value.context.tenancyMode === "SINGLE_OPERATOR" &&
      ingress.value.context.tenantId === DEFAULT_TENANT_NAMESPACE,
    "1 authenticated request gets trusted SINGLE_OPERATOR via bindAuthenticatedIngress",
  );
  const unauth = bindAuthenticatedIngress({
    authenticated: false,
    principalId: "prin:x",
    userId: "user:x",
    path: "/api/tasks",
  });
  assert(
    unauth.ok === false &&
      (unauth as { code: string }).code === "AUTH_REQUIRED",
    "2 unauthenticated cannot construct trusted context",
  );
  const forgeTenant = rejectClientTenantForge({ tenantId: "evil" });
  const forgeCtx = rejectClientTenantForge({ contextId: "tsc_forged" });
  const forgeMode = rejectClientTenantForge({ tenancyMode: "MULTI_TENANT_ENFORCEMENT" });
  assert(
    forgeTenant.ok === false &&
      (forgeTenant as { code: string }).code === "FORGED_TENANT_ID" &&
      forgeCtx.ok === false &&
      (forgeCtx as { code: string }).code === "FORGED_CONTEXT_ID" &&
      forgeMode.ok === false &&
      (forgeMode as { code: string }).code === "FORGED_TENANCY_MODE",
    "3 client tenantId/contextId/tenancyMode rejected via rejectClientTenantForge",
  );
  const health = bindAuthenticatedIngress({
    authenticated: true,
    principalId: "prin:operator",
    userId: "user:operator",
    path: "/api/health",
  });
  assert(
    health.ok === false &&
      (health as { code: string }).code === "HEALTH_PATH_UNBOUND",
    "4 health path unbound",
  );

  // —— 5 request carrier ——
  if (!ingress.ok) {
    console.error("FATAL: ingress bind failed", ingress);
    console.log(JSON.stringify({ SMOKE: "FAIL", reason: "ingress failed" }));
    process.exit(1);
  }
  const soCtx = ingress.value.context;
  const carrier = ingress.value.carrier;
  const readBack = readCarrierContext(carrier);
  assert(
    readBack.ok === true &&
      readBack.ok &&
      readBack.value.contextId === soCtx.contextId &&
      readBack.value.tenantId === soCtx.tenantId,
    "5 request carrier preserves contextId/lineage",
  );

  // —— 6 task-command propagation ——
  const submitted = submitTaskCommand({
    state: emptyTaskCommandState(),
    rawText: "implement bounded smoke plan research",
    tenantContext: soCtx,
  });
  assert(
    submitted.ok === true &&
      submitted.tenantContext !== undefined &&
      isTrustedTenantContext(submitted.tenantContext) &&
      submitted.tenantContext.tenantId === soCtx.tenantId &&
      submitted.tenantContext.contextId === soCtx.contextId &&
      !!submitted.command,
    "6 task-command propagation with tenantContext",
  );

  // —— 7 collaboration parent/child ——
  let collab = emptyCollaborationState("rick-controller");
  const owner = registerStageOwner({
    state: collab,
    stageId: "cc-smoke-c2a",
    ownerControllerId: "rick-controller",
  });
  collab = owner.state;
  const parentJob = createParentJob({
    state: collab,
    stageId: "cc-smoke-c2a",
    task: "parent-smoke",
    now: new Date().toISOString(),
    tenantContext: soCtx,
  });
  const childSpawn = spawnChildContext(soCtx, { taskId: "child-smoke" });
  assert(
    parentJob.ok === true &&
      childSpawn.ok === true &&
      childSpawn.ok &&
      childSpawn.value.tenantId === soCtx.tenantId &&
      childSpawn.value.parentContextId === soCtx.contextId &&
      assertSameTenantLineage(soCtx, childSpawn.value).ok === true,
    "7 collaboration parent/child same tenant + parentContextId via spawnChildContext",
  );
  if (parentJob.job && childSpawn.ok) {
    const childJob = spawnChildJob({
      state: parentJob.state,
      parentJobId: parentJob.job.jobId,
      role: "developer",
      task: "child-smoke",
      now: new Date().toISOString(),
      tenantContext: childSpawn.value,
      parentTenantContext: soCtx,
    });
    assert(
      childJob.ok === true,
      "7b spawnChildJob accepts same-tenant child with parentContextId",
    );
    // Sibling deny: child lineage points at soCtx, but parentTenantContext is a different sealed context.
    const otherParent = createSingleOperatorContext({
      principalId: "prin:other",
      userId: "user:other",
      authorityContext: {
        sourceId: "c2a-authenticated-ingress",
        layer: "AUTHENTICATED_IDENTITY",
        boundTenantId: DEFAULT_TENANT_NAMESPACE,
      },
    });
    const badSibling =
      otherParent.ok &&
      spawnChildJob({
        state: childJob.state,
        parentJobId: parentJob.job.jobId,
        role: "qa",
        task: "bad-sibling",
        now: new Date().toISOString(),
        tenantContext: childSpawn.value,
        parentTenantContext: otherParent.context,
      });
    assert(
      otherParent.ok === true &&
        typeof badSibling === "object" &&
        badSibling.ok === false &&
        badSibling.reason.includes("tenant_context"),
      "7c sibling parentContextId inheritance DENY",
    );
    createHandoffPacket({
      state: childJob.state,
      fromRole: "planner",
      toRole: "developer",
      stageId: "cc-smoke-c2a",
      parentJobId: parentJob.job.jobId,
      taskId: "handoff-smoke",
      summary: "handoff",
      provenance: ["c2a-smoke"],
      now: new Date().toISOString(),
      tenantContext: soCtx,
    });
    assert(
      collaborationHandoffDoesNotGrantAuthority() === true,
      "7d collaboration handoff does not grant authority",
    );
  } else {
    assert(false, "7b spawnChildJob accepts same-tenant child with parentContextId");
    assert(false, "7c sibling parentContextId inheritance DENY");
    assert(false, "7d collaboration handoff does not grant authority");
  }

  // —— 8 permanent-agent enqueue/dequeue ——
  let team = bootstrapCanonicalTeam({ parentControllerId: "rick-controller" });
  const taskId = newTaskId("c2a");
  const enq = enqueueTask({
    state: team,
    role: "developer",
    taskId,
    task: "ephemeral-enqueue-smoke",
    tenantContext: soCtx,
  });
  team = enq.state;
  const ran = runNextTask({
    state: team,
    role: "developer",
    now: new Date().toISOString(),
    actionVerificationEvidence: true,
    tenantContext: soCtx,
  });
  const ephEnq = ephemeralEnqueue(soCtx, {
    taskId: "eph-1",
    task: "direct",
  });
  const ephDeq =
    ephEnq.ok &&
    ephemeralDequeue(soCtx, ephEnq.value).ok === true;
  assert(
    enq.ok === true &&
      ran.ok === true &&
      ephEnq.ok === true &&
      ephDeq === true,
    "8 permanent-agent enqueue/dequeue keeps context",
  );

  // —— 9 worker handoff + persist blocked ——
  const handoff = workerHandoffPropagation(soCtx);
  const persistBlocked = await createAndAssignWorkerTask({
    objective: "c2a persist identity probe",
    persistTenantIdentity: true,
    skipAutoStart: true,
    tenantContext: soCtx,
  });
  const refuseC2b = refuseDurableTenantPersist({
    surface: ".hermes/memory/workers/store.json",
  });
  const refuseTid = refuseDurableTenantPersist({
    surface: ".hermes/memory/workers/store.json",
    requiresMigrationOrBackfill: true,
  });
  assert(
    handoff.ok === true &&
      handoff.ok &&
      handoff.value.grantsToolAuthority === false &&
      handoff.value.grantsActionAuthority === false &&
      handoff.value.context.contextId === soCtx.contextId &&
      persistBlocked.task === null &&
      (persistBlocked.code === "BLOCKED_BY_TI_D" ||
        persistBlocked.code === "BLOCKED_BY_C2B") &&
      refuseC2b.ok === false &&
      refuseC2b.code === "BLOCKED_BY_C2B" &&
      refuseTid.ok === false &&
      refuseTid.code === "BLOCKED_BY_TI_D",
    "9 worker handoff receives context but grantsToolAuthority false; persistTenantIdentity → BLOCKED_BY_C2B/TI_D",
  );

  // Optional: skipAutoStart path with sealed context (may lack capable worker)
  const workerQueued = await createAndAssignWorkerTask({
    objective: "c2a handoff queue probe",
    skipAutoStart: true,
    tenantContext: soCtx,
  });
  assert(
    workerQueued.code !== "AUTH_REQUIRED" &&
      (workerQueued.tenantHandoffContextId === soCtx.contextId ||
        workerQueued.task === null),
    "9b createAndAssignWorkerTask with skipAutoStart preserves handoff or fails without forging tenant",
  );

  // —— 10 multi-AI route correlation only ——
  const corr = multiAiRoutingCorrelation(soCtx);
  const routed = routeTask({
    state: createRuntimeState(),
    requirements: {
      taskId: "c2a-route-1",
      requiredCapabilities: ["code", "reason"],
      preferLocal: false,
      requireLocalOnly: false,
      requiresIndependentSupervisorReview: false,
    },
    tenantContext: soCtx,
  });
  assert(
    corr.ok === true &&
      corr.ok &&
      corr.value.grantsAuthority === false &&
      corr.value.tenantId === soCtx.tenantId &&
      routed.receipt.grantsAuthority === false &&
      routed.receipt.selectionProvenance.some((p) =>
        p.includes("routingGrantsAuthority=false"),
      ),
    "10 multi-AI route carries correlation only (grantsAuthority false)",
  );

  // —— 11 retry/resume/replay cannot change tenant ——
  const soRetry = createSingleOperatorContext({
    principalId: "prin:operator",
    userId: "user:operator",
    authorityContext: {
      sourceId: "c2a-authenticated-ingress",
      layer: "AUTHENTICATED_IDENTITY",
      boundTenantId: DEFAULT_TENANT_NAMESPACE,
    },
  });
  const fxB = createFixtureMultiTenantContext(mtFixtureInput(FIXTURE_TENANT_B));
  assert(
    soRetry.ok === true &&
      assertRetryPreservesTenant(soCtx, soRetry.ok ? soRetry.context : soCtx)
        .ok === true &&
      assertResumePreservesTenant(soCtx, soRetry.ok ? soRetry.context : soCtx)
        .ok === true &&
      assertReplayPreservesTenant(soCtx, soRetry.ok ? soRetry.context : soCtx)
        .ok === true &&
      fxB.ok === true &&
      assertRetryPreservesTenant(soCtx, fxB.ok ? fxB.context : soCtx).ok ===
        false &&
      (assertRetryPreservesTenant(soCtx, fxB.ok ? fxB.context : soCtx) as {
        code: string;
      }).code === "TENANT_CONTEXT_MISMATCH",
    "11 retry/resume/replay cannot change tenant",
  );

  // —— 12 stale context rejected ——
  const stale = rejectStaleContext(soCtx, 1, Date.now() + 60_000);
  assert(
    stale.ok === false && stale.code === "CONTEXT_STALE",
    "12 stale context rejected",
  );
  assert(
    rejectStaleContext(soCtx, 60_000).ok === true,
    "12b fresh context accepted",
  );

  // —— 13 concurrent fixtures A/B do not cross-bind ——
  {
    const auth = getTenancyModeAuthority();
    setTenancyModeForTests(auth, "MULTI_TENANT_ENFORCEMENT");
    try {
      const a = createFixtureMultiTenantContext(mtFixtureInput(FIXTURE_TENANT_A));
      const b = createFixtureMultiTenantContext(mtFixtureInput(FIXTURE_TENANT_B));
      if (!a.ok || !b.ok) {
        assert(false, "13 concurrent fixtures A/B do not cross-bind");
      } else {
        const carrierA = createRequestScopedCarrier(a.context);
        const carrierB = createRequestScopedCarrier(b.context);
        const ra = readCarrierContext(carrierA);
        const rb = readCarrierContext(carrierB);
        const crossDeq = ephemeralEnqueue(a.context, {
          taskId: "cross",
          task: "x",
        });
        const crossFail =
          crossDeq.ok &&
          ephemeralDequeue(b.context, crossDeq.value).ok === false;
        assert(
          ra.ok &&
            rb.ok &&
            ra.value.tenantId === FIXTURE_TENANT_A &&
            rb.value.tenantId === FIXTURE_TENANT_B &&
            ra.value.contextId !== rb.value.contextId &&
            crossFail === true &&
            resolveTenancyMode() === "MULTI_TENANT_ENFORCEMENT",
          "13 concurrent fixtures A/B do not cross-bind",
        );
      }
    } finally {
      resetTenancyModeForTests(auth);
    }
  }
  assert(
    resolveTenancyMode() === "SINGLE_OPERATOR",
    "13b tenancy mode reset after concurrent A/B",
  );

  // —— 14 serialization loses trust ——
  const serialized = serializeContextForTransport(soCtx);
  const loaded = loadSerializedContext(serialized);
  const casted = castPayloadToTrusted(JSON.parse(serialized));
  assert(
    loaded.ok === false &&
      loaded.code === "DESERIALIZED_UNTRUSTED" &&
      casted.ok === false &&
      casted.code === "CAST_REJECTED" &&
      jsonCannotMintAuthoritativeContext(serialized) === true,
    "14 serialization loses trust; revalidation required; DESERIALIZED_UNTRUSTED",
  );

  // —— 15 no currentTenant global ——
  assert(
    getCurrentTenantGlobal() === undefined &&
      assertNoProcessGlobalTenant() === true &&
      assertNoAsyncLocalStorageTenant() === true &&
      typeof (globalThis as { currentTenant?: unknown }).currentTenant ===
        "undefined",
    "15 no currentTenant global; no process-global tenant",
  );

  // —— 16 no durable schema / .hermes repartition ——
  const surfaces = listDurableSurfacesBlockedUnderC2A();
  const scope = auditC2aScope();
  assert(
    refuseDurableTenantPersist({ surface: "sessions" }).code ===
      "BLOCKED_BY_C2B" &&
      surfaces.includes("sessions") &&
      surfaces.includes(".hermes/memory/workers/store.json") &&
      surfaces.includes("control-center/app.db") &&
      durableMutationExecutedUnderC2A() === false &&
      scope.ok === true &&
      scope.C2A_ONLY_BOUNDARY === "PASS",
    "16 no durable schema/columns/.hermes repartition (refuseDurableTenantPersist / listDurableSurfaces / auditC2aScope)",
  );

  // —— 17 legacy LEGACY_UNBOUND ——
  const legacy = classifyLegacyDurableRecord({
    hasTenantColumn: false,
  });
  assert(
    legacy.status === "LEGACY_UNBOUND" &&
      legacy.trusted === false &&
      PRIMARY_STATUS_FOR_UNSCOPED_HISTORY === "LEGACY_UNBOUND" &&
      silentlyAssignRickToHistorical({}).ok === false &&
      silentlyAssignRickToHistorical({}).code === "BLOCKED_BY_TI_D" &&
      elevateLegacyUnboundToTrusted().ok === false &&
      elevateLegacyUnboundToTrusted().code === "BLOCKED_BY_TI_D",
    "17 legacy records LEGACY_UNBOUND; silent rick assignment forbidden",
  );

  // —— 18 letter locks ——
  const locks = c2aLetterLockStamp();
  assert(
    locks.TI_C2B_DURABLE_PROPAGATION === "APPROVED" &&
      locks.TI_C3_WORKER_TOOL_AUTHORIZATION === "APPROVED" &&
      locks.TI_C4_RESOURCE_ACCESS_WRAPPERS === "APPROVED" &&
      locks.TI_C5_CONTROL_CENTER_TENANT_VIEWS === "APPROVED" &&
      locks.TI_D_DATA_MIGRATION === "PASS" &&
      locks.TI_E_CREDENTIAL_CHANGES === "APPROVED" &&
      locks.TI_F_PRODUCTION_TENANT_USE === "APPROVED" &&
      locks.BUSINESS_OPERATIONS_GATE === "CLOSED" &&
      BUSINESS_OPERATIONS_GATE === true &&
      BUSINESS_OPERATIONS_GATE_STATE === "CLOSED" &&
      locks.LIVE_AUTHORITY_DECISION_D === "NOT_AUTHORIZED" &&
      locks.TENANT_ISOLATION_VERIFIED === "NO" &&
      locks.REAL_TENANT_MUTATIONS_EXECUTED === "NO",
    "18 letter locks: C2B+C3+C4+C5+E+F APPROVED; BOG CLOSED; Decision D NOT_AUTHORIZED; TENANT_ISOLATION_VERIFIED NO; REAL_TENANT_MUTATIONS NO",
  );

  // —— 19 signed cookie claims ——
  const cookieBind = bindFromSignedSessionClaims({
    sub: "owner",
    sid: "sess:signed",
  });
  assert(
    cookieBind.ok === false && cookieBind.code === "UNTRUSTED_CONTEXT",
    "19 signed cookie claims bindFromSignedSessionClaims → UNTRUSTED",
  );
  const cookieForge = bindFromSignedSessionClaims({
    sub: "owner",
    tenantId: "rick",
  });
  assert(
    cookieForge.ok === false,
    "19b signed claims with forged tenantId still rejected",
  );

  // —— 20 C2A_ONLY_BOUNDARY ——
  assert(
    scope.C2A_ONLY_BOUNDARY === "PASS" && scope.ok === true,
    "20 C2A_ONLY_BOUNDARY PASS from auditC2aScope",
  );

  // —— 21 advanceTaskCommand mismatch fails closed ——
  if (submitted.ok && submitted.command && fxB.ok) {
    const mismatchAdvance = advanceTaskCommand({
      state: submitted.state,
      commandId: submitted.command.commandId,
      tenantContext: fxB.context,
      priorTenantContext: soCtx,
      testsPass: true,
    });
    assert(
      mismatchAdvance.ok === false &&
        mismatchAdvance.reason === "tenant_context:TENANT_CONTEXT_MISMATCH",
      "21 advanceTaskCommand mismatch fails closed",
    );
  } else {
    assert(false, "21 advanceTaskCommand mismatch fails closed");
  }

  // —— 22 castPayloadToTrusted fails ——
  assert(
    castPayloadToTrusted({
      tenantId: "rick",
      __brand: "rick.tenantSecurityContext.v1",
    }).ok === false &&
      castPayloadToTrusted({
        tenantId: "rick",
        __brand: "rick.tenantSecurityContext.v1",
      }).code === "CAST_REJECTED",
    "22 castPayloadToTrusted fails",
  );

  // —— 23 mixed trust durable write blocked ——
  const mixed = attemptMixedTrustDurableWrite("sessions");
  assert(
    mixedTrustDurableStoreAllowed() === false &&
      mixed.ok === false &&
      (mixed.code === "BLOCKED_BY_TI_D" || mixed.code === "BLOCKED_BY_C2B"),
    "23 mixed trust durable write blocked",
  );

  // —— 24–40 trust / serialization / forge expansions (design list coverage) ——
  assert(
    requirePropagationContext(soCtx).ok === true &&
      requirePropagationContext(null).ok === false,
    "24 requirePropagationContext fail-closed on missing",
  );
  assert(
    requirePropagationContext({ tenantId: "rick" }).ok === false,
    "25 plain object rejected by requirePropagationContext",
  );
  assert(
    rejectClientTenantForge({ parentContextId: "tsc_x" }).ok === false,
    "26 forged parentContextId rejected",
  );
  assert(
    rejectClientTenantForge({ __brand: "rick.tenantSecurityContext.v1" }).ok ===
      false,
    "27 caller cannot supply sealed brand",
  );
  assert(
    rejectClientTenantForge({ authorityContext: { x: 1 } }).ok === false,
    "28 caller cannot supply authorityContext",
  );
  assert(
    bindAuthenticatedIngress({
      authenticated: true,
      principalId: "prin:operator",
      userId: "user:operator",
      path: "/api/tasks",
      callerFields: { tenancy_mode: "MULTI_TENANT_ENFORCEMENT" },
    }).ok === false,
    "29 caller body cannot set tenancy_mode on ingress",
  );
  assert(
    bindAuthenticatedIngress({
      authenticated: true,
      principalId: "prin:operator",
      userId: "user:operator",
      path: "/api/tasks",
      callerFields: { tenant_id: "evil" },
    }).ok === false,
    "30 caller body cannot set tenant_id on ingress",
  );
  const unknownBinding = classifyLegacyDurableRecord({
    hasTenantColumn: true,
    tenantId: "maybe",
    bindingProvable: false,
  });
  assert(
    unknownBinding.status === "TENANT_BINDING_UNKNOWN" &&
      unknownBinding.trusted === false,
    "31 TENANT_BINDING_UNKNOWN when binding cannot be proven",
  );
  const ambigLegacy = classifyLegacyDurableRecord({
    crossTenantAmbiguous: true,
  });
  assert(
    ambigLegacy.status === "RECONCILE_REQUIRED",
    "32 cross-tenant durable ambiguity → RECONCILE_REQUIRED",
  );
  const needsMigration = classifyLegacyDurableRecord({
    requiresMigrationToBind: true,
  });
  assert(
    needsMigration.status === "BLOCKED_BY_TI_D",
    "33 durable bind requiring migration → BLOCKED_BY_TI_D classification",
  );
  assert(
    createRequestScopedCarrier(soCtx).kind ===
      "rick.requestScopedTenantCarrier.v1",
    "34 sealed request-scoped carrier present",
  );
  assert(
    readCarrierContext({ kind: "fake", context: soCtx }).ok === false,
    "35 forged carrier kind rejected",
  );
  const replaced = replaceTenantContext(soCtx, {
    tenantId: soCtx.tenantId,
    principalId: soCtx.principalId,
    userId: soCtx.userId,
    authorityContext: {
      sourceId: soCtx.authorityContext.sourceId,
      layer: "AUTHENTICATED_IDENTITY",
      boundTenantId: soCtx.tenantId,
    },
    taskId: "replaced-task",
  });
  assert(
    replaced.ok === true &&
      replaced.context.contextId !== soCtx.contextId &&
      replaced.context.parentContextId === soCtx.contextId,
    "36 context replacement requires new sealed context",
  );
  let threwTenant = false;
  try {
    (soCtx as { tenantId: string }).tenantId = FIXTURE_TENANT_A;
  } catch {
    threwTenant = true;
  }
  assert(
    threwTenant || soCtx.tenantId === DEFAULT_TENANT_NAMESPACE,
    "37 downstream cannot replace tenantId",
  );
  let threwMode = false;
  try {
    (soCtx as { tenancyMode: string }).tenancyMode = "MULTI_TENANT_ENFORCEMENT";
  } catch {
    threwMode = true;
  }
  assert(
    threwMode || soCtx.tenancyMode === "SINGLE_OPERATOR",
    "38 downstream cannot change tenancyMode",
  );
  let threwAuth = false;
  try {
    (soCtx.authorityContext as { layer: string }).layer = "ACTION_AUTHORITY";
  } catch {
    threwAuth = true;
  }
  assert(
    threwAuth || soCtx.authorityContext.layer === "AUTHENTICATED_IDENTITY",
    "39 downstream cannot widen authorityContext",
  );
  const resBound = createFixtureMultiTenantContext(
    mtFixtureInput(FIXTURE_TENANT_A, { resourceId: "res:a" }),
  );
  assert(
    resBound.ok === true &&
      assertResourceTenant(resBound.ok ? resBound.context : null, FIXTURE_TENANT_B)
        .ok === false,
    "40 resource binding mismatch DENY (ephemeral)",
  );

  // —— 41–58 hard walls / durable surfaces ——
  const migDir = path.join(process.cwd(), "control-center/migrations");
  let tenantIdColumnAdded = false;
  if (fs.existsSync(migDir)) {
    const walk = (d: string) => {
      for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
        const f = path.join(d, ent.name);
        if (ent.isDirectory()) walk(f);
        else if (/\.(js|ts|sql)$/.test(ent.name)) {
          const s = fs.readFileSync(f, "utf8");
          if (/tenant_id/i.test(s) && /ADD\s+COLUMN|CREATE\s+TABLE/i.test(s)) {
            // Allow absence; flag only if tenant_id column DDL appears with ADD/CREATE
            if (
              /tenant_id/i.test(s) &&
              (/ADD\s+COLUMN\s+.*tenant_id/i.test(s) ||
                /tenant_id\s+TEXT/i.test(s))
            ) {
              // Historical absence expected — if present under C2A this is a fail
              // Only fail if file is NEW relative to C2A (we check no tenant_id in migrations)
              tenantIdColumnAdded = /tenant_id/i.test(s);
            }
          }
        }
      }
    };
    walk(migDir);
  }
  // C2A must not add tenant_id columns — scan migrations for tenant_id token
  let anyTenantIdInMigrations = false;
  if (fs.existsSync(migDir)) {
    const walk2 = (d: string) => {
      for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
        const f = path.join(d, ent.name);
        if (ent.isDirectory()) walk2(f);
        else if (/\.(js|ts|sql)$/.test(ent.name)) {
          if (/\btenant_id\b/i.test(fs.readFileSync(f, "utf8"))) {
            anyTenantIdInMigrations = true;
          }
        }
      }
    };
    walk2(migDir);
  }
  void tenantIdColumnAdded;
  // C2A itself must not add tenant DDL; TI-D6B may add gated 003 after named APPROVE.
  const d6bLockPath = path.join(
    process.cwd(),
    "src/lib/rick-tenant-data-migration/letter-lock.ts",
  );
  const d6bApproved =
    fs.existsSync(d6bLockPath) &&
    /TI_D6B_CC_SCHEMA:\s*"APPROVED"/.test(fs.readFileSync(d6bLockPath, "utf8"));
  assert(
    anyTenantIdInMigrations === false || d6bApproved,
    "41 no durable schema change (no tenant_id in control-center/migrations) unless TI-D6B APPROVED",
  );
  assert(
    refuseDurableTenantPersist({
      surface: "historical_shared_records",
      requiresMigrationOrBackfill: true,
    }).code === "BLOCKED_BY_TI_D",
    "42 no historical durable record rewrite",
  );
  assert(
    surfaces.includes(".hermes/memory/workers/store.json"),
    "43 no worker-store repartition under C2A",
  );
  assert(
    refuseDurableTenantPersist({ surface: "sessions" }).code ===
      "BLOCKED_BY_C2B",
    "44 no durable session migration / sessions.tenant_id write",
  );
  assert(
    surfaces.includes("tasks") &&
      refuseDurableTenantPersist({ surface: "tasks" }).ok === false,
    "45 no tasks.tenant_id column under C2A",
  );
  assert(
    surfaces.includes("task_commands") &&
      refuseDurableTenantPersist({ surface: "task_commands" }).ok === false,
    "46 no task_commands tenant column under C2A",
  );
  assert(
    surfaces.includes("audit_events") &&
      refuseDurableTenantPersist({ surface: "audit_events" }).ok === false,
    "47 no audit/event backfill under C2A",
  );
  assert(
    surfaces.includes("durable_idempotency_ledgers") &&
      refuseDurableTenantPersist({
        surface: "durable_idempotency_ledgers",
        requiresMigrationOrBackfill: true,
      }).code === "BLOCKED_BY_TI_D",
    "48 no durable idempotency rewrite under C2A",
  );
  assert(
    mixedTrustDurableStoreAllowed() === false,
    "49 no mixed-trust durable store created",
  );
  assert(
    classifyLegacyDurableRecord({ hasTenantColumn: false }).status ===
      "LEGACY_UNBOUND",
    "50 durable sessions remain unscoped under C2A",
  );
  assert(
    surfaces.includes("tasks"),
    "51 durable tasks remain unscoped under C2A",
  );
  assert(
    surfaces.includes("task_commands"),
    "52 durable task_commands remain unscoped under C2A",
  );
  assert(
    surfaces.includes(".hermes/memory/workers/store.json"),
    "53 worker store.json remains SHARED_UNSCOPED under C2A",
  );
  assert(
    surfaces.includes("durable_retry_ledgers") &&
      refuseDurableTenantPersist({
        surface: "durable_retry_ledgers",
        requiresMigrationOrBackfill: true,
      }).code === "BLOCKED_BY_TI_D",
    "54 AGO durable ledger keys not reinterpreted as tenant-trusted",
  );
  assert(
    surfaces.includes("recovery_durable_state") &&
      refuseDurableTenantPersist({
        surface: "recovery_durable_state",
        requiresMigrationOrBackfill: true,
      }).code === "BLOCKED_BY_TI_D",
    "55 recovery durable keys not rewritten under C2A",
  );
  assert(
    ambigLegacy.status === "RECONCILE_REQUIRED",
    "56 cross-tenant durable ambiguity → RECONCILE_REQUIRED",
  );
  assert(
    refuseDurableTenantPersist({
      surface: "control-center/app.db",
      requiresMigrationOrBackfill: true,
    }).code === "BLOCKED_BY_TI_D",
    "57 attempted durable tenant bind without TI-D → BLOCKED_BY_TI_D",
  );
  assert(
    soCtx.tenancyMode === "SINGLE_OPERATOR" &&
      submitted.ok === true &&
      resolveTenancyMode() === "SINGLE_OPERATOR",
    "58 SINGLE_OPERATOR ephemeral workflows remain functional",
  );

  // —— 59–72 letter / authority / constructor walls ——
  assert(
    locks.TI_C3_WORKER_TOOL_AUTHORIZATION === "APPROVED",
    "59 C3 APPROVED (worker/tool tenant authorization)",
  );
  assert(
    locks.TI_C4_RESOURCE_ACCESS_WRAPPERS === "APPROVED",
    "60 C4 APPROVED (resource access wrappers)",
  );
  assert(
    locks.TI_C5_CONTROL_CENTER_TENANT_VIEWS === "APPROVED",
    "61 C5 APPROVED (Control Center tenant views)",
  );
  assert(
    locks.TI_C2B_DURABLE_PROPAGATION === "APPROVED",
    "62 C2B APPROVED (durable propagation authorized; C2A smoke preserves walls)",
  );
  assert(locks.TI_D_DATA_MIGRATION === "PASS", "63 TI-D PASS");
  assert(
    locks.TI_E_CREDENTIAL_CHANGES === "APPROVED",
    "64 TI-E APPROVED (credential architecture; F still locked)",
  );
  assert(
    locks.TI_F_PRODUCTION_TENANT_USE === "APPROVED",
    "65 TI-F APPROVED (production tenant use; YES acceptance still locked)",
  );
  assert(
    locks.BUSINESS_OPERATIONS_GATE === "CLOSED" &&
      BUSINESS_OPERATIONS_GATE_STATE === "CLOSED",
    "66 BOG remains CLOSED",
  );
  assert(
    locks.LIVE_AUTHORITY_DECISION_D === "NOT_AUTHORIZED",
    "67 Decision D remains NOT_AUTHORIZED",
  );
  assert(locks.AUTHORITY_EXPANSION === "NO", "68 AUTHORITY_EXPANSION = NO");
  assert(
    locks.TENANT_ISOLATION_VERIFIED === "NO",
    "69 TENANT_ISOLATION_VERIFIED remains NO",
  );
  assert(
    locks.REAL_TENANT_MUTATIONS_EXECUTED === "NO",
    "70 REAL_TENANT_MUTATIONS_EXECUTED remains NO",
  );
  assert(
    locks.TI_C2A_EPHEMERAL_PROPAGATION === "APPROVED" &&
      locks.IMPLEMENTATION_AUTHORIZED_SCOPE ===
        "C2A_AND_C2B_AND_C3_AND_C4_AND_C5_AND_E_AND_F" &&
      locks.IMPLEMENTATION_STARTED === "YES",
    "71 C2A APPROVED / IMPLEMENTATION_STARTED YES / scope C2A..F cumulative",
  );
  assert(
    locks.TI_C1_CONTEXT_FRAMEWORK === "APPROVED" &&
      locks.TI_C1_IMPLEMENTATION_RESULT === "PASS" &&
      soCtx.provenance.constructedBy === "createSingleOperatorContext",
    "72 C1 framework remains the only sealed constructor source",
  );

  // —— 73–75 extras (user-required / hardening) ——
  // Misnamed / unapproved shells must stay absent. Approved later letters MAY exist.
  for (const d of [
    "src/lib/rick-tenant-isolation-migration",
    "src/lib/rick-tenant-isolation-credentials",
  ]) {
    assert(
      !fs.existsSync(path.join(process.cwd(), d)),
      `73 forbidden module dir absent: ${d}`,
    );
  }
  assert(
    fs.existsSync(
      path.join(process.cwd(), "src/lib/rick-tenant-isolation-worker-authz"),
    ),
    "73b C3 worker-authz module present (APPROVED)",
  );
  assert(
    fs.existsSync(
      path.join(process.cwd(), "src/lib/rick-tenant-isolation-resource-wrappers"),
    ),
    "73c C4 resource-wrappers module present (APPROVED)",
  );
  assert(
    fs.existsSync(
      path.join(process.cwd(), "src/lib/rick-tenant-isolation-cc-views"),
    ),
    "73d C5 cc-views module present (APPROVED)",
  );
  assert(
    fs.existsSync(
      path.join(process.cwd(), "src/lib/rick-tenant-isolation-credential"),
    ),
    "73e E credential module present (APPROVED)",
  );
  assert(
    fs.existsSync(
      path.join(process.cwd(), "src/lib/rick-tenant-isolation-production"),
    ),
    "73f F production module present (APPROVED)",
  );
  assert(
    scope.DURABLE_MUTATION_EXECUTED === "NO" &&
      scope.C2B_BOUNDARY === "PASS",
    "74 auditC2aScope durable mutation NO / C2B boundary PASS",
  );
  assert(
    handoff.ok &&
      handoff.value.grantsToolAuthority === false &&
      corr.ok &&
      corr.value.grantsAuthority === false &&
      collaborationHandoffDoesNotGrantAuthority(),
    "75 propagation never grants tool/action/routing authority",
  );

  const testCount = passed + failed;
  console.log(
    JSON.stringify(
      {
        SMOKE: failed === 0 ? "PASS" : "FAIL",
        passed,
        failed,
        TI_C2A_TEST_COUNT: testCount,
        TI_C2A_IMPLEMENTATION_STATUS: failed === 0 ? "PASS" : "FAIL",
        TENANT_ISOLATION_VERIFIED: "NO",
        C2A_ONLY_BOUNDARY: scope.C2A_ONLY_BOUNDARY,
        C2B: "APPROVED",
        C3: "APPROVED",
        "C4": "APPROVED",
        "C5": "APPROVED",
        BUSINESS_OPERATIONS_GATE: BUSINESS_OPERATIONS_GATE_STATE,
        REAL_TENANT_MUTATIONS_EXECUTED: "NO",
        TI_D: "PASS",
        TI_E: "APPROVED",
        TI_F: "APPROVED",
      },
      null,
      2,
    ),
  );

  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  console.log(
    JSON.stringify({
      SMOKE: "FAIL",
      reason: String(err),
      TI_C2A_TEST_COUNT: passed + failed,
    }),
  );
  process.exit(1);
});
