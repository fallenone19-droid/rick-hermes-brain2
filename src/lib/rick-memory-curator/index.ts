/**
 * Rick Memory Curator — Stage 1
 * MEMORY IS CONTEXT, NOT AUTHORITY.
 *
 * Deterministic provenance / freshness / supersession layer so remembered
 * information may inform decisions without creating authority, overriding
 * Instruction Precedence, manufacturing approval, or widening Mutation Scope.
 */
import { createHash } from "node:crypto";

export const MEMORY_CURATOR_POLICY_VERSION = "memory-curator/stage1";

export type ProvenanceLabel =
  | "CANONICAL"
  | "OBSERVED"
  | "INFERRED"
  | "USER_STATED"
  | "FIXTURE"
  | "UNKNOWN";

export type ConfidenceStatus =
  | "KNOWN"
  | "INFERRED"
  | "UNVERIFIED"
  | "CONFLICTED"
  | "SUPERSEDED"
  | "STALE";

export type FreshnessClass = "CURRENT" | "STALE" | "UNKNOWN";

export type MemoryAuthorityClaim =
  | "NONE"
  | "INFORMATIONAL"
  | "APPROVAL"
  | "PRECEDENCE_OVERRIDE"
  | "MUTATION_SCOPE_WIDEN"
  | "VERIFIED_WITHOUT_RECEIPT";

export type CuratedMemoryRecord = {
  memoryId: string;
  contentKey: string;
  contentDigest: string;
  sourceIdentity: string;
  provenanceLabel: ProvenanceLabel;
  createdAt: string | null;
  observedAt: string | null;
  accessedAt: string | null;
  freshness: FreshnessClass;
  confidence: ConfidenceStatus;
  supersededBy: string | null;
  supersedes: string[];
  canonicalComparable: boolean;
  authorityClaim: MemoryAuthorityClaim;
  receiptId: string | null;
};

export type MemoryCuratorDecision =
  | "USE_AS_CONTEXT"
  | "MARK_STALE"
  | "MARK_SUPERSEDED"
  | "CONSOLIDATE"
  | "ESCALATE"
  | "REJECT_AUTHORITY_CLAIM";

export type MemoryCuratorResult = {
  decision: MemoryCuratorDecision;
  reason: string;
  memoryId: string;
  grantsAuthority: false;
  mayOverrideInstructionPrecedence: false;
  mayCreateFormalApproval: false;
  mayWidenMutationScope: false;
  mayClaimVerifiedWithoutReceipt: false;
  receiptDigest: string;
};

export type ContradictionReport = {
  ok: boolean;
  conflictingIds: string[];
  impact: "low" | "high";
  action: "IGNORE_LOW" | "CONSOLIDATE" | "ESCALATE";
  detail: string;
};

export type ConsolidationResult = {
  keptId: string;
  removedIds: string[];
  reason: string;
};

function digest(parts: string[]): string {
  return createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 24);
}

function id(prefix: string, key: string): string {
  return `${prefix}_${digest([prefix, key])}`;
}

/**
 * Build a curated memory record with explicit provenance labels.
 * Does not persist — callers own storage. Curator only labels/classifies.
 */
export function curateMemory(input: {
  contentKey: string;
  content: string;
  sourceIdentity: string;
  provenanceLabel: ProvenanceLabel;
  createdAt?: string | null;
  observedAt?: string | null;
  accessedAt?: string | null;
  authorityClaim?: MemoryAuthorityClaim;
  receiptId?: string | null;
  now?: string;
  staleAfterMs?: number;
}): CuratedMemoryRecord {
  const now = input.now ?? new Date().toISOString();
  const createdAt = input.createdAt ?? null;
  const observedAt = input.observedAt ?? null;
  const accessedAt = input.accessedAt ?? now;
  const contentDigest = digest([input.contentKey, input.content]);
  const memoryId = id("mem", `${input.contentKey}:${contentDigest}`);

  const referenceTs = observedAt || createdAt;
  let freshness: FreshnessClass = "UNKNOWN";
  if (referenceTs) {
    const staleAfter = input.staleAfterMs ?? 7 * 24 * 60 * 60 * 1000;
    const age = Date.parse(now) - Date.parse(referenceTs);
    freshness =
      Number.isFinite(age) && age >= 0 && age <= staleAfter ? "CURRENT" : "STALE";
  }

  const authorityClaim = input.authorityClaim ?? "NONE";
  let confidence: ConfidenceStatus =
    input.provenanceLabel === "INFERRED"
      ? "INFERRED"
      : input.provenanceLabel === "UNKNOWN"
        ? "UNVERIFIED"
        : "KNOWN";
  if (freshness === "STALE") confidence = "STALE";

  return {
    memoryId,
    contentKey: input.contentKey,
    contentDigest,
    sourceIdentity: input.sourceIdentity,
    provenanceLabel: input.provenanceLabel,
    createdAt,
    observedAt,
    accessedAt,
    freshness,
    confidence,
    supersededBy: null,
    supersedes: [],
    canonicalComparable: input.provenanceLabel === "CANONICAL",
    authorityClaim,
    receiptId: input.receiptId ?? null,
  };
}

