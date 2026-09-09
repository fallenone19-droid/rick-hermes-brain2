/**
 * Learning System Phase A smoke — model-agnostic learning control plane.
 * No GPU training. No Phase B. No autonomous self-promotion.
 */
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import {
  formatPhaseAReport,
  runPhaseAAcceptance,
} from "../src/lib/rick-learning-system/acceptance";
import { SAFETY_FLAGS } from "../src/lib/rick-learning-system/engine";

async function main() {
  console.log("=== Learning System Phase A smoke ===\n");
  const report = await runPhaseAAcceptance({ checkBooksStage7: true });
  const body = formatPhaseAReport(report);
  console.log(body);
  writeFileSync("RICK_LEARNING_SYSTEM_PHASE_A_REPORT.md", `${body}\n`, "utf8");

  assert.equal(report.implementation, "PASS");
  assert.equal(report.phaseBExecuted, "NO");
  assert.equal(report.hardwareRequired, "NO");
  assert.equal(report.autonomousSelfPromotion, "BLOCKED");
  assert.equal(SAFETY_FLAGS.livePublishing, "DISABLED");
  assert.equal(SAFETY_FLAGS.autonomousSpending, "DISABLED");
  assert.equal(SAFETY_FLAGS.productionDeploy, "DISABLED");
  assert.equal(SAFETY_FLAGS.hardwareGate, "NOT_CLEARED");
  assert.equal(SAFETY_FLAGS.moneyGate, "NOT_CLEARED");
  assert.equal(SAFETY_FLAGS.phaseBExecution, "NO");
  assert.ok(report.checks.every((c) => c.pass), "all 20 checks must pass");
  console.log("\nok  learning-system-phase-a smoke PASS");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
