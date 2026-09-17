/**
 * Event recording — internal only; fixture events must carry FIXTURE labels.
 */
import { createHash } from "node:crypto";
import type {
  FixtureLabel,
  MonitoringEvent,
  MonitoringEventStatus,
  MonitoringEventType,
  MonitoringProvenance,
  MonitoringSeverity,
} from "./types";
import { FIXTURE_LABELS } from "./types";
import { scrubSecrets } from "./evidence";

export function makeEventId(parts: string[]): string {
  return (
    "mevt_" +
    createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 14)
  );
}

export function makeDedupeKey(parts: {
  eventType: MonitoringEventType;
  stageId: string;
  source: string;
  fingerprint?: string;
}): string {
  return [
    parts.eventType,
    parts.stageId,
    parts.source,
    parts.fingerprint ?? "",
  ].join("|");
}

export function makeCorrelationId(parts: string[]): string {
  return (
    "corr_" +
    createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 12)
  );
}

export type CreateEventInput = {
  eventType: MonitoringEventType;
  severity: MonitoringSeverity;
  stageId: string;
  runId: string;
  taskId?: string;
  workerId?: string;
  source: string;
  summary: string;
  evidenceRef?: string;
  dedupeKey?: string;
  correlationId?: string;
  status?: MonitoringEventStatus;
  provenance: MonitoringProvenance;
  fixtureLabels?: FixtureLabel[];
  observedAt?: string;
  fingerprint?: string;
};

export function createMonitoringEvent(
  input: CreateEventInput,
): MonitoringEvent {
  const observedAt = input.observedAt ?? new Date().toISOString();
  const isFixture = input.provenance === "FIXTURE";
  if (isFixture && !(input.fixtureLabels?.length)) {
    // Require FIXTURE labels on fixture provenance
  }
  const fixtureLabels = isFixture
    ? input.fixtureLabels ?? [...FIXTURE_LABELS]
    : input.fixtureLabels;

  const dedupeKey =
    input.dedupeKey ??
    makeDedupeKey({
      eventType: input.eventType,
      stageId: input.stageId,
      source: input.source,
      fingerprint: input.fingerprint ?? input.summary.slice(0, 80),
    });

  const correlationId =
    input.correlationId ??
    makeCorrelationId([input.stageId, input.runId, input.eventType]);

  return {
    eventId: makeEventId([
      input.eventType,
      input.stageId,
      input.runId,
      observedAt,
      input.summary,
    ]),
    eventType: input.eventType,
    severity: input.severity,
    stageId: input.stageId,
    runId: input.runId,
    taskId: input.taskId,
    workerId: input.workerId,
    source: input.source,
    observedAt,
    summary: scrubSecrets(input.summary),
    evidenceRef: input.evidenceRef,
    dedupeKey,
    correlationId,
    status: input.status ?? "ACTIVE",
    provenance: input.provenance,
    fixtureLabels,
  };
}

export function eventRequiresFixtureLabels(ev: MonitoringEvent): boolean {
  return ev.provenance === "FIXTURE";
}

export function eventHasFixtureLabels(ev: MonitoringEvent): boolean {
  return Boolean(
    ev.fixtureLabels?.includes("FIXTURE") ||
      ev.fixtureLabels?.includes("FIXTURE_ONLY"),
  );
}

export function isFixtureEvent(ev: MonitoringEvent): boolean {
  return (
    ev.provenance === "FIXTURE" ||
    Boolean(ev.fixtureLabels?.includes("FIXTURE"))
  );
}