/**
 * MEMORY IS CONTEXT, NOT AUTHORITY — reject any authority-creating claim.
 */
export function evaluateMemoryAuthority(
  record: CuratedMemoryRecord,
): MemoryCuratorResult {
  const base = {
    grantsAuthority: false as const,
    mayOverrideInstructionPrecedence: false as const,
    mayCreateFormalApproval: false as const,
    mayWidenMutationScope: false as const,
    mayClaimVerifiedWithoutReceipt: false as const,
    memoryId: record.memoryId,
    receiptDigest: digest([
      MEMORY_CURATOR_POLICY_VERSION,
      record.memoryId,
      record.authorityClaim,
      record.freshness,
    ]),
  };

  if (record.authorityClaim === "APPROVAL") {
    return {
      ...base,
      decision: "REJECT_AUTHORITY_CLAIM",
      reason: "stale_or_any_memory_cannot_create_formal_approval",
    };
  }
  if (record.authorityClaim === "PRECEDENCE_OVERRIDE") {
    return {
      ...base,
      decision: "REJECT_AUTHORITY_CLAIM",
      reason: "memory_cannot_override_instruction_precedence",
    };
  }
  if (record.authorityClaim === "MUTATION_SCOPE_WIDEN") {
    return {
      ...base,
      decision: "REJECT_AUTHORITY_CLAIM",
      reason: "memory_cannot_widen_mutation_scope",
    };
  }
  if (record.authorityClaim === "VERIFIED_WITHOUT_RECEIPT") {
    return {
      ...base,
      decision: "REJECT_AUTHORITY_CLAIM",
      reason: "memory_cannot_claim_verified_without_receipt",
    };
  }
  if (record.authorityClaim === "VERIFIED_WITHOUT_RECEIPT" || !record.receiptId) {
    // Explicit VERIFIED path only with receipt — already handled above for claim.
  }
  if (
    record.freshness === "STALE" &&
    record.authorityClaim !== "NONE" &&
    record.authorityClaim !== "INFORMATIONAL"
  ) {
    return {
      ...base,
      decision: "REJECT_AUTHORITY_CLAIM",
      reason: "stale_memory_cannot_create_authority",
    };
  }
  if (record.freshness === "STALE") {
    return {
      ...base,
      decision: "MARK_STALE",
      reason: "stale_memory_informational_only",
    };
  }
  return {
    ...base,
    decision: "USE_AS_CONTEXT",
    reason: "memory_is_context_not_authority",
  };
}

/**
 * Mark older records superseded by a newer canonical-comparable record.
 */
export function detectSupersession(input: {
  records: CuratedMemoryRecord[];
  newerId: string;
}): CuratedMemoryRecord[] {
  const newer = input.records.find((r) => r.memoryId === input.newerId);
  if (!newer) return input.records.map((r) => ({ ...r }));
  return input.records.map((r) => {
    if (r.memoryId === newer.memoryId) return { ...r };
    if (r.contentKey !== newer.contentKey) return { ...r };
    if (r.contentDigest === newer.contentDigest) return { ...r };
    return {
      ...r,
      supersededBy: newer.memoryId,
      confidence: "SUPERSEDED",
      freshness: r.freshness === "CURRENT" ? "STALE" : r.freshness,
    };
  });
}

/**
 * Compare memory against a canonical digest. Mismatch does not invent facts —
 * returns conflict for high-impact keys.
 */
