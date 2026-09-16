#!/usr/bin/env npx tsx
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";

function run(cmd: string, args: string[]): void {
  const r = spawnSync(cmd, args, { stdio: "inherit", shell: false });
  assert.equal(r.status, 0, `${cmd} ${args.join(" ")}`);
}

assert.equal(BUSINESS_OPERATIONS_GATE, true);
run("npx", [
  "tsx",
  "scripts/rick-control-center-stage3-task-command-live-execution-smoke.ts",
]);

for (const f of [
  "src/lib/rick-control-center-task-command/task-command.ts",
  "control-center/lib/task-command.js",
  "control-center/test/stage3.test.js",
]) {
  assert.equal(existsSync(f), true, f);
}

run("npm", ["run", "smoke:autonomy-enforcement"]);
run("npm", ["run", "security:regression"]);
run("npm", ["run", "smoke:rick-agent-collaboration-stage1"]);
run("npm", ["run", "smoke:rick-control-center-stage2"]);

console.log("CONTROL CENTER STAGE 3: AUDIT PASS");
console.log("TASK COMMAND LIVE EXECUTION: PASS");
console.log("SENSITIVE → HUMAN ATTENTION REQUIRED: PASS");
console.log("BUSINESS_OPERATIONS_GATE: CLOSED");
console.log("AUTHORITY EXPANSION: NO");
console.log(
  "\nok  rick-control-center-stage3-task-command-live-execution audit PASS",
);
