/**
 * Rick External Audit Separation Stage 1 smoke.
 */
import assert from "node:assert/strict";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";
import {
  EXTERNAL_AUDIT_FIXTURES,
  formatVerdictSourceForUi,
  labelBuilderResult,
  labelDeterministicValidation,
  labelOpenAiIndependentReview,
  externalPassRequiresIndependent,
} from "../src/lib/rick-external-audit";
} from "../src/lib/rick-external-audit/stage1";

function main(): void {
  console.log("=== Rick External Audit Separation Stage 1 smoke ===\n");
  assert.equal(BUSINESS_OPERATIONS_GATE, true);

  const fixtureLive = EXTERNAL_AUDIT_FIXTURES.fixtureAsLiveBlocked();
  assert.equal(fixtureLive.ok, false);
  console.log("PASS no fixture evidence represented as live");

  const selfExt = EXTERNAL_AUDIT_FIXTURES.selfRatingAsExternalBlocked();
  assert.equal(selfExt.ok, false);
  console.log("PASS no Rick self-rating as external certification");

  const missing = EXTERNAL_AUDIT_FIXTURES.independentRequired();
  assert.equal(missing.ok, false);
  console.log("PASS external PASS requires independent evidence when policy requires");

  const builder = labelBuilderResult({ verdict: "PASS", summary: "builder" });
  const det = labelDeterministicValidation({ verdict: "PASS", summary: "smoke" });
  const openai = labelOpenAiIndependentReview({
    verdict: "APPROVE",
    reviewId: "sup_fixture_live",
    summary: "independent",
    live: true,
  });
  assert.match(formatVerdictSourceForUi(builder), /BUILDER/);
  assert.match(formatVerdictSourceForUi(det), /DETERMINISTIC_VALIDATION/);
  assert.match(formatVerdictSourceForUi(openai), /OPENAI_INDEPENDENT_REVIEW/);
  console.log("PASS evidence origin labels");

  const ok = externalPassRequiresIndependent({
    policyRequiresIndependent: true,
    evidence: [builder, det, openai],
  });
  assert.equal(ok.ok, true);
  console.log("PASS independent evidence accepted when live OpenAI present");

  console.log("\nEXTERNAL AUDIT SEPARATION STAGE 1: PASS");
  console.log("EVIDENCE ORIGIN LABELS: PASS");
  console.log("BUSINESS_OPERATIONS_GATE: UNCHANGED");
  console.log("\nok  rick-external-audit-separation-stage1 smoke PASS");
}

main();
