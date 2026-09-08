import type { BookPositioning, EvidenceClass } from "./contracts";
import { newBookId, nowIso } from "./ids";
import { makeProvenance } from "./scoring";

export function buildPositioning(opts: {
  category: string;
  promise: string;
  againstComps: string;
  uniqueWedge: string;
  evidenceClass?: EvidenceClass;
}): BookPositioning {
  const now = nowIso();
  return {
    id: newBookId("bpos"),
    createdAt: now,
    updatedAt: now,
    category: opts.category,
    promise: opts.promise,
    againstComps: opts.againstComps,
    uniqueWedge: opts.uniqueWedge,
    evidence: [
      makeProvenance("positioning", opts.evidenceClass || "DERIVED"),
    ],
    confidence: "MEDIUM",
    unknowns: [],
    assumptions: [],
    status: "ACTIVE",
  };
}
