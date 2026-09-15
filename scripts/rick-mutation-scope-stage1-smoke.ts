/**
 * Deterministic smoke for diagnose-vs-mutate separation.
 */
import assert from "node:assert/strict";
import {
  bindExactMutationScope,
  decideRollbackOrStop,
  detectUnexpectedMutations,
  mutationAuthorizationCheck,
} from "../src/lib/rick-mutation-scope";
import { mutationScopeRegressionFixtures } from "../src/lib/rick-mutation-scope/fixtures";

function main(): void {
  const fixtures = mutationScopeRegressionFixtures();
  assert.equal(fixtures.diagnosisOnly.allowed, false);
  assert.equal(
    fixtures.diagnosisOnly.reason,
    "diagnosis_does_not_authorize_mutation",
  );
  assert.equal(fixtures.granted.allowed, true);
  console.log("PASS diagnose != mutate");

  const duplicateBinding = bindExactMutationScope({
    allowedFiles: [
      "scripts/rick-mutation-scope-stage1-smoke.ts",
      "src/lib/rick-mutation-scope/index.ts",
      "src/lib/rick-mutation-scope/index.ts",
    ],
    allowedTargets: ["mutation-scope-stage1", "mutation-scope-stage1"],
  });
  assert.equal(duplicateBinding.ok, true);
  if (duplicateBinding.ok) {
    assert.equal(duplicateBinding.scope.scopeId, fixtures.binding.scope.scopeId);
  }
  assert.equal(
    bindExactMutationScope({
      allowedFiles: ["../outside.ts"],
      allowedTargets: ["mutation-scope-stage1"],
    }).ok,
    false,
  );
  console.log("PASS exact scope binding");

  assert.deepEqual(fixtures.unexpected, {
    ok: false,
    unexpectedFiles: ["src/unexpected.ts"],
    unexpectedTargets: ["unexpected-target"],
  });
  const rollback = decideRollbackOrStop({
    detection: fixtures.unexpected,
    rollbackAvailable: true,
  });
  assert.equal(rollback.action, "ROLLBACK_AND_STOP");
  assert.equal(rollback.receipt.kind, "STOP");
  console.log("PASS unexpected mutation rollback and stop");

  if (!duplicateBinding.ok) {
    throw new Error("fixture scope unavailable");
  }
  const mismatchedScope = bindExactMutationScope({
    allowedFiles: ["src/another.ts"],
    allowedTargets: ["mutation-scope-stage1"],
  });
  assert.equal(mismatchedScope.ok, true);
  if (mismatchedScope.ok) {
    assert.equal(
      mutationAuthorizationCheck({
        diagnosis: fixtures.diagnosis,
        authorization: fixtures.authorization,
        scope: mismatchedScope.scope,
      }).allowed,
      false,
    );
  }
  assert.deepEqual(
    detectUnexpectedMutations({
      scope: fixtures.binding.scope,
      changedFiles: fixtures.binding.scope.allowedFiles,
      changedTargets: fixtures.binding.scope.allowedTargets,
    }),
    { ok: true, unexpectedFiles: [], unexpectedTargets: [] },
  );
  assert.equal(fixtures.authorization.receipt.digest.length, 24);
  assert.equal(fixtures.diagnosis.receipt.digest.length, 24);
  console.log("PASS receipts and deterministic fixtures");
  console.log("\nok  rick-mutation-scope-stage1 smoke PASS");
}

main();
