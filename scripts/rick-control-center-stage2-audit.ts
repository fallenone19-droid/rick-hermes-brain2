/**
 * Control Center Stage 2 audit — smoke + required regressions.
 * Does not mutate approval/merge/security/standing-authority policy files.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  PROTECTED_FILES,
  controlCenterStage2FilesPresent,
  protectionsIntact,
  stage2SurfacesPresent,
} from "../src/lib/rick-control-center/acceptance";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";

function run(label: string, cmd: string, args: string[]): number {
  console.log(`\n--- ${label} ---`);
  const r = spawnSync(cmd, args, { stdio: "inherit", shell: false });
  return r.status ?? 1;
}

function main(): void {
  const root = process.cwd();
  const smoke = run("control-center-stage2-smoke", "npx", [
    "tsx",
    "scripts/rick-control-center-stage2-smoke.ts",
  ]);
  if (smoke !== 0) process.exit(1);

  const files = controlCenterStage2FilesPresent(root);
  console.log(`${files.ok ? "PASS" : "FAIL"} files`);
  if (!files.ok) process.exit(1);

  const surfaces = stage2SurfacesPresent(root);
  console.log(`${surfaces.ok ? "PASS" : "FAIL"} ${surfaces.detail}`);
  if (!surfaces.ok) process.exit(1);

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
    Boolean(pkg.scripts?.["smoke:rick-control-center-stage2"]) &&
    Boolean(pkg.scripts?.["audit:rick-control-center-stage2"]);
  console.log(`${scriptsOk ? "PASS" : "FAIL"} package.json scripts`);
  if (!scriptsOk) process.exit(1);

  const autonomy = run("autonomy-enforcement", "npm", [
    "run",
    "smoke:autonomy-enforcement",
  ]);
  const security = run("security-regression", "npm", ["run", "security:regression"]);
  const supervisor = run("development-supervisor-smoke", "npm", [
    "run",
    "development-supervisor:smoke",
  ]);
  if (autonomy !== 0 || security !== 0 || supervisor !== 0) {
    process.exit(1);
  }

  console.log("\nok  rick-control-center-stage2 audit PASS");
}

main();
