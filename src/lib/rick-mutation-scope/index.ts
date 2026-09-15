/**
 * Diagnose vs Mutate — diagnosis alone never grants mutation authority.
 */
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
}): string[] {
  const allow = new Set(input.scope.allowedFiles);
  return input.attemptedFiles.filter((f) => !allow.has(f));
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
