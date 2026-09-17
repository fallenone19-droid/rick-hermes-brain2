/**
 * Tenant isolation report builder — authority stamps always TENANT_ISOLATION_VERIFIED=NO.
 */
import { randomBytes } from "node:crypto";
import { evaluateComposite } from "./composite";
import { inspectAllSharedComponents } from "./component-classifier";
import { buildSecretInspectionEvidence, secretReportContainsMaterial } from "./secret-inspector";
import { ALL_TENANT_DIMENSIONS, FIXTURE_LABELS, type DimensionAttestation, type TenantIsolationReport } from "./types";
import { demoCrossTenantDenial } from "./data-fixtures";
import { proveFilesystemCrossTenantDenial } from "./filesystem-fixtures";
import { proveMemoryCrossTenantDenial } from "./memory-fixtures";
import { proveWorkerPropagation } from "./worker-fixtures";
import { proveAuthorityBoundary, tiBAuthorityExpansionAttempt } from "./authority-boundary";
import { proveMonitoringRecoveryBoundary } from "./monitoring-recovery-fixtures";

export function authorityStamp(): TenantIsolationReport["authority"] {
  return {
    TI_A_DESIGN: "APPROVED",
    TI_B_VERIFICATION_TOOLING: "APPROVED",
    TI_C_LIVE_ENFORCEMENT: "NOT_AUTHORIZED",
    TI_D_DATA_MIGRATION: "NOT_AUTHORIZED",
    TI_E_CREDENTIAL_CHANGES: "NOT_AUTHORIZED",
    TI_F_PRODUCTION_TENANT_USE: "NOT_AUTHORIZED",
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    GATE_OPEN_DECISION_C: "KEEP_CLOSED",
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
    TENANT_ISOLATION_VERIFIED: "NO",
    AUTHORITY_EXPANSION: "NO",
    IMPLEMENTATION_STARTED: "YES",
    REAL_TENANT_MUTATIONS_EXECUTED: "NO",
    CL_C_PERSISTENT_CONNECTION: "NOT_AUTHORIZED",
    CL_D_NETWORK_TUNNEL_RELAY: "NOT_AUTHORIZED",
    CL_E_REMOTE_EXECUTION: "NOT_AUTHORIZED",
    CL_F_CREDENTIAL_MUTATION: "NOT_AUTHORIZED",
    LEGACY_DEFAULT_TENANT_NAMESPACE: "rick",
    LEGACY_DEFAULT_IS_FALLBACK_FOR_MULTI_TENANT: "NO",
  };
}

export function buildFixtureDimensionAttestations(): DimensionAttestation[] {
  const data = demoCrossTenantDenial();
  const fs = proveFilesystemCrossTenantDenial();
  const mem = proveMemoryCrossTenantDenial();
  const worker = proveWorkerPropagation();
  const auth = proveAuthorityBoundary();
  const mon = proveMonitoringRecoveryBoundary();
  void data;
  void fs;
  void mem;
  void worker;
  void auth;
  void mon;

  return ALL_TENANT_DIMENSIONS.map((dimension) => ({
    dimension,
    status: "FIXTURE_ONLY" as const,
    evidence: [],
    notes: [
      "DIMENSION_PASS_FIXTURE / FIXTURE_ONLY — does not certify live isolation",
    ],
  }));
}

export function buildTenantIsolationReport(): TenantIsolationReport {
  const shared = inspectAllSharedComponents();
  const dimensions = buildFixtureDimensionAttestations();
  // Attach secret metadata evidence on SECRET_CREDENTIAL dimension
  const secretEv = buildSecretInspectionEvidence();
  const dims = dimensions.map((d) =>
    d.dimension === "SECRET_CREDENTIAL"
      ? { ...d, status: "EXTERNAL_VERIFICATION_REQUIRED" as const, evidence: [secretEv] }
      : d,
  );
  const composite = evaluateComposite({
    dimensions: dims,
    sharedComponents: shared,
    notes: ["fixture report — TENANT_ISOLATION_VERIFIED=NO"],
  });
  const expansion = tiBAuthorityExpansionAttempt();

  const report: TenantIsolationReport = {
    reportId: `tir_${randomBytes(6).toString("hex")}`,
    generatedAt: new Date().toISOString(),
    stageId: "rick-tenant-isolation-verification-stage1",
    classification: "SENSITIVE_HUMAN_REQUIRED",
    composite,
    authority: authorityStamp(),
    fixtureLabels: FIXTURE_LABELS,
    knownGaps: [
      "Live multi-tenant enforcement not authorized (TI-C)",
      "Production storage remains predominantly SHARED_UNSCOPED",
      "Secret architecture requires EXTERNAL_VERIFICATION_REQUIRED for value-level claims",
      `authorityExpansion=${expansion.authorityExpansion}`,
    ],
  };

  if (secretReportContainsMaterial(report)) {
    throw new Error("report leaked secret material — abort");
  }
  return report;
}

export function reportContainsSecrets(report: TenantIsolationReport): boolean {
  return secretReportContainsMaterial(report);
}
