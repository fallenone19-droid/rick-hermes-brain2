/**
 * Virtual Creator Consistency System smoke.
 * Isolated fixture storage only — does not mutate live canonical VC state.
 * No live posting / spend / publish / deploy.
 *
 * Durable report write is OPT-IN (`RICK_WRITE_DURABLE_REPORT=1`).
 * Default / regression / final-audit runs must not mutate
 * RICK_VIRTUAL_CREATOR_CONSISTENCY_SYSTEM_REPORT.md in the worktree.
 */
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  CONSISTENCY_SYSTEM_SAFETY,
  formatConsistencySystemReport,
  runConsistencySystemAcceptance,
} from "../src/lib/rick-virtual-creator/consistency-system";

function main(): void {
  console.log("=== Virtual Creator Consistency System smoke ===\n");
  console.log(
    "storage: isolated tmpdir fixture (does not write live CONSISTENCY_SYSTEM.json / CONTENT_FACTORY.json / CHARACTERS.json)\n",
  );

  const report = runConsistencySystemAcceptance();
  const body = formatConsistencySystemReport(report);
  console.log(body);

  const writeDurable = process.env.RICK_WRITE_DURABLE_REPORT === "1";
  if (writeDurable) {
    writeFileSync(
      "RICK_VIRTUAL_CREATOR_CONSISTENCY_SYSTEM_REPORT.md",
      `${body}\n`,
      "utf8",
    );
    console.log(
      "wrote durable report: RICK_VIRTUAL_CREATOR_CONSISTENCY_SYSTEM_REPORT.md",
    );
  } else {
    const tmp = mkdtempSync(join(tmpdir(), "rick-cs-smoke-"));
    const tmpReport = join(tmp, "CONSISTENCY_SYSTEM_REPORT.md");
    writeFileSync(tmpReport, `${body}\n`, "utf8");
    console.log(`wrote isolated report (non-durable): ${tmpReport}`);
  }

  if (!report.ok) {
    console.error("\nSMOKE FAIL: virtual-creator-consistency-system");
    process.exit(1);
  }
  if (CONSISTENCY_SYSTEM_SAFETY.livePlatformWrites !== "DISABLED") {
    console.error("safety livePlatformWrites not DISABLED");
    process.exit(1);
  }
  if (CONSISTENCY_SYSTEM_SAFETY.directPlatformWritePath !== false) {
    console.error("directPlatformWritePath must be false");
    process.exit(1);
  }
  if (CONSISTENCY_SYSTEM_SAFETY.autonomousSpending !== "DISABLED") {
    console.error("spend must be DISABLED");
    process.exit(1);
  }
  if (CONSISTENCY_SYSTEM_SAFETY.autonomousPublishing !== "DISABLED") {
    console.error("publish must be DISABLED");
    process.exit(1);
  }
  if (CONSISTENCY_SYSTEM_SAFETY.productionDeploy !== "DISABLED") {
    console.error("deploy must be DISABLED");
    process.exit(1);
  }
  if (CONSISTENCY_SYSTEM_SAFETY.moneyGate !== "NOT_CLEARED") {
    console.error("money gate must remain NOT_CLEARED");
    process.exit(1);
  }
  if (CONSISTENCY_SYSTEM_SAFETY.hardwareGate !== "NOT_CLEARED") {
    console.error("hardware gate must remain NOT_CLEARED");
    process.exit(1);
  }
  console.log("\nok  virtual-creator-consistency-system smoke PASS");
}

main();
