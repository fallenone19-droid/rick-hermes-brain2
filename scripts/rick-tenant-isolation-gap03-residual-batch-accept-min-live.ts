#!/usr/bin/env npx tsx
/**
 * Execute Michael's GAP-03 residual decisions:
 *   ACCEPT_GAP_03_RESIDUAL_BATCH ids=hermes_host_runtime,hermes_flat_historical_residue,audit_logs,tool_registries,transport_metadata
 *   DEFER_GAP_03_RESIDUAL_NOT_CONFIGURED ids=monitoring_history,recovery_artifacts
 *
 * Does NOT accept hermes_tree.
 * Does NOT set TENANT_ISOLATION_VERIFIED=YES.
 * Does NOT start GAP-04.
 */
import fs from "node:fs";
import {
  authorizeGap03CompositeLivePath,
  deferGap03ResidualNotConfigured,
  GAP_03_AUTHORIZATION,
  GAP_03_RESIDUAL_BATCH_ACCEPT,
  GAP_03_RESIDUAL_NOT_CONFIGURED_DEFER,
  gap03LetterLockStamp,
  gap03ResidualAcceptanceExecuted,
  gap03ResidualHumanAcceptanceIssued,
  implementGap03ResidualChannel,
  inspectAllSharedComponents,
  listGap03DeferredNotConfiguredIds,
  pendingGap03ResidualIds,
  persistGap03ResidualDurableState,
  recordGap03ResidualAcceptances,
  resetGap03AuthorizationForTests,
  runGap03LiveComposite,
  type Gap03ResidualId,
} from "../src/lib/rick-tenant-isolation-verification";
import {
  BUSINESS_OPERATIONS_GATE_STATE,
  TENANT_ISOLATION_VERIFIED,
} from "../src/lib/rick-business-operations-gate";

const ACCEPTED: Gap03ResidualId[] = [
  "hermes_host_runtime",
  "hermes_flat_historical_residue",
  "audit_logs",
  "tool_registries",
  "transport_metadata",
];

const DEFERRED: Gap03ResidualId[] = [
  "monitoring_history",
  "recovery_artifacts",
];

const OUT =
  "/opt/cursor/artifacts/gap03_residual_batch_accept_min_live_proof.json";

function main() {
  resetGap03AuthorizationForTests();
  if (!authorizeGap03CompositeLivePath(GAP_03_AUTHORIZATION)) {
    throw new Error("authorize failed");
  }
  const channel = implementGap03ResidualChannel({ skipDurableHydrate: true });
  if (!channel.ok) throw new Error(`channel ${channel.code}`);

  const accept = recordGap03ResidualAcceptances(ACCEPTED, {
    authorization: GAP_03_RESIDUAL_BATCH_ACCEPT,
    acceptedIds: ACCEPTED,
    reason:
      "Michael ACCEPT_GAP_03_RESIDUAL_BATCH minimum live blockers (2026-09-20)",
    persist: true,
  });
  if (!accept.ok) throw new Error(`accept ${accept.code}`);

  const defer = deferGap03ResidualNotConfigured(DEFERRED, {
    authorization: GAP_03_RESIDUAL_NOT_CONFIGURED_DEFER,
    reason:
      "Michael DEFER_GAP_03_RESIDUAL_NOT_CONFIGURED monitoring_history,recovery_artifacts",
    persist: false,
  });
  if (!defer.ok) throw new Error(`defer ${defer.code}`);

  persistGap03ResidualDurableState({
    authorization: `${GAP_03_RESIDUAL_BATCH_ACCEPT}+${GAP_03_RESIDUAL_NOT_CONFIGURED_DEFER}`,
    reason:
      "Michael min-live ACCEPT batch + NOT_CONFIGURED DEFER (hermes_tree remains pending)",
  });

  // Fresh process-style rehydrate check
  resetGap03AuthorizationForTests();
  authorizeGap03CompositeLivePath(GAP_03_AUTHORIZATION);
  implementGap03ResidualChannel();

  const live = runGap03LiveComposite();
  const shared = inspectAllSharedComponents();
  const byId = Object.fromEntries(shared.map((c) => [c.componentId, c]));
  const letter = gap03LetterLockStamp();

  const out = {
    ACCEPT_AUTHORIZATION: GAP_03_RESIDUAL_BATCH_ACCEPT,
    ACCEPTED_IDS: ACCEPTED,
    DEFER_AUTHORIZATION: GAP_03_RESIDUAL_NOT_CONFIGURED_DEFER,
    DEFERRED_IDS: listGap03DeferredNotConfiguredIds(),
    PENDING_IDS: pendingGap03ResidualIds(),
    COMPOSITE_OUTCOME: live.outcome,
    EVALUATION_RESULT: live.evaluation.result,
    BLOCKING_REASONS: live.evaluation.blockingReasons,
    classifications: Object.fromEntries(
      [
        "hermes_tree",
        "hermes_host_runtime",
        "hermes_flat_historical_residue",
        "audit_logs",
        "tool_registries",
        "transport_metadata",
        "monitoring_history",
        "recovery_artifacts",
      ].map((id) => [id, byId[id]?.classification ?? null]),
    ),
    RESIDUAL_ACCEPTANCE_EXECUTED: gap03ResidualAcceptanceExecuted()
      ? "YES"
      : "NO",
    RESIDUAL_HUMAN_ACCEPTANCE_ISSUED: gap03ResidualHumanAcceptanceIssued()
      ? "YES"
      : "NO",
    TENANT_ISOLATION_VERIFIED:
      TENANT_ISOLATION_VERIFIED === false ? "NO" : "YES",
    ACCEPT_TENANT_ISOLATION_VERIFIED: "NOT_AUTHORIZED",
    BUSINESS_OPERATIONS_GATE: BUSINESS_OPERATIONS_GATE_STATE,
    LIVE_AUTHORITY_DECISION_D: letter.LIVE_AUTHORITY_DECISION_D,
    MULTI_AGENT_SYSTEM_COMPLETION_STARTED:
      letter.MULTI_AGENT_SYSTEM_COMPLETION_STARTED,
    GAP_04_STARTED: letter.GAP_04_STARTED,
    letter,
  };

  fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + "\n");
  console.log(JSON.stringify(out, null, 2));

  if (live.outcome !== "PASS" || live.evaluation.result !== "PASS") {
    process.exit(2);
  }
  if (gap03ResidualHumanAcceptanceIssued()) {
    // All-8 must remain false (hermes_tree still pending)
    process.exit(3);
  }
  if (TENANT_ISOLATION_VERIFIED !== false) process.exit(4);
}

main();
