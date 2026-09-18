/**
 * TI-D5 — evidence model for historical tenant binding (design + fixtures).
 * PROVEN_BOUND requires explicit evidence; insufficient classes never promote.
 */
import {
  FORBIDDEN_DEFAULT_TENANT_ID,
  INSUFFICIENT_EVIDENCE_CLASSES,
  PROVEN_BOUND_EVIDENCE_CLASSES,
  type HistoricalReconcileDisposition,
  type InsufficientEvidenceClass,
  type ProvenBoundEvidenceClass,
} from "./reconcile-design";

export type EvidenceTrustClass =
  | "CRYPTOGRAPHIC"
  | "DURABLE_PROVENANCE"
  | "HUMAN_ACCEPTED"
  | "MIGRATION_ERA"
  | "INSUFFICIENT"
  | "CONTRADICTED";

export type BindingEvidenceRecord = {
  evidenceClass: ProvenBoundEvidenceClass | InsufficientEvidenceClass;
  evidenceSource: string;
  provenance: string;
  tenantIdentifier: string | null;
  recordOrResourceId: string;
  timestampOrFreshness: string | null;
  confidenceTrustClass: EvidenceTrustClass;
  cryptographicOrDurableBinding: string | null;
  contradictions: string[];
  sufficientByItself: boolean;
  humanAcceptanceRequired: boolean;
};

export type ClassificationInput = {
  recordId: string;
  surface: string;
  claimedTenantId?: string | null;
  /** Explicit durable provenance proving tenant ownership */
  provenBinding?: boolean;
  evidence?: Partial<BindingEvidenceRecord> | null;
  insufficientClass?: InsufficientEvidenceClass | null;
  contradictoryTenants?: string[];
  mixedTrustGroup?: boolean;
  crossTenantRef?: boolean;
  ambiguousParentChild?: boolean;
  duplicateHistoricalId?: boolean;
  quarantine?: boolean;
  singleOperatorOnly?: boolean;
  currentOperatorId?: string | null;
  defaultNamespace?: string | null;
  partial?: boolean;
};

export type ClassificationResult = {
  recordId: string;
  surface: string;
  disposition: HistoricalReconcileDisposition;
  tenant_id: string | null;
  evidence: BindingEvidenceRecord | null;
  reasons: string[];
  mayEnterTenantNamespace: boolean;
};

function baseInsufficientEvidence(
  cls: InsufficientEvidenceClass,
  recordId: string,
): BindingEvidenceRecord {
  return {
    evidenceClass: cls,
    evidenceSource: cls,
    provenance: "none",
    tenantIdentifier: null,
    recordOrResourceId: recordId,
    timestampOrFreshness: null,
    confidenceTrustClass: "INSUFFICIENT",
    cryptographicOrDurableBinding: null,
    contradictions: [],
    sufficientByItself: false,
    humanAcceptanceRequired: true,
  };
}

/**
 * Build a PROVEN_BOUND-capable evidence record. Callers must still pass
 * contradiction / human-acceptance gates in classifyHistoricalRecord.
 */
