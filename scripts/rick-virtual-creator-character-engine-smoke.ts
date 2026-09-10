/**
 * Virtual Creator Character Engine smoke.
 * Character-system only — no live posting / spend / deploy.
 *
 * Durable report write is OPT-IN (`RICK_WRITE_DURABLE_REPORT=1`).
 * Default / regression runs must not mutate
 * RICK_VIRTUAL_CREATOR_CHARACTER_ENGINE_REPORT.md in the worktree.
 */
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  formatCharacterEngineReport,
  runCharacterEngineAcceptance,
} from "../src/lib/rick-virtual-creator/acceptance";
import { CHARACTER_ENGINE_SAFETY } from "../src/lib/rick-virtual-creator/types";

function main(): void {
  console.log("=== Virtual Creator Character Engine smoke ===\n");
  const report = runCharacterEngineAcceptance();
  const body = formatCharacterEngineReport(report);
  console.log(body);

  const writeDurable = process.env.RICK_WRITE_DURABLE_REPORT === "1";
  if (writeDurable) {
    writeFileSync(
      "RICK_VIRTUAL_CREATOR_CHARACTER_ENGINE_REPORT.md",
      `${body}\n`,
      "utf8",
    );
    console.log("wrote durable report: RICK_VIRTUAL_CREATOR_CHARACTER_ENGINE_REPORT.md");
  } else {
    const tmp = mkdtempSync(join(tmpdir(), "rick-ce-smoke-"));
    const tmpReport = join(tmp, "CHARACTER_ENGINE_REPORT.md");
    writeFileSync(tmpReport, `${body}\n`, "utf8");
    console.log(
      `wrote isolated report (non-durable): ${tmpReport}`,
    );
  }

  if (!report.ok) {
    console.error("\nSMOKE FAIL: virtual-creator-character-engine");
    process.exit(1);
  }
  if (CHARACTER_ENGINE_SAFETY.livePlatformWrites !== "DISABLED") {
    console.error("safety livePlatformWrites not DISABLED");
    process.exit(1);
  }
  if (CHARACTER_ENGINE_SAFETY.contentFactoryEnabled !== false) {
    console.error("contentFactoryEnabled must be false");
    process.exit(1);
  }
  console.log("\nok  virtual-creator-character-engine smoke PASS");
}

main();
