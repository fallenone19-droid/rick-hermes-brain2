/**
 * Fixed inputs for mutation-scope regression checks.
 */
import {
  bindExactMutationScope,
  buildDiagnosisResult,
  buildMutationAuthorization,
  detectUnexpectedMutations,
  mutationAuthorizationCheck,
} from "./index";

export function mutationScopeRegressionFixtures() {
  const binding = bindExactMutationScope({
    allowedFiles: [
      "src/lib/rick-mutation-scope/index.ts",
      "scripts/rick-mutation-scope-stage1-smoke.ts",
    ],
    allowedTargets: ["mutation-scope-stage1"],
  });
  if (!binding.ok) {
    throw new Error(binding.reason);
  }
  const diagnosis = buildDiagnosisResult({
    diagnosisId: "diagnosis_fixture_001",
    subject: "fixture subject",
    outcome: "ISSUE_FOUND",
    evidenceHash: "evidence_fixture_001",
    observedAt: "2026-01-01T00:00:00.000Z",
  });
  const authorization = buildMutationAuthorization({
    authorizationId: "authorization_fixture_001",
    diagnosisId: diagnosis.diagnosisId,
    scope: binding.scope,
    state: "GRANTED",
    issuedAt: "2026-01-01T00:01:00.000Z",
  });

  return {
    binding,
    diagnosis,
    authorization,
    diagnosisOnly: mutationAuthorizationCheck({
      diagnosis,
      authorization: null,
      scope: binding.scope,
    }),
    granted: mutationAuthorizationCheck({
      diagnosis,
      authorization,
      scope: binding.scope,
    }),
    unexpected: detectUnexpectedMutations({
      scope: binding.scope,
      changedFiles: [
        "src/lib/rick-mutation-scope/index.ts",
        "src/unexpected.ts",
      ],
      changedTargets: ["mutation-scope-stage1", "unexpected-target"],
    }),
  };
}