export function buildProvenBoundEvidence(input: {
  evidenceClass: ProvenBoundEvidenceClass;
  evidenceSource: string;
  provenance: string;
  tenantIdentifier: string;
  recordOrResourceId: string;
  timestampOrFreshness?: string | null;
  cryptographicOrDurableBinding?: string | null;
  humanAcceptanceRequired?: boolean;
}): BindingEvidenceRecord {
  const trust: EvidenceTrustClass =
    input.evidenceClass === "CRYPTOGRAPHIC_TENANT_BINDING"
      ? "CRYPTOGRAPHIC"
      : input.evidenceClass === "HUMAN_ACCEPTED_BINDING_RECEIPT"
        ? "HUMAN_ACCEPTED"
        : input.evidenceClass === "MIGRATION_ERA_TENANT_SCOPED_WRITE"
          ? "MIGRATION_ERA"
          : "DURABLE_PROVENANCE";

  const sufficientByItself =
    input.evidenceClass === "CRYPTOGRAPHIC_TENANT_BINDING" ||
    (input.evidenceClass === "HUMAN_ACCEPTED_BINDING_RECEIPT" &&
      input.humanAcceptanceRequired === false);

  return {
    evidenceClass: input.evidenceClass,
    evidenceSource: input.evidenceSource,
    provenance: input.provenance,
    tenantIdentifier: input.tenantIdentifier,
    recordOrResourceId: input.recordOrResourceId,
    timestampOrFreshness: input.timestampOrFreshness ?? null,
    confidenceTrustClass: trust,
    cryptographicOrDurableBinding:
      input.cryptographicOrDurableBinding ?? null,
    contradictions: [],
    sufficientByItself,
    humanAcceptanceRequired:
      input.humanAcceptanceRequired ??
      input.evidenceClass !== "CRYPTOGRAPHIC_TENANT_BINDING",
  };
}

export function isInsufficientEvidenceClass(
  cls: string,
): cls is InsufficientEvidenceClass {
  return (INSUFFICIENT_EVIDENCE_CLASSES as readonly string[]).includes(cls);
}

export function isProvenBoundEvidenceClass(
  cls: string,
): cls is ProvenBoundEvidenceClass {
  return (PROVEN_BOUND_EVIDENCE_CLASSES as readonly string[]).includes(cls);
}

/**
 * Classify one historical record. Default = LEGACY_UNBOUND.
 * Never silently binds tenantId="rick".
 */
