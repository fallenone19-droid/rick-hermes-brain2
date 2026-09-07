/**
 * Rick Eyes Stage 1 — normalize / validate research data contract.
 * Never silently convert UNKNOWN (or FIXTURE) into LIVE.
 */
import type {
  CollectedDoc,
  EvidenceScore,
  ResearchClaim,
  ResearchConflict,
  ResearchDataKind,
  ResearchEvidence,
  ResearchInterpretation,
  ResearchMode,
  ResearchRunStatus,
  ResearchSource,
  ResearchSourceType,
  ResearchSynthesis,
  ResearchUnknown,
  SynthesizedStatement,
  SynthesisStatus,
} from "@/lib/rick-research/types";
import { newResearchId, nowIso } from "@/lib/rick-research/ids";

export class ResearchContractError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ResearchContractError";
  }
}

const DATA_KINDS: readonly ResearchDataKind[] = [
  "LIVE",
  "CACHED",
  "FIXTURE",
  "HEURISTIC",
  "ESTIMATE",
  "REPORTED_CLAIM",
  "INFERENCE",
  "UNKNOWN",
] as const;

const MODES: readonly ResearchMode[] = ["live", "mixed", "fixture"] as const;

const SOURCE_TYPES: readonly ResearchSourceType[] = [
  "web",
  "api",
  "marketplace",
  "social",
  "news",
  "database",
  "user",
  "internal",
  "unknown",
] as const;

const RUN_STATUSES: readonly ResearchRunStatus[] = [
  "planned",
  "running",
  "completed",
  "partial",
  "failed",
] as const;

export function normalizeResearchMode(raw: unknown): ResearchMode {
  if (typeof raw === "string" && (MODES as readonly string[]).includes(raw)) {
    return raw as ResearchMode;
  }
  throw new ResearchContractError(
    `Invalid ResearchMode: ${String(raw)} (expected live|mixed|fixture)`,
  );
}

export function normalizeDataKind(raw: unknown): ResearchDataKind {
  if (typeof raw === "string" && (DATA_KINDS as readonly string[]).includes(raw)) {
    return raw as ResearchDataKind;
  }
  throw new ResearchContractError(
    `Invalid ResearchDataKind: ${String(raw)}`,
  );
}

export function normalizeSourceType(raw: unknown): ResearchSourceType {
  if (
    typeof raw === "string" &&
    (SOURCE_TYPES as readonly string[]).includes(raw)
  ) {
    return raw as ResearchSourceType;
  }
  throw new ResearchContractError(
    `Invalid ResearchSourceType: ${String(raw)}`,
  );
}

export function normalizeRunStatus(raw: unknown): ResearchRunStatus {
  if (
    typeof raw === "string" &&
    (RUN_STATUSES as readonly string[]).includes(raw)
  ) {
    return raw as ResearchRunStatus;
  }
  throw new ResearchContractError(
    `Invalid ResearchRunStatus: ${String(raw)}`,
  );
}

/** Validate EvidenceScore range 0.0–1.0. Does not coerce UNKNOWN→other. */
export function normalizeEvidenceScore(
  partial: EvidenceScore,
): EvidenceScore {
  const basis = normalizeDataKind(partial.basis);
  if (typeof partial.value !== "number" || Number.isNaN(partial.value)) {
    throw new ResearchContractError("EvidenceScore.value must be a number");
  }
  if (partial.value < 0 || partial.value > 1) {
    throw new ResearchContractError(
      `EvidenceScore.value out of range [0,1]: ${partial.value}`,
    );
  }
  return {
    value: partial.value,
    basis,
    explanation: partial.explanation,
  };
}

/**
 * Fixture safety: fixture authority/source cannot be labeled LIVE (or CACHED).
 */
export function assertFixtureDataKind(
  dataKind: ResearchDataKind,
  opts: { sourceKind?: ResearchSource["kind"]; authority?: string },
): void {
  const isFixtureAuthority =
    opts.sourceKind === "fixture" ||
    (opts.authority != null && /fixture/i.test(opts.authority));
  if (!isFixtureAuthority) return;
  if (dataKind === "LIVE" || dataKind === "CACHED") {
    throw new ResearchContractError(
      `FIXTURE safety: fixture source cannot be labeled ${dataKind}`,
    );
  }
  if (dataKind !== "FIXTURE") {
    throw new ResearchContractError(
      `FIXTURE safety: fixture source must use dataKind=FIXTURE (got ${dataKind})`,
    );
  }
}

