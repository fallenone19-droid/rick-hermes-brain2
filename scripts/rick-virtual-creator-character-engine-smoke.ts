/**
 * Virtual Creator Character Engine smoke.
 * Character-system only — no live posting / spend / deploy.
 */
import { writeFileSync } from "node:fs";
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
  writeFileSync("RICK_VIRTUAL_CREATOR_CHARACTER_ENGINE_REPORT.md", `${body}\n`, "utf8");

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
