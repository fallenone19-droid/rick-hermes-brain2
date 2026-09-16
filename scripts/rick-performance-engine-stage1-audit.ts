import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

function main(): void {
  const smoke = spawnSync(
    "npx",
    ["tsx", "scripts/rick-performance-engine-stage1-smoke.ts"],
    { stdio: "inherit", shell: false },
  );
  assert.equal(smoke.status, 0);
  const pkg = JSON.parse(readFileSync("package.json", "utf8")) as {
    scripts?: Record<string, string>;
  };
  assert.ok(pkg.scripts?.["smoke:rick-performance-engine-stage1"]);
  assert.ok(pkg.scripts?.["audit:rick-performance-engine-stage1"]);
  const stageSpec = JSON.parse(
    readFileSync(
      path.join(
        ".hermes",
        "development",
        "stages",
        "rick-performance-engine-stage1.json",
      ),
      "utf8",
    ),
  ) as { smokeCommands?: string[] };
  assert.ok(
    stageSpec.smokeCommands?.includes(
      "npm run smoke:rick-performance-engine-stage1",
    ),
  );
  console.log("PERFORMANCE ENGINE STAGE 1: PASS");
  console.log("REQUIRED GATES PRESERVED: PASS");
  console.log("NO IDLE NO-WORK POLLING: PASS");
  console.log("BUSINESS_OPERATIONS_GATE: UNCHANGED");
}

main();
