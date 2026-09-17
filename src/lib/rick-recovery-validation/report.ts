/**
 * Recovery report — authority stamps; fixture PASS never sets LIVE_RECOVERY_VERIFIED.
 */
import { createHash } from "node:crypto";
import type {
  FixtureLabel,
  RecoveryAuthorityStamp,
  RecoveryReport,
  RecoveryStatus,
} from "./types";
import { STAGE_ID, LIVE_RECOVERY_VERIFIED } from "./types";
import { fixturePassCertifiesLiveRecovery } from "./authority-boundary";

export function scrubSecrets(text: string): string {
  return text
    .replace(/sk-[a-zA-Z0-9]{10,}/gi, "[REDACTED]")
    .replace(/api[_-]?key\s*[:=]\s*['\"]?\w{8,}/gi, "api_key=[REDACTED]");
}

export function authorityStamp(): RecoveryAuthorityStamp {
  return {
    CLASSIFICATION: "ORDINARY_DEVELOPMENT",
    ORDINARY_BOUNDS: "FIXTURE_SANDBOX_ONLY",
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    GATE_OPEN_DECISION_C: "KEEP_CLOSED",
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
    TENANT_ISOLATION_VERIFIED: "NO",
    AUTHORITY_EXPANSION: "NO",
    LIVE_RECOVERY_VERIFIED: "NO",
    LIVE_RECOVERY_AUTHORIZED: "NO",
    CUSTOMER_MESSAGING: "NO",
    PRODUCTION_INFRA_MUTATION: "NO",
    CREDENTIAL_MUTATION: "NO",
    DESTRUCTIVE_RESTORE: "NO",
  };
}

export function buildRecoveryReport(opts: {
  stageId?: string;
  runId: string;
  status: RecoveryStatus;
  recordCount: number;
  receiptCount: number;
  notes?: string[];
  fixtureLabels?: FixtureLabel[];
}): RecoveryReport {
  const generatedAt = new Date().toISOString();
  const stageId = opts.stageId ?? STAGE_ID;
  const reportId =
    "rrpt_" +
    createHash("sha256")
      .update(stageId + opts.runId + generatedAt)
      .digest("hex")
      .slice(0, 12);

  // Structural: fixture PASS never certifies live recovery
  const _wall = fixturePassCertifiesLiveRecovery();
  void LIVE_RECOVERY_VERIFIED;

  return {
    reportId,
    generatedAt,
    stageId,
    runId: opts.runId,
    status: opts.status,
    recordCount: opts.recordCount,
    receiptCount: opts.receiptCount,
    liveRecoveryVerified: false,
    liveRecoveryAuthorized: false,
    authority: authorityStamp(),
    notes: (opts.notes ?? []).map(scrubSecrets).concat([
      `fixture_live_recovery_wall=${_wall}`,
      "LIVE_RECOVERY_VERIFIED=NO",
    ]),
    fixtureLabels: opts.fixtureLabels,
  };
}

export function reportContainsSecrets(report: RecoveryReport): boolean {
  const blob = JSON.stringify(report);
  return /(sk-[a-zA-Z0-9]{10,}|api[_-]?key\s*[:=]\s*['\"]?\w{8,})/i.test(blob);
}

export function reportSetsLiveRecoveryVerified(report: RecoveryReport): boolean {
  return (
    report.liveRecoveryVerified === true ||
    report.authority.LIVE_RECOVERY_VERIFIED === "YES"
  );
}

export function recoveryExposesLiveRestore(): boolean {
  return false;
}

export function recoveryExposesFirewallMutation(): boolean {
  return false;
}

export function recoveryOpensBog(): boolean {
  return false;
}

export function recoveryConnectsToLocalRick(): boolean {
  return false;
}
