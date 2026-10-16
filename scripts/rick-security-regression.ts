/**
 * Unified security regression gate.
 * Run: npm run security:regression
 *
 * Intentionally fails if RICK_INSECURE_ALLOW_ALL=1 or any stage smoke fails.
 */
import { spawnSync } from "node:child_process";
import { securityRegressionInvariantsPass } from "../src/lib/rick-cyber/security-regression";

function run(script: string): boolean {
  console.log(`\n>>> ${script}`);
  const r = spawnSync("npm", ["run", script], {
    cwd: process.cwd(),
    encoding: "utf8",
    stdio: "inherit",
  });
  return r.status === 0;
}

async function main() {
  console.log("=== Rick security:regression ===");

  const inv = await securityRegressionInvariantsPass();
  for (const i of inv.items) {
    console.log(`${i.ok ? "ok " : "FAIL"} ${i.id} — ${i.detail}`);
  }
  if (!inv.ok) {
    console.error("\nINVARIANTS FAIL");
    process.exit(1);
  }

  const scripts = [
    "smoke:security-abuse",
    "smoke:pr-secret-scan",
    "smoke:cyber-stage1",
    "smoke:cyber-stage2",
    "smoke:cyber-stage3",
    "smoke:cyber-stage4",
    "smoke:cyber-stage5",
    "smoke:autonomy-enforcement",
  ];

  for (const s of scripts) {
    if (!run(s)) {
      console.error(`\nsecurity:regression FAIL at ${s}`);
      process.exit(1);
    }
  }

  console.log("\n=== security:regression PASS ===");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