/** LIVE evidence preparation (Stage 3 will produce these). */
export function assertLiveEvidenceRequirements(
  ev: Pick<
    ResearchEvidence,
    "dataKind" | "retrievedAt" | "sourceName" | "sourceType" | "query" | "url" | "metadata"
  >,
): void {
  if (ev.dataKind !== "LIVE") return;
  if (!ev.retrievedAt?.trim()) {
    throw new ResearchContractError("LIVE evidence requires retrievedAt");
  }
  if (!ev.sourceName?.trim()) {
    throw new ResearchContractError("LIVE evidence requires sourceName");
  }
  if (!ev.sourceType) {
    throw new ResearchContractError("LIVE evidence requires sourceType");
  }
  if (!ev.query?.trim()) {
    throw new ResearchContractError("LIVE evidence requires query");
  }
  const hasUrl = Boolean(ev.url?.trim());
  const hasApiMeta =
    ev.metadata != null &&
    (ev.metadata.api != null ||
      ev.metadata.endpoint != null ||
      ev.metadata.provider != null);
  if (!hasUrl && !hasApiMeta) {
    throw new ResearchContractError(
      "LIVE evidence requires url or API metadata (api|endpoint|provider)",
    );
  }
}

export function dataKindFromSourceKind(
  kind: ResearchSource["kind"],
): ResearchDataKind {
  if (kind === "fixture") return "FIXTURE";
  if (kind === "web") return "LIVE";
  if (kind === "manual") return "ESTIMATE";
  return "UNKNOWN";
}

export function sourceTypeFromSourceKind(
  kind: ResearchSource["kind"],
): ResearchSourceType {
  if (kind === "web") return "web";
  if (kind === "manual") return "user";
  if (kind === "fixture") return "internal";
  return "unknown";
}

export type NormalizeEvidenceInput = {
  runId: string;
  query: string;
  doc: CollectedDoc;
  source?: ResearchSource;
  dataKind?: ResearchDataKind;
  claims?: ResearchClaim[];
};

/**
 * CollectedDoc → ResearchEvidence.
 * Does not invent LIVE from fixtures. Does not convert UNKNOWN silently.
 */
export function normalizeResearchEvidence(
  input: NormalizeEvidenceInput,
): ResearchEvidence {
  const source = input.source;
  const inferredKind =
    input.dataKind ??
    input.doc.dataKind ??
    (source ? dataKindFromSourceKind(source.kind) : "UNKNOWN");
  const dataKind = normalizeDataKind(inferredKind);

  assertFixtureDataKind(dataKind, {
    sourceKind: source?.kind,
    authority: source?.notes,
  });

  if (source?.kind === "fixture" && dataKind !== "FIXTURE") {
    throw new ResearchContractError(
      "FIXTURE safety: cannot normalize fixture CollectedDoc as non-FIXTURE",
    );
  }

  const sourceType =
    source?.sourceType ??
    (source ? sourceTypeFromSourceKind(source.kind) : "unknown");

  const retrievedAt = input.doc.collectedAt || nowIso();
  const raw = input.doc.text ?? "";
  const evidence: ResearchEvidence = {
    id: newResearchId("evidence"),
    runId: input.runId,
    query: input.query.trim(),
    title: input.doc.title,
    sourceName: source?.name ?? input.doc.sourceId,
    sourceType: normalizeSourceType(sourceType),
    url: input.doc.url ?? source?.url,
    dataKind,
    retrievedAt,
    rawEvidence: raw || undefined,
    excerpt: raw ? raw.slice(0, 280) : undefined,
    claims: input.claims ?? [],
    metadata: {
      legacySourceId: input.doc.sourceId,
      ok: input.doc.ok,
      error: input.doc.error,
    },
  };

  if (dataKind === "LIVE") {
    assertLiveEvidenceRequirements(evidence);
  }

  return evidence;
}

