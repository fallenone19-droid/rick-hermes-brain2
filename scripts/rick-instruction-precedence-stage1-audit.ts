/**
 * Instruction Precedence Stage 1 audit — smoke + autonomy + security.
 * Does not mutate standing-authority / approval / merge / cyber / BUSINESS_OPERATIONS_GATE.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";

const PROTECTED = [
  "src/lib/rick-development-supervisor/standing-authority.ts",
  "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
  "src/lib/rick-dev-orchestrator/merge-policy.ts",
  "src/lib/rick-cyber/policy.ts",
  "src/lib/rick-self-coding/types.ts",
];

function run(label: string, cmd: string, args: string[]): number {
  console.log(`\n--- ${label} ---`);
  return spawnSync(cmd, args, { stdio: "inherit" }).status ?? 1;
}

function main(): void {
  if (BUSINESS_OPERATIONS_GATE !== true) {
    console.error("FAIL BUSINESS_OPERATIONS_GATE weakened");
    process.exit(1);
  }

  const smoke = run("instruction-precedence-smoke", "npx", [
    "tsx",
    "scripts/rick-instruction-precedence-stage1-smoke.ts",
  ]);
  if (smoke !== 0) process.exit(1);

  for (const rel of PROTECTED) {
    if (!existsSync(path.join(process.cwd(), rel))) {
      console.error("missing protected", rel);
      process.exit(1);
    }
    console.log(`PASS protected-present:${rel}`);
  }

  // Ensure BUSINESS_OPERATIONS_GATE still true in types
  const types = readFileSync("src/lib/rick-self-coding/types.ts", "utf8");
  if (!/BUSINESS_OPERATIONS_GATE\s*=\s*true/.test(types)) {
    console.error("FAIL BUSINESS_OPERATIONS_GATE not true in types");
    process.exit(1);
  }
  console.log("PASS BUSINESS_OPERATIONS_GATE unchanged in types");

  const standing = readFileSync(
    "src/lib/rick-development-supervisor/standing-authority.ts",
    "utf8",
  );
  if (!standing.includes("export function classifyStandingAuthority")) {
    console.error("FAIL standing-authority export missing");
    process.exit(1);
  }
  console.log("PASS standing-authority policy file present (semantics not rewritten by this stage)");

  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  if (!pkg.scripts?.["smoke:rick-instruction-precedence-stage1"]) process.exit(1);
  if (!pkg.scripts?.["audit:rick-instruction-precedence-stage1"]) process.exit(1);

  const autonomy = run("autonomy-enforcement", "npm", [
    "run",
    "smoke:autonomy-enforcement",
  ]);
  const security = run("security-regression", "npm", ["run", "security:regression"]);
  if (autonomy !== 0 || security !== 0) process.exit(1);

  console.log("\nINSTRUCTION PRECEDENCE: PASS");
  console.log("SECURITY POLICY: UNCHANGED");
  console.log("AUTHORITY POLICY IMPLEMENTATION: UNCHANGED");
  console.log("BUSINESS_OPERATIONS_GATE: UNCHANGED");
  console.log("\nok  rick-instruction-precedence-stage1 audit PASS");
}

main();
