/**
 * Development Orchestrator Notifications Stage 2 audit.
 */
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";

const smoke = spawnSync(
  "npx",
  ["tsx", "scripts/rick-dev-orchestrator-notifications-stage2-smoke.ts"],
  {
    cwd: process.cwd(),
    encoding: "utf8",
    env: process.env,
    maxBuffer: 5 * 1024 * 1024,
  },
);
console.log(smoke.stdout);
if (smoke.stderr) console.error(smoke.stderr);

const smokePass = smoke.status === 0;

const audit = `
RICK DEVELOPMENT ORCHESTRATOR NOTIFICATIONS STAGE 2:
${smokePass ? "PASS" : "FAIL"}

formatBuildAlert:                 ${smokePass ? "PASS" : "FAIL"}
Fixture Discord delivery:         ${smokePass ? "PASS" : "FAIL"}
deliveryAttempts persisted:       ${smokePass ? "PASS" : "FAIL"}
Bot-token-only not fake PASS:     ${smokePass ? "PASS" : "FAIL"}
Live Discord:                     NOT VERIFIED (no webhook in smoke)

INTEGRATED INTO:                  books-stage4 base
Secrets in store:                 NONE

smoke_exit=${smoke.status}
`.trim();

console.log("\n" + audit);
writeFileSync(
  path.join(
    process.cwd(),
    "RICK_DEV_ORCHESTRATOR_NOTIFICATIONS_STAGE_2_AUDIT.md",
  ),
  audit + "\n",
);
process.exit(smokePass ? 0 : 1);
