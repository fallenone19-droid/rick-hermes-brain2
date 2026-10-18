import { loadTaskLedger, saveTaskLedger } from "../src/lib/rick-worker-orchestrator/task-state";
const l = await loadTaskLedger();
const t = l.tasks.find((x) => x.roadmap_item.startsWith("michael-rick-evals-supervisor-grader"))!;
if (!String(t.title).startsWith("NEEDS RETHINK")) t.title = `NEEDS RETHINK (the OpenAI Inspector failed calibration, 2 of 10 agree with Claude: decide the grader's design before building). ${t.title}`;
await saveTaskLedger(l);
console.log("ok", t.state, t.blocked_reason?.slice(0, 40));
