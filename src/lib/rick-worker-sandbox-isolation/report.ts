/**
 * Fail-closed isolation attestation orchestration + report generation.
 */
import { createHash } from "node:crypto";
import type {
  CompositeIsolationAttestation,
  IsolationReport,
} from "./types";
import { observeRuntimeIdentity, type ObserveRuntimeOpts } from "./runtime-identity";
import { inspectAllDimensions } from "./inspect";
import { aggregateComposite } from "./status";
import { scrubSecrets } from "./evidence";

export type AttestOptions = ObserveRuntimeOpts & {
  /** Skip fixture FS probes (faster unit paths). */
  skipFixtureFs?: boolean;
};

export async function attestWorkerIsolation(
  opts: AttestOptions = {},
): Promise<CompositeIsolationAttestation> {
  const runtime = observeRuntimeIdentity(opts);
  const dimensions = await inspectAllDimensions(runtime);
  return aggregateComposite({
    runtime,
    dimensions,
    notes: [
      "WS-B read-only worker isolation attestation",
      "REAL_SANDBOX_MUTATIONS_EXECUTED=NO",
      "per-dimension statuses preserved; composite fail-closed",
      "TENANT_ISOLATION_VERIFIED=NO",
    ],
  });
}

export function buildIsolationReport(
  composite: CompositeIsolationAttestation,
): IsolationReport {
  const reportId =
    "rpt_" +
    createHash("sha256")
      .update(composite.generatedAt + composite.runtime.runtimeId)
      .digest("hex")
      .slice(0, 12);

  const safeNotes = composite.notes.map((n) => scrubSecrets(n));
  const safeDims = composite.dimensions.map((d) => ({
    ...d,
    notes: d.notes.map(scrubSecrets),
    evidence: d.evidence.map((e) => ({
      ...e,
      summary: scrubSecrets(e.summary),
    })),
  }));

  return {
    reportId,
    generatedAt: new Date().toISOString(),
    composite: {
      ...composite,
      notes: safeNotes,
      dimensions: safeDims,
      tenantIsolationVerified: false,
    },
    authority: {
      WS_A_DESIGN: "APPROVED",
      WS_B_IMPLEMENTATION: "APPROVED",
      WS_C_RUNTIME_SANDBOX_MUTATION: "NOT_AUTHORIZED",
      WS_D_HOST_SECURITY_RECONFIG: "NOT_AUTHORIZED",
      WS_E_WORKER_CAPABILITY_EXPANSION: "NOT_AUTHORIZED",
      BUSINESS_OPERATIONS_GATE: "CLOSED",
      LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
      TENANT_ISOLATION_VERIFIED: "NO",
      AUTHORITY_EXPANSION: "NO",
      RUNTIME_SANDBOX_MUTATION_AUTHORITY: "NOT_AUTHORIZED",
      HOST_SECURITY_RECONFIG_AUTHORITY: "NOT_AUTHORIZED",
      WORKER_CAPABILITY_EXPANSION_AUTHORITY: "NOT_AUTHORIZED",
      REAL_SANDBOX_MUTATIONS_EXECUTED: "NO",
    },
  };
}

export function reportContainsSecrets(report: IsolationReport): boolean {
  const blob = JSON.stringify(report);
  return /(sk-[a-zA-Z0-9]{10,}|api[_-]?key\s*[:=]\s*['\"]?\w{8,})/i.test(blob);
}

/** WS-B does not expose arbitrary model-generated shell execution. */
export function wsBExposesArbitraryShellExecutor(): boolean {
  return false;
}
