/**
 * Entry point of the detached inspection process the doctor starts:  <node + tsx> job-main.ts <hermesHome> <pr>
 * It runs the real Claude Code inspection and writes the answer for the doctor's next pass.
 */
import { runInspectionJob } from "./background";
import { claudeHeadlessRunner } from "./runner";

const [hermesHome, prText] = process.argv.slice(2);
const pr = Number(prText);
if (!hermesHome || !pr) {
  console.error("usage: job-main.ts <hermesHome> <pr>");
  process.exit(2);
}
runInspectionJob(hermesHome, pr, claudeHeadlessRunner()).then(
  (d) => {
    console.log(`INSPECTION_JOB_DONE pr=${pr} kind=${d.kind}`);
    process.exit(0);
  },
  (e) => {
    console.error(`INSPECTION_JOB_FAILED pr=${pr} ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  },
);
