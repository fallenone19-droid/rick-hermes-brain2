/**
 * Self-Coding Stage 2 smoke.
 * Isolated tmpdir proof workspace — does not mutate live roadmap/approval/merge policy.
 *
 * Durable report write is OPT-IN (`RICK_WRITE_DURABLE_REPORT=1`).
 */
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  BUSINESS_OPERATIONS_GATE,
  SELF_CODING_SAFETY,
  formatSelfCodingStage2Report,
  runSelfCodingStage2Acceptance,
} from "../src/lib/rick-self-coding";

function main(): void {
  console.log("=== Rick Self-Coding Engine Stage 2 smoke ===\n");
  const report = runSelfCodingStage2Acceptance();
  const body = formatSelfCodingStage2Report(report);
  console.log(body);

  const writeDurable = process.env.RICK_WRITE_DURABLE_REPORT === "1";
  if (writeDurable) {
    writeFileSync("RICK_SELF_CODING_STAGE2_REPORT.md", `${body}\n`, "utf8");
    console.log("wrote durable report: RICK_SELF_CODING_STAGE2_REPORT.md");
  } else {
    const tmp = mkdtempSync(join(tmpdir(), "rick-sc2-smoke-"));
    const tmpReport = join(tmp, "SELF_CODING_STAGE2_REPORT.md");
    writeFileSync(tmpReport, `${body}\n`, "utf8");
    console.log(`wrote isolated report (non-durable): ${tmpReport}`);
  }

  if (!BUSINESS_OPERATIONS_GATE || !SELF_CODING_SAFETY.businessOperationsGate) {
    console.error("BUSINESS_OPERATIONS_GATE weakened");
    process.exit(1);
  }
  if (SELF_CODING_SAFETY.reviewerBypass || SELF_CODING_SAFETY.mergeProtectionWeakening) {
    console.error("reviewer/merge protections weakened");
    process.exit(1);
  }
  if (!report.ok) {
    console.error("\nSMOKE FAIL: self-coding-stage2");
    process.exit(1);
  }
  console.log("\nok  self-coding-stage2 smoke PASS");
}

main();
