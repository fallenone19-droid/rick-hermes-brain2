/**
 * Health summary — distinguish OBSERVED/INFERRED/STALE/UNKNOWN/FIXTURE.
 * Fixture healthy NEVER certifies live healthy.
 * Missing evidence → UNKNOWN (not HEALTHY).
 */
import type {
  FixtureLabel,
  HealthComponent,
  HealthLevel,
  HealthSummary,
  MonitoringProvenance,
} from "./types";
import { FIXTURE_LABELS } from "./types";

export type HealthComponentInput = {
  componentId: string;
  label: string;
  level?: HealthLevel;
  provenance: MonitoringProvenance;
  evidenceRef?: string;
  observedAt?: string;
  summary: string;
  fixtureLabels?: FixtureLabel[];
};

function normalizeComponent(input: HealthComponentInput): HealthComponent {
  const missingEvidence = !input.evidenceRef;
  let level: HealthLevel =
    input.level ??
    (input.provenance === "FIXTURE"
      ? "FIXTURE_HEALTHY"
      : missingEvidence
        ? "UNKNOWN"
        : "HEALTHY");

  // Missing evidence must never be HEALTHY
  if (missingEvidence && (level === "HEALTHY" || level === "FIXTURE_HEALTHY")) {
    level = input.provenance === "FIXTURE" ? "UNKNOWN" : "UNKNOWN";
  }

  // STALE provenance forces non-healthy live levels
  if (input.provenance === "STALE" && level === "HEALTHY") {
    level = "UNKNOWN";
  }
  if (input.provenance === "UNKNOWN" && level === "HEALTHY") {
    level = "UNKNOWN";
  }

  const fixtureLabels =
    input.provenance === "FIXTURE"
      ? input.fixtureLabels ?? [...FIXTURE_LABELS]
      : input.fixtureLabels;

  return {
    componentId: input.componentId,
    label: input.label,
    level,
    provenance: input.provenance,
    evidenceRef: input.evidenceRef,
    observedAt: input.observedAt,
    summary: input.summary,
    fixtureLabels,
  };
}

function rankLevel(level: HealthLevel): number {
  switch (level) {
    case "UNHEALTHY":
      return 5;
    case "DEGRADED":
    case "FIXTURE_DEGRADED":
      return 4;
    case "UNKNOWN":
      return 3;
    case "FIXTURE_HEALTHY":
      return 2;
    case "HEALTHY":
      return 1;
    default:
      return 3;
  }
}

function worstLevel(levels: HealthLevel[]): HealthLevel {
  if (levels.length === 0) return "UNKNOWN";
  return levels.reduce((a, b) => (rankLevel(a) >= rankLevel(b) ? a : b));
}

function dominantProvenance(
  components: HealthComponent[],
): MonitoringProvenance {
  if (components.every((c) => c.provenance === "FIXTURE")) return "FIXTURE";
  if (components.some((c) => c.provenance === "OBSERVED")) return "OBSERVED";
  if (components.some((c) => c.provenance === "INFERRED")) return "INFERRED";
  if (components.some((c) => c.provenance === "STALE")) return "STALE";
  if (components.some((c) => c.provenance === "FIXTURE")) return "FIXTURE";
  return "UNKNOWN";
}

/**
 * Fixture HEALTHY/FIXTURE_HEALTHY never upgrades overall live HEALTHY certification.
 */
export function fixtureHealthyCertifiesLiveHealthy(): false {
  return false;
}

export function summarizeHealth(opts: {
  components: HealthComponentInput[];
  generatedAt?: string;
  notes?: string[];
}): HealthSummary {
  const components = opts.components.map(normalizeComponent);
  const provenance = dominantProvenance(components);
  let overall = worstLevel(components.map((c) => c.level));

  // If any component is fixture-only and overall would be HEALTHY from fixture,
  // keep FIXTURE_HEALTHY rather than live HEALTHY.
  if (
    provenance === "FIXTURE" &&
    (overall === "HEALTHY" || overall === "FIXTURE_HEALTHY")
  ) {
    overall = "FIXTURE_HEALTHY";
  }

  // Empty components → UNKNOWN
  if (components.length === 0) {
    overall = "UNKNOWN";
  }

  return {
    overall,
    provenance: components.length === 0 ? "UNKNOWN" : provenance,
    components,
    liveHealthyCertified: false,
    fixtureHealthyCertifiesLive: false,
    generatedAt: opts.generatedAt ?? new Date().toISOString(),
    notes: [
      ...(opts.notes ?? []),
      "fixture_healthy_never_certifies_live",
      "missing_evidence_is_UNKNOWN_not_HEALTHY",
    ],
  };
}

/** Explicit: overall FIXTURE_HEALTHY does not mean live HEALTHY. */
export function liveHealthFromFixtureSummary(
  summary: HealthSummary,
): "HEALTHY" | "NOT_CERTIFIED" {
  if (
    summary.provenance === "FIXTURE" ||
    summary.overall === "FIXTURE_HEALTHY" ||
    summary.overall === "FIXTURE_DEGRADED" ||
    summary.components.some((c) => c.provenance === "FIXTURE")
  ) {
    return "NOT_CERTIFIED";
  }
  if (summary.overall === "HEALTHY" && summary.provenance === "OBSERVED") {
    return "HEALTHY";
  }
  return "NOT_CERTIFIED";
}
