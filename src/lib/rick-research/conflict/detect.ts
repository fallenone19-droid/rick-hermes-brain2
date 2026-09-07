/**
 * Stage 12 — conflict detection (separate from resolution).
 * Deterministic baseline — no invented claims/evidence.
 */
import type {
  ConflictSeverity,
  ConflictType,
  ResearchClaim,
  ResearchConflict,
  ResearchEvidence,
  ResearchMode,
  SourceCredibilityAssessment,
} from "@/lib/rick-research/types";
import { normalizeResearchConflict } from "@/lib/rick-research/normalize";
import { nowIso } from "@/lib/rick-research/ids";
import {
  compareClaims,
  inferConflictType,
  valuesDisagree,
  extractScopeHints,
} from "@/lib/rick-research/conflict/compare";
import { classifySource, isCommunityClass } from "@/lib/rick-research/source-classify";

export type ConflictContext = {
  runId: string;
  mode?: ResearchMode;
  evidence?: ResearchEvidence[];
  sourceCredibility?: SourceCredibilityAssessment[];
  /** Exclude fixture claims from live conflict detection when mode=live. */
  allowFixture?: boolean;
};

function severityFor(type: ConflictType): ConflictSeverity {
  if (type === "PRICE" || type === "POLICY" || type === "NUMERIC") return "HIGH";
  if (type === "FORECAST" || type === "FEATURE" || type === "DATE") return "MEDIUM";
  return "LOW";
}

function evidenceForClaim(
  claim: ResearchClaim,
  byId: Map<string, ResearchEvidence>,
): ResearchEvidence | undefined {
  for (const id of claim.evidenceIds) {
    const e = byId.get(id);
    if (e) return e;
  }
  return undefined;
}

function isOpinionSentiment(claim: ResearchClaim): boolean {
  return (
    claim.category === "OPINION" ||
    /\b(love|hate|like|dislike|frustrat|awesome|terrible)\b/i.test(claim.text)
  );
}

export type ConflictDetector = {
  detect(claims: ResearchClaim[], context: ConflictContext): ResearchConflict[];
};

/**
 * Detect pairwise/cluster conflicts among claims.
 * Does not resolve — status starts as DETECTED or NOT_ACTUALLY_CONFLICTING.
 */
