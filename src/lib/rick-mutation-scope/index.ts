/**
 * Diagnose vs Mutate — diagnosis alone never grants mutation authority.
 */
import { createHash } from "node:crypto";
import path from "node:path";
import { hookMutationExecute } from "@/lib/rick-approval-gate-ordering/hooks";

export type DiagnosisSeverity = "info" | "warn" | "error" | "blocker";

export type DiagnosisFinding = {
  code: string;
  severity: DiagnosisSeverity;
  message: string;
  target?: string;
};

export type DiagnosisResult = {
  diagnosisId: string;
  stageId: string;
  ok: boolean;
  findings: DiagnosisFinding[];
  staleOrBrokenDetected: boolean;
  timestamp: string;
  /** Explicit: diagnosis never authorizes mutation. */
  grantsMutation: false;
};

export type MutationScope = {
  allowedFiles: string[];
  allowedTargets: string[];
  reason: string;
};

export type MutationAuthorization = {
  authorized: boolean;
  reason: string;
  scope: MutationScope | null;
  diagnosisId: string | null;
  authorizationId: string | null;
};

export type MutationReceipt = {
  receiptId: string;
  diagnosisId: string | null;
  authorizationId: string | null;
  requested: boolean;
  attempted: boolean;
  verified: boolean;
  unexpectedMutations: string[];
  rolledBack: boolean;
  stopped: boolean;
  detail: string;
  timestamp: string;
};

