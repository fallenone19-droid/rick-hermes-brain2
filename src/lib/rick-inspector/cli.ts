/**
 * Inspect one pull request by hand (read-only; costs Claude usage; needs Claude Code signed in on this PC).
 *   npx tsx src/lib/rick-inspector/cli.ts --pr 700 --branch claude/x --item roadmap-item [--task "task text"] [--hermes <folder>]
 * Prints the verdict. Does not gate, close or change anything but the inspection files in the Hermes folder.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { loadLessons } from "../rick-lessons/lessons";
import { pickLessons } from "../rick-report-card/feed";
import { inspectPullRequest } from "./inspect";
import { claudeHeadlessRunner } from "./runner";
import { readConfig } from "./store";

const arg = (n: string) => {
  const i = process.argv.indexOf(n);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const pr = Number(arg("--pr"));
const branch = arg("--branch") ?? "";
const item = arg("--item") ?? `pr-${pr}`;
if (!pr || !branch) {
  console.error("Usage: npx tsx src/lib/rick-inspector/cli.ts --pr N --branch <branch> --item <roadmap item> [--task <text>]");
  process.exit(1);
}
const hermes = arg("--hermes") ?? process.env.HERMES_HOME ?? "/mnt/c/Users/falle/AppData/Local/hermes";
const repoDir = process.cwd();
const git = (a: string[]) => execFileSync("git", a, { cwd: repoDir, encoding: "utf8", timeout: 60_000 }).trim();
git(["fetch", "origin", branch]);
const head = git(["rev-parse", `origin/${branch}`]);
const files = git(["diff", "--name-only", `origin/main...origin/${branch}`]).split("\n").filter(Boolean);
let prText = "";
try {
  prText = execFileSync("/home/omni/.local/bin/origin", ["pr", "view", String(pr)], { encoding: "utf8", timeout: 30_000 });
} catch {
  /* no description available */
}
const rubric = fs.readFileSync(path.join(repoDir, "RickVault", "07 Knowledge", "Skills", "inspection-rubric.md"), "utf8");
const taskText = arg("--task") ?? prText.slice(0, 4000);
const config = { ...readConfig(hermes), enabled: true };
void inspectPullRequest({ repoDir, headSha: head, pr, branch, roadmapItem: item, taskText, prDescription: prText, changedFiles: files, rubric, lessons: pickLessons({ roadmapItem: item, title: taskText, lessons: loadLessons(), hits: {}, max: 8 }), runner: claudeHeadlessRunner({ home: hermes, label: `pull request ${pr}` }), hermesHome: hermes, config }).then((o) => {
  if (o.kind === "verdict") {
    console.log(`${o.verdict.verdict} grade ${o.verdict.grade} (${o.verdict.pattern})`);
    for (const w of o.verdict.wrong) console.log(`WRONG: ${w}`);
    for (const f of o.verdict.fix) console.log(`FIX: ${f}`);
    if (o.verdict.denials.length) console.log(`DENIED (${o.verdict.denials.length}): ${o.verdict.denials.join(" | ")}`);
    process.exit(o.verdict.verdict === "PASS" ? 0 : 1);
  }
  console.log(o.kind === "queued" ? `QUEUED (${o.reason}): ${o.detail}` : `INVALID: ${o.detail}`);
  process.exit(2);
});
