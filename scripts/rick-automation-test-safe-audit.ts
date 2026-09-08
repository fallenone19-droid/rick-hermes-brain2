/**
 * Synthetic safe stage audit — smoke only.
 */
import { spawnSync } from "node:child_process";
const r = spawnSync("npx", ["tsx", "scripts/rick-automation-test-safe-smoke.ts"], {
  stdio: "inherit",
});
process.exit(r.status ?? 1);
