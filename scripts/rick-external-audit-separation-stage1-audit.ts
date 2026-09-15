/**
 * External audit separation stage 1 audit.
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";

function main(): void {
  const smoke = spawnSync(
    "npx",
    ["tsx", "scripts/rick-external-audit-separation-stage1-smoke.ts"],
    { stdio: "inherit" },
  );
  if ((smoke.status ?? 1) !== 0) process.exit(1);
  if (BUSINESS_OPERATIONS_GATE !== true) process.exit(1);
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  if (!pkg.scripts?.["smoke:rick-external-audit-separation-stage1"]) process.exit(1);
  const autonomy = spawnSync("npm", ["run", "smoke:autonomy-enforcement"], {
    stdio: "inherit",
  });
  const security = spawnSync("npm", ["run", "security:regression"], {
    stdio: "inherit",
  });
  const supervisor = spawnSync("npm", ["run", "development-supervisor:smoke"], {
    stdio: "inherit",
  });
  if (
    (autonomy.status ?? 1) !== 0 ||
    (security.status ?? 1) !== 0 ||
    (supervisor.status ?? 1) !== 0
  ) {
    process.exit(1);
  }
  console.log("\nok  rick-external-audit-separation-stage1 audit PASS");
}

main();
