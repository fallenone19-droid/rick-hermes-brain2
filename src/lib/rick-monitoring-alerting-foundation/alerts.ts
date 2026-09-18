/**
 * Alert create/update with dedupe collapse, count increment, resolution,
 * cooldown, rate limit. Bounded queue. No infinite recursion.
 */
import { createHash } from "node:crypto";
import type { AlertRecord, AlertState, MonitoringEvent, MonitoringSeverity } from "./types";
import {
  DEFAULT_ALERT_QUEUE_BOUND,
  DEFAULT_COOLDOWN_MS,
  DEFAULT_DEDUPE_WINDOW_MS,
  DEFAULT_RATE_LIMIT_PER_WINDOW,
} from "./types";
import { decideDedupe } from "./dedupe";
import { maxSeverity } from "./severity";
import { isFixtureEvent } from "./events";

export type AlertStore = {
  alerts: AlertRecord[];
  /** Per-dedupeKey notification counts in current window */
  notifyCounts: Map<string, number>;
  bound: number;
  dedupeWindowMs: number;
  cooldownMs: number;
  rateLimitPerWindow: number;
  /** Recursion guard */
  processingDepth: number;
};

export function createAlertStore(opts?: {
  bound?: number;
  dedupeWindowMs?: number;
  cooldownMs?: number;
  rateLimitPerWindow?: number;
}): AlertStore {
  return {
    alerts: [],
    notifyCounts: new Map(),
    bound: opts?.bound ?? DEFAULT_ALERT_QUEUE_BOUND,
    dedupeWindowMs: opts?.dedupeWindowMs ?? DEFAULT_DEDUPE_WINDOW_MS,
    cooldownMs: opts?.cooldownMs ?? DEFAULT_COOLDOWN_MS,
    rateLimitPerWindow:
      opts?.rateLimitPerWindow ?? DEFAULT_RATE_LIMIT_PER_WINDOW,
    processingDepth: 0,
  };
}

function makeAlertId(parts: string[]): string {
  return (
    "alrt_" +
    createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 12)
  );
}

function findOpenByDedupe(
  store: AlertStore,
  dedupeKey: string,
): AlertRecord | undefined {
  return store.alerts.find(
    (a) =>
      a.dedupeKey === dedupeKey &&
      (a.state === "OPEN" ||
        a.state === "ACKNOWLEDGED" ||
        a.state === "SUPPRESSED" ||
        a.state === "RATE_LIMITED"),
  );
}

/** Resolved alerts still inside cooldown window participate in dedupe. */
function findCooldownByDedupe(
  store: AlertStore,
  dedupeKey: string,
  nowMs: number,
): AlertRecord | undefined {
  return store.alerts.find((a) => {
    if (a.dedupeKey !== dedupeKey) return false;
    if (a.state !== "RESOLVED" || !a.cooldownUntil) return false;
    const until = Date.parse(a.cooldownUntil);
    return Number.isFinite(until) && nowMs < until;
  });
}

function trimBound(store: AlertStore): void {
  if (store.alerts.length > store.bound) {
    store.alerts = store.alerts.slice(0, store.bound);
  }
}

export type IngestResult = {
  alert: AlertRecord;
  action:
    | "CREATE"
    | "COLLAPSE"
    | "ESCALATE"
    | "SUPPRESS_COOLDOWN"
    | "RATE_LIMIT"
    | "RECURSION_GUARD";
  notificationSuggested: boolean;
};

/**
 * Ingest an event into the alert store.
 * Recursion depth capped at 1 processing level — nested ingest returns guard.
 */
