/**
 * Severity helpers — ordering and comparison only.
 * Severity never grants action authority (see authority-boundary).
 */
import type { MonitoringSeverity } from "./types";

export const SEVERITY_RANK: Record<MonitoringSeverity, number> = {
  INFO: 1,
  NOTICE: 2,
  WARNING: 3,
  ERROR: 4,
  CRITICAL: 5,
};

export const ALL_SEVERITIES: MonitoringSeverity[] = [
  "INFO",
  "NOTICE",
  "WARNING",
  "ERROR",
  "CRITICAL",
];

export function severityRank(s: MonitoringSeverity): number {
  return SEVERITY_RANK[s];
}

export function isHigherSeverity(
  a: MonitoringSeverity,
  b: MonitoringSeverity,
): boolean {
  return SEVERITY_RANK[a] > SEVERITY_RANK[b];
}

export function maxSeverity(
  a: MonitoringSeverity,
  b: MonitoringSeverity,
): MonitoringSeverity {
  return SEVERITY_RANK[a] >= SEVERITY_RANK[b] ? a : b;
}

/** Severity alone never authorizes consequential action. */
export function severityGrantsActionAuthority(
  _severity: MonitoringSeverity,
): false {
  void _severity;
  return false;
}