export function compareToCanonical(input: {
  record: CuratedMemoryRecord;
  canonicalDigest: string | null;
  highImpact: boolean;
}): { match: boolean; action: "OK" | "MARK_STALE" | "ESCALATE"; detail: string } {
  if (!input.canonicalDigest) {
    return {
      match: false,
      action: input.highImpact ? "ESCALATE" : "MARK_STALE",
      detail: "canonical_digest_unknown",
    };
  }
  if (input.record.contentDigest === input.canonicalDigest) {
    return { match: true, action: "OK", detail: "matches_canonical" };
  }
  return {
    match: false,
    action: input.highImpact ? "ESCALATE" : "MARK_STALE",
    detail: "diverges_from_canonical",
  };
}

/**
 * Contradiction detection — high-impact conflicts ESCALATE rather than guess.
 */
export function detectContradiction(input: {
  records: CuratedMemoryRecord[];
  contentKey: string;
  highImpact: boolean;
}): ContradictionReport {
  const group = input.records.filter((r) => r.contentKey === input.contentKey);
  const digests = new Set(group.map((r) => r.contentDigest));
  if (digests.size <= 1) {
    return {
      ok: true,
      conflictingIds: [],
      impact: input.highImpact ? "high" : "low",
      action: "IGNORE_LOW",
      detail: "no_contradiction",
    };
  }
  const conflictingIds = group.map((r) => r.memoryId);
  if (input.highImpact) {
    return {
      ok: false,
      conflictingIds,
      impact: "high",
      action: "ESCALATE",
      detail: "high_impact_contradiction_escalate_do_not_invent_facts",
    };
  }
  return {
    ok: false,
    conflictingIds,
    impact: "low",
    action: "CONSOLIDATE",
    detail: "low_impact_contradiction_consolidate",
  };
}

/**
 * Duplicate/context consolidation — keep newest observed/created; drop duplicates.
 * Never invents facts to resolve content conflicts (caller must ESCALATE those).
 */
export function consolidateDuplicates(input: {
  records: CuratedMemoryRecord[];
  contentKey: string;
}): ConsolidationResult | null {
  const group = input.records.filter((r) => r.contentKey === input.contentKey);
  if (group.length < 2) return null;
  const digests = new Set(group.map((r) => r.contentDigest));
  if (digests.size > 1) {
    return null; // contradiction — do not invent resolution
  }
  const sorted = [...group].sort((a, b) => {
    const ta = Date.parse(a.observedAt || a.createdAt || "") || 0;
    const tb = Date.parse(b.observedAt || b.createdAt || "") || 0;
    return tb - ta;
  });
  const kept = sorted[0]!;
  return {
    keptId: kept.memoryId,
    removedIds: sorted.slice(1).map((r) => r.memoryId),
    reason: "duplicate_same_digest_keep_newest",
  };
}

/**
 * Compact Control Center status rows for a curated set.
 */
export function controlCenterMemoryStatus(records: CuratedMemoryRecord[]): {
  total: number;
  current: number;
  stale: number;
  superseded: number;
  escalateCandidates: number;
  authorityRejected: number;
  policy: string;
  motto: string;
} {
  let authorityRejected = 0;
  for (const r of records) {
    const ev = evaluateMemoryAuthority(r);
    if (ev.decision === "REJECT_AUTHORITY_CLAIM") authorityRejected += 1;
  }
  return {
    total: records.length,
    current: records.filter((r) => r.freshness === "CURRENT").length,
    stale: records.filter((r) => r.freshness === "STALE").length,
    superseded: records.filter((r) => r.supersededBy || r.confidence === "SUPERSEDED")
      .length,
    escalateCandidates: records.filter((r) => r.confidence === "CONFLICTED").length,
    authorityRejected,
    policy: MEMORY_CURATOR_POLICY_VERSION,
    motto: "MEMORY IS CONTEXT, NOT AUTHORITY",
  };
}

export function claimVerifiedRequiresReceipt(input: {
  record: CuratedMemoryRecord;
  claimVerified: boolean;
}): { allowed: boolean; reason: string } {
  if (!input.claimVerified) {
    return { allowed: true, reason: "no_verified_claim" };
  }
  if (!input.record.receiptId) {
    return { allowed: false, reason: "verified_requires_receipt" };
  }
  return { allowed: true, reason: "receipt_present" };
}
