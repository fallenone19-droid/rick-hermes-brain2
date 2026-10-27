/**
 * Entry point of the detached inspection process the doctor starts:  <node + tsx> job-main.ts <hermesHome> <pr>
 * It runs the real inspection and writes the answer for the doctor's next pass. Which brain judges (Claude Code, or the OpenAI Inspector
 * during Michael's test) is chosen per pull request by openai-select.ts; Claude is the default and the fallback.
 */
import { runInspectionJob } from "./background";
import { chooseAndWrap } from "./openai-wire";
import { claudeHeadlessRunner } from "./runner";

const [hermesHome, prText] = process.argv.slice(2);
const pr = Number(prText);
if (!hermesHome || !pr) {
  console.error("usage: job-main.ts <hermesHome> <pr>");
  process.exit(2);
}
runInspectionJob(hermesHome, pr, (job) => chooseAndWrap(hermesHome, job, claudeHeadlessRunner({ home: hermesHome, label: `pull request ${pr}` }))).then(
  (d) => {
    console.log(`INSPECTION_JOB_DONE pr=${pr} kind=${d.kind}`);
    process.exit(0);
  },
  (e) => {
    console.error(`INSPECTION_JOB_FAILED pr=${pr} ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  },
);
