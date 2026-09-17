/**
 * Deduplication window — collapse identical alerts within a window.
 */
import type { AlertRecord, MonitoringEvent } from "./types";
import { DEFAULT_DEDUPE_WINDOW_MS } from "./types";

export type DedupeDecision =
  | { action: "CREATE"; reason: string }
  | { action: "COLLAPSE"; reason: string; existingAlertId: string }
  | { action: "ESCALATE"; reason: string; existingAlertId: string }
  | { action: "SUPPRESS_COOLDOWN"; reason: string; existingAlertId: string }
  | { action: "RATE_LIMIT"; reason: string; existingAlertId?: string };

export function withinDedupeWindow(
  lastSeenAt: string,
  nowMs: number,
  windowMs = DEFAULT_DEDUPE_WINDOW_MS,
): boolean {
  const t = Date.parse(lastSeenAt);
  if (!Number.isFinite(t)) return false;
  return nowMs - t <= windowMs;
}

export function decideDedupe(opts: {
  event: MonitoringEvent;
  existing: AlertRecord | undefined;
  nowMs?: number;
  windowMs?: number;
  rateLimitCount?: number;
  rateLimitMax?: number;
}): DedupeDecision {
  const nowMs = opts.nowMs ?? Date.now();
  const windowMs = opts.windowMs ?? DEFAULT_DEDUPE_WINDOW_MS;
  const existing = opts.existing;

  if (!existing || existing.state === "RESOLVED") {
    return { action: "CREATE", reason: "no_open_alert" };
  }

  if (existing.cooldownUntil) {
    const until = Date.parse(existing.cooldownUntil);
    if (Number.isFinite(until) && nowMs < until) {
      return {
        action: "SUPPRESS_COOLDOWN",
        reason: "in_cooldown",
        existingAlertId: existing.alertId,
      };
    }
  }

  if (
    opts.rateLimitMax != null &&
    opts.rateLimitCount != null &&
    opts.rateLimitCount >= opts.rateLimitMax
  ) {
    return {
      action: "RATE_LIMIT",
      reason: "rate_limit_exceeded",
      existingAlertId: existing.alertId,
    };
  }

  if (!withinDedupeWindow(existing.lastSeenAt, nowMs, windowMs)) {
    // Outside window — treat as state-change / new occurrence if severity changed
    if (existing.severity !== opts.event.severity) {
      return {
        action: "ESCALATE",
        reason: "severity_state_change_outside_window",
        existingAlertId: existing.alertId,
      };
    }
    return { action: "CREATE", reason: "outside_dedupe_window" };
  }

  if (existing.severity !== opts.event.severity) {
    return {
      action: "ESCALATE",
      reason: "severity_state_change",
      existingAlertId: existing.alertId,
    };
  }

  return {
    action: "COLLAPSE",
    reason: "within_dedupe_window",
    existingAlertId: existing.alertId,
  };
}
