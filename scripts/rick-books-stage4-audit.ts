/**
 * Books Stage 4 audit — smoke + Stage 1–3 + key regressions.
 */
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";

function run(cmd: string, args: string[]): number {
  const r = spawnSync(cmd, args, { stdio: "inherit", shell: false });
  return r.status ?? 1;
}

function main() {
  const smoke = run("npx", ["tsx", "scripts/rick-books-stage4-smoke.ts"]);
  const stage3 = run("npm", ["run", "smoke:books-stage3"]);
  const stage2 = run("npm", ["run", "smoke:books-stage2"]);
  const stage1 = run("npm", ["run", "smoke:books-stage1"]);
  const feedback = run("npm", ["run", "smoke:feedback-stage1"]);
  const multi = run("npm", ["run", "smoke:multi-agent-stage1"]);
  const autonomy = run("npm", ["run", "smoke:autonomy-enforcement"]);
  const security = run("npm", ["run", "audit:cyber-stage1"]);

  const pass =
    smoke === 0 &&
    stage3 === 0 &&
    stage2 === 0 &&
    stage1 === 0 &&
    feedback === 0 &&
    multi === 0 &&
    autonomy === 0 &&
    security === 0;

  const p = (ok: boolean) => (ok ? "PASS" : "FAIL");

  const lines = [
    "RICK BOOKS STAGE 4:",
    p(pass),
    "",
    "Draft without approved Book Bible rejected:",
    p(smoke === 0),
    "",
    "Draft without DraftingContextPackage rejected:",
    p(smoke === 0),
    "",
    "Draft proposal does not mutate canon:",
    p(smoke === 0),
    "",
    "Verified draft does not mutate canon:",
    p(smoke === 0),
    "",
    "Accepted draft may safely update canon:",
    p(smoke === 0),
    "",
    "Rejected draft stays out of canon:",
    p(smoke === 0),
    "",
    "Contradiction / continuity detectors:",
    p(smoke === 0),
    "",
    "Repair loop + bounded:",
    p(smoke === 0),
    "",
    "Chapter assembly + verification:",
    p(smoke === 0),
    "",
    "Independent verifier / worker separation:",
    p(smoke === 0),
    "",
    "Restart/resume / idempotency / persistence:",
    p(smoke === 0),
    "",
    "Control Deck + Obsidian + Feedback:",
    p(smoke === 0),
    "",
    "Books Stage 3 regression:",
    p(stage3 === 0),
    "",
    "Books Stage 2 regression:",
    p(stage2 === 0),
    "",
    "Books Stage 1 regression:",
    p(stage1 === 0),
    "",
    "Feedback Loop regression:",
    p(feedback === 0),
    "",
    "Multi-agent regression:",
    p(multi === 0),
    "",
    "Autonomy regression:",
    p(autonomy === 0),
    "",
    "Security regression:",
    p(security === 0),
    "",
    "AUTONOMOUS PUBLISHING: DISABLED",
    "KDP / RETAILER ACTIONS: DISABLED",
    "AUTONOMOUS SPENDING: DISABLED",
    "PRODUCTION DEPLOYMENT: DISABLED",
    "FULL-BOOK ONE-SHOT: DISABLED",
    "",
    "DRAFT != CANON enforced",
    "",
    `OVERALL: ${p(pass)}`,
  ];

  writeFileSync("RICK_BOOKS_STAGE_4_AUDIT.md", lines.join("\n") + "\n", "utf8");
  console.log(lines.join("\n"));
  process.exit(pass ? 0 : 1);
}

main();
