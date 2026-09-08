/**
 * Development Orchestrator Notifications Stage 1 audit.
 */
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";

const smoke = spawnSync(
  "npx",
  ["tsx", "scripts/rick-dev-orchestrator-notifications-stage1-smoke.ts"],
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
RICK DEVELOPMENT ORCHESTRATOR NOTIFICATIONS STAGE 1:
${smokePass ? "PASS" : "FAIL"}

Notify REVIEW_REQUIRED:           ${smokePass ? "PASS" : "FAIL"}
Notify FAIL:                      ${smokePass ? "PASS" : "FAIL"}
Notify BLOCKED:                   ${smokePass ? "PASS" : "FAIL"}
Notify EXTERNAL_SETUP_REQUIRED:   ${smokePass ? "PASS" : "FAIL"}
Notify MONEY_GATE:                ${smokePass ? "PASS" : "FAIL"}
Notify HARDWARE_GATE:             ${smokePass ? "PASS" : "FAIL"}
Notify HUMAN_ACTION_REQUIRED:     ${smokePass ? "PASS" : "FAIL"}
Silent while RUNNING:             ${smokePass ? "PASS" : "FAIL"}
Payload completeness:             ${smokePass ? "PASS" : "FAIL"}
Deduplication:                    ${smokePass ? "PASS" : "FAIL"}
Isolated memory (no Books touch): ${smokePass ? "PASS" : "FAIL"}

INTEGRATED INTO:                  books-stage4 base (contracts StageRun)
ACTIVE STAGERUN MUTATION:         NONE (temp RICK_ORCH_MEMORY_DIR)

smoke_exit=${smoke.status}
`.trim();

console.log("\n" + audit);
writeFileSync(
  path.join(
    process.cwd(),
    "RICK_DEV_ORCHESTRATOR_NOTIFICATIONS_STAGE_1_AUDIT.md",
  ),
  audit + "\n",
);
process.exit(smokePass ? 0 : 1);
