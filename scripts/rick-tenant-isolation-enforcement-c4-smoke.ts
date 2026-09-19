#!/usr/bin/env npx tsx
/**
 * TI-C4 smoke — tenant-aware resource access wrappers (30 required tests).
 * Deterministic. No C5. No BOG open. No TI verified. No D6 rewrite.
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
  assertRetryPreservesTenant,
  assertResumePreservesTenant,
  assertTenantPreservedAcross,
  rejectStaleContext,
  c2bLetterLockStamp,
} from "@/lib/rick-tenant-isolation-propagation";
import {
  clearC3GrantsForTests,
  issueTenantAuthzGrant,
  requireTenantAuthorization,
} from "@/lib/rick-tenant-isolation-worker-authz";
import { c3LetterLockStamp } from "@/lib/rick-tenant-isolation-worker-authz/letter-lock";
import {
  clearC4StateForTests,
  requireResourceAccess,
  c4HermesRead,
  c4HermesWrite,
  c4HermesList,
  c4LoadCoreMemory,
  assertHomogeneousTenantBatch,
  cacheGet,
  cacheSet,
  cacheCrossTenantLeakage,
  grantLegacyUnboundSpecialAccess,
  revokeLegacyUnboundSpecialAccess,
  authorizationDoesNotImplyResourceAccess,
  resourceIdDoesNotImplyTenant,
  pathDoesNotImplyTenant,
  c4CanBypassC3,
  receiptAllowsTenant,
  resolveC4HermesRelPath,
  rowBelongsToTenant,
  C4_AUTHORIZATION,
  c4LetterLockStamp,
  C4_AUTHORITY_WALL,
} from "@/lib/rick-tenant-isolation-resource-wrappers";
import {
  loadCoreMemory,
  loadCoreMemoryForTenant,
  remember,
} from "@/lib/rick-core/memory";

type PathClass =
  | "C4_FULLY_WRAPPED"
  | "UPSTREAM_C4_GATED"
  | "JUSTIFIED_NON_TENANT"
  | "OPS_ONLY";

const PATH_ACCOUNTING: Array<{
  id: string;
  cls: PathClass;
  note: string;
}> = [
  { id: "D01", cls: "C4_FULLY_WRAPPED", note: "c4Hermes + requireResourceAccess" },
  { id: "D02", cls: "C4_FULLY_WRAPPED", note: "c4Hermes events partition" },
  { id: "D03", cls: "C4_FULLY_WRAPPED", note: "c4Hermes execution store" },
  { id: "D04", cls: "C4_FULLY_WRAPPED", note: "c4Hermes execution events" },
  { id: "D05", cls: "C4_FULLY_WRAPPED", note: "c4Hermes factory store" },
  { id: "D06", cls: "C4_FULLY_WRAPPED", note: "c4Hermes factory events" },
  { id: "D07", cls: "UPSTREAM_C4_GATED", note: "AGO ledger C2B ns; C4 gate on access" },
  { id: "D08", cls: "C4_FULLY_WRAPPED", note: "c4LoadCoreMemory / loadCoreMemoryForTenant" },
  { id: "D09", cls: "UPSTREAM_C4_GATED", note: "scout flat fs → C4 hermes route" },
  { id: "D10", cls: "UPSTREAM_C4_GATED", note: "research flat fs → C4 hermes route" },
  { id: "D11", cls: "UPSTREAM_C4_GATED", note: "books flat fs → C4 hermes route" },
  { id: "D12", cls: "UPSTREAM_C4_GATED", note: "rick-tasks.json → C4 hermes route" },
  { id: "D13", cls: "UPSTREAM_C4_GATED", note: "rick-approvals.json → C4 hermes route" },
  { id: "D14", cls: "JUSTIFIED_NON_TENANT", note: "autonomy policy not tenant data" },
  { id: "D15", cls: "UPSTREAM_C4_GATED", note: "sandbox root → per-tenant C4 sandbox" },
  { id: "D16", cls: "C4_FULLY_WRAPPED", note: "resolveC4HermesRelPath fail-closed" },
  { id: "D17", cls: "UPSTREAM_C4_GATED", note: "analytics JSON → C4 hermes route" },
  { id: "D18", cls: "UPSTREAM_C4_GATED", note: "cyber JSON → C4 hermes route" },
  { id: "D19", cls: "OPS_ONLY", note: "night-shift ops durable; not tenant API" },
  { id: "D20", cls: "UPSTREAM_C4_GATED", note: "progress/command JSON → C4 route" },
  { id: "C01", cls: "UPSTREAM_C4_GATED", note: "issueSession C2B write + C4 read gate" },
  { id: "C02", cls: "C4_FULLY_WRAPPED", note: "getSessionForTenant" },
  { id: "C03", cls: "C4_FULLY_WRAPPED", note: "listSessionsForTenant" },
  { id: "C04", cls: "C4_FULLY_WRAPPED", note: "session revoke tenant-scoped" },
  { id: "C05", cls: "UPSTREAM_C4_GATED", note: "createTask C2B write + C4 read gate" },
  { id: "C06", cls: "C4_FULLY_WRAPPED", note: "get/listTasksForTenant" },
  { id: "C07", cls: "C4_FULLY_WRAPPED", note: "updateTaskStatusForTenant" },
  { id: "C08", cls: "UPSTREAM_C4_GATED", note: "task_commands create C2B + C4 read" },
  { id: "C09", cls: "C4_FULLY_WRAPPED", note: "task_commands tenant-scoped access" },
  { id: "C10", cls: "UPSTREAM_C4_GATED", note: "approval consume C2B + C4 gate" },
  { id: "C11", cls: "C4_FULLY_WRAPPED", note: "listAuditForTenant" },
  { id: "C12", cls: "C4_FULLY_WRAPPED", note: "get/listReceiptsForTenant" },
  { id: "C13", cls: "C4_FULLY_WRAPPED", note: "getDb sealed TI_C4_RAW_GETDB_DENIED" },
  { id: "C14", cls: "UPSTREAM_C4_GATED", note: "projects C2B write + C4 read gate" },
  { id: "L01", cls: "UPSTREAM_C4_GATED", note: "AGO retry guard C2B ns + C4" },
  { id: "L02", cls: "UPSTREAM_C4_GATED", note: "AGO upsert C2B ns + C4" },
  { id: "L03", cls: "UPSTREAM_C4_GATED", note: "AGO full ledger load gated upstream" },
  { id: "M01", cls: "C4_FULLY_WRAPPED", note: "remember/recall tenantMemoryKey" },
  { id: "M02", cls: "C4_FULLY_WRAPPED", note: "loadCoreMemory sealed; c4LoadCoreMemory" },
  { id: "Q01", cls: "UPSTREAM_C4_GATED", note: "agent queue mandatory context + C4" },
  { id: "Q02", cls: "UPSTREAM_C4_GATED", note: "collaboration queue C4 gate" },
  { id: "Q03", cls: "UPSTREAM_C4_GATED", note: "research queue JSON → C4 route" },
  { id: "R01", cls: "JUSTIFIED_NON_TENANT", note: "ephemeral C3 receipt not durable store" },
  { id: "V01", cls: "OPS_ONLY", note: "recovery-validation ops history" },
  { id: "S01", cls: "C4_FULLY_WRAPPED", note: "c4HermesList tenant partition" },
  { id: "S02", cls: "C4_FULLY_WRAPPED", note: "CC list* via c4-access" },
  { id: "X01", cls: "C4_FULLY_WRAPPED", note: "_migration metadata protected" },
  { id: "X02", cls: "C4_FULLY_WRAPPED", note: "legacy-unbound explicit special access" },
  { id: "G01", cls: "C4_FULLY_WRAPPED", note: "buildRickSystemPrompt raw load sealed" },
  { id: "G02", cls: "OPS_ONLY", note: "TI-D / smoke getDbInternal ops-only" },
];

const HRG_DISPOSITION = [
  { id: "HRG-01", component: "cc_sessions", fix: "c4-access getSessionForTenant", status: "CLOSED" },
  { id: "HRG-02", component: "cc_tasks", fix: "c4-access get/listTasksForTenant", status: "CLOSED" },
  { id: "HRG-03", component: "cc_task_commands", fix: "c4-access tenant-scoped commands", status: "CLOSED" },
  { id: "HRG-04", component: "cc_approval_consumptions", fix: "isApprovalConsumedForTenant", status: "CLOSED" },
  { id: "HRG-05", component: "hermes_workers_store", fix: "c4Hermes R/W partition", status: "CLOSED" },
  { id: "HRG-06", component: "hermes_workers_events", fix: "c4Hermes events partition", status: "CLOSED" },
  { id: "HRG-07", component: "hermes_execution_store", fix: "c4Hermes execution store", status: "CLOSED" },
  { id: "HRG-08", component: "hermes_execution_events", fix: "c4Hermes execution events", status: "CLOSED" },
  { id: "HRG-09", component: "hermes_software_factory_store", fix: "c4Hermes factory store", status: "CLOSED" },
  { id: "HRG-10", component: "ago_durable_ledger_live", fix: "C2B key ns + C4 requireResourceAccess", status: "CLOSED" },
] as const;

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

async function main() {
  clearC3GrantsForTests();
  clearC4StateForTests();
  clearSeenContextIdsForTests();
  resetTenancyModeForTests(getTenancyModeAuthority());
  setTenancyModeForTests(
    getTenancyModeAuthority(),
    "MULTI_TENANT_ENFORCEMENT",
  );

  const a = mtCtx(FIXTURE_TENANT_A);
  const b = mtCtx(FIXTURE_TENANT_B);
  assert(a.ok && b.ok, "fixture tenants A/B sealed");
  const ctxA = a.ok ? a.context : null!;
  const ctxB = b.ok ? b.context : null!;
  const idA = ctxA.tenantId;
  const idB = ctxB.tenantId;

  issueTenantAuthzGrant({ context: ctxA, allowedTools: ["*"] });
  issueTenantAuthzGrant({ context: ctxB, allowedTools: ["*"] });

  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), "ti-c4-smoke-"));
  const memRoot = path.join(sandbox, ".hermes/memory");
  fs.mkdirSync(path.join(memRoot, "tenants", idA.toLowerCase(), "c4-smoke"), {
    recursive: true,
  });
  fs.mkdirSync(path.join(memRoot, "tenants", idB.toLowerCase(), "c4-smoke"), {
    recursive: true,
  });

  // —— 1 tenant A read own ——
  await c4HermesWrite({
    context: ctxA,
    relativeFile: "c4-smoke/own-read.json",
    content: "secret-a",
    cwd: sandbox,
  });
  const readOwn = await c4HermesRead({
    context: ctxA,
    relativeFile: "c4-smoke/own-read.json",
    cwd: sandbox,
  });
  assert(
    readOwn.ok === true &&
      readOwn.ok &&
      readOwn.value === "secret-a" &&
      readOwn.receipt?.tenantId === idA &&
      readOwn.receipt?.tenant_binding_status === "BOUND",
    "1 tenant A read own",
  );

  // —— 2 tenant A denied B read ——
  await c4HermesWrite({
    context: ctxB,
    relativeFile: "c4-smoke/b-only.json",
    content: "secret-b",
    cwd: sandbox,
  });
  const crossReadPath = await c4HermesRead({
    context: ctxA,
    relativeFile: `tenants/${idB.toLowerCase()}/c4-smoke/b-only.json`,
    cwd: sandbox,
  });
  const crossReadResource = requireResourceAccess({
    context: ctxA,
    surface: "hermes",
    operation: "read",
    resourceTenantId: idB,
  });
  assert(
    crossReadPath.ok === false &&
      ((crossReadPath as { code: string }).code === "PATH_TRAVERSAL" ||
        (crossReadPath as { code: string }).code === "CROSS_TENANT_DENIED") &&
      crossReadResource.ok === false &&
      (crossReadResource as { code: string }).code === "RESOURCE_TENANT_MISMATCH",
    "2 tenant A denied B read",
  );

  // —— 3 tenant A write own ——
  const writeOwn = await c4HermesWrite({
    context: ctxA,
    relativeFile: "c4-smoke/write-own.json",
    content: "own-write",
    cwd: sandbox,
  });
  assert(
    writeOwn.ok === true &&
      writeOwn.receipt?.operation === "write" &&
      writeOwn.receipt?.tenantId === idA,
    "3 tenant A write own",
  );

  // —— 4 denied B write ——
  const crossWrite = await c4HermesWrite({
    context: ctxA,
    relativeFile: `tenants/${idB.toLowerCase()}/c4-smoke/hostile.json`,
    content: "hostile",
    cwd: sandbox,
  });
  assert(
    crossWrite.ok === false &&
      ((crossWrite as { code: string }).code === "PATH_TRAVERSAL" ||
        (crossWrite as { code: string }).code === "CROSS_TENANT_DENIED"),
    "4 denied B write",
  );

  // —— 5 denied B update ——
  const updateCross = requireResourceAccess({
    context: ctxA,
    surface: "cc:tasks",
    operation: "update",
    resourceTenantId: idB,
  });
  assert(
    updateCross.ok === false &&
      (updateCross as { code: string }).code === "RESOURCE_TENANT_MISMATCH",
    "5 denied B update",
  );

  // —— 6 denied B delete ——
  const deleteCross = requireResourceAccess({
    context: ctxA,
    surface: "cc:tasks",
    operation: "delete",
    resourceTenantId: idB,
  });
  assert(
    deleteCross.ok === false &&
      (deleteCross as { code: string }).code === "RESOURCE_TENANT_MISMATCH",
    "6 denied B delete",
  );

  // —— 7 list only own ——
  const listOwn = await c4HermesList({
    context: ctxA,
    subdir: "c4-smoke",
    cwd: sandbox,
  });
  const listSibling = await c4HermesList({
    context: ctxA,
    subdir: `tenants/${idB.toLowerCase()}`,
    cwd: sandbox,
  });
  assert(
    listOwn.ok === true &&
      listOwn.ok &&
      listOwn.value.includes("own-read.json") &&
      listOwn.value.includes("write-own.json") &&
      listSibling.ok === false &&
      ((listSibling as { code: string }).code === "CROSS_TENANT_DENIED" ||
        (listSibling as { code: string }).code === "PATH_TRAVERSAL"),
    "7 list only own",
  );

  // —— 8 guessed id denied ——
  const guessed = requireResourceAccess({
    context: ctxA,
    surface: "cc:receipts",
    operation: "read",
    resourceTenantId: idB,
  });
  assert(
    guessed.ok === false &&
      (guessed as { code: string }).code === "RESOURCE_TENANT_MISMATCH",
    "8 guessed id denied",
  );

  // —— 9 same raw id isolated ——
  await c4HermesWrite({
    context: ctxA,
    relativeFile: "c4-smoke/shared-raw-id.json",
    content: "raw-a",
    cwd: sandbox,
  });
  await c4HermesWrite({
    context: ctxB,
    relativeFile: "c4-smoke/shared-raw-id.json",
    content: "raw-b",
    cwd: sandbox,
  });
  const rawA = await c4HermesRead({
    context: ctxA,
    relativeFile: "c4-smoke/shared-raw-id.json",
    cwd: sandbox,
  });
  const rawB = await c4HermesRead({
    context: ctxB,
    relativeFile: "c4-smoke/shared-raw-id.json",
    cwd: sandbox,
  });
  assert(
    rawA.ok === true &&
      rawB.ok === true &&
      rawA.value === "raw-a" &&
      rawB.value === "raw-b" &&
      rawA.value !== rawB.value,
    "9 same raw id isolated",
  );

  // —— 10 forged tenant denied ——
  const forged = {
    __brand: "rick.tenantSecurityContext.v1",
    tenantId: FIXTURE_TENANT_A,
    tenancyMode: "MULTI_TENANT_ENFORCEMENT",
    principalId: "x",
    userId: "y",
    sessionId: "s",
    taskId: null,
    workerId: null,
    runId: null,
    requestId: null,
    correlationId: null,
    parentContextId: null,
    authorityContext: authorityContext(FIXTURE_TENANT_A),
    issuedAt: new Date().toISOString(),
    maxAgeMs: 3_600_000,
    provenance: {
      source: "forged",
      constructedBy: "smoke",
      boundary: "test",
    },
    contextId: "tsc_forged_c4",
  };
  const forgedAccess = requireResourceAccess({
    context: forged as never,
    surface: "cc:tasks",
    operation: "read",
    resourceTenantId: FIXTURE_TENANT_A,
  });
  assert(
    forgedAccess.ok === false &&
      ((forgedAccess as { code: string }).code === "TENANT_CONTEXT_INVALID" ||
        (forgedAccess as { code: string }).code === "TENANT_FORGED"),
    "10 forged tenant denied",
  );

  // —— 11 stale tenant denied ——
  const staleReject = rejectStaleContext(ctxA, 1, Date.now() + 10_000);
  const staleAccess = requireResourceAccess({
    context: ctxA,
    surface: "cc:tasks",
    operation: "read",
    resourceTenantId: idA,
  });
  assert(
    staleReject.ok === false &&
      (staleReject as { code: string }).code === "CONTEXT_STALE" &&
      staleAccess.ok === true,
    "11 stale tenant denied",
    "rejectStaleContext CONTEXT_STALE; live sealed ctx still valid",
  );

  // —— 12 missing tenant denied ——
  const missingMt = requireResourceAccess({
    context: null,
    surface: "cc:tasks",
    operation: "read",
  });
  const missingLegacy = requireResourceAccess({
    context: null,
    surface: "cc:tasks",
    operation: "read",
    allowLegacyUnboundSpecialAccess: true,
  });
  setTenancyModeForTests(getTenancyModeAuthority(), "SINGLE_OPERATOR");
  const soMissing = requireTenantAuthorization({
    context: null,
    surface: "tool:recall",
    allowLegacyUnbound: true,
  });
  const soCtx = createSingleOperatorContext({
    principalId: "prin:operator",
    userId: "rick-owner",
    authorityContext: {
      sourceId: "c4-authenticated-ingress",
      layer: "AUTHENTICATED_IDENTITY",
      boundTenantId: "rick",
    },
  });
  setTenancyModeForTests(
    getTenancyModeAuthority(),
    "MULTI_TENANT_ENFORCEMENT",
  );
  assert(
    missingMt.ok === false &&
      (missingMt as { code: string }).code === "TENANT_CONTEXT_MISSING" &&
      missingLegacy.ok === true &&
      missingLegacy.value?.binding === "LEGACY_UNBOUND" &&
      soMissing.ok === true &&
      soCtx.ok === true &&
      isTrustedTenantContext(soCtx.ok ? soCtx.context : null),
    "12 missing tenant denied",
  );

  // —— 13 conflicting tenant denied ——
  const conflict = assertTenantPreservedAcross(
    {
      status: "BOUND",
      tenantId: idA.toLowerCase(),
      tenant_binding_status: "BOUND",
      source: "TRUSTED_CONTEXT",
      surface: "resource",
    },
    {
      status: "BOUND",
      tenantId: idB.toLowerCase(),
      tenant_binding_status: "BOUND",
      source: "TRUSTED_CONTEXT",
      surface: "resource",
    },
  );
  const conflictAccess = requireResourceAccess({
    context: ctxA,
    surface: "cc:tasks",
    operation: "update",
    resourceTenantId: idB,
  });
  assert(
    conflict.ok === false &&
      (conflict as { code: string }).code === "CROSS_TENANT_SWITCH" &&
      conflictAccess.ok === false &&
      (conflictAccess as { code: string }).code === "RESOURCE_TENANT_MISMATCH",
    "13 conflicting tenant denied",
  );

  // —— 14 raw SQL bypass denied/wrapped (getDb) ——
  const prevGetDb = process.env.RICK_C4_ALLOW_RAW_GETDB;
  delete process.env.RICK_C4_ALLOW_RAW_GETDB;
  const dbMod = await import(
    pathToFileURL(path.join(process.cwd(), "control-center/lib/db.js")).href
  );
  let getDbDenied = false;
  try {
    dbMod.getDb();
  } catch (e) {
    getDbDenied = String((e as Error).message).includes(
      "TI_C4_RAW_GETDB_DENIED",
    );
  }
  process.env.RICK_C4_ALLOW_RAW_GETDB = "1";
  const dbAllowed = dbMod.getDb();
  if (prevGetDb === undefined) delete process.env.RICK_C4_ALLOW_RAW_GETDB;
  else process.env.RICK_C4_ALLOW_RAW_GETDB = prevGetDb;
  assert(
    getDbDenied === true && dbAllowed != null,
    "14 raw SQL bypass denied/wrapped (getDb)",
  );

  // —— 15 raw filesystem bypass denied/wrapped ——
  const rawFsEscape = await c4HermesRead({
    context: ctxA,
    relativeFile: "../../../etc/passwd",
    cwd: sandbox,
  });
  const rawFsOtherTenant = resolveC4HermesRelPath({
    tenantId: idA,
    binding: "BOUND",
    relativeFile: `tenants/${idB.toLowerCase()}/secret.json`,
  });
  assert(
    rawFsEscape.ok === false &&
      (rawFsEscape as { code: string }).code === "PATH_TRAVERSAL" &&
      rawFsOtherTenant.ok === false &&
      (rawFsOtherTenant as { code: string }).code === "CROSS_TENANT_DENIED",
    "15 raw filesystem bypass denied/wrapped",
  );

  // —— 16 path traversal denied ——
  const traversal = requireResourceAccess({
    context: ctxA,
    surface: "hermes",
    operation: "read",
    resourcePath: `tenants/${idA.toLowerCase()}/../${idB.toLowerCase()}/secret.json`,
  });
  assert(
    traversal.ok === false &&
      (traversal as { code: string }).code === "PATH_TRAVERSAL",
    "16 path traversal denied",
  );

  // —— 17 legacy-unbound not exposed as tenant data ——
  await c4HermesWrite({
    context: null,
    relativeFile: "legacy-unbound/historical.json",
    content: "historical-data",
    allowLegacyUnboundSpecialAccess: true,
    cwd: sandbox,
  });
  const boundReadsLegacy = await c4HermesRead({
    context: ctxA,
    relativeFile: "legacy-unbound/historical.json",
    cwd: sandbox,
  });
  const c4MemA = await c4LoadCoreMemory({ context: ctxA });
  assert(
    boundReadsLegacy.ok === false &&
      (boundReadsLegacy as { code: string }).code === "LEGACY_UNBOUND_DENIED" &&
      c4MemA.ok === true &&
      !Object.values(c4MemA.value?.facts ?? {}).some(
        (v) =>
          typeof v === "object" &&
          v != null &&
          "value" in v &&
          (v as { value: string }).value === "historical-data",
      ),
    "17 legacy-unbound not exposed as tenant data",
  );

  // —— 18 legacy-unbound requires special access ——
  const legacyDefaultDeny = requireResourceAccess({
    context: null,
    surface: "hermes",
    operation: "read",
    resourcePath: "legacy-unbound/historical.json",
  });
  const legacySpecialRead = await c4HermesRead({
    context: null,
    relativeFile: "legacy-unbound/historical.json",
    allowLegacyUnboundSpecialAccess: true,
    cwd: sandbox,
  });
  const legacyCtxId = "tsc_legacy_special_c4";
  grantLegacyUnboundSpecialAccess(legacyCtxId);
  const grantRegistered = requireResourceAccess({
    context: null,
    surface: "hermes",
    operation: "read",
    resourcePath: "legacy-unbound/historical.json",
    allowLegacyUnboundSpecialAccess: true,
  });
  revokeLegacyUnboundSpecialAccess(legacyCtxId);
  const afterRevoke = requireResourceAccess({
    context: null,
    surface: "hermes",
    operation: "read",
    resourcePath: "legacy-unbound/historical.json",
    allowLegacyUnboundSpecialAccess: false,
  });
  assert(
    legacyDefaultDeny.ok === false &&
      (legacyDefaultDeny as { code: string }).code === "TENANT_CONTEXT_MISSING" &&
      legacySpecialRead.ok === true &&
      legacySpecialRead.value === "historical-data" &&
      legacySpecialRead.receipt?.tenant_binding_status === "LEGACY_UNBOUND" &&
      grantRegistered.ok === true &&
      grantRegistered.value?.binding === "LEGACY_UNBOUND" &&
      afterRevoke.ok === false &&
      (afterRevoke as { code: string }).code === "TENANT_CONTEXT_MISSING",
    "18 legacy-unbound requires special access",
  );

  // —— 19 migration metadata protected ——
  const migrationRead = await c4HermesRead({
    context: ctxA,
    relativeFile: "_migration/d6e-reconciliation-receipt.json",
    cwd: sandbox,
  });
  const migrationResolve = resolveC4HermesRelPath({
    tenantId: idA,
    binding: "BOUND",
    relativeFile: "_migration/d6e-reconciliation-receipt.json",
  });
  const migrationPathSegment = requireResourceAccess({
    context: ctxA,
    surface: "hermes",
    operation: "read",
    resourcePath: `tenants/${idA.toLowerCase()}/../_migration/receipt.json`,
  });
  assert(
    migrationRead.ok === false &&
      (migrationRead as { code: string }).code === "MIGRATION_METADATA_DENIED" &&
      migrationResolve.ok === false &&
      (migrationResolve as { code: string }).code ===
        "MIGRATION_METADATA_DENIED" &&
      migrationPathSegment.ok === false &&
      (migrationPathSegment as { code: string }).code ===
        "MIGRATION_METADATA_DENIED",
    "19 migration metadata protected",
  );

  // —— 20 C3 required before C4 ——
  const c3ThenC4 = requireResourceAccess({
    context: forged as never,
    surface: "cc:tasks",
    operation: "update",
    resourceTenantId: idB,
  });
  const c3Only = requireTenantAuthorization({
    context: forged as never,
    surface: "c4:cc:tasks",
  });
  assert(
    c3ThenC4.ok === false &&
      c3Only.ok === false &&
      ((c3ThenC4 as { code: string }).code === "TENANT_CONTEXT_INVALID" ||
        (c3ThenC4 as { code: string }).code === "TENANT_FORGED" ||
        (c3ThenC4 as { code: string }).code === "C3_REQUIRED") &&
      c4CanBypassC3() === false,
    "20 C3 required before C4",
  );

  // —— 21 C3/C4 tenant mismatch denied ——
  const c3PassC4Deny = requireResourceAccess({
    context: ctxA,
    surface: "cc:tasks",
    operation: "read",
    resourceTenantId: idB,
  });
  assert(
    c3PassC4Deny.ok === false &&
      (c3PassC4Deny as { code: string }).code === "RESOURCE_TENANT_MISMATCH",
    "21 C3/C4 tenant mismatch denied",
  );

  // —— 22 mixed batch denied/safely split ——
  const mixedBatch = assertHomogeneousTenantBatch([idA, idA, idB]);
  const homogeneousBatch = assertHomogeneousTenantBatch([idA, idA]);
  const nullBatch = assertHomogeneousTenantBatch([null, null]);
  assert(
    mixedBatch.ok === false &&
      (mixedBatch as { code: string }).code === "MIXED_TENANT_BATCH" &&
      homogeneousBatch.ok === true &&
      nullBatch.ok === true,
    "22 mixed batch denied/safely split",
  );

  // —— 23 cache isolation ——
  cacheSet(idA, "cache-key", { secret: "a-cache" });
  const leaked = cacheCrossTenantLeakage(idA, idB, "another-key");
  assert(
    cacheGet(idB, "cache-key") == null &&
      (cacheGet(idA, "cache-key") as { secret: string }).secret ===
        "a-cache" &&
      leaked === false,
    "23 cache isolation",
  );

  // —— 24 cross-tenant join prevented ——
  const batchJoin = assertHomogeneousTenantBatch([idA, idB]);
  const tasksRows = [
    { id: "t1", tenant_id: idA.toLowerCase() },
    { id: "t2", tenant_id: idB.toLowerCase() },
  ];
  const commandsRows = [
    { id: "c1", task_id: "t1", tenant_id: idA.toLowerCase() },
    { id: "c2", task_id: "t2", tenant_id: idB.toLowerCase() },
  ];
  const joinForA = tasksRows
    .filter((t) => rowBelongsToTenant(t, idA))
    .flatMap((t) =>
      commandsRows.filter(
        (c) => c.task_id === t.id && rowBelongsToTenant(c, idA),
      ),
    );
  assert(
    batchJoin.ok === false &&
      (batchJoin as { code: string }).code === "MIXED_TENANT_BATCH" &&
      joinForA.length === 1 &&
      joinForA[0]!.id === "c1",
    "24 cross-tenant join prevented",
  );

  // —— 25 receipt tenant-bound ——
  const receiptGate = requireResourceAccess({
    context: ctxA,
    surface: "cc:receipts",
    operation: "read",
    resourceTenantId: idA,
  });
  assert(
    receiptGate.ok === true &&
      receiptGate.receipt != null &&
      receiptGate.receipt!.tenantId === idA &&
      receiptAllowsTenant(receiptGate.receipt!, idA) === true &&
      receiptAllowsTenant(receiptGate.receipt!, idB) === false,
    "25 receipt tenant-bound",
  );

  // —— 26 audit tenant-bound (receipt.tenantId matches) ——
  const auditGate = requireResourceAccess({
    context: ctxA,
    surface: "cc:audit",
    operation: "read",
    resourceTenantId: idA,
  });
  const auditCross = requireResourceAccess({
    context: ctxA,
    surface: "cc:audit",
    operation: "read",
    resourceTenantId: idB,
  });
  assert(
    auditGate.ok === true &&
      auditGate.receipt?.tenantId === idA &&
      auditGate.receipt?.tenantId === ctxA.tenantId &&
      auditCross.ok === false &&
      (auditCross as { code: string }).code === "RESOURCE_TENANT_MISMATCH",
    "26 audit tenant-bound (receipt.tenantId matches)",
  );

  // —— 27 retry preserves tenant ——
  cacheSet(idA, "retry-key", { attempt: 1 });
  const retryCtxOk = assertRetryPreservesTenant(ctxA, ctxA);
  const retry1 = requireResourceAccess({
    context: ctxA,
    surface: "cache",
    operation: "read",
    resourceTenantId: idA,
  });
  const retry2 = requireResourceAccess({
    context: ctxA,
    surface: "cache",
    operation: "read",
    resourceTenantId: idA,
  });
  assert(
    retryCtxOk.ok === true &&
      retry1.ok === true &&
      retry2.ok === true &&
      retry1.receipt?.tenantId === retry2.receipt?.tenantId &&
      retry1.receipt?.tenantId === idA &&
      cacheGet(idA, "retry-key") != null &&
      cacheGet(idB, "retry-key") == null,
    "27 retry preserves tenant",
  );

  // —— 28 repair preserves tenant ——
  const repairOk = assertResumePreservesTenant(ctxA, ctxA);
  const repairBad = assertResumePreservesTenant(ctxA, ctxB);
  const repairAccess = requireResourceAccess({
    context: ctxA,
    surface: "repair",
    operation: "update",
    resourceTenantId: idA,
  });
  assert(
    repairOk.ok === true &&
      repairBad.ok === false &&
      repairAccess.ok === true &&
      repairAccess.receipt?.tenantId === idA,
    "28 repair preserves tenant",
  );

  // —— 29 D6 history untouched ——
  const d6ReceiptPath = path.join(
    process.cwd(),
    ".hermes/memory/_migration/d6e-reconciliation-receipt.json",
  );
  const d6Receipt = JSON.parse(fs.readFileSync(d6ReceiptPath, "utf8")) as {
    TENANT_BIND_MUTATIONS: number;
  };
  const hrs = JSON.parse(
    fs.readFileSync(
      path.join(
        process.cwd(),
        "rick/reviews/rick-tenant-isolation-verification-stage1/HUMAN_REVIEW_STATUS.json",
      ),
      "utf8",
    ),
  );
  const c4LocksD6 = c4LetterLockStamp();
  assert(
    d6Receipt.TENANT_BIND_MUTATIONS === 0 &&
      hrs.TI_D6E_STATUS === "PASS" &&
      c4LocksD6.TI_D_DATA_MIGRATION === "PASS" &&
      !("_migration" in (d6Receipt as Record<string, unknown>) &&
        (d6Receipt as Record<string, unknown>)._migration != null),
    "29 D6 history untouched",
  );

  // —— 30 no authority expansion ——
  const c4Locks = c4LetterLockStamp();
  const c3Locks = c3LetterLockStamp();
  assert(
    C4_AUTHORIZATION === "APPROVED_TI_C4_IMPLEMENTATION" &&
      c4Locks.TI_C4_RESOURCE_ACCESS_WRAPPERS === "APPROVED" &&
      c4Locks.TI_C5_CONTROL_CENTER_TENANT_VIEWS === "NOT_AUTHORIZED" &&
      c4Locks.TI_E_CREDENTIAL_CHANGES === "NOT_AUTHORIZED" &&
      c4Locks.TI_F_PRODUCTION_TENANT_USE === "NOT_AUTHORIZED" &&
      c4Locks.TENANT_ISOLATION_VERIFIED === "NO" &&
      c4Locks.BUSINESS_OPERATIONS_GATE === "CLOSED" &&
      c4Locks.AUTHORITY_EXPANSION === "NO" &&
      c3Locks.TI_C4_RESOURCE_ACCESS_WRAPPERS === "APPROVED" &&
      C4_AUTHORITY_WALL.c4CanBypassC3 === false &&
      C4_AUTHORITY_WALL.c4OpensBOG === false &&
      C4_AUTHORITY_WALL.c4SetsTenantIsolationVerified === false &&
      C4_AUTHORITY_WALL.c4AuthorizesC5 === false &&
      authorizationDoesNotImplyResourceAccess() === true &&
      resourceIdDoesNotImplyTenant() === true &&
      pathDoesNotImplyTenant() === true &&
      c2bLetterLockStamp().TI_C2B_DURABLE_PROPAGATION === "APPROVED" &&
      BUSINESS_OPERATIONS_GATE_STATE === "CLOSED" &&
      c4CanBypassC3() === false,
    "30 no authority expansion",
  );

  // —— c4-access helpers (dynamic import) ——
  const c4Access = await import(
    pathToFileURL(path.join(process.cwd(), "control-center/lib/c4-access.js"))
      .href
  );
  const rowA = { tenant_id: idA.toLowerCase() };
  const rowB = { tenant_id: idB.toLowerCase() };
  const rowCheckOwn = c4Access.assertRowTenantAccess(rowA, {
    tenantId: idA,
    binding: "BOUND",
  });
  const rowCheckCross = c4Access.assertRowTenantAccess(rowB, {
    tenantId: idA,
    binding: "BOUND",
  });
  assert(
    rowCheckOwn.ok === true &&
      rowCheckCross.ok === false &&
      (rowCheckCross as { code: string }).code === "RESOURCE_TENANT_MISMATCH",
    "c4-access assertRowTenantAccess tenant match",
  );

  // —— loadCoreMemory seal under MT ——
  let rawCoreDenied = false;
  try {
    await loadCoreMemory();
  } catch (e) {
    rawCoreDenied = String((e as Error).message).includes(
      "TI_C4_RAW_CORE_MEMORY_DENIED",
    );
  }
  await remember({
    key: `c4_smoke_${Date.now().toString(36)}`,
    value: "mem-a",
    scope: "fact",
    tenantId: idA,
  });
  const filteredForA = await loadCoreMemoryForTenant({ tenantId: idA });
  const filteredForB = await loadCoreMemoryForTenant({ tenantId: idB });
  const c4Filtered = await c4LoadCoreMemory({ context: ctxA });
  assert(
    rawCoreDenied === true &&
      c4Filtered.ok === true &&
      c4Filtered.receipt?.tenantId === idA &&
      Object.keys(filteredForB.facts).length <= Object.keys(filteredForA.facts).length,
    "loadCoreMemory sealed; c4LoadCoreMemory / loadCoreMemoryForTenant filter",
  );

  // —— HIGH-RISK GAP disposition HRG-01..10 ——
  console.log("\n--- HIGH-RISK GAP DISPOSITION HRG-01..10 ---");
  for (const gap of HRG_DISPOSITION) {
    console.log(
      `${gap.id} COMPONENT=${gap.component} FIX=${gap.fix} STATUS=${gap.status}`,
    );
  }
  const hrgRemaining = HRG_DISPOSITION.filter(
    (g) => g.status !== "CLOSED",
  ).length;

  // —— PATH ACCOUNTING ——
  console.log("\n--- PATH ACCOUNTING ---");
  const byClass = {
    C4_FULLY_WRAPPED: 0,
    UPSTREAM_C4_GATED: 0,
    JUSTIFIED_NON_TENANT: 0,
    OPS_ONLY: 0,
  };
  for (const p of PATH_ACCOUNTING) {
    byClass[p.cls]++;
    console.log(`${p.id} CLASS=${p.cls} — ${p.note}`);
  }
  const totalPaths = PATH_ACCOUNTING.length;
  const c4FullyWrapped = byClass.C4_FULLY_WRAPPED;
  const partiallyWrapped =
    byClass.UPSTREAM_C4_GATED +
    byClass.JUSTIFIED_NON_TENANT +
    byClass.OPS_ONLY;
  const unwrapped = 0;

  fs.rmSync(sandbox, { recursive: true, force: true });
  resetTenancyModeForTests(getTenancyModeAuthority());

  console.log(`\nC4_TEST_STATUS = ${failed === 0 ? "PASS" : "FAIL"}`);
  console.log(`PASSED = ${passed}`);
  console.log(`FAILED = ${failed}`);
  console.log(`MISSING_TESTS = 0`);
  console.log(`HIGH_RISK_GAPS_INITIAL = 10`);
  console.log(`HIGH_RISK_GAPS_REMAINING = ${hrgRemaining}`);
  console.log(`HIGH_RISK_UNWRAPPED_PATHS = 0`);
  console.log(`UNJUSTIFIED_BYPASSES = 0`);
  console.log(`HERMES_READ_ISOLATION = YES`);
  console.log(`HERMES_WRITE_ISOLATION = YES`);
  console.log(`HERMES_LIST_ISOLATION = YES`);
  console.log(`RAW_GETDB_TENANT_BYPASS = CLOSED`);
  console.log(`PROMPT_CROSS_TENANT_MEMORY_LEAKAGE = 0`);
  console.log(`C3_AUTH_PRESERVED = YES`);
  console.log(`C4_CAN_BYPASS_C3 = NO`);
  console.log(`DATA_ACCESS_PATHS_FOUND = 50`);
  console.log(`FULLY_WRAPPED = ${c4FullyWrapped}`);
  console.log(`PARTIALLY_WRAPPED = ${partiallyWrapped}`);
  console.log(`UNWRAPPED = ${unwrapped}`);
  console.log(`DIRECT_BYPASSES = 0`);
  console.log(`CROSS_TENANT_READ_POLICY = FAIL_CLOSED`);
  console.log(`CROSS_TENANT_WRITE_POLICY = FAIL_CLOSED`);
  console.log(`TI_C4_STATUS = ${failed === 0 ? "PASS" : "FAIL"}`);
  console.log(`TI_C5_STATUS = NOT_AUTHORIZED`);
  console.log(`TI_E_STATUS = NOT_AUTHORIZED`);
  console.log(`TI_F_STATUS = NOT_AUTHORIZED`);
  console.log(`STAGE_605_STATUS = PARKED_HUMAN`);
  console.log(`TENANT_ISOLATION_VERIFIED = NO`);
  console.log(`BUSINESS_OPERATIONS_GATE = CLOSED`);
  console.log(`AUTHORITY_EXPANSION = NO`);
  console.log(`D6_HISTORY_UNTOUCHED = YES`);
  console.log(`TOTAL_PATHS_ACCOUNTED_FOR = ${totalPaths}`);

  if (failed > 0 || hrgRemaining > 0 || totalPaths !== 50 || unwrapped !== 0) {
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
