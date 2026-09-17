/**
 * Monitoring report — authority stamps; no secrets; fixtures labeled.
 */
import { createHash } from "node:crypto";
import type {
  FixtureLabel,
  HealthSummary,
  MonitoringAuthorityStamp,
  MonitoringReport,
} from "./types";
import { STAGE_ID } from "./types";
import { scrubSecrets } from "./evidence";
import { fixtureHealthyCertifiesLiveHealthy } from "./health";

export function authorityStamp(): MonitoringAuthorityStamp {
  return {
    CLASSIFICATION: "ORDINARY_DEVELOPMENT",
    ORDINARY_BOUNDS: "INTERNAL_ONLY",
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    GATE_OPEN_DECISION_C: "KEEP_CLOSED",
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
    TENANT_ISOLATION_VERIFIED: "NO",
    AUTHORITY_EXPANSION: "NO",
    LIVE_HEALTH_CERTIFIED_FROM_FIXTURE: "NO",
    CUSTOMER_MESSAGING: "NO",
    PRODUCTION_INFRA_MUTATION: "NO",
    CREDENTIAL_MUTATION: "NO",
    LIVE_TRANSPORT: "NO",
  };
}

export function buildMonitoringReport(opts: {
  stageId?: string;
  runId: string;
  health: HealthSummary;
  openAlertCount: number;
  eventCount: number;
  notes?: string[];
  fixtureLabels?: FixtureLabel[];
}): MonitoringReport {
  const generatedAt = new Date().toISOString();
  const stageId = opts.stageId ?? STAGE_ID;
  const reportId =
    "mrpt_" +
    createHash("sha256")
      .update(stageId + opts.runId + generatedAt)
      .digest("hex")
      .slice(0, 12);

  // Structural: fixture never certifies live
  const _wall = fixtureHealthyCertifiesLiveHealthy();

  return {
    reportId,
    generatedAt,
    stageId,
    runId: opts.runId,
    health: {
      ...opts.health,
      liveHealthyCertified: false,
      fixtureHealthyCertifiesLive: false,
      notes: opts.health.notes.map(scrubSecrets),
      components: opts.health.components.map((c) => ({
        ...c,
        summary: scrubSecrets(c.summary),
      })),
    },
    openAlertCount: opts.openAlertCount,
    eventCount: opts.eventCount,
    authority: authorityStamp(),
    notes: (opts.notes ?? []).map(scrubSecrets).concat([
      `fixture_live_wall=${_wall}`,
    ]),
    fixtureLabels: opts.fixtureLabels,
  };
}

export function reportContainsSecrets(report: MonitoringReport): boolean {
  const blob = JSON.stringify(report);
  return /(sk-[a-zA-Z0-9]{10,}|api[_-]?key\s*[:=]\s*['\"]?\w{8,})/i.test(blob);
}

export function monitoringExposesLiveTransport(): boolean {
  return false;
}

export function monitoringExposesFirewallMutation(): boolean {
  return false;
}

export function monitoringOpensBog(): boolean {
  return false;
}

export function monitoringConnectsToLocalRick(): boolean {
  return false;
}
