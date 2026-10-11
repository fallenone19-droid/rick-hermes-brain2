import { closeJobsForLandedGates } from "../src/lib/rick-worker-orchestrator/landed-job-close";

const closed = await closeJobsForLandedGates();
console.log(`LANDED_JOB_CLOSE=${closed.length ? closed.join(",") : "NONE"}`);
