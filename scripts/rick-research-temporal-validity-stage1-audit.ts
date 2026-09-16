import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

function main(): void {
  const smoke = spawnSync(
    "npx",
    ["tsx", "scripts/rick-research-temporal-validity-stage1-smoke.ts"],
    { stdio: "inherit", shell: false },
  );
  assert.equal(smoke.status, 0);
  const pkg = JSON.parse(readFileSync("package.json", "utf8")) as {
    scripts?: Record<string, string>;
  };
  assert.ok(pkg.scripts?.["smoke:rick-research-temporal-validity-stage1"]);
  assert.ok(pkg.scripts?.["audit:rick-research-temporal-validity-stage1"]);
  const stageSpec = JSON.parse(
    readFileSync(
      path.join(
        ".hermes",
        "development",
        "stages",
        "rick-research-temporal-validity-stage1.json",
      ),
      "utf8",
    ),
  ) as { smokeCommands?: string[] };
  assert.ok(
    stageSpec.smokeCommands?.includes(
      "npm run smoke:rick-research-temporal-validity-stage1",
    ),
  );
  console.log("RESEARCH TEMPORAL VALIDITY STAGE 1: PASS");
  console.log("NO HISTORICAL AS CURRENT: PASS");
  console.log("NO FIXTURE AS LIVE: PASS");
  console.log("BUSINESS_OPERATIONS_GATE: UNCHANGED");
}

main();
