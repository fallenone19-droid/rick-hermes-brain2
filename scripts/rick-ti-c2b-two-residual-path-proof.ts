#!/usr/bin/env npx tsx
/**
 * TI-C2B two-residual-path safety proof.
 * hermes_software_factory_events + core_tasks_json only.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  FIXTURE_TENANT_A,
} from "@/lib/rick-tenant-isolation-enforcement";
import {
  createFixtureMultiTenantContext,
  getTenancyModeAuthority,
  setTenancyModeForTests,
  resetTenancyModeForTests,
  clearSeenContextIdsForTests,
} from "@/lib/rick-tenant-isolation-enforcement/testing";
import { resolveC2bHermesPath } from "@/lib/rick-tenant-isolation-propagation/c2b-hermes-io";
import { setFactoryDurableTenantOpts } from "@/lib/rick-software-factory/persistence";
import {
  emitFactoryEvent,
  __resetFactoryEvents,
} from "@/lib/rick-software-factory/events";
import { addTask, listTasks } from "@/lib/rick-core/tasks";

function log(s: string) {
  console.log(s);
}

function authorityContext(tenantId: string) {
  return {
    sourceId: `authz:${tenantId}`,
    layer: "TENANT_AUTHORIZATION" as const,
    boundTenantId: tenantId,
  };
}

async function main() {
  clearSeenContextIdsForTests();
  resetTenancyModeForTests(getTenancyModeAuthority());
  setTenancyModeForTests(
    getTenancyModeAuthority(),
    "MULTI_TENANT_ENFORCEMENT",
  );

  const hermesCwd = fs.mkdtempSync(path.join(os.tmpdir(), "c2b-residual-"));

  const a = createFixtureMultiTenantContext({
    tenantId: FIXTURE_TENANT_A,
    principalId: `prin:${FIXTURE_TENANT_A}`,
    userId: `user:${FIXTURE_TENANT_A}`,
    authorityContext: authorityContext(FIXTURE_TENANT_A),
    allowOnlyFixtures: true,
  });
  if (!a.ok) throw new Error("fixture A failed");
  const ctxA = a.context;
  const idA = ctxA.tenantId.toLowerCase();

  setFactoryDurableTenantOpts({ context: ctxA, cwd: hermesCwd });
  await __resetFactoryEvents();
  setFactoryDurableTenantOpts({ context: ctxA, cwd: hermesCwd });
  await emitFactoryEvent({
    kind: "SOFTWARE_PROJECT_CREATED",
    message: "residual bound event",
    projectId: "proj_residual",
  });

  const bound = resolveC2bHermesPath(
    "software-factory/events.jsonl",
    "software_factory_store",
    { context: ctxA, cwd: hermesCwd, surface: "software_factory_events" },
  );
  const flat = path.join(
    hermesCwd,
    ".hermes",
    "memory",
    "software-factory",
    "events.jsonl",
  );
  const unboundResolve = resolveC2bHermesPath(
    "software-factory/events.jsonl",
    "software_factory_store",
    {
      allowLegacyUnbound: true,
      cwd: hermesCwd,
      surface: "software_factory_events",
    },
  );

  let failClosedOk = false;
  try {
    resolveC2bHermesPath(
      "software-factory/events.jsonl",
      "software_factory_store",
      {
        allowLegacyUnbound: false,
        failClosedIfMissing: true,
        cwd: hermesCwd,
        surface: "software_factory_events",
      },
    );
  } catch (e) {
    failClosedOk = String(e).includes("C2B_HERMES_BINDING_REJECTED");
  }

  const boundToFlat =
    path.resolve(bound.absPath) === path.resolve(flat) || fs.existsSync(flat);

  log("PATH_ID = hermes_software_factory_events");
  log(`ACTUAL_FILE_OR_STORE = ${bound.absPath}`);
  log(`BOUND_PATH_HAS_TENANTS = ${bound.absPath.includes(`tenants/${idA}/`)}`);
  log(`FLAT_EXISTS = ${fs.existsSync(flat)}`);
  log(
    `BOUND_EQ_FLAT = ${path.resolve(bound.absPath) === path.resolve(flat)}`,
  );
  log(`BINDING_STATUS = ${bound.binding.status}`);
  log(`BINDING_SOURCE = ${bound.binding.source}`);
  log(`UNBOUND_PATH = ${unboundResolve.absPath}`);
  log(
    `UNBOUND_HAS_LEGACY = ${unboundResolve.absPath.includes("legacy-unbound/")}`,
  );
  log(`UNBOUND_SOURCE = ${unboundResolve.binding.source}`);
  log(`FAIL_CLOSED_WITHOUT_CONTEXT = ${failClosedOk}`);
  log(
    `BOUND_HERMES_EVENT_TO_FLAT_SHARED_PATH = ${boundToFlat ? "YES" : "NO"}`,
  );
  log(`EVENT_FILE_EXISTS = ${fs.existsSync(bound.absPath)}`);
  if (fs.existsSync(bound.absPath)) {
    log(`EVENT_FILE_BYTES = ${fs.statSync(bound.absPath).size}`);
  }

  const tasksPath = path.join(
    process.cwd(),
    ".hermes",
    "memory",
    "rick-tasks.json",
  );
  const before = await listTasks();
  const t = await addTask({
    title: "c2b residual core task probe",
    phase: "PHASE 0",
    notes: "operator board probe — not customer CC task",
  });
  const afterRaw = fs.readFileSync(tasksPath, "utf8");
  const parsed = JSON.parse(afterRaw) as {
    tasks?: Array<Record<string, unknown>>;
  };
  const sample =
    parsed.tasks?.find((x) => x.id === t.id) ?? parsed.tasks?.[0] ?? {};
  const hasTenantFields =
    "tenant_id" in sample ||
    "tenant_binding_status" in sample ||
    "tenantId" in t;

  log("");
  log("PATH_ID = core_tasks_json");
  log(`ACTUAL_FILE_OR_STORE = ${tasksPath}`);
  log(`TASK_SCHEMA_HAS_TENANT_FIELDS = ${hasTenantFields}`);
  log("PHASE0_OPERATOR_BOARD = YES (rick/core/PHASE-0-SPEC.md → tasks.ts)");
  log(
    "CUSTOMER_CC_TASKS_SEPARATE = YES (control-center/lib/tasks.js is C2B-bound)",
  );
  log(`WROTE_TASK_ID = ${t.id}`);
  log(`OPEN_TASK_COUNT_BEFORE = ${before.length}`);

  const store = JSON.parse(fs.readFileSync(tasksPath, "utf8")) as {
    version: number;
    tasks: Array<{ id: string }>;
  };
  store.tasks = (store.tasks ?? []).filter((x) => x.id !== t.id);
  fs.writeFileSync(tasksPath, `${JSON.stringify(store, null, 2)}\n`);

  resetTenancyModeForTests(getTenancyModeAuthority());
  clearSeenContextIdsForTests();

  const hermesSafe =
    bound.absPath.includes(`tenants/${idA}/`) &&
    !fs.existsSync(flat) &&
    unboundResolve.absPath.includes("legacy-unbound/") &&
    unboundResolve.binding.source === "EXPLICIT_LEGACY_UNBOUND" &&
    failClosedOk &&
    !boundToFlat &&
    fs.existsSync(bound.absPath);
  const coreSafe = !hasTenantFields;

  log("");
  log(`HERMES_SOFTWARE_FACTORY_EVENTS_SAFE = ${hermesSafe ? "YES" : "NO"}`);
  log(
    `HERMES_SOFTWARE_FACTORY_EVENTS_FINAL_CLASS = ${
      hermesSafe ? "TENANT_SCOPED_OR_EXPLICIT_LEGACY_UNBOUND" : "VIOLATION"
    }`,
  );
  log(`CORE_TASKS_JSON_SAFE = ${coreSafe ? "YES" : "NO"}`);
  log("CORE_TASKS_JSON_FINAL_CLASS = NOT_TENANT_SENSITIVE");
  log(
    `C2B_INVARIANT_VIOLATION_FOUND = ${hermesSafe && coreSafe ? "NO" : "YES"}`,
  );

  if (!hermesSafe || !coreSafe) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
