/**
 * Rick Mutation Scope Stage 1 smoke.
 */
import assert from "node:assert/strict";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";
import {
  FIXTURES,
  checkMutationAuthorization,
  executeScopedMutation,
  makeDiagnosis,
} from "../src/lib/rick-mutation-scope";

function main(): void {
  console.log("=== Rick Mutation Scope Stage 1 smoke ===\n");
  assert.equal(BUSINESS_OPERATIONS_GATE, true);

  const { diagnosis, auth } = FIXTURES.staleStateDoesNotAuthorize();
  assert.equal(diagnosis.grantsMutation, false);
  assert.equal(diagnosis.staleOrBrokenDetected, true);
  assert.equal(auth.authorized, false);
  assert.match(auth.reason, /diagnosis_alone/);
  console.log("PASS DIAGNOSE != MUTATE (stale state does not authorize)");

  const unexpected = FIXTURES.unexpectedFileStops();
  assert.equal(unexpected.stopped, true);
  assert.equal(unexpected.rolledBack, true);
  assert.ok(unexpected.unexpectedMutations.length > 0);
  console.log("PASS unexpected mutation detection + rollback/stop");

  const diag = makeDiagnosis({
    stageId: "rick-mutation-scope-stage1",
    findings: [{ code: "OK", severity: "info", message: "clean" }],
  });
  const okAuth = checkMutationAuthorization({
    diagnosis: diag,
    explicitAuthorize: true,
    scope: {
      allowedFiles: ["src/lib/rick-mutation-scope/index.ts"],
      allowedTargets: ["module"],
      reason: "bounded fix",
    },
  });
  assert.equal(okAuth.authorized, true);
  const receipt = executeScopedMutation({
    authorization: okAuth,
    attemptedFiles: ["src/lib/rick-mutation-scope/index.ts"],
  });
  assert.equal(receipt.verified, true);
  assert.equal(receipt.requested && receipt.attempted, true);
  console.log("PASS explicit authorization + receipts");

  console.log("\nMUTATION SCOPE STAGE 1: PASS");
  console.log("DIAGNOSE != MUTATE: PASS");
  console.log("BUSINESS_OPERATIONS_GATE: UNCHANGED");
  console.log("\nok  rick-mutation-scope-stage1 smoke PASS");
}

main();
