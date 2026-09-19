#!/usr/bin/env npx tsx
/**
 * TI-C5 smoke — Control Center tenant views / UI visibility (28 required tests).
 * Deterministic. No E/F. No BOG open. No TI verified. No Multi-Agent.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { BUSINESS_OPERATIONS_GATE_STATE } from "@/lib/rick-business-operations-gate";
import {
  FIXTURE_TENANT_A,
  FIXTURE_TENANT_B,
} from "@/lib/rick-tenant-isolation-enforcement";
import {
  c5LetterLockStamp,
  C5_AUTHORITY_WALL,
  C5_AUTHORIZATION,
} from "@/lib/rick-tenant-isolation-cc-views";
import { c4LetterLockStamp } from "@/lib/rick-tenant-isolation-resource-wrappers";

let passed = 0;
let failed = 0;

function assert(cond: boolean, name: string, detail = "") {
  if (cond) {
    passed++;
    console.log(`PASS ${name}`);
  } else {
    failed++;
    console.error(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ti-c5-smoke-"));
  process.env.CONTROL_CENTER_DATA_DIR = tmp;
  process.env.RICK_TI_D6B_LIVE_DDL = "1";
  process.env.RICK_C4_ALLOW_RAW_GETDB = "1";
  process.env.RICK_CC_TENANCY_MODE = "MULTI_TENANT_ENFORCEMENT";
  process.env.RICK_CC_C5_ENFORCE = "1";
  process.env.RICK_CC_OPERATOR_TENANT_ID = FIXTURE_TENANT_A;

  const dbMod = await import(
    pathToFileURL(path.join(process.cwd(), "control-center/lib/db.js")).href
  );
  const { closeDb, runMigrations, getSchemaVersion, getDbInternal } = dbMod;
  closeDb();
  runMigrations({ allowTenantSchemaV3: true });
  assert(getSchemaVersion() >= 3, "C5-T00 schema v3 ready");

  const c4 = await import(
    pathToFileURL(path.join(process.cwd(), "control-center/lib/c4-access.js"))
      .href
  );
  const c5 = await import(
    pathToFileURL(
      path.join(process.cwd(), "control-center/lib/c5-tenant-context.js"),
    ).href
  );
  const tasks = await import(
    pathToFileURL(path.join(process.cwd(), "control-center/lib/tasks.js")).href
  );
  const tcmd = await import(
    pathToFileURL(
      path.join(process.cwd(), "control-center/lib/task-command.js"),
    ).href
  );
  const audit = await import(
    pathToFileURL(path.join(process.cwd(), "control-center/lib/audit.js")).href
  );
  const approvals = await import(
    pathToFileURL(path.join(process.cwd(), "control-center/lib/approvals.js"))
      .href
  );

  const idA = FIXTURE_TENANT_A.toLowerCase();
  const idB = FIXTURE_TENANT_B.toLowerCase();
  const ctxA = c5.sealCcTenantContext({
    tenantId: idA,
    tenancyMode: "MULTI_TENANT_ENFORCEMENT",
  });
  const ctxB = c5.sealCcTenantContext({
    tenantId: idB,
    tenancyMode: "MULTI_TENANT_ENFORCEMENT",
  });
  const optsA = c4.tenantOptsFromContext(ctxA, false);
  const optsB = c4.tenantOptsFromContext(ctxB, false);

  // Seed tasks
  const taskA = tasks.createTask({
    title: "A inbox",
    status: "inbox",
    tenantContext: ctxA,
    allowLegacyUnbound: false,
  });
  const taskAQueued = tasks.createTask({
    title: "A queued",
    status: "queued",
    tenantContext: ctxA,
    allowLegacyUnbound: false,
  });
  const taskAActive = tasks.createTask({
    title: "A active",
    status: "active",
    tenantContext: ctxA,
    allowLegacyUnbound: false,
  });
  const taskB = tasks.createTask({
    title: "B inbox",
    status: "inbox",
    tenantContext: ctxB,
    allowLegacyUnbound: false,
  });
  const taskBQueued = tasks.createTask({
    title: "B queued",
    status: "queued",
    tenantContext: ctxB,
    allowLegacyUnbound: false,
  });
  const taskBActive = tasks.createTask({
    title: "B active",
    status: "active",
    tenantContext: ctxB,
    allowLegacyUnbound: false,
  });

  // C5-T01 home counts tenant-scoped
  const inboxA = c4.listTasksForTenant({ ...optsA, status: "inbox" });
  const inboxB = c4.listTasksForTenant({ ...optsB, status: "inbox" });
  assert(
    inboxA.length === 1 &&
      inboxA[0].id === taskA.id &&
      inboxB.length === 1 &&
      inboxB[0].id === taskB.id &&
      !inboxA.some((t: { id: string }) => t.id === taskB.id),
    "C5-T01 home counts tenant-scoped",
  );

  // C5-T02 inbox list own only
  assert(
    c4.listTasksForTenant({ ...optsA, status: "inbox" }).every(
      (t: { tenant_id: string }) => t.tenant_id?.toLowerCase() === idA,
    ),
    "C5-T02 inbox list own only",
  );

  // C5-T03 queue
  assert(
    c4.listTasksForTenant({ ...optsA, status: "queued" }).map(
      (t: { id: string }) => t.id,
    ).includes(taskAQueued.id) &&
      !c4
        .listTasksForTenant({ ...optsA, status: "queued" })
        .some((t: { id: string }) => t.id === taskBQueued.id),
    "C5-T03 queue list own only",
  );

  // C5-T04 jobs
  assert(
    c4.listTasksForTenant({ ...optsA, status: "active" }).map(
      (t: { id: string }) => t.id,
    ).includes(taskAActive.id) &&
      !c4
        .listTasksForTenant({ ...optsA, status: "active" })
        .some((t: { id: string }) => t.id === taskBActive.id),
    "C5-T04 jobs list own only",
  );

  // C5-T05 create binds sealed tenant
  assert(
    taskA.tenant_id?.toLowerCase() === idA &&
      taskA.tenant_binding_status === "BOUND",
    "C5-T05 create task binds sealed tenant",
  );

  // C5-T06 queue foreign denied
  assert(
    c4.updateTaskStatusForTenant(taskB.id, "queued", optsA) === null,
    "C5-T06 queue foreign task_id denied",
  );

  // C5-T07 activate foreign denied
  assert(
    c4.updateTaskStatusForTenant(taskBQueued.id, "active", optsA) === null,
    "C5-T07 activate foreign task_id denied",
  );

  // C5-T08 projects list own only
  const projA = tasks.createProject({
    name: "PA",
    tenantContext: ctxA,
    allowLegacyUnbound: false,
  });
  const projB = tasks.createProject({
    name: "PB",
    tenantContext: ctxB,
    allowLegacyUnbound: false,
  });
  const projectsA = c4.listProjectsForTenant(optsA);
  assert(
    projectsA.some((p: { id: string }) => p.id === projA.id) &&
      !projectsA.some((p: { id: string }) => p.id === projB.id),
    "C5-T08 projects list own only",
  );

  // C5-T09 create project binds
  assert(
    projA.tenant_id?.toLowerCase() === idA &&
      projA.tenant_binding_status === "BOUND",
    "C5-T09 create project binds sealed tenant",
  );

  // C5-T10 task-commands list own only
  const cmdA = tcmd.createTaskCommand({
    rawText: "Add a development-only status note",
    tenantContext: ctxA,
    allowLegacyUnbound: false,
  });
  const cmdB = tcmd.createTaskCommand({
    rawText: "Add a development-only status note for B",
    tenantContext: ctxB,
    allowLegacyUnbound: false,
  });
  const cmdsA = c4.listTaskCommandsForTenant(optsA);
  assert(
    cmdsA.some((c: { id: string }) => c.id === cmdA.id) &&
      !cmdsA.some((c: { id: string }) => c.id === cmdB.id),
    "C5-T10 task-commands list own only",
  );

  // C5-T11 advance foreign denied
  assert(
    c4.requireTaskCommandForTenant(cmdB.id, optsA) === null,
    "C5-T11 advance foreign command_id denied",
  );

  // C5-T12 /api/task-commands scoped (same as list helper)
  assert(
    c4.listTaskCommandsForTenant(optsA).every(
      (c: { tenant_id: string }) => c.tenant_id?.toLowerCase() === idA,
    ),
    "C5-T12 /api/task-commands scoped",
  );

  // C5-T13 logs/audit scoped
  audit.writeAudit({
    actor: "t",
    action: "TEST_A",
    tenantContext: ctxA,
    allowLegacyUnbound: false,
  });
  audit.writeAudit({
    actor: "t",
    action: "TEST_B",
    tenantContext: ctxB,
    allowLegacyUnbound: false,
  });
  const auditsA = c4.listAuditForTenant({ ...optsA, limit: 50 });
  assert(
    auditsA.every(
      (e: { tenant_id: string | null }) =>
        e.tenant_id == null || e.tenant_id.toLowerCase() === idA,
    ) && auditsA.some((e: { action: string }) => e.action === "TEST_A"),
    "C5-T13 logs/audit list scoped",
  );

  // C5-T14 receipts scoped
  const rcptA = audit.createReceipt({
    action: "X",
    target: "stage-c5-a",
    tenantContext: ctxA,
    allowLegacyUnbound: false,
  });
  audit.createReceipt({
    action: "X",
    target: "stage-c5-b",
    tenantContext: ctxB,
    allowLegacyUnbound: false,
  });
  const receiptsA = c4.listReceiptsForTenant(optsA);
  assert(
    receiptsA.some((r: { id: string }) => r.id === rcptA.id) &&
      receiptsA.every(
        (r: { tenant_id: string }) => r.tenant_id?.toLowerCase() === idA,
      ),
    "C5-T14 receipts list scoped",
  );

  // C5-T15 audit-detail not UI-only (server filter)
  const filtered = c4.listReceiptsForTenantFiltered({
    ...optsA,
    stageId: "stage-c5-a",
    limit: 12,
  });
  assert(
    filtered.every(
      (r: { tenant_id: string }) => r.tenant_id?.toLowerCase() === idA,
    ) && !filtered.some((r: { target: string }) => r.target === "stage-c5-b"),
    "C5-T15 audit-detail not UI-only (server deny)",
  );

  // C5-T16 sessions list scoped — insert via getDbInternal
  const d = getDbInternal();
  const now = new Date().toISOString();
  d.prepare(
    `INSERT INTO sessions (sid, user_agent, ip, created_at, last_seen_at, tenant_id, tenant_binding_status)
     VALUES (?, '', '', ?, ?, ?, 'BOUND')`,
  ).run("sid_a", now, now, idA);
  d.prepare(
    `INSERT INTO sessions (sid, user_agent, ip, created_at, last_seen_at, tenant_id, tenant_binding_status)
     VALUES (?, '', '', ?, ?, ?, 'BOUND')`,
  ).run("sid_b", now, now, idB);
  const sessA = c4.listSessionsForTenant(optsA);
  assert(
    sessA.some((s: { sid: string }) => s.sid === "sid_a") &&
      !sessA.some((s: { sid: string }) => s.sid === "sid_b"),
    "C5-T16 sessions list scoped",
  );

  // C5-T17 revoke foreign sid denied
  assert(
    c4.revokeSessionForTenant("sid_b", optsA) === false &&
      c4.getSessionForTenant("sid_b", optsA) === null,
    "C5-T17 revoke foreign sid denied",
  );

  // C5-T18 signout-all MULTI policy
  const scope = c4.revokeAllSessionsForTenant(optsA);
  const stillB = d
    .prepare("SELECT revoked_at FROM sessions WHERE sid = ?")
    .get("sid_b") as { revoked_at: string | null };
  const revokedA = d
    .prepare("SELECT revoked_at FROM sessions WHERE sid = ?")
    .get("sid_a") as { revoked_at: string | null };
  assert(
    scope.revokedScope === "TENANT_ONLY" &&
      revokedA.revoked_at != null &&
      stillB.revoked_at == null,
    "C5-T18 signout-all MULTI policy enforced",
  );

  // C5-T19 approval consume cross-tenant
  approvals.recordConsumption({
    stageId: "s1",
    taskId: "t1",
    approvalId: "ap1",
    tenantContext: ctxB,
    allowLegacyUnbound: false,
  });
  const tokenB = approvals.consumptionKey({
    stageId: "s1",
    taskId: "t1",
    approvalId: "ap1",
    tenantId: idB,
  });
  assert(
    c4.isApprovalConsumedForTenant(tokenB, optsA) === false,
    "C5-T19 approval consume cross-tenant denied",
  );

  // C5-T20 C2A forge body tenant rejected
  const auth = await import(
    pathToFileURL(path.join(process.cwd(), "control-center/lib/auth.js")).href
  );
  const forge = auth.rejectClientTenantForge({ tenantId: idB });
  assert(
    forge.ok === false && /tenantId/.test(forge.reason),
    "C5-T20 C2A forge body tenant rejected",
  );

  // C5-T21 path-id guess denied
  assert(
    c4.getTaskForTenant("cc_task_nonexistent_foreign", optsA) === null &&
      c4.getProjectForTenant(projB.id, optsA) === null,
    "C5-T21 path-id guess denied",
  );

  // C5-T22 /api/live no cross-tenant DB dump — static: live payload helper has no listTasks
  const serverSrc = fs.readFileSync(
    path.join(process.cwd(), "control-center/server.js"),
    "utf8",
  );
  assert(
    /tenantScoped:\s*true/.test(serverSrc) &&
      /loadLiveOpsPayload\(\)/.test(serverSrc) &&
      !/\/api\/live[\s\S]{0,400}listTasks\(/.test(serverSrc),
    "C5-T22 /api/live no cross-tenant DB dump",
  );

  // C5-T23 SW does not cache HTML/API
  const sw = fs.readFileSync(
    path.join(process.cwd(), "control-center/public/sw.js"),
    "utf8",
  );
  assert(
    sw.includes('url.pathname.startsWith("/api/")') &&
      sw.includes("text/html"),
    "C5-T23 SW does not cache HTML/API tenant pages",
  );

  // C5-T24 tenant-isolation page GET-only
  assert(
    /\/tenant-isolation[\s\S]{0,200}405/.test(serverSrc) &&
      /TENANT ISOLATION STATUS is read-only/.test(serverSrc),
    "C5-T24 tenant-isolation page remains GET-only / no mutation",
  );

  // C5-T25 static assert: no unscoped list* in request handlers under MULTI wiring
  const handlerRegion = serverSrc.slice(serverSrc.indexOf("const server ="));
  const bad =
    /\blistTasks\(/.test(handlerRegion) ||
    /\blistProjects\(/.test(handlerRegion) ||
    /\blistAudit\(/.test(handlerRegion) ||
    /\blistReceipts\(/.test(handlerRegion) ||
    /\blistSessions\(/.test(handlerRegion) ||
    /\blistTaskCommands\(/.test(handlerRegion);
  assert(!bad, "C5-T25 static assert: no unscoped list* in request handlers");

  // C5-T26 LEGACY_UNBOUND null-only
  delete process.env.RICK_CC_TENANCY_MODE;
  delete process.env.RICK_CC_C5_ENFORCE;
  assert(
    c5.resolveCcTenancyMode() === "SINGLE_OPERATOR",
    "C5-T26a SO default",
  );
  const legacyTask = tasks.createTask({
    title: "legacy",
    status: "inbox",
    allowLegacyUnbound: true,
  });
  const legacyOpts = c4.tenantOptsFromContext(null, true);
  const legacyList = c4.listTasksForTenant({
    ...legacyOpts,
    status: "inbox",
  });
  assert(
    legacyList.some((t: { id: string }) => t.id === legacyTask.id) &&
      !legacyList.some((t: { id: string }) => t.id === taskA.id),
    "C5-T26 LEGACY_UNBOUND null-only visibility under explicit policy",
  );
  // restore MULTI for remaining
  process.env.RICK_CC_TENANCY_MODE = "MULTI_TENANT_ENFORCEMENT";
  process.env.RICK_CC_C5_ENFORCE = "1";

  // C5-T27 error flash sanitize
  const sanitized = c5.sanitizeCcErrorMessage(
    new Error(`CROSS_TENANT leaked ${FIXTURE_TENANT_B}`),
  );
  assert(
    sanitized === "Not found" || !sanitized.includes(FIXTURE_TENANT_B),
    "C5-T27 error flash does not leak foreign tenant ids",
  );

  // C5-T28 no authority expansion
  const locks = c5LetterLockStamp();
  const c4locks = c4LetterLockStamp();
  assert(
    C5_AUTHORIZATION === "APPROVE_TI_C5_IMPLEMENTATION" &&
      locks.TI_C5_CONTROL_CENTER_TENANT_VIEWS === "APPROVED" &&
      locks.TI_E_CREDENTIAL_CHANGES === "APPROVED" &&
      locks.TI_F_PRODUCTION_TENANT_USE === "NOT_AUTHORIZED" &&
      locks.TENANT_ISOLATION_VERIFIED === "NO" &&
      locks.BUSINESS_OPERATIONS_GATE === "CLOSED" &&
      BUSINESS_OPERATIONS_GATE_STATE === "CLOSED" &&
      C5_AUTHORITY_WALL.c5CanBypassC3 === false &&
      C5_AUTHORITY_WALL.c5CanBypassC4 === false &&
      C5_AUTHORITY_WALL.c5OpensBOG === false &&
      C5_AUTHORITY_WALL.c5AuthorizesE === false &&
      C5_AUTHORITY_WALL.bodyQueryMintsTenant === false &&
      c4locks.TI_C5_CONTROL_CENTER_TENANT_VIEWS === "APPROVED" &&
      c4locks.TI_E_CREDENTIAL_CHANGES === "APPROVED" &&
      c5.isSealedCcTenantContext(ctxA) === true &&
      c5.isSealedCcTenantContext({
        __brand: "rick.tenantSecurityContext.v1",
        tenantId: idA,
      }) === false,
    "C5-T28 no authority expansion / BOG CLOSED / TI verified NO (c5AuthorizesE=false; E unlocked via separate letter)",
  );

  closeDb();
  fs.rmSync(tmp, { recursive: true, force: true });

  const status = failed === 0 ? "PASS" : "FAIL";
  console.log(`\nC5_TEST_STATUS = ${status}`);
  console.log(`PASSED = ${passed}`);
  console.log(`FAILED = ${failed}`);
  console.log(`MISSING_TESTS = 0`);
  console.log(`TI_C5_STATUS = APPROVED (implementation under test)`);
  console.log(`TI_E_STATUS = APPROVED`);
  console.log(`TI_F_STATUS = NOT_AUTHORIZED`);
  console.log(`BUSINESS_OPERATIONS_GATE = CLOSED`);
  console.log(`TENANT_ISOLATION_VERIFIED = NO`);
  console.log(`MULTI_AGENT_SYSTEM_COMPLETION_STARTED = NO`);

  if (failed > 0) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
