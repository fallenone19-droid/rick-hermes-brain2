/**
 * Fixture helpers — always labeled FIXTURE; never certify live health.
 */
import { createMonitoringEvent } from "./events";
import { buildEvidence } from "./evidence";
import { createAlertStore, ingestEventToAlerts } from "./alerts";
import { createInMemoryHistory, appendEvent, appendAlertSnapshot } from "./history";
import { summarizeHealth } from "./health";
import type {
  FixtureLabel,
  HealthSummary,
  MonitoringEvent,
  MonitoringReport,
} from "./types";
import { FIXTURE_LABELS, STAGE_ID } from "./types";
import { buildMonitoringReport } from "./report";

export { FIXTURE_LABELS };

export function fixtureLabels(): FixtureLabel[] {
  return [...FIXTURE_LABELS];
}

export function createFixtureSystemHealthEvent(opts?: {
  runId?: string;
  summary?: string;
  healthy?: boolean;
}): MonitoringEvent {
  return createMonitoringEvent({
    eventType: "SYSTEM_HEALTH",
    severity: opts?.healthy === false ? "WARNING" : "INFO",
    stageId: STAGE_ID,
    runId: opts?.runId ?? "fixture-run",
    source: "fixture-harness",
    summary: opts?.summary ?? "FIXTURE system health probe",
    provenance: "FIXTURE",
    fixtureLabels: fixtureLabels(),
    fingerprint: "fixture-system-health",
  });
}

export function createFixtureJobFailedEvent(opts?: {
  runId?: string;
  taskId?: string;
}): MonitoringEvent {
  return createMonitoringEvent({
    eventType: "JOB_FAILED",
    severity: "ERROR",
    stageId: STAGE_ID,
    runId: opts?.runId ?? "fixture-run",
    taskId: opts?.taskId ?? "task_fixture_1",
    source: "fixture-harness",
    summary: "FIXTURE job failed",
    provenance: "FIXTURE",
    fixtureLabels: fixtureLabels(),
    fingerprint: "fixture-job-failed",
  });
}

export function createFixtureEvidence() {
  return buildEvidence({
    summary: "FIXTURE evidence — not live",
    provenance: "FIXTURE",
    source: "fixture-harness",
    fixtureLabels: fixtureLabels(),
  });
}

/**
 * Build a fully fixture-backed monitoring snapshot for smoke/CC placeholders.
 * Fixture healthy NEVER certifies live healthy.
 */
export function buildFixtureMonitoringSnapshot(opts?: {
  runId?: string;
}): {
  events: MonitoringEvent[];
  health: HealthSummary;
  report: MonitoringReport;
} {
  const history = createInMemoryHistory();
  const alertStore = createAlertStore();
  const healthy = createFixtureSystemHealthEvent({
    runId: opts?.runId,
    healthy: true,
  });
  const failed = createFixtureJobFailedEvent({ runId: opts?.runId });
  appendEvent(history, healthy);
  appendEvent(history, failed);
  const r1 = ingestEventToAlerts(alertStore, healthy);
  const r2 = ingestEventToAlerts(alertStore, failed);
  appendAlertSnapshot(history, r1.alert);
  appendAlertSnapshot(history, r2.alert);

  const health = summarizeHealth({
    components: [
      {
        componentId: "system",
        label: "System",
        level: "FIXTURE_HEALTHY",
        provenance: "FIXTURE",
        summary: "FIXTURE healthy — does not certify live",
        fixtureLabels: fixtureLabels(),
        observedAt: healthy.observedAt,
        evidenceRef: createFixtureEvidence().evidenceId,
      },
      {
        componentId: "jobs",
        label: "Jobs",
        level: "FIXTURE_DEGRADED",
        provenance: "FIXTURE",
        summary: "FIXTURE job failure recorded",
        fixtureLabels: fixtureLabels(),
        observedAt: failed.observedAt,
      },
    ],
  });

  const report = buildMonitoringReport({
    stageId: STAGE_ID,
    runId: opts?.runId ?? "fixture-run",
    health,
    openAlertCount: alertStore.alerts.filter((a) => a.state === "OPEN").length,
    eventCount: history.events.length,
    fixtureLabels: fixtureLabels(),
    notes: [
      "FIXTURE snapshot only",
      "LIVE_HEALTH_CERTIFIED_FROM_FIXTURE=NO",
    ],
  });

  return { events: history.events, health, report };
}
