#!/usr/bin/env npx tsx
import assert from "node:assert/strict";
import { multiAiRuntimeFixtures } from "../src/lib/rick-multi-ai-runtime/fixtures";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";

function main() {
  assert.equal(BUSINESS_OPERATIONS_GATE, true);
  const f = multiAiRuntimeFixtures();
  assert.equal(f.bogClosed, true);
  assert.equal(f.authorityExpansion, false);
  assert.ok(f.snapshot.providers.length >= 3);
  assert.ok(f.snapshot.models.length >= 4);

  assert.equal(f.ordinary.receipt.decision.blocked, false);
  assert.ok(f.ordinary.receipt.decision.selectedModelId);
  assert.equal(f.ordinary.receipt.grantsAuthority, false);
  assert.equal(f.ordinary.receipt.bypassesApprovalGateOrdering, false);
  assert.equal(f.ordinary.receipt.bypassesIdentityBoundary, false);
  assert.equal(f.ordinary.receipt.bypassesMutationScope, false);
  assert.equal(f.ordinary.receipt.bypassesActionVerification, false);

  assert.equal(f.localOnly.receipt.decision.location, "local");
  assert.equal(f.localOnly.receipt.decision.blocked, false);

  assert.equal(
    f.supervisor.receipt.decision.selectedProviderId,
    "openai",
  );
  assert.ok(
    f.supervisor.receipt.decision.selectedModelId?.includes("gpt-4.1-mini"),
  );
  assert.ok(
    !String(f.supervisor.receipt.decision.selectedModelId).includes("fixture"),
  );

  assert.equal(f.supervisorNoKey.receipt.decision.blocked, true);

  assert.equal(f.impossible.receipt.decision.blocked, true);
  assert.ok(f.impossible.receipt.failureProvenance.length > 0);

  assert.ok(f.ordinary.receipt.selectionProvenance.length > 0);
  assert.ok(f.ordinary.receipt.receiptId.startsWith("mar_"));

  console.log("MULTI_AI_RUNTIME STAGE 1: PASS");
  console.log("MODEL ACCESS != AUTHORITY: PASS");
  console.log("OPENAI SUPERVISOR INDEPENDENT: PASS");
  console.log("BUSINESS_OPERATIONS_GATE: CLOSED");
  console.log("AUTHORITY EXPANSION: NO");
  console.log("\nok  rick-multi-ai-runtime-stage1 smoke PASS");
}

main();
