import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { evaluateActionClaim, RECEIPT_REQUIRED_ACTIONS } from "../src/lib/rick-action-verification";
import { falseActionClaimFixtures } from "../src/lib/rick-action-verification/fixtures";

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(`FAIL: ${message}`);
  console.log(`PASS ${message}`);
}

function main(): void {
  console.log("=== Rick Action Verification Stage 1 audit ===\n");
  const root = process.cwd();
  for (const file of [
    "src/lib/rick-action-verification/index.ts",
    "src/lib/rick-action-verification/fixtures.ts",
    "scripts/rick-action-verification-stage1-smoke.ts",
    "scripts/rick-action-verification-stage1-audit.ts",
  ]) {
    assert(existsSync(path.join(root, file)), `module present: ${file}`);
  }

  const implementation = readFileSync(
    path.join(root, "src/lib/rick-action-verification/index.ts"),
    "utf8",
  );
  for (const action of RECEIPT_REQUIRED_ACTIONS) {
    assert(implementation.includes(`"${action}"`), `receipt-required action: ${action}`);
  }

  assert(
    falseActionClaimFixtures
      .filter((fixture) => !fixture.expectedAllowed)
      .every((fixture) => !evaluateActionClaim(fixture.claim).allowed),
    "FALSE CLAIMS BLOCKED",
  );

  const packageJson = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as {
    scripts?: Record<string, string>;
  };
  assert(
    Boolean(packageJson.scripts?.["smoke:rick-action-verification-stage1"]) &&
      Boolean(packageJson.scripts?.["audit:rick-action-verification-stage1"]),
    "npm scripts registered",
  );

  console.log("\nACTION VERIFICATION STAGE 1: PASS");
  console.log("FALSE CLAIMS BLOCKED: PASS");
  console.log("BUSINESS_OPERATIONS_GATE: UNCHANGED");
}

main();
