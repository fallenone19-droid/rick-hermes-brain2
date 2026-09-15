/**
 * Control Center Stage 1 audit — smoke + required regressions.
 * Does not mutate approval/merge/security policy files.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  PROTECTED_FILES,
  controlCenterFilesPresent,
  protectionsIntact,
} from "../src/lib/rick-control-center/acceptance";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";

function run(label: string, cmd: string, args: string[]): number {
  console.log(`\n--- ${label} ---`);
  const r = spawnSync(cmd, args, { stdio: "inherit", shell: false });
  return r.status ?? 1;
}

function main(): void {
  const root = process.cwd();
  const smoke = run("control-center-smoke", "npx", [
    "tsx",
    "scripts/rick-control-center-stage1-smoke.ts",
  ]);
  if (smoke !== 0) process.exit(1);

  const files = controlCenterFilesPresent(root);
  console.log(`${files.ok ? "PASS" : "FAIL"} files`);
  if (!files.ok) process.exit(1);

  const prot = protectionsIntact(root);
  console.log(`${prot.ok ? "PASS" : "FAIL"} ${prot.detail}`);
  if (!prot.ok) process.exit(1);

  if (BUSINESS_OPERATIONS_GATE !== true) {
    console.error("FAIL BUSINESS_OPERATIONS_GATE");
    process.exit(1);
  }

  for (const rel of PROTECTED_FILES) {
    const present = existsSync(path.join(root, rel));
    console.log(`${present ? "PASS" : "FAIL"} protected-present:${rel}`);
    if (!present) process.exit(1);
  }

  const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
  const scriptsOk =
    Boolean(pkg.scripts?.["smoke:rick-control-center-stage1"]) &&
    Boolean(pkg.scripts?.["audit:rick-control-center-stage1"]);
  console.log(`${scriptsOk ? "PASS" : "FAIL"} package.json scripts`);
  if (!scriptsOk) process.exit(1);

  const autonomy = run("autonomy-enforcement", "npm", [
    "run",
    "smoke:autonomy-enforcement",
  ]);
  const security = run("security-regression", "npm", ["run", "security:regression"]);
  const cyber = run("cyber-stage1", "npm", ["run", "audit:cyber-stage1"]);
  if (autonomy !== 0 || security !== 0 || cyber !== 0) {
    process.exit(1);
  }

  console.log("\nok  rick-control-center-stage1 audit PASS");
}

main();
