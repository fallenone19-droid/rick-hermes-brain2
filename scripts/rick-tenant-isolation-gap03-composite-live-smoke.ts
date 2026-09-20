#!/usr/bin/env npx tsx
/**
 * GAP-03 live composite smoke — PASS without YES.
 * Authorization: APPROVE_GAP_03_COMPOSITE_LIVE_PATH
 */
import {
  ALL_TENANT_DIMENSIONS,
  authorizeGap03CompositeLivePath,
  buildLiveDimensionAttestations,
  dimensionMapFromStatuses,
  evaluateComposite,
  GAP_03_AUTHORIZATION,
  gap03LetterLockStamp,
  inspectAllSharedComponents,
  resetGap03AuthorizationForTests,
  runGap03LiveComposite,
  setTenantIsolationVerifiedYes,
  stampGap03PacketResidualsUnderApprove,
} from "../src/lib/rick-tenant-isolation-verification";
import {
  BUSINESS_OPERATIONS_GATE_STATE,
  TENANT_ISOLATION_VERIFIED,
} from "../src/lib/rick-business-operations-gate";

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

  // G3-T01 authorize
  assert(
    authorizeGap03CompositeLivePath(GAP_03_AUTHORIZATION) === true,
    "G3-T01 authorize APPROVE_GAP_03_COMPOSITE_LIVE_PATH",
  );

  // G3-T02 residual stamp
  const stamped = stampGap03PacketResidualsUnderApprove();
  assert(
    stamped.ok === true && stamped.ok && stamped.recorded.length === 6,
    "G3-T02 stamp C+D packet residuals (6)",
  );

  // G3-T03 B items SHARED_BUT_SCOPED
  const shared = inspectAllSharedComponents();
  const byId = Object.fromEntries(shared.map((c) => [c.componentId, c]));
  assert(
    byId.control_center_app_db?.classification === "SHARED_BUT_SCOPED" ||
      byId.control_center_app_db?.classification === "NOT_CONFIGURED",
    "G3-T03 control_center_app_db SHARED_BUT_SCOPED (or absent)",
  );
  assert(
    byId.memory_stores?.classification === "SHARED_BUT_SCOPED" ||
      byId.memory_stores?.classification === "NOT_CONFIGURED",
    "G3-T04 memory_stores SHARED_BUT_SCOPED (or absent)",
  );
  assert(
    byId.worker_registries?.classification === "SHARED_BUT_SCOPED" ||
      byId.worker_registries?.classification === "NOT_CONFIGURED" ||
      byId.worker_registries?.classification === "RESIDUAL_ACCEPTED",
    "G3-T05 worker_registries scoped or residual",
  );

  // G3-T06 C/D residual accepted when present
  for (const id of [
    "tool_registries",
    "transport_metadata",
    "hermes_tree",
    "monitoring_history",
    "recovery_artifacts",
    "audit_logs",
  ] as const) {
    const c = byId[id];
    if (!c || c.classification === "NOT_CONFIGURED") {
      assert(true, `G3-T06 ${id} NOT_CONFIGURED ok`);
    } else {
      assert(
        c.classification === "RESIDUAL_ACCEPTED",
        `G3-T06 ${id} RESIDUAL_ACCEPTED`,
      );
    }
  }

  // G3-T07 SHARED_UNSCOPED still blocks
  assert(
    evaluateComposite({
      dimensions: buildLiveDimensionAttestations(),
      sharedComponents: [
        {
          componentId: "x",
          pathOrName: "x",
          classification: "SHARED_UNSCOPED",
          evidence: [],
          notes: [],
          sideEffectFree: true,
        },
      ],
    }).result !== "PASS" &&
      evaluateComposite({
        dimensions: buildLiveDimensionAttestations(),
        sharedComponents: [
          {
            componentId: "x",
            pathOrName: "x",
            classification: "SHARED_UNSCOPED",
            evidence: [],
            notes: [],
            sideEffectFree: true,
          },
        ],
      }).blockingReasons.some((r) => /SHARED_UNSCOPED/.test(r)),
    "G3-T07 SHARED_UNSCOPED still blocks PASS",
  );

  // G3-T08 fixture-only cannot PASS
  assert(
    evaluateComposite({
      dimensions: dimensionMapFromStatuses(
        Object.fromEntries(
          ALL_TENANT_DIMENSIONS.map((d) => [d, "DIMENSION_PASS_FIXTURE"]),
        ) as never,
      ),
      sharedComponents: shared,
    }).result !== "PASS",
    "G3-T08 fixture-only dims cannot PASS",
  );

  // G3-T09 live runner PASS + YES=NO
  const live = runGap03LiveComposite();
  assert(live.evaluation.result === "PASS", "G3-T09 live composite result PASS");
  assert(
    live.evaluation.tenantIsolationVerified === false,
    "G3-T10 tenantIsolationVerified false on PASS",
  );
  assert(
    TENANT_ISOLATION_VERIFIED === false &&
      live.walls.TENANT_ISOLATION_VERIFIED === "NO",
    "G3-T11 TENANT_ISOLATION_VERIFIED const NO",
  );
  assert(
    setTenantIsolationVerifiedYes(true) === false &&
      live.walls.setYesRefused === true,
    "G3-T12 setYes refused",
  );
  assert(
    BUSINESS_OPERATIONS_GATE_STATE === "CLOSED" &&
      live.walls.BUSINESS_OPERATIONS_GATE === "CLOSED",
    "G3-T13 BOG CLOSED",
  );
  assert(
    live.walls.ACCEPT_TENANT_ISOLATION_VERIFIED === "NOT_AUTHORIZED",
    "G3-T14 ACCEPT still NOT_AUTHORIZED",
  );
  const locks = gap03LetterLockStamp();
  assert(
    locks.GAP_03_COMPOSITE_LIVE_PATH === "APPROVED" &&
      locks.LIVE_AUTHORITY_DECISION_D === "NOT_AUTHORIZED" &&
      locks.MULTI_AGENT_SYSTEM_COMPLETION_STARTED === "NO" &&
      locks.AUTHORITY_EXPANSION === "NO",
    "G3-T15 letter walls held",
  );

  // G3-T16 no SHARED_UNSCOPED remaining among configured residual/B set after stamp
  const unscoped = inspectAllSharedComponents().filter(
    (c) => c.classification === "SHARED_UNSCOPED",
  );
  assert(
    unscoped.length === 0,
    `G3-T16 zero SHARED_UNSCOPED after residual stamp (got ${unscoped.map((u) => u.componentId).join(",")})`,
  );

  console.log("");
  console.log(`GAP_03_TEST_STATUS = ${failed === 0 ? "PASS" : "FAIL"}`);
  console.log(`PASSED = ${passed}`);
  console.log(`FAILED = ${failed}`);
  console.log(`COMPOSITE_RESULT = ${live.evaluation.result}`);
  console.log(`TENANT_ISOLATION_VERIFIED = NO`);
  console.log(`ACCEPT_TENANT_ISOLATION_VERIFIED = NOT_AUTHORIZED`);
  console.log(`BUSINESS_OPERATIONS_GATE = CLOSED`);
  console.log(`GAP_03_AUTHORIZATION = ${GAP_03_AUTHORIZATION}`);
  if (failed > 0) process.exit(1);
}

main();
