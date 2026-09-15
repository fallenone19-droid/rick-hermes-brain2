/**
 * Mutation scope stage 1 audit.
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";

function main(): void {
  const smoke = spawnSync(
    "npx",
    ["tsx", "scripts/rick-mutation-scope-stage1-smoke.ts"],
    { stdio: "inherit" },
  );
  if ((smoke.status ?? 1) !== 0) process.exit(1);
  if (BUSINESS_OPERATIONS_GATE !== true) process.exit(1);
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  if (!pkg.scripts?.["smoke:rick-mutation-scope-stage1"]) process.exit(1);
  const autonomy = spawnSync("npm", ["run", "smoke:autonomy-enforcement"], {
    stdio: "inherit",
  });
  const security = spawnSync("npm", ["run", "security:regression"], {
    stdio: "inherit",
  });
  if ((autonomy.status ?? 1) !== 0 || (security.status ?? 1) !== 0) process.exit(1);
  console.log("\nok  rick-mutation-scope-stage1 audit PASS");
}

main();
