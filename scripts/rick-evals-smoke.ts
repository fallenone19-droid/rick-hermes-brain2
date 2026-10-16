#!/usr/bin/env npx tsx
/**
 * Smoke: the graders can tell good from bad, a good model and a bad model get different scores, and Health
 * reads the saved run. No network, no real model.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { CALIBRATION } from "../src/lib/rick-evals/calibration";
import { graderSelfTest, runModelEvals } from "../src/lib/rick-evals/model-run";
import { assertModelSwitchAllowed, readRickEvalLatest, writeRickEvalReport } from "../src/lib/rick-evals/persist";
import { REAL_TASKS } from "../src/lib/rick-evals/real-tasks";
import { tableRunner } from "../src/lib/rick-evals/runners";
import { readRickEvalsHealth } from "../control-center/lib/rick-evals-health.js";

const ok = (m: string) => console.log(`PASS — ${m}`);
const prompts = REAL_TASKS.map((t) => ({ taskId: t.id, prompt: t.prompt }));
const answers = (k: "good" | "bad") => Object.fromEntries(CALIBRATION.map((c) => [c.taskId, c[k]]));

async function main() {
  assert.equal(graderSelfTest().ok, true);
  ok("graders pass known-good and fail known-bad outputs");

  const good = await runModelEvals(tableRunner("smoke:good", answers("good"), prompts));
  const bad = await runModelEvals(tableRunner("smoke:bad", answers("bad"), prompts));
  assert.equal(good.overallScore, 100);
  assert.ok(bad.overallScore < 40);
  ok(`score follows the model (good ${good.overallScore}, bad ${bad.overallScore})`);

  const hermes = fs.mkdtempSync(path.join(os.tmpdir(), "rick-evals-smoke-"));
  try {
    writeRickEvalReport(hermes, good);
    assert.equal(readRickEvalLatest(hermes)?.modelId, "smoke:good");
    assert.equal(assertModelSwitchAllowed(hermes, "smoke:good").allowed, true);
    assert.equal(assertModelSwitchAllowed(hermes, "smoke:other").allowed, false);
    ok("only the scored model may be switched to");
    const health = readRickEvalsHealth({ HERMES_HOME: hermes } as NodeJS.ProcessEnv, new Date());
    assert.match(health.label, /smoke:good/);
    ok("Health names the scored model");
  } finally {
    fs.rmSync(hermes, { recursive: true, force: true });
  }
  console.log("\n=== rick-evals smoke PASS ===");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
