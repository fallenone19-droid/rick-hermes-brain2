/**
 * Smoke: run 3-draft Etsy digital/printable gate pipeline into a temp dir.
 */
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { runEtsyGatePipeline } from "../src/lib/rick-income-etsy-gate/pipeline";
import { ROADMAP_ITEM } from "../src/lib/rick-income-etsy-gate/contracts";
import { assertNoLiveEtsyPublish } from "../src/lib/rick-income-etsy-gate/publish-block";

const dir = mkdtempSync(path.join(tmpdir(), "ieg-smoke-"));
const run = runEtsyGatePipeline({
  outputRoot: dir,
  taskId: "rt_5cc168a2f1fe",
});
if (run.roadmapItem !== ROADMAP_ITEM || run.draftCount !== 3) {
  console.error("FAIL", run);
  process.exit(1);
}
const batch = JSON.parse(readFileSync(path.join(dir, "human-gate-batch.json"), "utf8"));
if (batch.batch.member_gate_ids.length !== 3) {
  console.error("FAIL batch", batch);
  process.exit(1);
}
const formats = run.drafts.map((d) => d.format);
if (!formats.includes("digital_download") || !formats.includes("printable_pdf")) {
  console.error("FAIL formats", formats);
  process.exit(1);
}
try {
  assertNoLiveEtsyPublish("etsy_publish");
  console.error("FAIL publish block");
  process.exit(1);
} catch {
  /* expected */
}
console.log(`OK: run ${run.runId} drafts=3 batch=${run.batchId}`);
console.log("ok income-etsy-gate smoke");
