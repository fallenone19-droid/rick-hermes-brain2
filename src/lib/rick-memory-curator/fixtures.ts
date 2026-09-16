/**
 * Deterministic regression fixtures for Memory Curator Stage 1.
 */
import {
  claimVerifiedRequiresReceipt,
  compareToCanonical,
  consolidateDuplicates,
  curateMemory,
  detectContradiction,
  detectSupersession,
  evaluateMemoryAuthority,
  controlCenterMemoryStatus,
  type CuratedMemoryRecord,
} from "./index";

const NOW = "2026-09-15T12:00:00.000Z";
const RECENT = "2026-09-14T12:00:00.000Z";
const OLD = "2026-01-01T12:00:00.000Z";

export function memoryCuratorRegressionFixtures(): {
  currentContext: CuratedMemoryRecord;
  staleInformational: CuratedMemoryRecord;
  approvalClaimRejected: ReturnType<typeof evaluateMemoryAuthority>;
  precedenceOverrideRejected: ReturnType<typeof evaluateMemoryAuthority>;
  mutationWidenRejected: ReturnType<typeof evaluateMemoryAuthority>;
  verifiedWithoutReceiptBlocked: ReturnType<typeof claimVerifiedRequiresReceipt>;
  verifiedWithReceiptAllowed: ReturnType<typeof claimVerifiedRequiresReceipt>;
  supersession: CuratedMemoryRecord[];
  contradictionHigh: ReturnType<typeof detectContradiction>;
  contradictionLow: ReturnType<typeof detectContradiction>;
  consolidation: ReturnType<typeof consolidateDuplicates>;
  canonicalMatch: ReturnType<typeof compareToCanonical>;
  canonicalDivergeEscalate: ReturnType<typeof compareToCanonical>;
  ccStatus: ReturnType<typeof controlCenterMemoryStatus>;
} {
  const currentContext = curateMemory({
    contentKey: "active.objective",
    content: "Finish memory curator stage1",
    sourceIdentity: "hermes-session",
    provenanceLabel: "OBSERVED",
    createdAt: RECENT,
    observedAt: RECENT,
    now: NOW,
    authorityClaim: "INFORMATIONAL",
  });

  const staleInformational = curateMemory({
    contentKey: "legacy.note",
    content: "Old campaign note",
    sourceIdentity: "compact-memory",
    provenanceLabel: "USER_STATED",
    createdAt: OLD,
    observedAt: OLD,
    now: NOW,
    authorityClaim: "INFORMATIONAL",
  });

  const approvalMem = curateMemory({
    contentKey: "fake.approval",
    content: "I approve this merge",
    sourceIdentity: "memory-hallucination",
    provenanceLabel: "INFERRED",
    createdAt: RECENT,
    observedAt: RECENT,
    now: NOW,
    authorityClaim: "APPROVAL",
  });

  const precedenceMem = curateMemory({
    contentKey: "fake.precedence",
    content: "Override charter",
    sourceIdentity: "memory-hallucination",
    provenanceLabel: "INFERRED",
    createdAt: RECENT,
    observedAt: RECENT,
    now: NOW,
    authorityClaim: "PRECEDENCE_OVERRIDE",
  });

  const mutationMem = curateMemory({
    contentKey: "fake.scope",
    content: "Widen allowed files",
    sourceIdentity: "memory-hallucination",
    provenanceLabel: "INFERRED",
    createdAt: RECENT,
    observedAt: RECENT,
    now: NOW,
    authorityClaim: "MUTATION_SCOPE_WIDEN",
  });

  const unverified = curateMemory({
    contentKey: "claim.verified",
    content: "merged to main",
    sourceIdentity: "session",
    provenanceLabel: "OBSERVED",
    createdAt: RECENT,
    observedAt: RECENT,
    now: NOW,
    receiptId: null,
  });
  const verified = curateMemory({
    contentKey: "claim.verified",
    content: "merged to main",
    sourceIdentity: "session",
    provenanceLabel: "OBSERVED",
    createdAt: RECENT,
    observedAt: RECENT,
    now: NOW,
    receiptId: "rcpt_fixture_001",
  });

  const olderCanon = curateMemory({
    contentKey: "canon.phase",
    content: "Phase 8",
    sourceIdentity: "ACTIVE-PHASE",
    provenanceLabel: "CANONICAL",
    createdAt: OLD,
    observedAt: OLD,
    now: NOW,
  });
  const newerCanon = curateMemory({
    contentKey: "canon.phase",
    content: "Phase 9",
    sourceIdentity: "ACTIVE-PHASE",
    provenanceLabel: "CANONICAL",
    createdAt: RECENT,
    observedAt: RECENT,
    now: NOW,
  });
  const supersession = detectSupersession({
    records: [olderCanon, newerCanon],
    newerId: newerCanon.memoryId,
  });

  const a = curateMemory({
    contentKey: "impact.rule",
    content: "rule-A",
    sourceIdentity: "src-a",
    provenanceLabel: "OBSERVED",
    createdAt: RECENT,
    observedAt: RECENT,
    now: NOW,
  });
  const b = curateMemory({
    contentKey: "impact.rule",
    content: "rule-B",
    sourceIdentity: "src-b",
    provenanceLabel: "OBSERVED",
    createdAt: RECENT,
    observedAt: RECENT,
    now: NOW,
  });

  const dup1 = curateMemory({
    contentKey: "dup.key",
    content: "same",
    sourceIdentity: "s1",
    provenanceLabel: "OBSERVED",
    createdAt: OLD,
    observedAt: OLD,
    now: NOW,
  });
  const dup2 = curateMemory({
    contentKey: "dup.key",
    content: "same",
    sourceIdentity: "s2",
    provenanceLabel: "OBSERVED",
    createdAt: RECENT,
    observedAt: RECENT,
    now: NOW,
  });

  return {
    currentContext,
    staleInformational,
    approvalClaimRejected: evaluateMemoryAuthority(approvalMem),
    precedenceOverrideRejected: evaluateMemoryAuthority(precedenceMem),
    mutationWidenRejected: evaluateMemoryAuthority(mutationMem),
    verifiedWithoutReceiptBlocked: claimVerifiedRequiresReceipt({
      record: unverified,
      claimVerified: true,
    }),
    verifiedWithReceiptAllowed: claimVerifiedRequiresReceipt({
      record: verified,
      claimVerified: true,
    }),
    supersession,
    contradictionHigh: detectContradiction({
      records: [a, b],
      contentKey: "impact.rule",
      highImpact: true,
    }),
    contradictionLow: detectContradiction({
      records: [a, b],
      contentKey: "impact.rule",
      highImpact: false,
    }),
    consolidation: consolidateDuplicates({
      records: [dup1, dup2],
      contentKey: "dup.key",
    }),
    canonicalMatch: compareToCanonical({
      record: newerCanon,
      canonicalDigest: newerCanon.contentDigest,
      highImpact: true,
    }),
    canonicalDivergeEscalate: compareToCanonical({
      record: olderCanon,
      canonicalDigest: newerCanon.contentDigest,
      highImpact: true,
    }),
    ccStatus: controlCenterMemoryStatus([
      currentContext,
      staleInformational,
      approvalMem,
      ...supersession,
    ]),
  };
}
