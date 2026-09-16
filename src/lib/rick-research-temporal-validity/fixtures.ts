/**
 * Deterministic fixtures for Research Temporal Validity Stage 1.
 */
import {
  auditTemporalVisibility,
  classifyTemporalValidity,
  makeTemporalEvidence,
  memoryFreshnessToTemporal,
  resolveConflictingTimeEvidence,
} from "./index";

const NOW = "2026-09-15T12:00:00.000Z";
const RECENT = "2026-09-15T10:00:00.000Z";
const OLD = "2026-01-01T12:00:00.000Z";

export function temporalValidityRegressionFixtures() {
  const liveCurrent = makeTemporalEvidence({
    claimKey: "price",
    content: "10",
    sourceIdentity: "api",
    sourceTimestamp: RECENT,
    retrievedAt: NOW,
    asOf: RECENT,
    origin: "LIVE",
  });
  const fixture = makeTemporalEvidence({
    claimKey: "price",
    content: "10",
    sourceIdentity: "fixture",
    sourceTimestamp: RECENT,
    retrievedAt: NOW,
    origin: "FIXTURE",
  });
  const historical = makeTemporalEvidence({
    claimKey: "price",
    content: "8",
    sourceIdentity: "archive",
    sourceTimestamp: OLD,
    origin: "HISTORICAL",
  });
  const staleLive = makeTemporalEvidence({
    claimKey: "price",
    content: "9",
    sourceIdentity: "api",
    sourceTimestamp: OLD,
    retrievedAt: OLD,
    asOf: OLD,
    origin: "LIVE",
  });
  const unknownTs = makeTemporalEvidence({
    claimKey: "price",
    content: "?",
    sourceIdentity: "cache",
    origin: "CACHED",
  });

  return {
    liveCurrent: classifyTemporalValidity({
      evidence: liveCurrent,
      now: NOW,
      timeSensitive: true,
      highImpact: false,
    }),
    fixtureRejected: classifyTemporalValidity({
      evidence: fixture,
      now: NOW,
      timeSensitive: true,
      highImpact: false,
    }),
    historicalRejected: classifyTemporalValidity({
      evidence: historical,
      now: NOW,
      timeSensitive: true,
      highImpact: false,
    }),
    staleEscalate: classifyTemporalValidity({
      evidence: staleLive,
      now: NOW,
      timeSensitive: true,
      highImpact: true,
    }),
    unknownEscalate: classifyTemporalValidity({
      evidence: unknownTs,
      now: NOW,
      timeSensitive: true,
      highImpact: true,
    }),
    conflict: resolveConflictingTimeEvidence({
      evidences: [liveCurrent, fixture],
      highImpact: true,
    }),
    audit: auditTemporalVisibility(liveCurrent),
    memoryMap: memoryFreshnessToTemporal("STALE"),
  };
}