export function classifyHistoricalRecord(
  input: ClassificationInput,
): ClassificationResult {
  const reasons: string[] = [];

  if (input.partial) {
    return {
      recordId: input.recordId,
      surface: input.surface,
      disposition: "PARTIAL_RECONCILE",
      tenant_id: null,
      evidence: null,
      reasons: ["partial_reconcile_incomplete"],
      mayEnterTenantNamespace: false,
    };
  }

  if (
    input.contradictoryTenants &&
    input.contradictoryTenants.length > 1
  ) {
    return {
      recordId: input.recordId,
      surface: input.surface,
      disposition: "RECONCILE_REQUIRED",
      tenant_id: null,
      evidence: null,
      reasons: [
        "contradictory_tenant_evidence",
        ...input.contradictoryTenants,
      ],
      mayEnterTenantNamespace: false,
    };
  }

  if (input.mixedTrustGroup) {
    return {
      recordId: input.recordId,
      surface: input.surface,
      disposition: "RECONCILE_REQUIRED",
      tenant_id: null,
      evidence: null,
      reasons: ["mixed_trust_stream"],
      mayEnterTenantNamespace: false,
    };
  }

  if (input.crossTenantRef) {
    return {
      recordId: input.recordId,
      surface: input.surface,
      disposition: "RECONCILE_REQUIRED",
      tenant_id: null,
      evidence: null,
      reasons: ["cross_tenant_reference"],
      mayEnterTenantNamespace: false,
    };
  }

  if (input.ambiguousParentChild) {
    return {
      recordId: input.recordId,
      surface: input.surface,
      disposition: "RECONCILE_REQUIRED",
      tenant_id: null,
      evidence: null,
      reasons: ["ambiguous_parent_child_binding"],
      mayEnterTenantNamespace: false,
    };
  }

  if (input.duplicateHistoricalId) {
    return {
      recordId: input.recordId,
      surface: input.surface,
      disposition: "RECONCILE_REQUIRED",
      tenant_id: null,
      evidence: null,
      reasons: ["duplicate_historical_id"],
      mayEnterTenantNamespace: false,
    };
  }

  if (input.quarantine) {
    return {
      recordId: input.recordId,
      surface: input.surface,
      disposition: "QUARANTINED_LEGACY",
      tenant_id: null,
      evidence: null,
      reasons: ["quarantined_legacy"],
      mayEnterTenantNamespace: false,
    };
  }

  // Explicit insufficient class → never PROVEN_BOUND
  if (input.insufficientClass) {
    reasons.push(`insufficient:${input.insufficientClass}`);
    return {
      recordId: input.recordId,
      surface: input.surface,
      disposition: "LEGACY_UNBOUND",
      tenant_id: null,
      evidence: baseInsufficientEvidence(
        input.insufficientClass,
        input.recordId,
      ),
      reasons,
      mayEnterTenantNamespace: false,
    };
  }

  // Default namespace / current operator are never proof
  if (
    input.defaultNamespace === FORBIDDEN_DEFAULT_TENANT_ID ||
    input.claimedTenantId === FORBIDDEN_DEFAULT_TENANT_ID
  ) {
    if (input.provenBinding !== true) {
      reasons.push("default_namespace_rick_not_proof");
      return {
        recordId: input.recordId,
        surface: input.surface,
        disposition: "LEGACY_UNBOUND",
        tenant_id: null,
        evidence: baseInsufficientEvidence(
          "DEFAULT_NAMESPACE_RICK",
          input.recordId,
        ),
        reasons,
        mayEnterTenantNamespace: false,
      };
    }
  }

  if (
    input.currentOperatorId &&
    input.claimedTenantId === input.currentOperatorId &&
    input.provenBinding !== true
  ) {
    reasons.push("current_operator_not_historical_proof");
    return {
      recordId: input.recordId,
      surface: input.surface,
      disposition: "LEGACY_UNBOUND",
      tenant_id: null,
      evidence: baseInsufficientEvidence(
        "CURRENT_OPERATOR_IDENTITY",
        input.recordId,
      ),
      reasons,
      mayEnterTenantNamespace: false,
    };
  }

  if (input.singleOperatorOnly && input.provenBinding !== true) {
    return {
      recordId: input.recordId,
      surface: input.surface,
      disposition: "SINGLE_OPERATOR_LEGACY_PARTITION",
      tenant_id: null,
      evidence: baseInsufficientEvidence(
        "CURRENT_SINGLE_USER_DEPLOYMENT",
        input.recordId,
      ),
      reasons: ["single_operator_legacy_partition_not_mt_proof"],
      mayEnterTenantNamespace: false,
    };
  }

  // Proven binding path
  if (input.provenBinding === true && input.evidence) {
    const ev = {
      ...buildProvenBoundEvidence({
        evidenceClass:
          (input.evidence.evidenceClass as ProvenBoundEvidenceClass) ??
          "EXPLICIT_TENANT_FIELD_WITH_DURABLE_PROVENANCE",
        evidenceSource: input.evidence.evidenceSource ?? "fixture",
        provenance: input.evidence.provenance ?? "durable",
        tenantIdentifier:
          input.evidence.tenantIdentifier ??
          input.claimedTenantId ??
          "unknown",
        recordOrResourceId:
          input.evidence.recordOrResourceId ?? input.recordId,
        timestampOrFreshness: input.evidence.timestampOrFreshness,
        cryptographicOrDurableBinding:
          input.evidence.cryptographicOrDurableBinding,
        humanAcceptanceRequired: input.evidence.humanAcceptanceRequired,
      }),
      contradictions: input.evidence.contradictions ?? [],
    };

    if (ev.contradictions.length > 0) {
      return {
        recordId: input.recordId,
        surface: input.surface,
        disposition: "RECONCILE_REQUIRED",
        tenant_id: null,
        evidence: { ...ev, confidenceTrustClass: "CONTRADICTED" },
        reasons: ["evidence_contradictions", ...ev.contradictions],
        mayEnterTenantNamespace: false,
      };
    }

    if (
      ev.humanAcceptanceRequired &&
      ev.evidenceClass !== "HUMAN_ACCEPTED_BINDING_RECEIPT" &&
      ev.evidenceClass !== "CRYPTOGRAPHIC_TENANT_BINDING"
    ) {
      // Evidence present but still needs human acceptance → unknown, leave unbound default
      return {
        recordId: input.recordId,
        surface: input.surface,
        disposition: "TENANT_BINDING_UNKNOWN",
        tenant_id: null,
        evidence: ev,
        reasons: ["human_acceptance_required_default_leave_unbound"],
        mayEnterTenantNamespace: false,
      };
    }

    if (
      ev.tenantIdentifier === FORBIDDEN_DEFAULT_TENANT_ID &&
      ev.evidenceClass !== "CRYPTOGRAPHIC_TENANT_BINDING" &&
      ev.evidenceClass !== "HUMAN_ACCEPTED_BINDING_RECEIPT"
    ) {
      // Even with "proven" flag, rick needs cryptographic or human-accepted receipt
      return {
        recordId: input.recordId,
        surface: input.surface,
        disposition: "LEGACY_UNBOUND",
        tenant_id: null,
        evidence: ev,
        reasons: ["rick_requires_crypto_or_human_receipt"],
        mayEnterTenantNamespace: false,
      };
    }

    return {
      recordId: input.recordId,
      surface: input.surface,
      disposition: "PROVEN_BOUND",
      tenant_id: ev.tenantIdentifier,
      evidence: ev,
      reasons: ["proven_bound_evidence"],
      mayEnterTenantNamespace: true,
    };
  }

  if (
    input.claimedTenantId != null &&
    input.claimedTenantId !== "" &&
    input.provenBinding !== true
  ) {
    return {
      recordId: input.recordId,
      surface: input.surface,
      disposition: "TENANT_BINDING_UNKNOWN",
      tenant_id: null,
      evidence: null,
      reasons: ["claimed_tenant_without_proven_evidence"],
      mayEnterTenantNamespace: false,
    };
  }

  // Default: leave unbound
  return {
    recordId: input.recordId,
    surface: input.surface,
    disposition: "LEGACY_UNBOUND",
    tenant_id: null,
    evidence: null,
    reasons: ["insufficient_evidence_leave_unbound"],
    mayEnterTenantNamespace: false,
  };
}

