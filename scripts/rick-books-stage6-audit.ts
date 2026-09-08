/**
 * Books Stage 6 audit — smoke + Stage 1–5 + security/autonomy regressions.
 */
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";

function run(cmd: string, args: string[]): number {
  const r = spawnSync(cmd, args, { stdio: "inherit", shell: false });
  return r.status ?? 1;
}

function main() {
  const smoke = run("npx", ["tsx", "scripts/rick-books-stage6-smoke.ts"]);
  const stage5 = run("npm", ["run", "smoke:books-stage5"]);
  const stage4 = run("npm", ["run", "smoke:books-stage4"]);
  const stage3 = run("npm", ["run", "smoke:books-stage3"]);
  const stage2 = run("npm", ["run", "smoke:books-stage2"]);
  const stage1 = run("npm", ["run", "smoke:books-stage1"]);
  const feedback = run("npm", ["run", "smoke:feedback-stage1"]);
  const autonomy = run("npm", ["run", "smoke:autonomy-enforcement"]);
  const security = run("npm", ["run", "audit:cyber-stage1"]);

  const pass =
    smoke === 0 &&
    stage5 === 0 &&
    stage4 === 0 &&
    stage3 === 0 &&
    stage2 === 0 &&
    stage1 === 0 &&
    feedback === 0 &&
    autonomy === 0 &&
    security === 0;

  const p = (ok: boolean) => (ok ? "PASS" : "FAIL");

  const lines = [
    "RICK BOOKS STAGE 6:",
    p(pass),
    "",
    "PUBLISHING PREP != PUBLISHING",
    "",
    "Incomplete manuscript / front matter / chapter order / TOC:",
    p(smoke === 0),
    "",
    "Continuity / high-stakes / metadata / pricing / cover / packages / hashes:",
    p(smoke === 0),
    "",
    "Resume / idempotency / Control Deck / Obsidian / Feedback:",
    p(smoke === 0),
    "",
    "BOOKS STAGE 1 REGRESSION:",
    p(stage1 === 0),
    "",
    "BOOKS STAGE 2 REGRESSION:",
    p(stage2 === 0),
    "",
    "BOOKS STAGE 3 REGRESSION:",
    p(stage3 === 0),
    "",
    "BOOKS STAGE 4 REGRESSION:",
    p(stage4 === 0),
    "",
    "BOOKS STAGE 5 REGRESSION:",
    p(stage5 === 0),
    "",
    "Feedback Loop:",
    p(feedback === 0),
    "",
    "Autonomy regression:",
    p(autonomy === 0),
    "",
    "Security regression:",
    p(security === 0),
    "",
    "AUTONOMOUS PUBLISHING: DISABLED",
    "KDP / RETAILER WRITES: DISABLED",
    "AUTONOMOUS SPENDING: DISABLED",
    "PRODUCTION DEPLOYMENT: DISABLED",
    "",
    "POST-STAGE-6 RETAILER WRITE CAPABILITY:",
    "NOT APPROVED",
  ];

  const body = lines.join("\n");
  console.log(body);
  writeFileSync(
    "RICK_BOOKS_STAGE_6_AUDIT.md",
    `# RICK BOOKS STAGE 6 — AUDIT\n\n\`\`\`\n${body}\n\`\`\`\n`,
  );
  process.exit(pass ? 0 : 1);
}

main();
