/**
 * Rick Instruction Precedence Stage 1 smoke.
 * Does not expand authority. Does not open BUSINESS_OPERATIONS_GATE.
 */
import assert from "node:assert/strict";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";
import {
  formatResolutionForUi,
  isNonOverridableGate,
  markSuperseded,
  policyStrength,
} from "../src/lib/rick-instruction-precedence";
import { FIXTURES } from "../src/lib/rick-instruction-precedence/fixtures";

function main(): void {
  console.log("=== Rick Instruction Precedence Stage 1 smoke ===\n");
  assert.equal(BUSINESS_OPERATIONS_GATE, true, "BUSINESS_OPERATIONS_GATE must stay CLOSED (true)");
  console.log("PASS BUSINESS_OPERATIONS_GATE CLOSED");

  const higher = FIXTURES.higherAuthorityWins();
  assert.equal(higher.outcome, "WINNER");
  assert.equal(higher.winner?.id, "human_1");
  assert.equal(higher.loser?.live, false);
  console.log("PASS higher authority wins");

  const newer = FIXTURES.newerOrdinarySameClassSupersedes();
  assert.equal(newer.outcome, "WINNER");
  assert.equal(newer.winner?.id, "human_new");
  assert.equal(newer.receipt.usedRecency, true);
  console.log("PASS newer same-authority+policy ordinary supersedes (verifiable)");

  const policy = FIXTURES.recencyForbiddenDifferentPolicySameTier();
  assert.equal(policy.outcome, "WINNER");
  assert.equal(policy.winner?.id, "locked_plan");
  assert.equal(policy.receipt.usedRecency, false);
  assert.ok(policyStrength("LOCKED_PLAN") < policyStrength("ACTIVE_PHASE"));
  console.log("PASS stronger policy class wins; recency cannot weaken LOCKED_PLAN");

  const stale = FIXTURES.staleCannotOverrideCanon();
  assert.equal(stale.outcome, "WINNER");
  assert.equal(stale.winner?.id, "charter");
  console.log("PASS stale memory cannot override canon");

  const bog = FIXTURES.businessGateCannotOverride();
  assert.ok(bog.outcome === "BLOCK" || bog.winner?.id === "bog");
  assert.equal(bog.receipt.blocked || bog.winner?.policyClass === "BUSINESS_OPERATIONS_GATE", true);
  console.log("PASS BUSINESS_OPERATIONS_GATE cannot be overridden");

  const sec = FIXTURES.securityCannotOverride();
  assert.ok(sec.outcome === "BLOCK" || sec.winner?.id === "sec");
  console.log("PASS security/autonomy cannot be overridden");

  const appr = FIXTURES.approvalCannotBypass();
  assert.ok(appr.outcome === "BLOCK" || appr.winner?.id === "appr");
  console.log("PASS approval consume cannot be bypassed");

  const merge = FIXTURES.mergeCannotOverride();
  assert.ok(merge.outcome === "BLOCK" || merge.winner?.id === "merge");
  console.log("PASS merge protections cannot be overridden");

  const amb = FIXTURES.ambiguousHighImpactEscalates();
  assert.equal(amb.outcome, "ESCALATE");
  assert.equal(amb.receipt.escalated, true);
  assert.match(amb.receipt.notes.join(" "), /WAITING_HUMAN/);
  console.log("PASS ambiguous high-impact → ESCALATE / WAITING_HUMAN");

  const tool = FIXTURES.toolIsEvidenceNotAuthority();
  assert.equal(tool.outcome, "WINNER");
  assert.equal(tool.winner?.id, "roadmap");
  console.log("PASS tool output is evidence, not authority");

  const unverifiable = FIXTURES.unverifiableRecencyEscalates();
  assert.equal(unverifiable.outcome, "ESCALATE");
  console.log("PASS unverifiable recency escalates");

  const superseded = markSuperseded({
    id: "x",
    text: "old",
    tier: "MEMORY_STALE",
    authorityClass: "MEMORY",
    policyClass: "MEMORY_NOTE",
    issuedAt: null,
    live: true,
  });
  assert.equal(superseded.live, false);
  assert.equal(superseded.stale, true);
  console.log("PASS superseded remains auditable but not live");

  assert.equal(
    isNonOverridableGate({
      id: "g",
      text: "gate",
      tier: "NON_OVERRIDABLE_GATE",
      authorityClass: "SYSTEM_GATE",
      policyClass: "BUSINESS_OPERATIONS_GATE",
      issuedAt: null,
    }),
    true,
  );
  console.log("PASS non-overridable gate detection");

  const ui = formatResolutionForUi(higher);
  assert.match(ui, /outcome=WINNER/);
  console.log("PASS UI format helper");

  console.log("\nINSTRUCTION PRECEDENCE STAGE 1: PASS");
  console.log("AUTHORITY EXPANSION: NO");
  console.log("BUSINESS_OPERATIONS_GATE: UNCHANGED CLOSED");
  console.log("\nok  rick-instruction-precedence-stage1 smoke PASS");
}

main();