/** Separate association receipt — never mutates original audit/receipt. */
export type ReconciliationAssociationReceipt = {
  schema: "rick.tenant-reconcile.association-receipt.v1";
  receiptId: string;
  originalRecordId: string;
  originalRecordUnchanged: true;
  associatedTenantId: string;
  disposition: "PROVEN_BOUND";
  evidence: BindingEvidenceRecord;
  humanAccepted: boolean;
  issuedAt: string;
  grantsAuthority: false;
  widensAccess: false;
};

export function issueAssociationReceipt(input: {
  receiptId: string;
  originalRecordId: string;
  associatedTenantId: string;
  evidence: BindingEvidenceRecord;
  humanAccepted: boolean;
}): ReconciliationAssociationReceipt {
  return Object.freeze({
    schema: "rick.tenant-reconcile.association-receipt.v1" as const,
    receiptId: input.receiptId,
    originalRecordId: input.originalRecordId,
    originalRecordUnchanged: true as const,
    associatedTenantId: input.associatedTenantId,
    disposition: "PROVEN_BOUND" as const,
    evidence: input.evidence,
    humanAccepted: input.humanAccepted,
    issuedAt: new Date().toISOString(),
    grantsAuthority: false as const,
    widensAccess: false as const,
  });
}

export function rewriteOriginalAuditProvenance(): {
  ok: false;
  reason: "FORBIDDEN";
} {
  return { ok: false, reason: "FORBIDDEN" };
}

export function rewriteOriginalReceiptProvenance(): {
  ok: false;
  reason: "FORBIDDEN";
} {
  return { ok: false, reason: "FORBIDDEN" };
}

export function silentlyCopyLegacyKeyToTenantNamespace(): {
  ok: false;
  reason: "FORBIDDEN";
} {
  return { ok: false, reason: "FORBIDDEN" };
}

export function legacyKeySuppressesTenantKey(): {
  ok: false;
  reason: "FORBIDDEN";
} {
  return { ok: false, reason: "FORBIDDEN" };
}