function id(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(16).slice(2, 8)}`;
}

export function makeDiagnosis(input: {
  stageId: string;
  findings: DiagnosisFinding[];
}): DiagnosisResult {
  const staleOrBrokenDetected = input.findings.some(
    (f) => f.severity === "error" || f.severity === "blocker",
  );
  return {
    diagnosisId: id("diag"),
    stageId: input.stageId,
    ok: !staleOrBrokenDetected,
    findings: input.findings,
    staleOrBrokenDetected,
    timestamp: new Date().toISOString(),
    grantsMutation: false,
  };
}

/**
 * Finding broken/stale state does NOT authorize mutation.
 * Requires an explicit authorizeMutation call with exact scope.
 */
export function checkMutationAuthorization(input: {
  diagnosis: DiagnosisResult | null;
  explicitAuthorize: boolean;
  scope: MutationScope | null;
}): MutationAuthorization {
  if (!input.explicitAuthorize) {
    return {
      authorized: false,
      reason: "diagnosis_alone_never_grants_mutation",
      scope: null,
      diagnosisId: input.diagnosis?.diagnosisId || null,
      authorizationId: null,
    };
  }
  if (!input.scope || input.scope.allowedFiles.length === 0) {
    return {
      authorized: false,
      reason: "exact_mutation_scope_required",
      scope: null,
      diagnosisId: input.diagnosis?.diagnosisId || null,
      authorizationId: null,
    };
  }
  if (input.diagnosis?.grantsMutation) {
    // Type system forbids this; fail closed if somehow set.
    return {
      authorized: false,
      reason: "diagnosis_grants_mutation_flag_illegal",
      scope: null,
      diagnosisId: input.diagnosis.diagnosisId,
      authorizationId: null,
    };
  }
  return {
    authorized: true,
    reason: "explicit_authorization_with_bound_scope",
    scope: input.scope,
    diagnosisId: input.diagnosis?.diagnosisId || null,
    authorizationId: id("mutauth"),
  };
}

export function detectUnexpectedMutations(input: {
  scope: MutationScope;
  attemptedFiles: string[];
}): string[];
export function detectUnexpectedMutations(input: {
  scope: ExactMutationScope;
  changedFiles: readonly string[];
  changedTargets: readonly string[];
}): UnexpectedMutationDetection;
export function detectUnexpectedMutations(input: {
  scope: MutationScope | ExactMutationScope;
  attemptedFiles?: string[];
  changedFiles?: readonly string[];
  changedTargets?: readonly string[];
}): string[] | UnexpectedMutationDetection {
  if ("changedFiles" in input && input.changedFiles !== undefined) {
    const allowedFiles = new Set(input.scope.allowedFiles);
    const allowedTargets = new Set(input.scope.allowedTargets);
    const unexpectedFiles = uniqueSorted(input.changedFiles).filter(
      (file) => !allowedFiles.has(file),
    );
    const unexpectedTargets = uniqueSorted(input.changedTargets || []).filter(
      (target) => !allowedTargets.has(target),
    );
    return {
      ok: unexpectedFiles.length === 0 && unexpectedTargets.length === 0,
      unexpectedFiles,
      unexpectedTargets,
    };
  }
  const allow = new Set(input.scope.allowedFiles);
  return (input.attemptedFiles || []).filter((f) => !allow.has(f));
}

export function executeScopedMutation(input: {
  authorization: MutationAuthorization;
  attemptedFiles: string[];
}): MutationReceipt {
  const base: MutationReceipt = {
    receiptId: id("mutrcpt"),
    diagnosisId: input.authorization.diagnosisId,
    authorizationId: input.authorization.authorizationId,
    requested: true,
    attempted: false,
    verified: false,
    unexpectedMutations: [],
    rolledBack: false,
    stopped: false,
    detail: "",
    timestamp: new Date().toISOString(),
  };

  if (!input.authorization.authorized || !input.authorization.scope) {
    return {
      ...base,
      stopped: true,
      detail: `mutation_refused:${input.authorization.reason}`,
    };
  }

  const ordered = hookMutationExecute({
    authorized: input.authorization.authorized,
    diagnosisId: input.authorization.diagnosisId,
    authorizationId: input.authorization.authorizationId,
    allowedFiles: input.authorization.scope.allowedFiles,
    attemptedFiles: input.attemptedFiles,
  });
  if (!ordered.allow) {
    return {
      ...base,
      stopped: true,
      detail: `ordered_pipeline_${ordered.outcome}:${ordered.reason}`,
    };
  }

  const unexpected = detectUnexpectedMutations({
    scope: input.authorization.scope,
    attemptedFiles: input.attemptedFiles,
  });
  if (unexpected.length) {
    return {
      ...base,
      attempted: true,
      unexpectedMutations: unexpected,
      rolledBack: true,
      stopped: true,
      verified: false,
      detail: `unexpected_mutation_stop:${unexpected.join(",")}`,
    };
  }

  return {
    ...base,
    attempted: true,
    verified: true,
    detail: `scoped_mutation_ok:${input.attemptedFiles.join(",")}`,
  };
}

export const FIXTURES = {
  staleStateDoesNotAuthorize: (): {
    diagnosis: DiagnosisResult;
    auth: MutationAuthorization;
  } => {
    const diagnosis = makeDiagnosis({
      stageId: "fixture-mutation-scope",
      findings: [
        {
          code: "STALE_STATE",
          severity: "error",
          message: "checkpoint inconsistent with roadmap",
          target: ".hermes/development/CURRENT_CHECKPOINT.json",
        },
      ],
    });
    const auth = checkMutationAuthorization({
      diagnosis,
      explicitAuthorize: false,
      scope: null,
    });
    return { diagnosis, auth };
  },
  unexpectedFileStops: (): MutationReceipt => {
    const diagnosis = makeDiagnosis({
      stageId: "fixture-mutation-scope",
      findings: [{ code: "BROKEN", severity: "warn", message: "x" }],
    });
    const auth = checkMutationAuthorization({
      diagnosis,
      explicitAuthorize: true,
      scope: {
        allowedFiles: ["src/lib/rick-mutation-scope/index.ts"],
        allowedTargets: ["module"],
        reason: "fix typo only",
      },
    });
    return executeScopedMutation({
      authorization: auth,
      attemptedFiles: [
        "src/lib/rick-mutation-scope/index.ts",
        "src/lib/rick-development-supervisor/standing-authority.ts",
      ],
    });
  },
};

export type ExactMutationScope = {
  scopeId: string;
  allowedFiles: string[];
  allowedTargets: string[];
};

export type MutationScopeReceipt = {
  receiptId: string;
  kind: "DIAGNOSIS" | "SCOPE_BINDING" | "AUTHORIZATION" | "STOP";
  subjectId: string;
  detail: string;
  digest: string;
};

export type BoundDiagnosisResult = DiagnosisResult & {
  subject: string;
  outcome: DiagnosisResult["ok"] extends boolean ? "NO_ISSUE" | "ISSUE_FOUND" | "INCONCLUSIVE" : never;
  evidenceHash: string;
  observedAt: string;
  receipt: MutationScopeReceipt;
};

export type BoundMutationAuthorization = {
  authorizationId: string;
  diagnosisId: string;
  scope: ExactMutationScope;
  state: "GRANTED" | "DENIED";
  issuedAt: string;
  receipt: MutationScopeReceipt;
};

export type UnexpectedMutationDetection = {
  ok: boolean;
  unexpectedFiles: string[];
  unexpectedTargets: string[];
};

function stableDigest(value: unknown): string {
  return createHash("sha256")
    .update(JSON.stringify(value))
    .digest("hex")
    .slice(0, 24);
}

function uniqueSorted(values: readonly string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))].sort();
}

function exactFilePath(value: string): string | null {
  const normalized = path.posix.normalize(value.replaceAll("\\", "/"));
  if (
    !normalized ||
    normalized === "." ||
    normalized.startsWith("../") ||
    normalized.includes("/../") ||
    path.posix.isAbsolute(normalized)
  ) {
    return null;
  }
  return normalized;
}

export function buildMutationScopeReceipt(input: {
  kind: MutationScopeReceipt["kind"];
  subjectId: string;
  detail: string;
}): MutationScopeReceipt {
  const digest = stableDigest(input);
  return {
    ...input,
    receiptId: `mutation_${digest.slice(0, 12)}`,
    digest,
  };
}

export function bindExactMutationScope(
  input: { allowedFiles: readonly string[]; allowedTargets: readonly string[] },
): { ok: true; scope: ExactMutationScope; receipt: MutationScopeReceipt } | {
  ok: false;
  reason: string;
} {
  const allowedFiles = uniqueSorted(input.allowedFiles);
  const allowedTargets = uniqueSorted(input.allowedTargets);
  if (allowedFiles.length === 0 || allowedTargets.length === 0) {
    return { ok: false, reason: "exact_files_and_targets_required" };
  }
  const invalidFile = allowedFiles.find((file) => !exactFilePath(file));
  if (invalidFile) {
    return { ok: false, reason: `invalid_relative_file:${invalidFile}` };
  }
  const scopeId = `scope_${stableDigest({ allowedFiles, allowedTargets })}`;
  const scope = { scopeId, allowedFiles, allowedTargets };
  return {
    ok: true,
    scope,
    receipt: buildMutationScopeReceipt({
      kind: "SCOPE_BINDING",
      subjectId: scopeId,
      detail: "exact files and targets bound",
    }),
  };
}

export function buildDiagnosisResult(input: {
  diagnosisId: string;
  stageId?: string;
  subject: string;
  outcome: BoundDiagnosisResult["outcome"];
  evidenceHash: string;
  observedAt: string;
}): BoundDiagnosisResult {
  const staleOrBrokenDetected = input.outcome === "ISSUE_FOUND";
  return {
    diagnosisId: input.diagnosisId,
    stageId: input.stageId || "unspecified",
    ok: input.outcome === "NO_ISSUE",
    findings: [],
    staleOrBrokenDetected,
    timestamp: input.observedAt,
    grantsMutation: false,
    subject: input.subject,
    outcome: input.outcome,
    evidenceHash: input.evidenceHash,
    observedAt: input.observedAt,
    receipt: buildMutationScopeReceipt({
      kind: "DIAGNOSIS",
      subjectId: input.diagnosisId,
      detail: `outcome=${input.outcome}; evidence=${input.evidenceHash}`,
    }),
  };
}

export function buildMutationAuthorization(input: {
  authorizationId: string;
  diagnosisId: string;
  scope: ExactMutationScope;
  state: BoundMutationAuthorization["state"];
  issuedAt: string;
}): BoundMutationAuthorization {
  return {
    ...input,
    receipt: buildMutationScopeReceipt({
      kind: "AUTHORIZATION",
      subjectId: input.authorizationId,
      detail: `diagnosis=${input.diagnosisId}; scope=${input.scope.scopeId}; state=${input.state}`,
    }),
  };
}

/**
 * A diagnosis only records observations. The separate approval must bind its
 * diagnosis ID and exact scope before mutation is allowed.
 */
export function mutationAuthorizationCheck(input: {
  diagnosis: BoundDiagnosisResult;
  authorization: BoundMutationAuthorization | null;
  scope: ExactMutationScope;
}): { allowed: boolean; reason: string } {
  if (!input.authorization) {
    return { allowed: false, reason: "diagnosis_does_not_authorize_mutation" };
  }
  if (input.authorization.state !== "GRANTED") {
    return { allowed: false, reason: "authorization_not_granted" };
  }
  if (input.authorization.diagnosisId !== input.diagnosis.diagnosisId) {
    return { allowed: false, reason: "diagnosis_binding_mismatch" };
  }
  if (input.authorization.scope.scopeId !== input.scope.scopeId) {
    return { allowed: false, reason: "exact_scope_binding_mismatch" };
  }
  return { allowed: true, reason: "separate_authorization_exactly_bound" };
}

export function decideRollbackOrStop(input: {
  detection: UnexpectedMutationDetection;
  rollbackAvailable: boolean;
}): {
  action: "CONTINUE" | "ROLLBACK_AND_STOP" | "STOP";
  receipt: MutationScopeReceipt;
} {
  if (input.detection.ok) {
    return {
      action: "CONTINUE",
      receipt: buildMutationScopeReceipt({
        kind: "STOP",
        subjectId: "scope-check",
        detail: "no unexpected mutation",
      }),
    };
  }
  const action = input.rollbackAvailable ? "ROLLBACK_AND_STOP" : "STOP";
  return {
    action,
    receipt: buildMutationScopeReceipt({
      kind: "STOP",
      subjectId: "scope-check",
      detail: `unexpected files=${input.detection.unexpectedFiles.join(",") || "none"}; targets=${input.detection.unexpectedTargets.join(",") || "none"}`,
    }),
  };
}
