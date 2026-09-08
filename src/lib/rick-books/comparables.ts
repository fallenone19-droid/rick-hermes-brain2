import type { BookComparable, ComparableType, EvidenceClass } from "./contracts";
import { newBookId, nowIso } from "./ids";
import { makeProvenance } from "./scoring";

export function makeComparable(opts: {
  title: string;
  author?: string;
  whyComparable: string;
  similarityType: ComparableType;
  differences: string;
  genreCategory?: string;
  evidenceClass?: EvidenceClass;
}): BookComparable {
  const now = nowIso();
  return {
    id: newBookId("bcmp"),
    createdAt: now,
    updatedAt: now,
    title: opts.title,
    author: opts.author,
    genreCategory: opts.genreCategory,
    whyComparable: opts.whyComparable,
    similarityType: opts.similarityType,
    differences: opts.differences,
    evidence: [
      makeProvenance(
        `comparable:${opts.title}`,
        opts.evidenceClass || "HEURISTIC",
        "High-level comparable — not a copy template",
      ),
    ],
    confidence: "LOW",
    unknowns: ["Exact sales of comparable = UNKNOWN"],
    assumptions: ["Comps guide positioning, not imitation"],
    status: "ACTIVE",
  };
}
