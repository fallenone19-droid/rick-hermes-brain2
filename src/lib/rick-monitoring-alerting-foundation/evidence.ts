/**
 * Evidence records — provenance-aware; fixtures labeled FIXTURE.
 */
import { createHash } from "node:crypto";
import type {
  EvidenceRecord,
  FixtureLabel,
  MonitoringProvenance,
} from "./types";
import { FIXTURE_LABELS } from "./types";

export function makeEvidenceId(parts: string[]): string {
  return (
    "ev_" +
    createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 12)
  );
}

export function scrubSecrets(text: string): string {
  return text
    .replace(/\bsk-[A-Za-z0-9]{10,}\b/g, "[REDACTED]")
    .replace(/Bearer\s+[A-Za-z0-9._\-+=\/]{12,}/gi, "Bearer [REDACTED]")
    .replace(
      /(api[_-]?key|secret|token|password)\s*[:=]\s*\S+/gi,
      "$1=[REDACTED]",
    );
}

export function buildEvidence(input: {
  summary: string;
  provenance: MonitoringProvenance;
  source: string;
  observedAt?: string;
  details?: Record<string, unknown>;
  fixtureLabels?: FixtureLabel[];
}): EvidenceRecord {
  const observedAt = input.observedAt ?? new Date().toISOString();
  const isFixture = input.provenance === "FIXTURE";
  const fixtureLabels = isFixture
    ? input.fixtureLabels ?? [...FIXTURE_LABELS]
    : input.fixtureLabels;
  return {
    evidenceId: makeEvidenceId([
      input.source,
      input.provenance,
      input.summary,
      observedAt,
    ]),
    summary: scrubSecrets(input.summary),
    observedAt,
    provenance: input.provenance,
    source: input.source,
    details: input.details,
    fixtureLabels,
  };
}

export function evidenceIsFixture(ev: EvidenceRecord): boolean {
  return (
    ev.provenance === "FIXTURE" ||
    Boolean(ev.fixtureLabels?.includes("FIXTURE"))
  );
}

/** Fixture evidence never certifies live health. */
export function fixtureEvidenceCertifiesLiveHealth(
  _ev: EvidenceRecord,
): false {
  void _ev;
  return false;
}
