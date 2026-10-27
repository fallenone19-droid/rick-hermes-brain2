/**
 * Checks that what landed is what Michael approved (read only; no model).
 *   npx tsx scripts/rick-landing-verifier.mts --pr 904 [--write]      one pull request
 *   npx tsx scripts/rick-landing-verifier.mts --recent 10 [--write]   the last 10 consumed gates
 * --write also appends a row to rick-loop-doctor/landing-verifier.jsonl. Design credit: BOUNDARY (MIT, Copyright (c) 2026 Null007Void); see verify.ts.
 */
import { appendLandingRow, findGates, realGit, summaryLine, verifyPullRequest } from "../src/lib/rick-landing-verifier/verify";

const argv = process.argv.slice(2);
const arg = (n: string) => (argv.indexOf(`--${n}`) >= 0 ? argv[argv.indexOf(`--${n}`) + 1] : undefined);
const hermes = process.env.HERMES_HOME || "/mnt/c/Users/falle/AppData/Local/hermes";
const repo = process.env.RICK_LOOP_DOCTOR_REPO || process.cwd();
const git = realGit(repo);
const prs = arg("pr")
  ? [Number(arg("pr"))]
  : findGates(hermes)
      .filter((g) => g.status === "CONSUMED")
      .sort((a, b) => String(b.consumed_at).localeCompare(String(a.consumed_at)))
      .slice(0, Number(arg("recent") || 5))
      .map((g) => Number(g.pr_number));
if (!prs.length || prs.some((n) => !Number.isInteger(n) || n <= 0)) {
  console.error(`LANDING_CHECK_NOTHING_TO_CHECK: no consumed gate found in ${hermes} (wrong HERMES_HOME, or the --pr / --recent value is not a number)`);
  process.exit(2);
}
let bad = 0;
for (const pr of [...new Set(prs)]) {
  const v = verifyPullRequest({ hermesHome: hermes, pr, git });
  console.log(summaryLine(pr, v));
  if (v.verdict !== "VERIFIED") bad += 1;
  if (argv.includes("--write")) appendLandingRow(hermes, pr, v);
}
process.exit(bad ? 1 : 0);
