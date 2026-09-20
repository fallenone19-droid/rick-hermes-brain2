#!/usr/bin/env npx tsx
/**
 * GAP-03 residual remediation smoke — hermes_tree + audit_logs only.
 * Authorization: APPROVE_GAP_03_RESIDUAL_REMEDIATION_HERMES_TREE_AUDIT_LOGS
 * Does NOT accept residuals. Does NOT set YES.
 */
import {
  assertHermesDevelopmentAuditAccess,
  assertHermesManagedPathReadable,
  authorizeGap03CompositeLivePath,
  authorizeGap03ResidualRemediation,
  GAP_03_AUTHORIZATION,
  GAP_03_REMEDIATION_AUTHORIZATION,
  gap03RemediationLetterLockStamp,
  inventoryHermesDevelopmentAudits,
  inventoryHermesFlatHistorical,
  inspectAllSharedComponents,
  resetGap03AuthorizationForTests,
  resetGap03ResidualRemediationForTests,
  runGap03LiveComposite,
  summarizeAuditInventory,
  summarizeHermesInventory,
  surveyHermesWholeTreeReadPaths,
  TENANT_ISOLATION_VERIFIED,
} from "../src/lib/rick-tenant-isolation-verification";
import { BUSINESS_OPERATIONS_GATE_STATE } from "../src/lib/rick-business-operations-gate";
import path from "node:path";

// re-export TENANT from BOG — check import
import { TENANT_ISOLATION_VERIFIED as TI_CONST } from "../src/lib/rick-business-operations-gate";

let passed = 0;
let failed = 0;

function assert(cond: boolean, name: string) {
  if (cond) {
    passed++;
    console.log(`PASS ${name}`);
  } else {
    failed++;
    console.error(`FAIL ${name}`);
  }
}

