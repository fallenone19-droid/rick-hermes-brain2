import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { SIMULATED_CODING_WARNING, runCodingHandler } from "./handlers";

test("the coding worker handler says it is simulated, never reports high confidence, and carries a warning", async () => {
  const ctx = { task: { id: "wtask_honest_1", inputs: {} }, worker: { id: "worker_coding_1" } } as never;
  const r = await runCodingHandler(ctx);
  assert.match(r.summary, /SIMULATED/);
  assert.doesNotMatch(r.summary, /Feature implemented/);
  assert.equal(r.confidence, "LOW");
  assert.ok(r.warnings?.includes(SIMULATED_CODING_WARNING));
  for (const f of r.outputs?.fileRefs ?? []) fs.rmSync(f.replace(/[\\/]feature\.js$/, ""), { recursive: true, force: true });
});
