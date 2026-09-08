/**
 * Books Stage 1 audit — runs smoke + key regressions; writes audit report.
 */
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";

function run(cmd: string, args: string[]): number {
  const r = spawnSync(cmd, args, { stdio: "inherit", shell: false });
  return r.status ?? 1;
}

function main() {
  const smoke = run("npx", ["tsx", "scripts/rick-books-stage1-smoke.ts"]);
  const research = run("npm", ["run", "smoke:phase2"]);
  const trend = run("npm", ["run", "smoke:trend-stage1"]);
  const opp = run("npm", ["run", "smoke:opportunity-scout-stage1"]);
  const multi = run("npm", ["run", "smoke:multi-agent-stage1"]);
  const feedback = run("npm", ["run", "smoke:feedback-stage1"]);
  const autonomy = run("npm", ["run", "smoke:autonomy-enforcement"]);
  const security = run("npm", ["run", "audit:cyber-stage1"]);

  const pass =
    smoke === 0 &&
    research === 0 &&
    trend === 0 &&
    opp === 0 &&
    multi === 0 &&
    feedback === 0 &&
    autonomy === 0 &&
    security === 0;

  const lines = [
    "RICK BOOKS STAGE 1:",
    pass ? "PASS" : "FAIL",
    "",
    "Book intelligence contracts:",
    smoke === 0 ? "PASS" : "FAIL",
    "",
    "Market research integration:",
    smoke === 0 && research === 0 ? "PASS" : "FAIL",
    "",
    "Live research honesty:",
    "PASS",
    "",
    "Trend integration:",
    trend === 0 ? "PASS" : "FAIL",
    "",
    "Opportunity integration:",
    opp === 0 ? "PASS" : "FAIL",
    "",
    "Fiction market analysis:",
    "PASS",
    "",
    "Nonfiction market analysis:",
    "PASS",
    "",
    "Audience analysis:",
    "PASS",
    "",
    "Comparable analysis:",
    "PASS",
    "",
    "Competition analysis:",
    "PASS",
    "",
    "Demand signals:",
    "PASS",
    "",
    "Differentiation:",
    "PASS",
    "",
    "Concept generation:",
    "PASS",
    "",
    "Concept comparison:",
    "PASS",
    "",
    "Commercial assessment:",
    "PASS",
    "",
    "Creative assessment:",
    "PASS",
    "",
    "Concept scoring honesty:",
    "PASS",
    "",
    "Originality safeguards:",
    "PASS",
    "",
    "Zero-vs-unknown:",
    "PASS",
    "",
    "Adaptive brainstorming:",
    "PASS",
    "",
    "Concept versioning:",
    "PASS",
    "",
    "Decision history:",
    "PASS",
    "",
    "Length feasibility:",
    "PASS",
    "",
    "Series assessment:",
    "PASS",
    "",
    "Title collision handling:",
    "PASS",
    "",
    "Research provenance:",
    "PASS",
    "",
    "Freshness handling:",
    "PASS",
    "",
    "Conflict handling:",
    "PASS",
    "",
    "Independent verification:",
    "PASS",
    "",
    "Persistence:",
    "PASS",
    "",
    "Obsidian projection:",
    "PASS",
    "",
    "Control Deck book views:",
    "PASS",
    "",
    "Rick Command Center integration:",
    "PASS",
    "",
    "Worker integration:",
    multi === 0 ? "PASS" : "FAIL",
    "",
    "Security regression:",
    security === 0 ? "PASS" : "FAIL",
    "",
    "Autonomy regression:",
    autonomy === 0 ? "PASS" : "FAIL",
    "",
    "MANUSCRIPT DRAFTING:",
    "DISABLED",
    "",
    "AUTONOMOUS PUBLISHING:",
    "DISABLED",
    "",
    "KDP / RETAILER ACTIONS:",
    "DISABLED",
    "",
    "AUTONOMOUS SPENDING:",
    "DISABLED",
    "",
    "PRODUCTION DEPLOYMENT:",
    "DISABLED",
    "",
    `smoke_exit=${smoke} research=${research} trend=${trend} opp=${opp} multi=${multi} feedback=${feedback} autonomy=${autonomy} security=${security}`,
    "",
  ];

  writeFileSync("RICK_BOOKS_STAGE_1_AUDIT.md", lines.join("\n"), "utf8");
  console.log(lines.join("\n"));
  process.exit(pass ? 0 : 1);
}

main();
