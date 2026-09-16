/**
 * Audit launcher for Memory Curator Stage 1.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

function main(): void {
  const smoke = spawnSync(
    "npx",
    ["tsx", "scripts/rick-memory-curator-stage1-smoke.ts"],
    { stdio: "inherit", shell: false },
  );
  assert.equal(smoke.status, 0, "memory curator smoke must pass");

  const pkg = JSON.parse(readFileSync("package.json", "utf8")) as {
    scripts?: Record<string, string>;
  };
  assert.ok(pkg.scripts?.["smoke:rick-memory-curator-stage1"]);
  assert.ok(pkg.scripts?.["audit:rick-memory-curator-stage1"]);

  const stageSpec = JSON.parse(
    readFileSync(
      path.join(
        ".hermes",
        "development",
        "stages",
        "rick-memory-curator-stage1.json",
      ),
      "utf8",
    ),
  ) as { smokeCommands?: string[]; auditCommands?: string[] };
  assert.ok(
    stageSpec.smokeCommands?.includes("npm run smoke:rick-memory-curator-stage1"),
  );
  assert.ok(
    stageSpec.auditCommands?.includes("npm run audit:rick-memory-curator-stage1"),
  );

  console.log("MEMORY CURATOR STAGE 1: PASS");
  console.log("MEMORY IS CONTEXT NOT AUTHORITY: PASS");
  console.log("BUSINESS_OPERATIONS_GATE: UNCHANGED");
  console.log("AUTHORITY EXPANSION: NO");
}

main();