export function detectConflicts(
  claims: ResearchClaim[],
  context: ConflictContext,
): ResearchConflict[] {
  const evidenceById = new Map(
    (context.evidence ?? []).map((e) => [e.id, e]),
  );
  const mode = context.mode ?? "live";
  const allowFixture = context.allowFixture === true || mode === "fixture" || mode === "mixed";

  const usable = claims.filter((c) => {
    if (!c.evidenceIds?.length) return false;
    if (allowFixture) return true;
    const ev = evidenceForClaim(c, evidenceById);
    if (ev?.dataKind === "FIXTURE") return false;
    return true;
  });

  const out: ResearchConflict[] = [];
  const seenPairs = new Set<string>();

  for (let i = 0; i < usable.length; i++) {
    for (let j = i + 1; j < usable.length; j++) {
      const a = usable[i]!;
      const b = usable[j]!;
      if (a.id === b.id) continue;
      if (a.text.trim().toLowerCase() === b.text.trim().toLowerCase()) continue;

      const pairKey = [a.id, b.id].sort().join(":");
      if (seenPairs.has(pairKey)) continue;

      const comparison = compareClaims(a, b);
      if (!comparison.sameSubject) continue;
      if (!valuesDisagree(a, b) && comparison.comparable) continue;

      // Community sentiment variation — not a factual conflict
      if (isOpinionSentiment(a) && isOpinionSentiment(b)) {
        const evA = evidenceForClaim(a, evidenceById);
        const evB = evidenceForClaim(b, evidenceById);
        const classA = evA ? classifySource(evA) : "UNKNOWN";
        const classB = evB ? classifySource(evB) : "UNKNOWN";
        if (isCommunityClass(classA) || isCommunityClass(classB) || a.category === "OPINION") {
          seenPairs.add(pairKey);
          out.push(
            normalizeResearchConflict({
              runId: context.runId,
              claimAId: a.id,
              claimBId: b.id,
              claimIds: [a.id, b.id],
              evidenceIds: [...new Set([...a.evidenceIds, ...b.evidenceIds])],
              subject: a.subject ?? b.subject,
              category: a.category ?? b.category,
              conflictType: "SEMANTIC",
              description: `Sentiment/experience variation: "${a.text}" vs "${b.text}"`,
              status: "NOT_ACTUALLY_CONFLICTING",
              severity: "LOW",
              warnings: [
                "Community/opinion variation — not forced into factual resolution",
              ],
              createdAt: nowIso(),
              updatedAt: nowIso(),
            }),
          );
          continue;
        }
      }

      const type = inferConflictType(a, b, comparison);
      const hintsA = extractScopeHints(a.text);
      const hintsB = extractScopeHints(b.text);

      // Explicit non-conflicts from scope
      if (!comparison.comparable) {
        seenPairs.add(pairKey);
        out.push(
          normalizeResearchConflict({
            runId: context.runId,
            claimAId: a.id,
            claimBId: b.id,
            claimIds: [a.id, b.id],
            evidenceIds: [...new Set([...a.evidenceIds, ...b.evidenceIds])],
            subject: a.subject ?? b.subject,
            category: a.category ?? b.category,
            conflictType: type === "UNKNOWN" ? "SCOPE" : type,
            description: `Apparent difference but not comparable: "${a.text}" vs "${b.text}"`,
            status: "NOT_ACTUALLY_CONFLICTING",
            severity: severityFor(type),
            warnings: comparison.warnings,
            createdAt: nowIso(),
            updatedAt: nowIso(),
          }),
        );
        continue;
      }

      // Temporal year difference with same subject → TEMPORAL candidate
      if (
        hintsA.timeframe &&
        hintsB.timeframe &&
        hintsA.timeframe !== hintsB.timeframe &&
        valuesDisagree(a, b)
      ) {
        seenPairs.add(pairKey);
        out.push(
          normalizeResearchConflict({
            runId: context.runId,
            claimAId: a.id,
            claimBId: b.id,
            claimIds: [a.id, b.id],
            evidenceIds: [...new Set([...a.evidenceIds, ...b.evidenceIds])],
            subject: a.subject ?? b.subject,
            category: a.category ?? b.category,
            conflictType: "TEMPORAL",
            description: `Temporal difference (${hintsA.timeframe} vs ${hintsB.timeframe}): "${a.text}" vs "${b.text}"`,
            status: "DETECTED",
            severity: severityFor("TEMPORAL"),
            warnings: comparison.warnings,
            createdAt: nowIso(),
            updatedAt: nowIso(),
          }),
        );
        continue;
      }

      if (!valuesDisagree(a, b)) continue;

      seenPairs.add(pairKey);
      const weak =
        (a.metadata?.searchSnippet || b.metadata?.searchSnippet) &&
        !(evidenceForClaim(a, evidenceById)?.metadata?.evidenceKind === "PAGE_CONTENT" ||
          evidenceForClaim(b, evidenceById)?.metadata?.evidenceKind === "PAGE_CONTENT");

      out.push(
        normalizeResearchConflict({
          runId: context.runId,
          claimAId: a.id,
          claimBId: b.id,
          claimIds: [a.id, b.id],
          evidenceIds: [...new Set([...a.evidenceIds, ...b.evidenceIds])],
          subject: a.subject ?? b.subject,
          category: a.category ?? b.category,
          conflictType: type,
          description: `Conflict (${type}): "${a.text}" vs "${b.text}"`,
          status: weak ? "INSUFFICIENT_EVIDENCE" : "DETECTED",
          severity: severityFor(type),
          warnings: [
            ...comparison.warnings,
            ...(weak
              ? ["Support is search-snippet-only — weak conflict evidence"]
              : []),
          ],
          createdAt: nowIso(),
          updatedAt: nowIso(),
        }),
      );
    }
  }

  return clusterConflicts(out);
}

/** Merge pairwise conflicts that share subject into larger claimIds clusters. */
function clusterConflicts(conflicts: ResearchConflict[]): ResearchConflict[] {
  // Keep pairwise for clarity; enrich claimIds when multiple pairs share subject
  const bySubject = new Map<string, ResearchConflict[]>();
  for (const c of conflicts) {
    const key = `${c.subject ?? c.description.slice(0, 40)}|${c.conflictType}`;
    const list = bySubject.get(key) ?? [];
    list.push(c);
    bySubject.set(key, list);
  }
  const result: ResearchConflict[] = [];
  for (const group of bySubject.values()) {
    if (group.length === 1) {
      result.push(group[0]!);
      continue;
    }
    const claimIds = [...new Set(group.flatMap((g) => g.claimIds ?? [g.claimAId, g.claimBId]))];
    const evidenceIds = [
      ...new Set(group.flatMap((g) => g.evidenceIds ?? [])),
    ];
    // Keep first as cluster representative; still emit pairs for tests
    for (const g of group) {
      result.push({
        ...g,
        claimIds,
        evidenceIds: evidenceIds.length ? evidenceIds : g.evidenceIds,
      });
    }
  }
  return result;
}

export const conflictDetector: ConflictDetector = {
  detect: detectConflicts,
};