export function normalizeResearchClaim(
  partial: Omit<ResearchClaim, "id" | "createdAt"> & {
    id?: string;
    createdAt?: string;
  },
): ResearchClaim {
  if (!partial.text?.trim()) {
    throw new ResearchContractError("ResearchClaim.text is required");
  }
  if (partial.kind !== "reported" && partial.kind !== "inferred") {
    throw new ResearchContractError(
      `ResearchClaim.kind must be reported|inferred (got ${String(partial.kind)})`,
    );
  }
  if (!partial.evidenceIds?.length) {
    throw new ResearchContractError(
      "ResearchClaim must retain at least one evidenceId (never detach claims)",
    );
  }
  for (const id of partial.evidenceIds) {
    if (!id || typeof id !== "string") {
      throw new ResearchContractError(
        "ResearchClaim evidenceIds must be non-empty strings",
      );
    }
  }

  const extractionConfidence = partial.extractionConfidence
    ? normalizeEvidenceScore(partial.extractionConfidence)
    : partial.confidence
      ? normalizeEvidenceScore(partial.confidence)
      : undefined;

  if (
    partial.truthStatus != null &&
    partial.truthStatus !== "NOT_EVALUATED"
  ) {
    throw new ResearchContractError(
      "Stage 6 forbids truthStatus other than NOT_EVALUATED",
    );
  }

  return {
    id: partial.id ?? newResearchId("claim"),
    runId: partial.runId,
    text: partial.text.trim(),
    kind: partial.kind,
    evidenceIds: [...partial.evidenceIds],
    confidence: extractionConfidence,
    extractionConfidence,
    category: partial.category,
    subject: partial.subject,
    sourceText: partial.sourceText?.trim() || undefined,
    truthStatus: partial.truthStatus ?? "NOT_EVALUATED",
    relevanceToQuery: partial.relevanceToQuery
      ? normalizeEvidenceScore(partial.relevanceToQuery)
      : undefined,
    createdAt: partial.createdAt ?? nowIso(),
    metadata: partial.metadata ? { ...partial.metadata } : undefined,
  };
}

export function normalizeResearchInterpretation(
  partial: Omit<ResearchInterpretation, "id" | "createdAt" | "dataKind"> & {
    id?: string;
    createdAt?: string;
  },
): ResearchInterpretation {
  if (!partial.text?.trim()) {
    throw new ResearchContractError("ResearchInterpretation.text is required");
  }
  if (!partial.evidenceIds?.length) {
    throw new ResearchContractError(
      "ResearchInterpretation must cite evidenceIds",
    );
  }
  return {
    id: partial.id ?? newResearchId("interp"),
    text: partial.text.trim(),
    evidenceIds: [...partial.evidenceIds],
    dataKind: "INFERENCE",
    confidence: partial.confidence
      ? normalizeEvidenceScore(partial.confidence)
      : undefined,
    createdAt: partial.createdAt ?? nowIso(),
  };
}

const SYNTHESIS_STATUSES: readonly SynthesisStatus[] = [
  "SUPPORTED",
  "LIMITED",
  "UNRESOLVED",
  "INSUFFICIENT_EVIDENCE",
];

export function normalizeSynthesizedStatement(
  partial: Omit<SynthesizedStatement, "id" | "createdAt"> & {
    id?: string;
    createdAt?: string;
  },
): SynthesizedStatement {
  if (!partial.text?.trim()) {
    throw new ResearchContractError("SynthesizedStatement.text is required");
  }
  const kind = partial.kind;
  if (
    kind !== "SUMMARY" &&
    kind !== "SUPPORTED_INFERENCE" &&
    kind !== "REPORTED_PATTERN" &&
    kind !== "UNRESOLVED_DIFFERENCE" &&
    kind !== "UNKNOWN"
  ) {
    throw new ResearchContractError(
      `Invalid SynthesizedStatement.kind: ${String(kind)}`,
    );
  }
  if (kind !== "UNKNOWN") {
    if (!partial.claimIds?.length) {
      throw new ResearchContractError(
        "Non-UNKNOWN synthesized statement requires claimIds",
      );
    }
    if (!partial.evidenceIds?.length) {
      throw new ResearchContractError(
        "Non-UNKNOWN synthesized statement requires evidenceIds",
      );
    }
  }
  if (
    "truthProbability" in (partial as object) ||
    "isTrue" in (partial as object) ||
    "factScore" in (partial as object)
  ) {
    throw new ResearchContractError(
      "Stage 7 forbids truthProbability/isTrue/factScore fields",
    );
  }
  return {
    id: partial.id ?? newResearchId("stmt"),
    text: partial.text.trim(),
    kind,
    claimIds: [...(partial.claimIds ?? [])],
    evidenceIds: [...(partial.evidenceIds ?? [])],
    sourceCount: partial.sourceCount ?? 0,
    distinctEvidenceCount: partial.distinctEvidenceCount ?? 0,
    distinctSourceCount: partial.distinctSourceCount ?? partial.sourceCount ?? 0,
    distinctPublisherCount: partial.distinctPublisherCount,
    warnings: [...(partial.warnings ?? [])],
    status: SYNTHESIS_STATUSES.includes(partial.status)
      ? partial.status
      : "LIMITED",
    createdAt: partial.createdAt ?? nowIso(),
    metadata: partial.metadata ? { ...partial.metadata } : undefined,
  };
}

