/**
 * Smoke: run 3-draft kids printables pipeline into a temp dir.
 */
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { runKidsPrintablesPipeline } from "../src/lib/rick-kids-printables/pipeline";
import { ROADMAP_ITEM } from "../src/lib/rick-kids-printables/contracts";

const dir = mkdtempSync(path.join(tmpdir(), "kpp-smoke-"));
const run = runKidsPrintablesPipeline({
  outputRoot: dir,
  taskId: "rt_b7b6c553eed8",
});
if (run.roadmapItem !== ROADMAP_ITEM || run.draftCount !== 3) {
  console.error("FAIL", run);
  process.exit(1);
}
const batch = JSON.parse(
  readFileSync(path.join(dir, "human-gate-batch.json"), "utf8"),
);
if (batch.batch.member_gate_ids.length !== 3) {
  console.error("FAIL batch", batch);
  process.exit(1);
}
console.log(`OK: run ${run.runId} drafts=3 batch=${run.batchId}`);
console.log("ok income-kids-printables smoke");
