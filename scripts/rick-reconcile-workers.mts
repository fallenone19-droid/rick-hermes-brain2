import { ensureDefaultAdapters, reconcileActiveJobs } from "../src/lib/rick-worker-orchestrator/scheduler";

ensureDefaultAdapters();
const closed = await reconcileActiveJobs();
console.log(`WORKER_RECONCILE=${closed.length ? closed.join(",") : "NONE"}`);
