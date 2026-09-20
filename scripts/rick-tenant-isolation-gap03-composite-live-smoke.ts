#!/usr/bin/env npx tsx
/**
 * GAP-03 live composite smoke — residual authority boundary.
 * Authorization: APPROVE_GAP_03_COMPOSITE_LIVE_PATH (live path + channel only).
 * Does NOT issue ACCEPT_GAP_03_RESIDUAL_* / residual human acceptance.
 */
import {
  ALL_TENANT_DIMENSIONS,
  authorizeGap03CompositeLivePath,
  buildLiveDimensionAttestations,
  dimensionMapFromStatuses,
  evaluateComposite,
  GAP_03_AUTHORIZATION,
  GAP_03_RESIDUAL_BATCH_ACCEPT,
  GAP_03_RESIDUAL_C_IDS,
  GAP_03_RESIDUAL_D_IDS,
  GAP_03_RESIDUAL_IDS,
  gap03LetterLockStamp,
  gap03ResidualDisposition,
  implementGap03ResidualChannel,
  inspectAllSharedComponents,
  recordGap03ResidualAcceptances,
  resetGap03AuthorizationForTests,
  runGap03LiveComposite,
  setTenantIsolationVerifiedYes,
  stampGap03PacketResidualsUnderApprove,
} from "../src/lib/rick-tenant-isolation-verification";
import {
  BUSINESS_OPERATIONS_GATE_STATE,
  TENANT_ISOLATION_VERIFIED,
} from "../src/lib/rick-business-operations-gate";
import {
  gap04AcceptIssued,
  hydrateGap04AcceptanceDurableState,
  isTenantIsolationVerified,
} from "../src/lib/rick-tenant-isolation-verification/gap04-acceptance";
import { ACCEPT_TENANT_ISOLATION_VERIFIED } from "../src/lib/rick-tenant-isolation-production/letter-lock";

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

  // G3-T01 authorize live path
  assert(
    authorizeGap03CompositeLivePath(GAP_03_AUTHORIZATION) === true,
    "G3-T01 authorize APPROVE_GAP_03_COMPOSITE_LIVE_PATH",
  );

  // G3-T02 APPROVE stamp path must REFUSE residual acceptance
  const stamped = stampGap03PacketResidualsUnderApprove();
  assert(
    stamped.ok === false &&
      stamped.code === "RESIDUAL_ACCEPTANCE_REQUIRES_SEPARATE_NAMED_DECISION",
    "G3-T02 stamp under APPROVE refused (separate residual decision required)",
  );

  // G3-T02b channel implemented without durable hydrate (APPROVE-alone surface)
  const channel = implementGap03ResidualChannel({ skipDurableHydrate: true });
  assert(
    channel.ok === true &&
      channel.ok &&
      channel.channelImplemented === true &&
      channel.humanAccepted === false &&
      channel.pending.length === 8,
    "G3-T02b residual channel implemented; 8 pending without durable hydrate; humanAccepted=false",
  );

  // G3-T02c APPROVE cannot record residual acceptances
  const approveAttempt = recordGap03ResidualAcceptances(GAP_03_RESIDUAL_IDS, {
    authorization: GAP_03_AUTHORIZATION,
    reason: "should fail",
    persist: false,
  });
  assert(
    approveAttempt.ok === false &&
      approveAttempt.code === "APPROVE_DOES_NOT_ACCEPT_RESIDUAL_RISK",
    "G3-T02c APPROVE token rejected for residual acceptance",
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
      byId.worker_registries?.classification === "NOT_CONFIGURED",
    "G3-T05 worker_registries SHARED_BUT_SCOPED (or absent)",
  );

  // G3-T06 C/D remain SHARED_UNSCOPED (or NOT_CONFIGURED) — NOT RESIDUAL_ACCEPTED
  // After hermes_tree remediation: rollup is SHARED_BUT_SCOPED; host/flat successors
  // remain SHARED_UNSCOPED. audit_logs remains SHARED_UNSCOPED.
  for (const id of GAP_03_RESIDUAL_IDS) {
    const c = byId[id];
    const disp = gap03ResidualDisposition(id);
    assert(
      disp.humanAccepted === false &&
        disp.acceptanceStatus === "PENDING_HUMAN_DECISION" &&
        disp.channelImplemented === true,
      `G3-T06a ${id} disposition PENDING (not human-accepted)`,
    );
    if (id === "hermes_tree") {
      assert(
        !c ||
          c.classification === "SHARED_BUT_SCOPED" ||
          c.classification === "NOT_CONFIGURED",
        `G3-T06b hermes_tree rollup SHARED_BUT_SCOPED after remediation`,
      );
      continue;
    }
    if (!c || c.classification === "NOT_CONFIGURED") {
      assert(true, `G3-T06b ${id} NOT_CONFIGURED ok`);
    } else {
      assert(
        c.classification === "SHARED_UNSCOPED",
        `G3-T06b ${id} remains SHARED_UNSCOPED (not falsely RESIDUAL_ACCEPTED)`,
      );
      assert(
        c.classification !== "RESIDUAL_ACCEPTED",
        `G3-T06c ${id} not RESIDUAL_ACCEPTED under APPROVE`,
      );
    }
  }
  // hermes_host_runtime / hermes_flat_historical_residue are first-class residuals
  // (not auto-cleared by ACCEPT_hermes_tree). Covered above via GAP_03_RESIDUAL_IDS.
  for (const id of [
    "hermes_host_runtime",
    "hermes_flat_historical_residue",
  ] as const) {
    const c = byId[id];
    if (!c || c.classification === "NOT_CONFIGURED") {
      assert(true, `G3-T06d ${id} NOT_CONFIGURED ok`);
    } else {
      assert(
        c.classification === "SHARED_UNSCOPED",
        `G3-T06d ${id} SHARED_UNSCOPED pending own ACCEPT_* (not hermes_tree cascade)`,
      );
    }
  }

  // G3-T06d C host-global disposition semantics
  for (const id of GAP_03_RESIDUAL_C_IDS) {
    const d = gap03ResidualDisposition(id);
    assert(
      d.residualClass === "C" &&
        d.hostGlobalByDesign === true &&
        d.humanAccepted === false,
      `G3-T06d ${id} HOST_GLOBAL_BY_DESIGN pending acceptance`,
    );
  }
  for (const id of GAP_03_RESIDUAL_D_IDS) {
    const d = gap03ResidualDisposition(id);
    assert(
      d.residualClass === "D" &&
        d.hostGlobalByDesign === false &&
        d.humanAccepted === false,
      `G3-T06e ${id} D residual pending explicit human acceptance`,
    );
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

  // G3-T09 live runner — after durable min-live ACCEPT, composite PASS
  // (full RESIDUAL_HUMAN_ACCEPTANCE_ISSUED remains NO while hermes_tree pending)
  const live = runGap03LiveComposite();
  assert(
    live.outcome === "PASS",
    "G3-T09 live outcome PASS after min-live residual ACCEPT",
  );
  assert(
    live.evaluation.result === "PASS",
    "G3-T09b evaluation.result PASS after min-live residual ACCEPT",
  );
  hydrateGap04AcceptanceDurableState();
  const gap04Yes = gap04AcceptIssued() && isTenantIsolationVerified();
  assert(
    gap04Yes
      ? live.evaluation.tenantIsolationVerified === true
      : live.evaluation.tenantIsolationVerified === false,
    gap04Yes
      ? "G3-T10 tenantIsolationVerified true after GAP-04 ACCEPT"
      : "G3-T10 tenantIsolationVerified false",
  );
  assert(
    gap04Yes
      ? TENANT_ISOLATION_VERIFIED === true &&
          isTenantIsolationVerified() === true
      : TENANT_ISOLATION_VERIFIED === false &&
          live.walls.TENANT_ISOLATION_VERIFIED === "NO",
    gap04Yes
      ? "G3-T11 TENANT_ISOLATION_VERIFIED YES after GAP-04 ACCEPT"
      : "G3-T11 TENANT_ISOLATION_VERIFIED const NO",
  );
  assert(
    gap04Yes
      ? setTenantIsolationVerifiedYes(true) === true
      : setTenantIsolationVerifiedYes(true) === false &&
          live.walls.setYesRefused === true,
    gap04Yes
      ? "G3-T12 setYes confirms after GAP-04 ACCEPT"
      : "G3-T12 setYes refused",
  );
  assert(
    BUSINESS_OPERATIONS_GATE_STATE === "CLOSED" &&
      live.walls.BUSINESS_OPERATIONS_GATE === "CLOSED",
    "G3-T13 BOG CLOSED",
  );
  assert(
    gap04Yes
      ? ACCEPT_TENANT_ISOLATION_VERIFIED === "APPROVED"
      : live.walls.ACCEPT_TENANT_ISOLATION_VERIFIED === "NOT_AUTHORIZED",
    gap04Yes
      ? "G3-T14 ACCEPT APPROVED after GAP-04 ACCEPT"
      : "G3-T14 ACCEPT still NOT_AUTHORIZED",
  );
  const locks = gap03LetterLockStamp();
  assert(
    locks.GAP_03_COMPOSITE_LIVE_PATH === "APPROVED" &&
      locks.RESIDUAL_CHANNEL_IMPLEMENTED === "YES" &&
      locks.RESIDUAL_ACCEPTANCE_PENDING === "YES" &&
      locks.RESIDUAL_ACCEPTANCE_EXECUTED === "YES" &&
      locks.RESIDUAL_HUMAN_ACCEPTANCE_ISSUED === "NO" &&
      locks.HUMAN_ACCEPTED === "NO" &&
      locks.LIVE_AUTHORITY_DECISION_D === "NOT_AUTHORIZED" &&
      locks.MULTI_AGENT_SYSTEM_COMPLETION_STARTED === "NO" &&
      locks.GAP_04_STARTED === "NO" &&
      locks.AUTHORITY_EXPANSION === "NO",
    "G3-T15 letter walls: partial ACCEPT executed; full human acceptance NO; YES/GAP-04 locked",
  );

  // G3-T16 no SHARED_UNSCOPED live residual blockers after min-live ACCEPT
  const unscopedResidual = inspectAllSharedComponents().filter(
    (c) =>
      c.classification === "SHARED_UNSCOPED" &&
      (GAP_03_RESIDUAL_IDS as readonly string[]).includes(c.componentId),
  );
  assert(
    unscopedResidual.length === 0,
    `G3-T16 zero SHARED_UNSCOPED residual blockers (got ${unscopedResidual
      .map((c) => c.componentId)
      .join(",")})`,
  );

  // G3-T17 residual ACCEPT token surface remains named
  assert(
    GAP_03_RESIDUAL_BATCH_ACCEPT === "ACCEPT_GAP_03_RESIDUAL_BATCH" &&
      GAP_03_RESIDUAL_IDS.every((id) =>
        `ACCEPT_GAP_03_RESIDUAL_${id}`.startsWith("ACCEPT_GAP_03_RESIDUAL_"),
      ),
    "G3-T17 ACCEPT_GAP_03_RESIDUAL_* token surface present",
  );
  assert(
    gap03LetterLockStamp().RESIDUAL_HUMAN_ACCEPTANCE_ISSUED === "NO",
    "G3-T18 full residual human acceptance remains NO (hermes_tree still pending)",
  );

  const finalLive = runGap03LiveComposite();

  console.log("");
  console.log(`GAP_03_TEST_STATUS = ${failed === 0 ? "PASS" : "FAIL"}`);
  console.log(`PASSED = ${passed}`);
  console.log(`FAILED = ${failed}`);
  console.log(`COMPOSITE_RESULT = ${finalLive.outcome}`);
  console.log(`EVALUATION_RESULT = ${finalLive.evaluation.result}`);
  console.log(`RESIDUAL_CHANNEL_IMPLEMENTED = YES`);
  console.log(`RESIDUAL_ACCEPTANCE_EXECUTED = YES`);
  console.log(`RESIDUAL_HUMAN_ACCEPTANCE_ISSUED = NO`);
  console.log(`RESIDUAL_ACCEPTANCE_PENDING = YES`);
  hydrateGap04AcceptanceDurableState();
  const yesNow = isTenantIsolationVerified();
  console.log(
    `TENANT_ISOLATION_VERIFIED = ${yesNow ? "YES" : "NO"}`,
  );
  console.log(
    `ACCEPT_TENANT_ISOLATION_VERIFIED = ${ACCEPT_TENANT_ISOLATION_VERIFIED}`,
  );
  console.log(`BUSINESS_OPERATIONS_GATE = CLOSED`);
  console.log(`GAP_04_ACCEPT_ISSUED = ${gap04AcceptIssued() ? "YES" : "NO"}`);
  console.log(`GAP_03_AUTHORIZATION = ${GAP_03_AUTHORIZATION}`);
  if (failed > 0) process.exit(1);
}

main();
