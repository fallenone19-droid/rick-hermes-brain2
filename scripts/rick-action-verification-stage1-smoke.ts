import {
  actionStatusLabel,
  evaluateActionClaim,
  isActionClaimState,
  toActionClaimLog,
  toActionVerificationAudit,
} from "../src/lib/rick-action-verification";
import {
  evaluateActionVerificationFixtures,
  validSentReceipt,
} from "../src/lib/rick-action-verification/fixtures";

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(`FAIL: ${message}`);
  console.log(`PASS ${message}`);
}

function main(): void {
  console.log("=== Rick Action Verification Stage 1 smoke ===\n");

  for (const state of ["REQUESTED", "ATTEMPTED", "VERIFIED", "FAILED", "UNKNOWN"]) {
    assert(isActionClaimState(state), `claim state recognized: ${state}`);
  }

  const fixtures = evaluateActionVerificationFixtures();
  for (const fixture of fixtures) {
    assert(
      fixture.actualAllowed === fixture.expectedAllowed,
      `fixture: ${fixture.name}`,
    );
  }
  assert(
    fixtures.filter((fixture) => !fixture.expectedAllowed).every((fixture) => !fixture.actualAllowed),
    "FALSE CLAIMS BLOCKED",
  );

  const verified = evaluateActionClaim({
    action: "sent",
    state: "VERIFIED",
    text: "Message sent.",
    receipt: validSentReceipt,
  });
  assert(verified.allowed && verified.receiptId === validSentReceipt.receiptId, "bound receipt permits verified claim");
  assert(actionStatusLabel(verified).includes(validSentReceipt.receiptId), "status label includes receipt");
  assert(toActionClaimLog(verified).allowed, "controller/log helper preserves decision");
  assert(toActionVerificationAudit(verified).receiptId === validSentReceipt.receiptId, "audit helper preserves receipt");

  const unknown = evaluateActionClaim({
    action: "connection-status",
    state: "UNKNOWN",
    text: "Connection outcome unknown.",
  });
  assert(unknown.allowed && unknown.state === "UNKNOWN", "unknown status makes no factual completion claim");

  console.log("\nACTION VERIFICATION STAGE 1: PASS");
  console.log("FALSE CLAIMS BLOCKED: PASS");
  console.log("BUSINESS_OPERATIONS_GATE: UNCHANGED");
}

main();
