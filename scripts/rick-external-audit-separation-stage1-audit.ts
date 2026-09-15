import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  controlCenterVerdictSource,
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
  console.log("=== Rick External Audit Separation Stage 1 audit ===\n");
  const root = process.cwd();
  for (const file of [
    "src/lib/rick-external-audit/index.ts",
    "src/lib/rick-external-audit/fixtures.ts",
    "scripts/rick-external-audit-separation-stage1-smoke.ts",
    "scripts/rick-external-audit-separation-stage1-audit.ts",
  ]) {
    assert(existsSync(path.join(root, file)), `module present: ${file}`);
  }

  assert(
    !validateExternalAuditRecord(builderOnlyPassFixture).ok,
    "builder self-rating is not external certification",
  );
  assert(
    !validateExternalAuditRecord(fixtureMisrepresentedAsLiveFixture).ok,
    "fixture is never represented as live",
  );
  assert(
    validateExternalAuditRecord(independentReviewPassFixture).ok,
    "independent evidence permits required external PASS",
  );
  assert(
    controlCenterVerdictSource(builderOnlyPassFixture).includes("BUILDER SELF-ASSESSMENT") &&
      controlCenterVerdictSource(fixtureMisrepresentedAsLiveFixture).includes("not LIVE"),
    "EVIDENCE ORIGIN LABELS",
  );

  const packageJson = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as {
    scripts?: Record<string, string>;
  };
  assert(
    Boolean(packageJson.scripts?.["smoke:rick-external-audit-separation-stage1"]) &&
      Boolean(packageJson.scripts?.["audit:rick-external-audit-separation-stage1"]),
    "npm scripts registered",
  );

  console.log("\nEXTERNAL AUDIT SEPARATION STAGE 1: PASS");
  console.log("EVIDENCE ORIGIN LABELS: PASS");
  console.log("BUSINESS_OPERATIONS_GATE: UNCHANGED");
}

main();
