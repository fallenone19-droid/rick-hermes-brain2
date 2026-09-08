/**
 * Shared ContinuityMeta helpers for Stage 3 objects.
 */
import type { ConfidenceBand, EvidenceClass, ProvenanceRef } from "./contracts";
import { newBookId, nowIso } from "./ids";
import { makeProvenance } from "./scoring";
import type { ContinuityMeta } from "./stage3-contracts";

export function baseMeta(opts: {
  prefix: string;
  bookId: string;
  blueprintId: string;
  version?: number;
  source?: EvidenceClass;
  status?: string;
  confidence?: ConfidenceBand;
  provenance?: ProvenanceRef[];
  affectedChapters?: number[];
  affectedScenes?: string[];
  michaelDecisions?: string[];
  unknowns?: string[];
}): ContinuityMeta {
  const now = nowIso();
  return {
    id: newBookId(opts.prefix),
    bookId: opts.bookId,
    blueprintId: opts.blueprintId,
    version: opts.version ?? 1,
    createdAt: now,
    updatedAt: now,
    source: opts.source ?? "DERIVED",
    status: opts.status ?? "ACTIVE",
    confidence: opts.confidence ?? "MEDIUM",
    provenance: opts.provenance ?? [
      makeProvenance("stage3-continuity", "DERIVED"),
    ],
    affectedChapters: opts.affectedChapters ?? [],
    affectedScenes: opts.affectedScenes ?? [],
    michaelDecisions: opts.michaelDecisions ?? [],
    unknowns: opts.unknowns ?? [],
  };
}

export function touch<T extends { updatedAt: string; version: number }>(
  obj: T,
): T {
  return { ...obj, updatedAt: nowIso(), version: obj.version + 1 };
}