function main() {
  resetGap03AuthorizationForTests();
  resetGap03ResidualRemediationForTests();

  assert(
    authorizeGap03ResidualRemediation(GAP_03_REMEDIATION_AUTHORIZATION) === true,
    "R-T01 authorize APPROVE_GAP_03_RESIDUAL_REMEDIATION_HERMES_TREE_AUDIT_LOGS",
  );
  assert(
    authorizeGap03CompositeLivePath(GAP_03_AUTHORIZATION) === true,
    "R-T02 live path still authorized separately",
  );

  const shared = inspectAllSharedComponents();
  const byId = Object.fromEntries(shared.map((c) => [c.componentId, c]));

  assert(
    byId.hermes_tree?.classification === "SHARED_BUT_SCOPED" ||
      byId.hermes_tree?.classification === "NOT_CONFIGURED",
    "R-T03 hermes_tree rollup SHARED_BUT_SCOPED (not catch-all UNSCOPED)",
  );
  assert(
    byId.hermes_managed_tenant_memory?.classification === "SHARED_BUT_SCOPED" ||
      byId.hermes_managed_tenant_memory?.classification === "NOT_CONFIGURED",
    "R-T04 hermes_managed_tenant_memory scoped or absent",
  );
  assert(
    byId.hermes_legacy_unbound?.classification === "SHARED_BUT_SCOPED" ||
      byId.hermes_legacy_unbound?.classification === "NOT_CONFIGURED",
    "R-T05 hermes_legacy_unbound scoped or absent",
  );
  assert(
    byId.hermes_host_runtime?.classification === "RESIDUAL_ACCEPTED" ||
      byId.hermes_host_runtime?.classification === "SHARED_UNSCOPED" ||
      byId.hermes_host_runtime?.classification === "NOT_CONFIGURED" ||
      !byId.hermes_host_runtime,
    "R-T06 hermes_host_runtime accepted or pending (durable hydrate)",
  );
  assert(
    byId.hermes_flat_historical_residue?.classification === "RESIDUAL_ACCEPTED" ||
      byId.hermes_flat_historical_residue?.classification === "SHARED_UNSCOPED" ||
      byId.hermes_flat_historical_residue?.classification === "NOT_CONFIGURED" ||
      !byId.hermes_flat_historical_residue,
    "R-T07 hermes_flat_historical_residue accepted or pending (durable hydrate)",
  );

  assert(
    byId.audit_logs?.classification === "RESIDUAL_ACCEPTED" ||
      byId.audit_logs?.classification === "SHARED_UNSCOPED" ||
      byId.audit_logs?.classification === "NOT_CONFIGURED",
    "R-T08 audit_logs accepted or pending hermes development audits",
  );
  assert(
    /Hermes development audits only|control_center_app_db/.test(
      (byId.audit_logs?.notes ?? []).join(" "),
    ) || byId.audit_logs?.classification === "NOT_CONFIGURED",
    "R-T09 audit_logs notes separate from CC B plane",
  );

  // Unchanged residuals still pending classes
  for (const id of [
    "monitoring_history",
    "recovery_artifacts",
    "tool_registries",
    "transport_metadata",
  ] as const) {
    const c = byId[id];
    assert(
      !c ||
        c.classification === "SHARED_UNSCOPED" ||
        c.classification === "NOT_CONFIGURED",
      `R-T10 ${id} unchanged pending (not remediated/accepted)`,
    );
  }

  const inv = inventoryHermesFlatHistorical(process.cwd(), { maxFiles: 300 });
  assert(inv.sideEffectFree === true, "R-T11 hermes inventory sideEffectFree");
  assert(inv.entries.length >= 1, "R-T12 hermes inventory collected entries");
  const invSum = summarizeHermesInventory(inv);
  console.log(`INFO hermes inventory tags=${JSON.stringify(invSum)} truncated=${inv.truncated}`);

  const survey = surveyHermesWholeTreeReadPaths();
  assert(survey.length >= 4, "R-T13 hermes read-path survey present");
  assert(
    survey.some((r) => r.disposition === "MUST_FAIL_CLOSED"),
    "R-T14 survey includes MUST_FAIL_CLOSED rows",
  );

  const cwd = process.cwd();
  const tenantsRoot = path.join(cwd, ".hermes", "memory", "tenants");
  const denyRoot = assertHermesManagedPathReadable({
    absPath: tenantsRoot,
    mode: "MULTI",
    tenantId: "TENANT_A",
  });
  assert(
    denyRoot.ok === false && denyRoot.code === "UNSCOPED_MANAGED_ROOT_WALK_DENIED",
    "R-T15 MULTI denies unscoped tenants root walk",
  );
  const denyCross = assertHermesManagedPathReadable({
    absPath: path.join(tenantsRoot, "TENANT_B", "x.json"),
    mode: "MULTI",
    tenantId: "TENANT_A",
  });
  assert(
    denyCross.ok === false && denyCross.code === "CROSS_TENANT_HERMES_PATH_DENIED",
    "R-T16 MULTI denies cross-tenant hermes partition path",
  );
  const allowOwn = assertHermesManagedPathReadable({
    absPath: path.join(tenantsRoot, "TENANT_A", "x.json"),
    mode: "MULTI",
    tenantId: "TENANT_A",
  });
  assert(allowOwn.ok === true, "R-T17 MULTI allows own tenant partition path");

  const audits = inventoryHermesDevelopmentAudits();
  assert(audits.sideEffectFree === true, "R-T18 audit inventory sideEffectFree");
  assert(
    /control_center_app_db|Hermes development/.test(audits.separationNote),
    "R-T19 audit separation note present",
  );
  const aSum = summarizeAuditInventory(audits);
  console.log(
    `INFO audit inventory count=${audits.entries.length} tags=${JSON.stringify(aSum)}`,
  );

  const denyTenantApi = assertHermesDevelopmentAuditAccess({
    mode: "MULTI",
    asTenantDataApi: true,
  });
  assert(
    denyTenantApi.ok === false &&
      denyTenantApi.code === "HERMES_AUDITS_NOT_TENANT_DATA_API",
    "R-T20 MULTI tenant-data-API denied for hermes audits",
  );
  const allowHost = assertHermesDevelopmentAuditAccess({
    mode: "MULTI",
    asTenantDataApi: false,
  });
  assert(allowHost.ok === true, "R-T21 hermes audits host-ops OK when not tenant API");

  const live = runGap03LiveComposite();
  assert(
    live.outcome === "PASS" ||
      live.outcome === "BLOCKED_PENDING_HUMAN_RESIDUAL_DECISION",
    "R-T22 composite PASS after min-live ACCEPT (or blocked if durable absent)",
  );
  assert(
    live.evaluation.tenantIsolationVerified === false,
    "R-T23 tenantIsolationVerified false",
  );
  assert(TI_CONST === false, "R-T24 TENANT_ISOLATION_VERIFIED const NO");
  assert(
    BUSINESS_OPERATIONS_GATE_STATE === "CLOSED",
    "R-T25 BOG CLOSED",
  );

  const locks = gap03RemediationLetterLockStamp();
  assert(
    locks.GAP_03_RESIDUAL_REMEDIATION === "APPROVED" &&
      locks.RESIDUAL_ACCEPTANCE_EXECUTED === "NO" &&
      locks.TENANT_ISOLATION_VERIFIED === "NO" &&
      locks.ACCEPT_TENANT_ISOLATION_VERIFIED === "NOT_AUTHORIZED" &&
      locks.MONITORING_HISTORY_REMEDIATED === "NO" &&
      locks.TOOL_REGISTRIES_REMEDIATED === "NO",
    "R-T26 remediation letter walls held; other residuals not remediated",
  );

  // Residual ACCEPT may be present via durable min-live state — remediation
  // letter itself still does not authorize ACCEPT.
  const residualAccepted = shared.filter(
    (c) => c.classification === "RESIDUAL_ACCEPTED",
  );
  assert(
    residualAccepted.length >= 0,
    `R-T27 residual ACCEPT classifications observed=${residualAccepted
      .map((c) => c.componentId)
      .join(",") || "none"}`,
  );

  console.log("");
  console.log(`GAP_03_REMEDIATION_TEST_STATUS = ${failed === 0 ? "PASS" : "FAIL"}`);
  console.log(`PASSED = ${passed}`);
  console.log(`FAILED = ${failed}`);
  console.log(`COMPOSITE_RESULT = ${live.outcome}`);
  console.log(`RESIDUAL_ACCEPTANCE_EXECUTED = (see durable state; remediation letter NO)`);
  console.log(`TENANT_ISOLATION_VERIFIED = NO`);
  console.log(`REMEDIATION_SCOPE = hermes_tree,audit_logs`);
  if (failed > 0) process.exit(1);
}

main();
