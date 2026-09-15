import {
  controlCenterVerdictSource,
  createExternalAuditRecord,
  fixtureIsNotLive,
  isEvidenceOrigin,
  validateExternalAuditRecord,
} from "../src/lib/rick-external-audit";
import {
  builderOnlyPassFixture,
  fixtureMisrepresentedAsLiveFixture,
  independentReviewPassFixture,
} from "../src/lib/rick-external-audit/fixtures";

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(`FAIL: ${message}`);
  console.log(`PASS ${message}`);
}

function main(): void {
  console.log("=== Rick External Audit Separation Stage 1 smoke ===\n");

  for (const origin of [
    "BUILDER",
    "DETERMINISTIC_VALIDATION",
    "OPENAI_INDEPENDENT_REVIEW",
    "FIXTURE",
    "LIVE",
  ]) {
    assert(isEvidenceOrigin(origin), `evidence origin recognized: ${origin}`);
  }

  const builderOnly = validateExternalAuditRecord(builderOnlyPassFixture);
  assert(!builderOnly.ok, "builder-only PASS is not independent certification");
  assert(
    controlCenterVerdictSource(builderOnlyPassFixture).includes("not external certification"),
    "Control Center labels builder self-assessment",
  );

  const fixtureBoundary = fixtureIsNotLive(
    fixtureMisrepresentedAsLiveFixture.evidence[0],
  );
  assert(!fixtureBoundary.ok, "fixture evidence cannot be represented as LIVE");

  const independent = createExternalAuditRecord(independentReviewPassFixture);
  assert(
    validateExternalAuditRecord(independent).ok,
    "independent review evidence supports required external PASS",
  );
  assert(
    controlCenterVerdictSource(independent) === "OPENAI INDEPENDENT REVIEW",
    "Control Center displays verdict source",
  );

  console.log("\nEXTERNAL AUDIT SEPARATION STAGE 1: PASS");
  console.log("EVIDENCE ORIGIN LABELS: PASS");
  console.log("BUSINESS_OPERATIONS_GATE: UNCHANGED");
}

main();