export function normalizeResearchSynthesis(
  partial: Omit<ResearchSynthesis, "id" | "createdAt"> & {
    id?: string;
    createdAt?: string;
  },
): ResearchSynthesis {
  if (!partial.runId?.trim()) {
    throw new ResearchContractError("ResearchSynthesis.runId is required");
  }
  const statements = (partial.statements ?? []).map((s) =>
    normalizeSynthesizedStatement(s),
  );
  return {
    id: partial.id ?? newResearchId("synth"),
    runId: partial.runId,
    query: partial.query,
    purpose: partial.purpose,
    statements,
    sourceClaimIds: [...(partial.sourceClaimIds ?? [])],
    sourceEvidenceIds: [...(partial.sourceEvidenceIds ?? [])],
    supportDataKinds: [...(partial.supportDataKinds ?? [])],
    warnings: [...(partial.warnings ?? [])],
    unknowns: [...(partial.unknowns ?? [])],
    status: SYNTHESIS_STATUSES.includes(partial.status as SynthesisStatus)
      ? (partial.status as SynthesisStatus)
      : "LIMITED",
    createdAt: partial.createdAt ?? nowIso(),
    method: partial.method ?? "DETERMINISTIC",
  };
}

export function normalizeResearchUnknown(
  partial: Omit<ResearchUnknown, "id" | "createdAt"> & {
    id?: string;
    createdAt?: string;
  },
): ResearchUnknown {
  if (!partial.question?.trim()) {
    throw new ResearchContractError("ResearchUnknown.question is required");
  }
  if (!partial.reason?.trim()) {
    throw new ResearchContractError("ResearchUnknown.reason is required");
  }
  return {
    id: partial.id ?? newResearchId("unknown"),
    question: partial.question.trim(),
    reason: partial.reason.trim(),
    createdAt: partial.createdAt ?? nowIso(),
  };
}

export function normalizeResearchConflict(
  partial: Omit<ResearchConflict, "id"> & { id?: string },
): ResearchConflict {
  if (!partial.claimAId?.trim() || !partial.claimBId?.trim()) {
    throw new ResearchContractError(
      "ResearchConflict requires claimAId and claimBId",
    );
  }
  const allowed: ResearchConflict["status"][] = [
    "DETECTED",
    "RESOLVED",
    "LIKELY_RESOLVED",
    "UNRESOLVED",
    "NOT_ACTUALLY_CONFLICTING",
    "INSUFFICIENT_EVIDENCE",
    "unresolved",
    "resolved",
  ];
  if (!allowed.includes(partial.status)) {
    throw new ResearchContractError(
      `ResearchConflict.status invalid: ${String(partial.status)}`,
    );
  }
  // Map Stage 1 aliases
  let status = partial.status;
  if (status === "unresolved") status = "UNRESOLVED";
  if (status === "resolved") status = "RESOLVED";

  const claimIds =
    partial.claimIds?.length
      ? [...new Set(partial.claimIds)]
      : [partial.claimAId, partial.claimBId];

  return {
    id: partial.id ?? newResearchId("conflict"),
    runId: partial.runId,
    claimAId: partial.claimAId,
    claimBId: partial.claimBId,
    claimIds,
    evidenceIds: partial.evidenceIds,
    subject: partial.subject,
    category: partial.category,
    conflictType: partial.conflictType,
    description: partial.description?.trim() || "Conflict detected",
    status,
    resolution: partial.resolution,
    resolutionObject: partial.resolutionObject,
    severity: partial.severity,
    historicalRunIds: partial.historicalRunIds,
    createdAt: partial.createdAt ?? nowIso(),
    updatedAt: partial.updatedAt ?? nowIso(),
    warnings: partial.warnings ?? [],
  };
}

/** Map 0–10 legacy score → EvidenceScore (HEURISTIC by default). */
export function heuristicScoreFromLegacy10(
  score0to10: number,
  explanation?: string,
): EvidenceScore {
  return normalizeEvidenceScore({
    value: Math.max(0, Math.min(1, score0to10 / 10)),
    basis: "HEURISTIC",
    explanation:
      explanation ??
      "Existing long-term / dimension opportunity scoring formula (0–10 → 0–1)",
  });
}

export {
  DATA_KINDS,
  MODES,
  SOURCE_TYPES,
  RUN_STATUSES,
};
