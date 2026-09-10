/**
 * Virtual Creator Content Factory smoke.
 * Isolated fixture storage only — does not mutate live canonical VC state.
 * No live posting / spend / publish / deploy.
 *
 * Durable report write is OPT-IN (`RICK_WRITE_DURABLE_REPORT=1`).
 * Default / regression / final-audit runs must not mutate
 * RICK_VIRTUAL_CREATOR_CONTENT_FACTORY_REPORT.md in the worktree.
 */
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  CONTENT_FACTORY_SAFETY,
  formatContentFactoryReport,
  runContentFactoryAcceptance,
} from "../src/lib/rick-virtual-creator/content-factory";

function main(): void {
  console.log("=== Virtual Creator Content Factory smoke ===\n");
  console.log(
    "storage: isolated tmpdir fixture (does not write live CONTENT_FACTORY.json / CHARACTERS.json)\n",
  );

  // Default path uses mkdtemp — never the live workspace canonical store.
  const report = runContentFactoryAcceptance();
  const body = formatContentFactoryReport(report);
  console.log(body);

  const writeDurable = process.env.RICK_WRITE_DURABLE_REPORT === "1";
  if (writeDurable) {
    writeFileSync(
      "RICK_VIRTUAL_CREATOR_CONTENT_FACTORY_REPORT.md",
      `${body}\n`,
      "utf8",
    );
    console.log(
      "wrote durable report: RICK_VIRTUAL_CREATOR_CONTENT_FACTORY_REPORT.md",
    );
  } else {
    const tmp = mkdtempSync(join(tmpdir(), "rick-cf-smoke-"));
    const tmpReport = join(tmp, "CONTENT_FACTORY_REPORT.md");
    writeFileSync(tmpReport, `${body}\n`, "utf8");
    console.log(`wrote isolated report (non-durable): ${tmpReport}`);
  }

  if (!report.ok) {
    console.error("\nSMOKE FAIL: virtual-creator-content-factory");
    process.exit(1);
  }
  if (CONTENT_FACTORY_SAFETY.livePlatformWrites !== "DISABLED") {
    console.error("safety livePlatformWrites not DISABLED");
    process.exit(1);
  }
  if (CONTENT_FACTORY_SAFETY.directPlatformWritePath !== false) {
    console.error("directPlatformWritePath must be false");
    process.exit(1);
  }
  if (CONTENT_FACTORY_SAFETY.autonomousSpending !== "DISABLED") {
    console.error("spend must be DISABLED");
    process.exit(1);
  }
  if (CONTENT_FACTORY_SAFETY.autonomousPublishing !== "DISABLED") {
    console.error("publish must be DISABLED");
    process.exit(1);
  }
  if (CONTENT_FACTORY_SAFETY.productionDeploy !== "DISABLED") {
    console.error("deploy must be DISABLED");
    process.exit(1);
  }
  console.log("\nok  virtual-creator-content-factory smoke PASS");
}

main();
