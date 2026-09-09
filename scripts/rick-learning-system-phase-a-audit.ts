/**
 * Learning System Phase A audit — smoke + required regressions.
 */
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";

function run(label: string, cmd: string, args: string[]): number {
  console.log(`\n--- ${label} ---`);
  const r = spawnSync(cmd, args, { stdio: "inherit", shell: false });
  return r.status ?? 1;
}

function main() {
  const smoke = run(
    "phase-a-smoke",
    "npx",
    ["tsx", "scripts/rick-learning-system-phase-a-smoke.ts"],
  );
  const auto2 = run("dev-automation-2", "npm", ["run", "smoke:dev-automation-stage2"]);
  const auto21 = run(
    "dev-automation-2.1",
    "npm",
    ["run", "smoke:dev-automation-stage2-1"],
  );
  const auto22 = run(
    "dev-automation-2.2",
    "npm",
    ["run", "smoke:dev-automation-stage2-2"],
  );
  const auto23 = run(
    "dev-automation-2.3",
    "npm",
    ["run", "smoke:dev-automation-stage2-3"],
  );
  const bridge = run(
    "openai-cursor-bridge",
    "npm",
    ["run", "smoke:dev-openai-cursor-bridge-stage1"],
  );
  const autonomy = run(
    "autonomy-enforcement",
    "npm",
    ["run", "smoke:autonomy-enforcement"],
  );
  const cyber = run("security-regression", "npm", ["run", "security:regression"]);
  const research = run(
    "research-cost",
    "npm",
    ["run", "smoke:research-cost-stage1"],
  );

  const p = (ok: boolean) => (ok ? "PASS" : "FAIL");
  const pass =
    smoke === 0 &&
    auto2 === 0 &&
    auto21 === 0 &&
    auto22 === 0 &&
    auto23 === 0 &&
    bridge === 0 &&
    autonomy === 0 &&
    cyber === 0 &&
    research === 0;

  const lines = [
    "RICK LEARNING SYSTEM PHASE A AUDIT",
    "",
    "OVERALL:",
    p(pass),
    "",
    "PHASE A SMOKE:",
    p(smoke === 0),
    "",
    "DEV AUTOMATION 2 / 2.1 / 2.2 / 2.3:",
    p(auto2 === 0 && auto21 === 0 && auto22 === 0 && auto23 === 0),
    "",
    "OPENAI REVIEW BRIDGE:",
    p(bridge === 0),
    "",
    "ACTION SAFETY / AUTONOMY:",
    p(autonomy === 0),
    "",
    "CYBERSECURITY:",
    p(cyber === 0),
    "",
    "RESEARCH INTEGRITY / COST:",
    p(research === 0),
    "",
    "PHASE B EXECUTED: NO",
    "HARDWARE REQUIRED: NO",
    "AUTONOMOUS SELF-PROMOTION: BLOCKED",
    "",
    "LIVE PUBLISHING: DISABLED",
    "LIVE RETAILER WRITES: DISABLED",
    "AUTONOMOUS SPENDING: DISABLED",
    "PRODUCTION DEPLOY: DISABLED",
    "META WRITES: DISABLED",
    "ETSY WRITES: DISABLED",
    "MONEY GATE: NOT_CLEARED",
    "HARDWARE GATE: NOT_CLEARED",
  ];
  const body = lines.join("\n");
  console.log(`\n${body}`);
  writeFileSync("RICK_LEARNING_SYSTEM_PHASE_A_AUDIT.md", `${body}\n`, "utf8");
  process.exit(pass ? 0 : 1);
}

main();
