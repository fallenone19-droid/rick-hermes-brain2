/**
 * Audit launcher for diagnose-vs-mutate separation.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

function main(): void {
  const smoke = spawnSync(
    "npx",
    ["tsx", "scripts/rick-mutation-scope-stage1-smoke.ts"],
    { stdio: "inherit", shell: false },
  );
  assert.equal(smoke.status, 0, "mutation scope smoke must pass");

  const pkg = JSON.parse(readFileSync("package.json", "utf8")) as {
    scripts?: Record<string, string>;
  };
  assert.ok(pkg.scripts?.["smoke:rick-mutation-scope-stage1"]);
  assert.ok(pkg.scripts?.["audit:rick-mutation-scope-stage1"]);

  const stageSpec = JSON.parse(
    readFileSync(
      path.join(
        ".hermes",
        "development",
        "stages",
        "rick-mutation-scope-stage1.json",
      ),
      "utf8",
    ),
  ) as { smokeCommands?: string[]; auditCommands?: string[] };
  assert.ok(
    stageSpec.smokeCommands?.includes("npm run smoke:rick-mutation-scope-stage1"),
  );
  assert.ok(
    stageSpec.auditCommands?.includes("npm run audit:rick-mutation-scope-stage1"),
  );

  console.log("MUTATION SCOPE STAGE 1: PASS");
  console.log("DIAGNOSE != MUTATE: PASS");
}

main();
