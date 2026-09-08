/**
 * Rick Development Automation Live Acceptance — audit.
 */
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";

function run(cmd: string, args: string[]): number {
  const r = spawnSync(cmd, args, { stdio: "inherit", shell: false });
  return r.status ?? 1;
}

function main() {
  const live = run("npx", [
    "tsx",
    "scripts/rick-dev-automation-live-acceptance-smoke.ts",
  ]);
  const bridge = run("npm", ["run", "smoke:dev-automation-bridge-stage1"]);
  const notif1 = run("npm", [
    "run",
    "smoke:dev-orchestrator-notifications-stage1",
  ]);
  const notif2 = run("npm", [
    "run",
    "smoke:dev-orchestrator-notifications-stage2",
  ]);
  const autonomy = run("npm", ["run", "smoke:autonomy-enforcement"]);
  const security = run("npm", ["run", "audit:cyber-stage1"]);
  const b1 = run("npm", ["run", "smoke:books-stage1"]);
  const b2 = run("npm", ["run", "smoke:books-stage2"]);
  const b3 = run("npm", ["run", "smoke:books-stage3"]);
  const b4 = run("npm", ["run", "smoke:books-stage4"]);
  const b5 = run("npm", ["run", "smoke:books-stage5"]);

  const pass =
    live === 0 &&
    bridge === 0 &&
    notif1 === 0 &&
    notif2 === 0 &&
    autonomy === 0 &&
    security === 0 &&
    b1 === 0 &&
    b2 === 0 &&
    b3 === 0 &&
    b4 === 0 &&
    b5 === 0;

  const p = (ok: boolean) => (ok ? "PASS" : "FAIL");
  const lines = [
    "RICK DEVELOPMENT AUTOMATION LIVE ACCEPTANCE:",
    p(pass),
    "",
    "Focused live-acceptance smoke:",
    p(live === 0),
    "",
    "Automation bridge smoke:",
    p(bridge === 0),
    "",
    "Notifications Stage 1–2:",
    p(notif1 === 0 && notif2 === 0),
    "",
    "Security regression:",
    p(security === 0),
    "",
    "Autonomy regression:",
    p(autonomy === 0),
    "",
    "BOOKS STAGE 1–5 REGRESSION:",
    p(b1 === 0 && b2 === 0 && b3 === 0 && b4 === 0 && b5 === 0),
    "",
    "LIVE DISCORD DELIVERY:",
    "See smoke output (PASS / FAIL / NOT VERIFIED) — never fake PASS",
    "",
    "BOOKS STAGE 6:",
    "PLANNED / NOT APPROVED",
    "",
    "PLATFORM WRITES: DISABLED",
    "AUTONOMOUS SPENDING: DISABLED",
    "AUTONOMOUS PUBLISHING: DISABLED",
    "PRODUCTION DEPLOYMENT: DISABLED",
  ];
  const body = lines.join("\n");
  console.log(body);
  writeFileSync(
    "RICK_DEV_AUTOMATION_LIVE_ACCEPTANCE_AUDIT.md",
    `# RICK DEVELOPMENT AUTOMATION LIVE ACCEPTANCE — AUDIT\n\n\`\`\`\n${body}\n\`\`\`\n`,
  );
  process.exit(pass ? 0 : 1);
}

main();
