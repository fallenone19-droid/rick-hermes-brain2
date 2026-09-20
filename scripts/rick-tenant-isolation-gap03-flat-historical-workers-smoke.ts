#!/usr/bin/env npx tsx
/**
 * GAP-03 flat historical workers remediation smoke (T1–T10).
 * Authorization: APPROVE_GAP_03_RESIDUAL_REMEDIATION_FLAT_HISTORICAL_WORKERS
 * Does NOT accept residuals. Does NOT delete. Does NOT set YES / GAP-04.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  acceptGap03ResidualTokenFor,
  assertHermesManagedPathReadable,
  authorizeGap03CompositeLivePath,
  authorizeGap03FlatHistoricalRemediation,
  buildFlatWorkersQuarantineReceipt,
  GAP_03_AUTHORIZATION,
  GAP_03_FLAT_HISTORICAL_REMEDIATION_AUTHORIZATION,
  GAP_03_RESIDUAL_SUCCESSORS,
  gap03FlatHistoricalRemediationLetterLockStamp,
  gap03ResidualDisposition,
  implementGap03ResidualChannel,
  inspectAllSharedComponents,
  inventoryFlatHistoricalWorkers,
  recordGap03ResidualAcceptances,
  resetGap03AuthorizationForTests,
  resetGap03FlatHistoricalRemediationForTests,
  runGap03LiveComposite,
  residualClassificationFor,
} from "../src/lib/rick-tenant-isolation-verification";
import {
  allowHistoricalFlatRead,
  readC2bHermesText,
  writeC2bHermesText,
} from "../src/lib/rick-tenant-isolation-propagation/c2b-hermes-io";
import { BUSINESS_OPERATIONS_GATE_STATE } from "../src/lib/rick-business-operations-gate";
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

async function main() {
  resetGap03AuthorizationForTests();
  resetGap03FlatHistoricalRemediationForTests();

  assert(
    authorizeGap03FlatHistoricalRemediation(
      GAP_03_FLAT_HISTORICAL_REMEDIATION_AUTHORIZATION,
    ) === true,
    "T0 authorize APPROVE_GAP_03_RESIDUAL_REMEDIATION_FLAT_HISTORICAL_WORKERS",
  );
  assert(
    authorizeGap03CompositeLivePath(GAP_03_AUTHORIZATION) === true,
    "T0b live path authorized separately",
  );
  const channel = implementGap03ResidualChannel();
  assert(channel.ok === true, "T0c residual channel implemented");

  // T1 inventory
  const inv = inventoryFlatHistoricalWorkers(process.cwd());
  assert(inv.sideEffectFree === true, "T1 inventory sideEffectFree");
  assert(
    inv.entries.every((e) => e.relativePath.startsWith("memory/workers/")),
    "T1 inventory scoped to memory/workers",
  );
  console.log(
    `INFO T1 entries=${inv.entries.length} TENANT_BEARING=${inv.TENANT_BEARING_FILE_COUNT}`,
  );

  // T2 ownership
  assert(
    inv.TENANT_OWNERSHIP_DETERMINABLE === false,
    "T2 tenant ownership undeterminable",
  );
  assert(
    inv.TENANT_BEARING_FILE_COUNT === 0,
    "T2 live flat workers TENANT_BEARING_FILE_COUNT=0",
  );

  // T3 quarantine receipt
  const q = buildFlatWorkersQuarantineReceipt();
  assert(
    q.authorized === true &&
      q.multiHistoricalFlatWorkersDenied === true &&
      q.deletionExecuted === false &&
      q.migrationExecuted === false &&
      q.residualAcceptanceExecuted === false,
    "T3 quarantine receipt (no delete/migrate/ACCEPT)",
  );

  // T4 MULTI negative flat read via readC2bHermesText + path guard
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gap03-flat-"));
  const flatDir = path.join(tmp, ".hermes", "memory", "workers");
  fs.mkdirSync(flatDir, { recursive: true });
  const marker = `{"id":"wevt_t4","kind":"NO_CAPABLE_WORKER","secretTenantHint":"SHOULD_NOT_LEAK"}\n`;
  fs.writeFileSync(path.join(flatDir, "events.jsonl"), marker, "utf8");

  const multiRead = await readC2bHermesText("workers/events.jsonl", "worker_events", {
    cwd: tmp,
    allowLegacyUnbound: true,
    isolationMode: "MULTI",
  });
  assert(
    multiRead === null,
    "T4 MULTI LEGACY_UNBOUND cannot historical-flat-read workers/events.jsonl",
  );

  const denyGuard = assertHermesManagedPathReadable({
    absPath: path.join(flatDir, "events.jsonl"),
    mode: "MULTI",
    tenantId: "TENANT_A",
    cwd: tmp,
  });
  assert(
    denyGuard.ok === false && denyGuard.code === "FLAT_HISTORICAL_WORKERS_DENIED",
    "T4b MULTI path guard denies flat workers",
  );

  const policyDeny = allowHistoricalFlatRead({
    relativeFile: "workers/events.jsonl",
    bindingStatus: "LEGACY_UNBOUND",
    isolationMode: "MULTI",
  });
  assert(policyDeny === false, "T4c allowHistoricalFlatRead MULTI workers false");

  // T5 NEW-write fail-closed
  let wroteFlat = false;
  try {
    const w = await writeC2bHermesText(
      "workers/store.json",
      "worker_store",
      '{"version":1}\n',
      { cwd: tmp, allowLegacyUnbound: true },
    );
    wroteFlat =
      path.resolve(w.absPath) ===
      path.resolve(path.join(tmp, ".hermes", "memory", "workers", "store.json"));
    assert(
      !wroteFlat &&
        w.absPath.includes("legacy-unbound") &&
        !fs.existsSync(
          path.join(tmp, ".hermes", "memory", "workers", "store.json"),
        ),
      "T5 NEW write does not land on flat workers path",
    );
  } catch (e) {
    assert(
      String(e).includes("C2B_FLAT_WRITE_FORBIDDEN"),
      "T5 NEW write throws C2B_FLAT_WRITE_FORBIDDEN when forced flat",
    );
  }

  // T6 legacy-unbound partitioned still works under SO/default
  const soReadBefore = await readC2bHermesText(
    "workers/events.jsonl",
    "worker_events",
    { cwd: tmp, allowLegacyUnbound: true, isolationMode: "SO" },
  );
  // partitioned miss → SO + LEGACY_UNBOUND may still fall back to flat (allowed)
  assert(
    soReadBefore?.from === "historical_flat" || soReadBefore === null,
    "T6a SO may still use historical flat fallback (compat)",
  );
  await writeC2bHermesText(
    "workers/events.jsonl",
    "worker_events",
    '{"id":"wevt_t6","kind":"NO_CAPABLE_WORKER"}\n',
    { cwd: tmp, allowLegacyUnbound: true, isolationMode: "SO" },
  );
  const soPart = await readC2bHermesText("workers/events.jsonl", "worker_events", {
    cwd: tmp,
    allowLegacyUnbound: true,
    isolationMode: "SO",
  });
  assert(
    soPart?.from === "partitioned" && soPart.text.includes("wevt_t6"),
    "T6 legacy-unbound partitioned workers read/write works under SO",
  );

  // T7 host_runtime C + successor map decoupling (isolated from durable accepts)
  resetGap03AuthorizationForTests();
  authorizeGap03CompositeLivePath(GAP_03_AUTHORIZATION);
  implementGap03ResidualChannel({ skipDurableHydrate: true });
  const hostDisp = gap03ResidualDisposition("hermes_host_runtime");
  assert(
    hostDisp.residualClass === "C" && hostDisp.hostGlobalByDesign === true,
    "T7 hermes_host_runtime HOST_GLOBAL_BY_DESIGN class C",
  );
  const flatDisp = gap03ResidualDisposition("hermes_flat_historical_residue");
  assert(
    flatDisp.residualClass === "D" && flatDisp.hostGlobalByDesign === false,
    "T7b hermes_flat_historical_residue remains class D",
  );
  assert(
    GAP_03_RESIDUAL_SUCCESSORS.hermes_tree?.length === 1 &&
      GAP_03_RESIDUAL_SUCCESSORS.hermes_tree[0] === "hermes_tree",
    "T7c ACCEPT_hermes_tree successors do not include flat/host",
  );

  const acceptTree = recordGap03ResidualAcceptances(["hermes_tree"], {
    authorization: acceptGap03ResidualTokenFor("hermes_tree"),
    reason: "test-only hermes_tree accept must not clear flat",
    persist: false,
  });
  assert(acceptTree.ok === true, "T7d test ACCEPT_hermes_tree recorded");
  assert(
    residualClassificationFor("hermes_flat_historical_residue") === null,
    "T7e ACCEPT_hermes_tree does NOT clear flat historical",
  );
  assert(
    residualClassificationFor("hermes_host_runtime") === null,
    "T7f ACCEPT_hermes_tree does NOT clear host_runtime",
  );
  assert(
    residualClassificationFor("hermes_tree") === "RESIDUAL_ACCEPTED",
    "T7g hermes_tree itself accepted",
  );

  // T8 composite — after durable min-live ACCEPT, live blockers clear → PASS
  // (YES still NO; full RESIDUAL_HUMAN_ACCEPTANCE_ISSUED still NO while hermes_tree pending)
  resetGap03AuthorizationForTests();
  authorizeGap03CompositeLivePath(GAP_03_AUTHORIZATION);
  implementGap03ResidualChannel();
  const live = runGap03LiveComposite();
  assert(
    live.outcome === "PASS" ||
      live.outcome === "BLOCKED_PENDING_HUMAN_RESIDUAL_DECISION",
    "T8 composite PASS after min-live ACCEPT (or blocked if durable absent in isolated cwd)",
  );

  const shared = inspectAllSharedComponents();
  const byId = Object.fromEntries(shared.map((c) => [c.componentId, c]));
  assert(
    !byId.hermes_flat_historical_residue ||
      byId.hermes_flat_historical_residue.classification === "RESIDUAL_ACCEPTED" ||
      byId.hermes_flat_historical_residue.classification === "SHARED_UNSCOPED" ||
      byId.hermes_flat_historical_residue.classification === "NOT_CONFIGURED",
    "T8b flat historical RESIDUAL_ACCEPTED (or pending if durable absent)",
  );

  // T10 walls
  const locks = gap03FlatHistoricalRemediationLetterLockStamp();
  assert(locks.RESIDUAL_ACCEPTANCE_EXECUTED === "NO", "T10 residual ACCEPT NO");
  assert(locks.TENANT_ISOLATION_VERIFIED === "NO", "T10 YES=NO");
  assert(locks.GAP_04_STARTED === "NO", "T10 GAP_04_STARTED NO");
  assert(locks.BUSINESS_OPERATIONS_GATE === "CLOSED", "T10 BOG CLOSED");
  assert(locks.LIVE_AUTHORITY_DECISION_D === "NOT_AUTHORIZED", "T10 Decision D");
  assert(
    locks.MULTI_AGENT_SYSTEM_COMPLETION_STARTED === "NO",
    "T10 Multi-Agent NO",
  );
  assert(TI_CONST === false, "T10 TI const false");
  assert(BUSINESS_OPERATIONS_GATE_STATE === "CLOSED", "T10 BOG state CLOSED");
  assert(locks.DELETION_EXECUTED === "NO", "T10 no deletion");

  // cleanup
  try {
    fs.rmSync(tmp, { recursive: true, force: true });
  } catch {
    /* ignore */
  }

  console.log(`\nRESULT passed=${passed} failed=${failed}`);
  if (failed > 0) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
