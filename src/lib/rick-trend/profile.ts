/**
 * Build TrendProfile from observations + analysis.
 */
import { newResearchId, nowIso } from "@/lib/rick-research/ids";
import type { TrendObservation, TrendProfile, TrendPeriod, TrendAnalysisKind } from "./types";
import {
  summarizeChannels,
  synthesizeDirection,
  synthesizeMomentum,
  synthesizeDurability,
  assessCompetitionDensity,
  assessConfidence,
  computeVelocity,
  detectEventSpike,
} from "./analyze";
import { assessTrendReadiness, isStaleForCurrentTrend } from "./gate";
import { dedupeByIndependenceKey } from "./independence";

export function buildTrendProfile(opts: {
  topicName: string;
  topicId?: string;
  period: TrendPeriod;
  observations: TrendObservation[];
  researchRunIds: string[];
  conflictingEvidenceIds?: string[];
  mode: "live" | "fixture" | "mixed";
  analysisKind?: TrendAnalysisKind;
  forceInsufficient?: boolean;
}): TrendProfile {
  const observations = dedupeByIndependenceKey(opts.observations);
  const channels = summarizeChannels(observations);
  const velocities = computeVelocity(observations);
  let direction = opts.forceInsufficient
    ? ("INSUFFICIENT_EVIDENCE" as const)
    : synthesizeDirection(channels, observations);

  const spike = detectEventSpike(observations);
  const warnings: string[] = [];
  if (spike && (direction === "RISING" || direction === "EMERGING")) {
    warnings.push(
      "EVENT_SPIKE detected — single-period concentration; not treated as durable trend alone",
    );
    if (observations.filter((o) => o.timeBucket).length <= 2) {
      direction = "INSUFFICIENT_EVIDENCE";
      warnings.push("INSUFFICIENT_FOR_DURABLE_TREND after spike check");
    }
  }

  // Qualitative-only: never invent growth %
  const evidenceBasis = velocities.length
    ? observations.some((o) => !o.metric || o.metric.basis === "QUALITATIVE")
      ? ("MIXED" as const)
      : ("QUANTITATIVE" as const)
    : ("QUALITATIVE" as const);

  if (evidenceBasis === "QUALITATIVE" && velocities.length) {
    // shouldn't happen
  }

  const momentum = synthesizeMomentum(direction, velocities, channels);
  const durability = synthesizeDurability(direction, observations);
  const competitionDensity = assessCompetitionDensity(observations);

  const newest = observations
    .map((o) => o.publishedAt ?? o.eventDate ?? o.retrievedAt)
    .filter(Boolean)
    .sort()
    .at(-1);
  const stale = isStaleForCurrentTrend({ newestObservationIso: newest });
  if (stale) warnings.push("REFRESH_REQUIRED — newest dated evidence is stale for current trend");

  const datedWindows = new Set(
    observations.map((o) => o.timeBucket).filter(Boolean),
  );
  const confidence = assessConfidence({
    observations,
    channels,
    direction,
    hasConflict: (opts.conflictingEvidenceIds?.length ?? 0) > 0,
    freshCount: observations.filter((o) => o.dataKind === "LIVE").length,
    windowCount: datedWindows.size,
  });

  const readiness = assessTrendReadiness({
    direction,
    observations,
    channels,
    conflictingEvidenceIds: opts.conflictingEvidenceIds ?? [],
    period: opts.period,
    warnings,
    stale,
  });

  const supportingEvidenceIds = [
    ...new Set(observations.map((o) => o.evidenceId)),
  ];
  const claimIds = [
    ...new Set(
      observations.map((o) => o.claimId).filter((x): x is string => Boolean(x)),
    ),
  ];

  const limitations: string[] = [
    "Search result counts are never used as trend strength",
    "General-web evidence is not marketplace-native analytics",
    ...warnings,
  ];
  if (evidenceBasis === "QUALITATIVE") {
    limitations.push(
      "Evidence is qualitative — no numeric growth rate or fake percentage is reported",
    );
  }
  if (opts.mode === "fixture") {
    limitations.push("FIXTURE mode — not current market trend");
  }

  const unknowns: string[] = [];
  if (competitionDensity === "UNKNOWN") unknowns.push("competition density");
  if (!velocities.length) unknowns.push("comparable quantitative time series");
  if (channels.every((c) => c.family !== "MARKETPLACE_ACTIVITY_PROXY")) {
    unknowns.push("marketplace-native sales/search metrics");
  }

  const now = nowIso();
  return {
    id: newResearchId("trend"),
    topicId: opts.topicId ?? newResearchId("topic"),
    topicName: opts.topicName,
    analysisKind: opts.analysisKind ?? "TREND",
    direction,
    momentum,
    durability,
    confidence,
    readiness,
    evidenceBasis,
    period: opts.period,
    competitionDensity,
    channels,
    observations,
    supportingEvidenceIds,
    conflictingEvidenceIds: opts.conflictingEvidenceIds ?? [],
    claimIds,
    researchRunIds: opts.researchRunIds,
    velocities,
    limitations,
    unknowns,
    whatWouldInvalidate: [
      "Independent sources reverse direction across the next comparable window",
      "Official/policy data contradicts qualitative media momentum",
      "Fresh live research fails to reproduce supporting signals",
    ],
    createdAt: now,
    updatedAt: now,
    mode: opts.mode,
    warnings,
  };
}

export function formatTrendProfile(profile: TrendProfile): string {
  const lines = [
    `Trend: ${profile.topicName}`,
    `Kind: ${profile.analysisKind} · Direction: ${profile.direction} · Momentum: ${profile.momentum}`,
    `Confidence: ${profile.confidence} · Readiness: ${profile.readiness} · Basis: ${profile.evidenceBasis}`,
    `Period: ${profile.period.label}`,
    `Competition density: ${profile.competitionDensity}`,
    `Channels:`,
    ...profile.channels.map(
      (c) =>
        `  - ${c.family}: ${c.direction} (${c.basis}) — ${c.note}`,
    ),
    profile.velocities.length
      ? `Velocities:\n${profile.velocities
          .map(
            (v) =>
              `  - ${v.metricName} ${v.fromValue}→${v.toValue} ${v.unit} (Δ ${v.delta}${
                v.relativeChange != null
                  ? `, rel ${(v.relativeChange * 100).toFixed(1)}%`
                  : ""
              })`,
          )
          .join("\n")}`
      : "Velocities: none (no comparable numeric series)",
    `Limitations:`,
    ...profile.limitations.map((l) => `  - ${l}`),
    `Unknowns: ${profile.unknowns.join(", ") || "none listed"}`,
    `ResearchRuns: ${profile.researchRunIds.join(", ") || "none"}`,
    `STRONG TREND ≠ VALIDATED BUSINESS`,
  ];
  return lines.join("\n");
}