export function ingestEventToAlerts(
  store: AlertStore,
  event: MonitoringEvent,
  nowMs = Date.now(),
): IngestResult {
  if (store.processingDepth > 0) {
    const stub: AlertRecord = {
      alertId: makeAlertId(["recursion", event.eventId]),
      dedupeKey: event.dedupeKey,
      eventType: event.eventType,
      severity: event.severity,
      state: "SUPPRESSED",
      count: 0,
      firstSeenAt: event.observedAt,
      lastSeenAt: event.observedAt,
      summary: "recursion_guard",
      correlationId: event.correlationId,
      stageId: event.stageId,
      runId: event.runId,
      provenance: event.provenance,
      fixtureLabels: event.fixtureLabels,
    };
    return {
      alert: stub,
      action: "RECURSION_GUARD",
      notificationSuggested: false,
    };
  }

  store.processingDepth += 1;
  try {
    const cooling = findCooldownByDedupe(store, event.dedupeKey, nowMs);
    if (cooling) {
      cooling.count += 1;
      cooling.lastSeenAt = event.observedAt;
      cooling.state = "SUPPRESSED";
      return {
        alert: cooling,
        action: "SUPPRESS_COOLDOWN",
        notificationSuggested: false,
      };
    }

    const existing = findOpenByDedupe(store, event.dedupeKey);
    const rateCount = store.notifyCounts.get(event.dedupeKey) ?? 0;
    const decision = decideDedupe({
      event,
      existing,
      nowMs,
      windowMs: store.dedupeWindowMs,
      rateLimitCount: rateCount,
      rateLimitMax: store.rateLimitPerWindow,
    });

    if (decision.action === "CREATE") {
      const alert: AlertRecord = {
        alertId: makeAlertId([
          event.dedupeKey,
          event.observedAt,
          event.eventId,
        ]),
        dedupeKey: event.dedupeKey,
        eventType: event.eventType,
        severity: event.severity,
        state: "OPEN",
        count: 1,
        firstSeenAt: event.observedAt,
        lastSeenAt: event.observedAt,
        summary: event.summary,
        correlationId: event.correlationId,
        stageId: event.stageId,
        runId: event.runId,
        provenance: event.provenance,
        fixtureLabels: isFixtureEvent(event)
          ? event.fixtureLabels
          : event.fixtureLabels,
      };
      store.alerts.unshift(alert);
      trimBound(store);
      return { alert, action: "CREATE", notificationSuggested: true };
    }

    const target = existing!;
    if (decision.action === "COLLAPSE") {
      target.count += 1;
      target.lastSeenAt = event.observedAt;
      target.summary = event.summary;
      return {
        alert: target,
        action: "COLLAPSE",
        notificationSuggested: false,
      };
    }

    if (decision.action === "ESCALATE") {
      target.severity = maxSeverity(target.severity, event.severity);
      target.count += 1;
      target.lastSeenAt = event.observedAt;
      target.summary = event.summary;
      target.state = "OPEN";
      return {
        alert: target,
        action: "ESCALATE",
        notificationSuggested: true,
      };
    }

    if (decision.action === "SUPPRESS_COOLDOWN") {
      target.count += 1;
      target.lastSeenAt = event.observedAt;
      target.state = "SUPPRESSED";
      return {
        alert: target,
        action: "SUPPRESS_COOLDOWN",
        notificationSuggested: false,
      };
    }

    // RATE_LIMIT
    target.count += 1;
    target.lastSeenAt = event.observedAt;
    target.state = "RATE_LIMITED";
    return {
      alert: target,
      action: "RATE_LIMIT",
      notificationSuggested: false,
    };
  } finally {
    store.processingDepth -= 1;
  }
}

export function resolveAlert(
  store: AlertStore,
  alertId: string,
  resolutionEventId: string,
  nowIso = new Date().toISOString(),
): AlertRecord | undefined {
  const alert = store.alerts.find((a) => a.alertId === alertId);
  if (!alert) return undefined;
  alert.state = "RESOLVED";
  alert.resolvedAt = nowIso;
  alert.resolutionEventId = resolutionEventId;
  alert.cooldownUntil = new Date(
    Date.parse(nowIso) + store.cooldownMs,
  ).toISOString();
  return alert;
}

export function acknowledgeAlert(
  store: AlertStore,
  alertId: string,
): AlertRecord | undefined {
  const alert = store.alerts.find((a) => a.alertId === alertId);
  if (!alert || alert.state === "RESOLVED") return undefined;
  alert.state = "ACKNOWLEDGED";
  return alert;
}

export function markNotified(
  store: AlertStore,
  alertId: string,
  nowIso = new Date().toISOString(),
): void {
  const alert = store.alerts.find((a) => a.alertId === alertId);
  if (!alert) return;
  alert.lastNotifiedAt = nowIso;
  const n = store.notifyCounts.get(alert.dedupeKey) ?? 0;
  store.notifyCounts.set(alert.dedupeKey, n + 1);
}

export function listOpenAlerts(store: AlertStore): AlertRecord[] {
  return store.alerts.filter(
    (a) => a.state === "OPEN" || a.state === "ACKNOWLEDGED",
  );
}

export function alertStateIsTerminal(state: AlertState): boolean {
  return state === "RESOLVED";
}

export function severityAloneOpensAlertAuthority(
  _severity: MonitoringSeverity,
): false {
  void _severity;
  return false;
}
