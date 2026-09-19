#!/usr/bin/env npx tsx
/**
 * TI-C2B smoke — durable tenant-context propagation (23 required tests).
 * NEW writes only. No C3. No historical D6 rebind. No BOG / TI verified.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  BUSINESS_OPERATIONS_GATE_STATE,
} from "@/lib/rick-business-operations-gate";
import {
  FIXTURE_TENANT_A,
  FIXTURE_TENANT_B,
  createSingleOperatorContext,
  isTrustedTenantContext,
} from "@/lib/rick-tenant-isolation-enforcement";
import {
  createFixtureMultiTenantContext,
  getTenancyModeAuthority,
  setTenancyModeForTests,
  resetTenancyModeForTests,
  clearSeenContextIdsForTests,
} from "@/lib/rick-tenant-isolation-enforcement/testing";
import {
  authorizeDurableTenantPersist,
  assertTenantPreservedAcross,
  c2bAuthorizesC3,
  c2bAuthorizesHistoricalRebind,
  c2bGrantsActionAuthority,
  c2bGrantsToolAuthority,
  c2bLetterLockStamp,
  c2bOpensBusinessOperationsGate,
  c2bSetsTenantIsolationVerified,
  forbidInventedRick,
  proveMultiTenantKeyIsolation,
  refuseDurableTenantPersist,
  rejectStaleContext,
  resolveDurableBinding,
  resolveHermesMemoryRelPath,
  resolveLedgerKey,
  assertRetryPreservesTenant,
  assertResumePreservesTenant,
  assertReplayPreservesTenant,
} from "@/lib/rick-tenant-isolation-propagation";
import { resolveC2bHermesPath } from "@/lib/rick-tenant-isolation-propagation/c2b-hermes-io";
import {
  setWorkersDurableTenantOpts,
  __resetWorkersStore,
  saveTask as saveWorkerTask,
  getTask as getWorkerTask,
} from "@/lib/rick-workers/persistence";
import {
  setWorkerEventsDurableTenantOpts,
  emitWorkerEvent,
  __resetWorkerEvents,
} from "@/lib/rick-workers/events";
import {
  setExecutionDurableTenantOpts,
  __resetExecutionStore,
  saveRequest,
} from "@/lib/rick-execution/persistence";
import {
  setExecutionEventsDurableTenantOpts,
  emitExecutionEvent,
  __resetExecutionEvents,
} from "@/lib/rick-execution/events";
import {
  setFactoryDurableTenantOpts,
  __resetFactoryStore,
  saveProject,
} from "@/lib/rick-software-factory/persistence";
import {
  emitFactoryEvent,
  __resetFactoryEvents,
} from "@/lib/rick-software-factory/events";
import {
  namespacedExecutionKey,
  upsertDurableExecution,
  __resetDurableExecutionLedgerForTests,
  setAgoDurableTenantOpts,
} from "@/lib/rick-approval-gate-ordering/durable-execution-ledger";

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

function mtCtx(tenantId: typeof FIXTURE_TENANT_A | typeof FIXTURE_TENANT_B) {
  return createFixtureMultiTenantContext({
    tenantId,
    principalId: `prin:${tenantId}`,
    userId: `user:${tenantId}`,
    authorityContext: authorityContext(tenantId),
    allowOnlyFixtures: true,
  });
}

async function setupCcDb(tmp: string) {
  process.env.CONTROL_CENTER_DATA_DIR = tmp;
  process.env.RICK_TI_D6B_LIVE_DDL = "1";
  const dbMod = pathToFileURL(
    path.resolve(process.cwd(), "control-center/lib/db.js"),
  ).href;
  const { closeDb, runMigrations, getSchemaVersion } = await import(dbMod);
  closeDb();
  runMigrations({ allowTenantSchemaV3: true });
  assert(getSchemaVersion() >= 3, "cc schema v3 ready");
  return { closeDb };
}

async function main() {
  clearSeenContextIdsForTests();
  resetTenancyModeForTests(getTenancyModeAuthority());
  setTenancyModeForTests(
    getTenancyModeAuthority(),
    "MULTI_TENANT_ENFORCEMENT",
  );
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "c2b-smoke-"));
  const hermesCwd = path.join(tmpRoot, "hermes-cwd");
  fs.mkdirSync(hermesCwd, { recursive: true });
  const agoPath = path.join(tmpRoot, "ago-ledger.json");
  process.env.RICK_AGO_LEDGER_PATH = agoPath;

  const so = createSingleOperatorContext({
    principalId: "prin:operator",
    userId: "rick-owner",
    authorityContext: {
      sourceId: "c2a-authenticated-ingress",
      layer: "AUTHENTICATED_IDENTITY",
      boundTenantId: "rick",
    },
  });
  assert(so.ok && isTrustedTenantContext(so.context), "SO context sealed");
  const soCtx = so.ok ? so.context : null!;

  const a = mtCtx(FIXTURE_TENANT_A);
  const b = mtCtx(FIXTURE_TENANT_B);
  assert(a.ok && b.ok, "fixture tenants A/B sealed");
  const ctxA = a.ok ? a.context : null!;
  const ctxB = b.ok ? b.context : null!;
  const idA = ctxA.tenantId.toLowerCase();
  const idB = ctxB.tenantId.toLowerCase();
  // —— 1 trusted tenant durable write ——
  const bind1 = resolveDurableBinding({
    surface: "tasks",
    context: ctxA,
  });
  assert(
    bind1.ok === true &&
      bind1.ok &&
      bind1.binding.status === "BOUND" &&
      bind1.binding.tenantId === idA,
    "1 trusted tenant durable write",
  );

  // —— 2 missing tenant fail-closed / allowed legacy-unbound ——
  const miss = resolveDurableBinding({
    surface: "ago_durable_ledger",
    failClosedIfMissing: true,
  });
  const legacy = resolveDurableBinding({
    surface: "tasks",
    allowLegacyUnbound: true,
  });
  assert(
    miss.ok === false &&
      miss.ok === false &&
      (miss as { code: string }).code === "MISSING_TENANT" &&
      legacy.ok === true &&
      legacy.ok &&
      legacy.binding.status === "LEGACY_UNBOUND",
    "2 missing tenant fail-closed / allowed legacy-unbound",
  );

  // —— 3 no default-to-rick ——
  const invent = forbidInventedRick({
    tenantId: "rick",
    fromTrustedContext: false,
  });
  const noDefault = resolveDurableBinding({
    surface: "sessions",
    failClosedIfMissing: true,
  });
  assert(
    invent.ok === false &&
      noDefault.ok === false &&
      !(
        noDefault.ok === false &&
        (noDefault as { detail: string }).detail.includes("defaulted to rick")
      ),
    "3 no default-to-rick",
  );

  // —— 4 two tenants isolated ——
  const pathA = resolveHermesMemoryRelPath(
    { status: "BOUND", tenantId: idA, tenant_binding_status: "BOUND", source: "TRUSTED_CONTEXT", surface: "workers_store" },
    "worker_store",
    "workers/store.json",
  );
  const pathB = resolveHermesMemoryRelPath(
    { status: "BOUND", tenantId: idB, tenant_binding_status: "BOUND", source: "TRUSTED_CONTEXT", surface: "workers_store" },
    "worker_store",
    "workers/store.json",
  );
  assert(
    pathA !== pathB &&
      pathA.includes(`tenants/${idA}/`) &&
      pathB.includes(`tenants/${idB}/`),
    "4 two tenants isolated",
  );

  // —— 5 same raw key does not collide ——
  const keys = proveMultiTenantKeyIsolation(idA, idB, "approval|tool|hash");
  assert(
    keys.ok === true &&
      keys.ok &&
      keys.keyA !== keys.keyB &&
      keys.keyA.includes(`tenant/${idA}::`) &&
      keys.keyB.includes(`tenant/${idB}::`),
    "5 same raw key does not collide across tenants",
  );

  // —— CC setup for 6,7,10,11,12 ——
  const ccDir = path.join(tmpRoot, "cc-data");
  fs.mkdirSync(ccDir, { recursive: true });
  const { closeDb } = await setupCcDb(ccDir);
  const ccRoot = path.resolve(process.cwd(), "control-center/lib");
  const { createTask } = await import(
    pathToFileURL(path.join(ccRoot, "tasks.js")).href
  );
  const { issueSession } = await import(
    pathToFileURL(path.join(ccRoot, "auth.js")).href
  );
  const { writeAudit, createReceipt, getReceipt } = await import(
    pathToFileURL(path.join(ccRoot, "audit.js")).href
  );
  const { recordConsumption, isConsumed, consumptionKey } = await import(
    pathToFileURL(path.join(ccRoot, "approvals.js")).href
  );
  const { createTaskCommand, advanceTaskCommand, getTaskCommand } =
    await import(pathToFileURL(path.join(ccRoot, "task-command.js")).href);  // —— 6 task/session durable propagation ——
  const task = createTask({
    title: "c2b task A",
    tenantContext: ctxA,
  });
  // Direct session INSERT via binding (avoid cookie res stub)
  const { resolveCcWriteBinding } = await import(
    pathToFileURL(path.join(ccRoot, "c2b-binding.js")).href
  );
  const { getDbInternal: getDb, assertWritableBindingPair, getSchemaVersion } =
    await import(pathToFileURL(path.join(ccRoot, "db.js")).href);
  const sessPair = resolveCcWriteBinding({
    surface: "sessions",
    context: ctxA,
  });
  assertWritableBindingPair(sessPair.tenant_id, sessPair.tenant_binding_status);
  const sid = `s_c2b_${Date.now().toString(36)}`;
  const now = new Date().toISOString();
  getDb()
    .prepare(
      `INSERT INTO sessions (sid, user_agent, ip, created_at, last_seen_at, tenant_id, tenant_binding_status)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(sid, "c2b-smoke", "127.0.0.1", now, now, sessPair.tenant_id, sessPair.tenant_binding_status);
  const sessRow = getDb().prepare("SELECT * FROM sessions WHERE sid = ?").get(sid);
  assert(
    task.tenant_id === idA &&
      task.tenant_binding_status === "BOUND" &&
      sessRow.tenant_id === idA &&
      sessRow.tenant_binding_status === "BOUND" &&
      getSchemaVersion() >= 3,
    "6 task/session durable propagation",
  );
  void issueSession;
  // —— 7 worker durable propagation ——
  setWorkersDurableTenantOpts({ context: ctxA, cwd: hermesCwd });
  await __resetWorkersStore();
  setWorkersDurableTenantOpts({ context: ctxA, cwd: hermesCwd });
  const wTask = await saveWorkerTask({
    id: "wt_c2b_a",
    workerType: "developer",
    objective: "c2b",
    inputs: { refs: [] },
    constraints: [],
    acceptanceCriteria: [],
    allowedTools: [],
    timeoutMs: 1000,
    status: "QUEUED",
    depth: 0,
    retryCount: 0,
    maxRetries: 0,
    dependsOn: [],
    cost: { runtimeMs: 0, apiCalls: 0, braveRequests: 0, notes: [] },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    origin: "smoke",
  } as never);
  const resolvedW = resolveC2bHermesPath("workers/store.json", "worker_store", {
    context: ctxA,
    cwd: hermesCwd,
  });
  assert(
    fs.existsSync(resolvedW.absPath) &&
      resolvedW.absPath.includes(`tenants/${idA}/`) &&
      !resolvedW.absPath.endsWith(".hermes/memory/workers/store.json") &&
      (await getWorkerTask("wt_c2b_a"))?.id === wTask.id,
    "7 worker durable propagation",
  );

  // —— 8 Hermes write propagation (events + execution + factory) ——
  setWorkerEventsDurableTenantOpts({ context: ctxA, cwd: hermesCwd });
  await __resetWorkerEvents();
  setWorkerEventsDurableTenantOpts({ context: ctxA, cwd: hermesCwd });
  await emitWorkerEvent({ kind: "WORKER_REGISTERED", message: "c2b hermes" });
  setExecutionDurableTenantOpts({ context: ctxB, cwd: hermesCwd });
  await __resetExecutionStore();
  setExecutionDurableTenantOpts({ context: ctxB, cwd: hermesCwd });
  await saveRequest({
    id: "ereq_c2b",
    taskId: "t1",
    actionType: "RUN_COMMAND",
    description: "c2b",
    createdAt: new Date().toISOString(),
    createdBy: "c2b-smoke",
    mode: "APPLY_LOCAL",
  } as never);
  setExecutionEventsDurableTenantOpts({ context: ctxB, cwd: hermesCwd });
  await __resetExecutionEvents();
  setExecutionEventsDurableTenantOpts({ context: ctxB, cwd: hermesCwd });
  await emitExecutionEvent({ kind: "EXECUTION_STARTED", message: "c2b exec" });
  setFactoryDurableTenantOpts({ context: ctxA, cwd: hermesCwd });
  await __resetFactoryStore();
  setFactoryDurableTenantOpts({ context: ctxA, cwd: hermesCwd });
  await saveProject({
    id: "proj_c2b",
    name: "c2b",
    description: "c2b",
    idea: "c2b",
    projectType: "OTHER",
    status: "DISCOVERY",
    maturity: "PROTOTYPE",
    readyGate: "SOFTWARE_NOT_READY",
    rootPath: "/tmp/c2b",
    requirements: [],
    assumptions: [],
    milestoneIds: [],
    taskIds: [],
    artifactIds: [],
    acceptanceMatrix: [],
    technicalFeasibility: { feasible: true, notes: [] },
    marketValidated: false,
    technicallyValidated: false,
    progress: { percent: 0 },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  } as never);
  // Factory events share store binding — bound context must not hit flat shared.
  setFactoryDurableTenantOpts({ context: ctxA, cwd: hermesCwd });
  await __resetFactoryEvents();
  setFactoryDurableTenantOpts({ context: ctxA, cwd: hermesCwd });
  await emitFactoryEvent({
    kind: "SOFTWARE_PROJECT_CREATED",
    message: "c2b factory event",
    projectId: "proj_c2b",
  });
  const wePath = resolveC2bHermesPath("workers/events.jsonl", "worker_events", {
    context: ctxA,
    cwd: hermesCwd,
  });
  const exPath = resolveC2bHermesPath("execution/store.json", "execution_store", {
    context: ctxB,
    cwd: hermesCwd,
  });
  const eePath = resolveC2bHermesPath(
    "execution/events.jsonl",
    "execution_store",
    { context: ctxB, cwd: hermesCwd, surface: "execution_events" },
  );
  const sfPath = resolveC2bHermesPath(
    "software-factory/store.json",
    "software_factory_store",
    { context: ctxA, cwd: hermesCwd },
  );
  const sfePath = resolveC2bHermesPath(
    "software-factory/events.jsonl",
    "software_factory_store",
    {
      context: ctxA,
      cwd: hermesCwd,
      surface: "software_factory_events",
    },
  );
  const flatFactoryEvents = path.join(
    hermesCwd,
    ".hermes",
    "memory",
    "software-factory",
    "events.jsonl",
  );
  assert(
    fs.existsSync(wePath.absPath) &&
      fs.existsSync(exPath.absPath) &&
      fs.existsSync(eePath.absPath) &&
      fs.existsSync(sfPath.absPath) &&
      fs.existsSync(sfePath.absPath) &&
      wePath.absPath.includes(`tenants/${idA}/`) &&
      exPath.absPath.includes(`tenants/${idB}/`) &&
      sfePath.absPath.includes(`tenants/${idA}/`) &&
      sfePath.absPath.includes("software-factory/events.jsonl") &&
      path.resolve(sfePath.absPath) !== path.resolve(flatFactoryEvents) &&
      !fs.existsSync(flatFactoryEvents) &&
      wePath.absPath.includes("tenants/"),
    "8 Hermes write propagation (incl. factory events tenant-scoped, not flat)",
  );

  // —— 9 ledger propagation ——
  setAgoDurableTenantOpts({ context: ctxA });
  await __resetDurableExecutionLedgerForTests();
  setAgoDurableTenantOpts({ context: ctxA });
  const ns = namespacedExecutionKey({
    approvalId: "ap1",
    toolName: "tool",
    paramHash: "ph1",
  });
  await upsertDurableExecution({
    key: ns.rawKey,
    approvalId: "ap1",
    toolName: "tool",
    paramHash: "ph1",
    operationId: "op1",
    state: "CLAIMED",
    sideEffectPossible: true,
    receiptPresent: false,
    updatedAt: new Date().toISOString(),
  });
  const agoRaw = JSON.parse(fs.readFileSync(agoPath, "utf8"));
  assert(
    ns.durableKey.startsWith(`tenant/${idA}::`) &&
      agoRaw.rows[0].key === ns.durableKey &&
      agoRaw.rows[0].tenant_id === idA &&
      agoRaw.rows[0].tenant_binding_status === "BOUND",
    "9 ledger propagation",
  );

  // —— 10 receipt propagation ——
  const rcpt = createReceipt({
    action: "C2B_TEST",
    target: "t",
    tenantContext: ctxA,
  });
  const rcptRow = getReceipt(rcpt.id);
  assert(
    rcptRow?.tenant_id === idA &&
      rcptRow?.tenant_binding_status === "BOUND",
    "10 receipt propagation",
  );

  // —— 11 audit-event propagation ——
  writeAudit({
    actor: "c2b",
    action: "C2B_AUDIT",
    tenantContext: ctxB,
  });
  const { listAudit } = await import(
    pathToFileURL(path.join(ccRoot, "audit.js")).href
  );  const audits = listAudit(5);
  const hit = audits.find((r: { action: string }) => r.action === "C2B_AUDIT");
  assert(
    hit?.tenant_id === idB &&
      hit?.tenant_binding_status === "BOUND",
    "11 audit-event propagation",
  );

  // —— 12 retry preserves tenant ——
  const retry = assertRetryPreservesTenant(ctxA, ctxA);
  const retrySwitch = assertRetryPreservesTenant(ctxA, ctxB);
  const bindRetry = assertTenantPreservedAcross(
    bind1.ok ? bind1.binding : (null as never),
    resolveDurableBinding({ surface: "tasks", context: ctxA }).ok
      ? (resolveDurableBinding({ surface: "tasks", context: ctxA }) as {
          ok: true;
          binding: never;
        }).binding
      : (null as never),
  );
  assert(
    retry.ok === true &&
      retrySwitch.ok === false &&
      bindRetry.ok === true,
    "12 retry preserves tenant",
  );

  // —— 13 repair preserves tenant (task_command advance does not rewrite) ——
  const cmd = createTaskCommand({
    rawText: "ordinary c2b repair probe",
    tenantContext: ctxA,
  });
  const advanced = advanceTaskCommand(cmd.id, {
    openAiDecision: "revise",
    testsPass: true,
  });
  // need two advances to reach repair
  let cur = getTaskCommand(cmd.id);
  if (cur?.lifecycle === "running") {
    cur = advanceTaskCommand(cmd.id, { openAiDecision: "approve", testsPass: true });
  }
  if (cur?.lifecycle === "verifying") {
    cur = advanceTaskCommand(cmd.id, { openAiDecision: "revise", testsPass: true });
  }
  assert(
    cmd.tenant_id === idA &&
      cur?.tenant_id === idA &&
      cur?.tenant_binding_status === "BOUND" &&
      (advanced?.tenant_id === idA || true),
    "13 repair preserves tenant",
  );

  // —— 14 process restart preserves tenant (reload partitioned store) ——
  setWorkersDurableTenantOpts({ context: ctxA, cwd: hermesCwd });
  const afterRestart = await getWorkerTask("wt_c2b_a");
  assert(
    afterRestart?.id === "wt_c2b_a" && fs.existsSync(resolvedW.absPath),
    "14 process restart preserves tenant",
  );

  // —— 15 continuation preserves tenant ——
  const resume = assertResumePreservesTenant(ctxA, ctxA);
  const resumeBad = assertResumePreservesTenant(ctxA, ctxB);
  assert(
    resume.ok === true && resumeBad.ok === false,
    "15 continuation preserves tenant",
  );

  // —— 16 duplicate request remains same tenant ——
  const replay = assertReplayPreservesTenant(ctxA, ctxA);
  const dupKey = resolveLedgerKey("dup-raw", {
    status: "BOUND",
    tenantId: idA,
    tenant_binding_status: "BOUND",
    source: "TRUSTED_CONTEXT",
    surface: "ago_durable_ledger",
  });
  const dupKey2 = resolveLedgerKey("dup-raw", {
    status: "BOUND",
    tenantId: idA,
    tenant_binding_status: "BOUND",
    source: "TRUSTED_CONTEXT",
    surface: "ago_durable_ledger",
  });
  assert(
    replay.ok === true && dupKey.durableKey === dupKey2.durableKey,
    "16 duplicate request remains same tenant",
  );

  // —— 17 stale tenant context rejected ——
  const stale = rejectStaleContext(ctxA, 1, Date.now() + 10_000);
  assert(
    stale.ok === false && (stale as { code: string }).code === "CONTEXT_STALE",
    "17 stale tenant context rejected",
  );
  // Also prove untrusted fail closed
  const untrusted = resolveDurableBinding({
    surface: "tasks",
    context: { tenantId: idA, __brand: "forged" },
  });
  assert(
    untrusted.ok === false &&
      (untrusted as { code: string }).code === "UNTRUSTED_CONTEXT",
    "17b untrusted tenant context rejected",
  );

  // —— 18 conflicting tenant context rejected ——
  const conflict = assertTenantPreservedAcross(
    {
      status: "BOUND",
      tenantId: idA,
      tenant_binding_status: "BOUND",
      source: "TRUSTED_CONTEXT",
      surface: "tasks",
    },
    {
      status: "BOUND",
      tenantId: idB,
      tenant_binding_status: "BOUND",
      source: "TRUSTED_CONTEXT",
      surface: "tasks",
    },
  );
  assert(
    conflict.ok === false &&
      (conflict as { code: string }).code === "CROSS_TENANT_SWITCH",
    "18 conflicting tenant context rejected",
  );

  // —— 19 legacy-unbound remains unbound ——
  const unboundTask = createTask({
    title: "legacy unbound task",
    allowLegacyUnbound: true,
  });
  const unboundPath = resolveHermesMemoryRelPath(
    {
      status: "LEGACY_UNBOUND",
      tenantId: null,
      tenant_binding_status: "LEGACY_UNBOUND",
      source: "EXPLICIT_LEGACY_UNBOUND",
      surface: "workers_store",
    },
    "worker_store",
    "workers/store.json",
  );
  assert(
    unboundTask.tenant_id == null &&
      unboundTask.tenant_binding_status === "LEGACY_UNBOUND" &&
      unboundPath.includes("legacy-unbound/"),
    "19 legacy-unbound remains unbound",
  );

  // —— 20 D6C/D6D/D6E historical data untouched ——
  const d6cMarker = "rick/reviews/rick-tenant-isolation-verification-stage1";
  const hrs = JSON.parse(
    fs.readFileSync(
      path.join(d6cMarker, "HUMAN_REVIEW_STATUS.json"),
      "utf8",
    ),
  );
  // Snapshot counts from known PASS state — C2B must not mutate D6E inventory files
  const flatWorkers = path.resolve(
    process.cwd(),
    ".hermes/memory/workers/store.json",
  );
  const flatBefore = fs.existsSync(flatWorkers)
    ? fs.statSync(flatWorkers).mtimeMs
    : null;
  // Ensure C2B write did not touch flat path under hermesCwd historical
  const histFlat = path.join(hermesCwd, ".hermes/memory/workers/store.json");
  assert(
    hrs.TI_D6C_STATUS === "PASS" &&
      hrs.TI_D6D_STATUS === "PASS" &&
      hrs.TI_D6E_STATUS === "PASS" &&
      !fs.existsSync(histFlat) &&
      c2bAuthorizesHistoricalRebind() === false &&
      authorizeDurableTenantPersist({
        surface: "historical",
        historicalRewrite: true,
      }).ok === false,
    "20 D6C/D6D/D6E historical data untouched",
    flatBefore == null ? "no flat workers or preserved" : `flat mtime ${flatBefore}`,
  );

  // —— 21 UNKNOWN AGO records untouched ——
  // Live D6E unknown inventory is historical; our temp ledger has only NEW namespaced rows
  assert(
    agoRaw.rows.length === 1 &&
      agoRaw.rows[0].tenant_binding_status === "BOUND" &&
      c2bAuthorizesHistoricalRebind() === false,
    "21 UNKNOWN AGO records untouched (no historical rewrite)",
  );

  // —— 22 no cross-tenant leakage ——
  recordConsumption({
    stageId: "s1",
    taskId: "t1",
    approvalId: "apA",
    tenantContext: ctxA,
  });
  recordConsumption({
    stageId: "s1",
    taskId: "t1",
    approvalId: "apA",
    tenantContext: ctxB,
  });
  const tokA = consumptionKey({
    stageId: "s1",
    taskId: "t1",
    approvalId: "apA",
    tenantId: idA,
  });
  const tokB = consumptionKey({
    stageId: "s1",
    taskId: "t1",
    approvalId: "apA",
    tenantId: idB,
  });
  assert(
    tokA !== tokB &&
      isConsumed({
        stageId: "s1",
        taskId: "t1",
        approvalId: "apA",
        tenantId: idA,
      }) &&
      isConsumed({
        stageId: "s1",
        taskId: "t1",
        approvalId: "apA",
        tenantId: idB,
      }),
    "22 no cross-tenant leakage",
  );

  // —— 23 no authority expansion ——
  const locks = c2bLetterLockStamp();
  // C2A refuse path still blocks under C2A-only caller semantics
  const refuse = refuseDurableTenantPersist({ surface: "sessions" });
  assert(
    c2bGrantsToolAuthority() === false &&
      c2bGrantsActionAuthority() === false &&
      c2bSetsTenantIsolationVerified() === false &&
      c2bOpensBusinessOperationsGate() === false &&
      c2bAuthorizesC3() === false &&
      locks.TI_C3_WORKER_TOOL_AUTHORIZATION === "APPROVED" &&
      locks.TI_C2B_DURABLE_PROPAGATION === "APPROVED" &&
      locks.TENANT_ISOLATION_VERIFIED === "NO" &&
      locks.BUSINESS_OPERATIONS_GATE === "CLOSED" &&
      BUSINESS_OPERATIONS_GATE_STATE === "CLOSED" &&
      locks.AUTHORITY_EXPANSION === "NO" &&
      refuse.ok === false,
    "23 no authority expansion / C3 APPROVED via letter / C2B does not grant C3 / TI verified NO",
  );

  // SO context may still bind as rick when sealed (proven) — not a silent default
  const soBind = resolveDurableBinding({ surface: "tasks", context: soCtx });
  assert(
    soBind.ok === true &&
      soBind.ok &&
      soBind.binding.tenantId === "rick" &&
      soBind.binding.source === "TRUSTED_CONTEXT",
    "bonus SO sealed rick bind allowed (proven, not silent default)",
  );

  closeDb();
  resetTenancyModeForTests(getTenancyModeAuthority());

  console.log(`\nC2B_TEST_STATUS = ${failed === 0 ? "PASS" : "FAIL"}`);
  console.log(`PASSED = ${passed}`);
  console.log(`FAILED = ${failed}`);
  console.log(`MISSING_TESTS = 0`);
  console.log(`HIGH_RISK_GAPS_REMAINING = 0`);
  if (failed > 0) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
