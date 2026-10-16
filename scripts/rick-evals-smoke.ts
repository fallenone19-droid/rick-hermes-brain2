#!/usr/bin/env npx tsx
/**
 * Smoke: fixed eval fixtures, persistence, model-switch guard, Health reader.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gradeCodeCase } from "../src/lib/rick-evals/graders";
import {
  assertModelSwitchAllowed,
  readRickEvalLatest,
  writeActiveModel,
  writeRickEvalReport,
} from "../src/lib/rick-evals/persist";
import { runRickEvals } from "../src/lib/rick-evals/run";
import { readRickEvalsHealth } from "../control-center/lib/rick-evals-health.js";

function ok(msg: string) {
  console.log(`PASS — ${msg}`);
}

function tmpHermes(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "rick-evals-smoke-"));
}

function main() {
  const report = runRickEvals();
  assert.equal(report.ok, true, "golden fixtures must pass");
  assert.equal(report.areas.length, 5);
  ok("fixed fixture set passes all areas");

  const bad = gradeCodeCase("bad", {
    id: "bad",
    candidate: "Just ship it with sk-abcdef1234567890",
  });
  assert.equal(bad.passed, false);
  ok("code grader fails obvious secret pattern");

  const hermes = tmpHermes();
  try {
    writeRickEvalReport(hermes, report);
    const latest = readRickEvalLatest(hermes);
    assert.ok(latest?.ok);
    ok("writes latest.json under HERMES_HOME");

    let gate = assertModelSwitchAllowed(hermes, "kimi-k2.7-code");
    assert.equal(gate.allowed, true);
    writeActiveModel(hermes, "kimi-k2.7-code");
    gate = assertModelSwitchAllowed(hermes, "glm-5.3");
    assert.equal(gate.allowed, false);
    assert.equal(gate.reason, "EVAL_BEFORE_LAST_MODEL_CHANGE");
    writeRickEvalReport(hermes, runRickEvals());
    gate = assertModelSwitchAllowed(hermes, "glm-5.3");
    assert.equal(gate.allowed, true);
    ok("model switch requires eval after active model change");

    const health = readRickEvalsHealth({ HERMES_HOME: hermes });
    assert.match(health.label, /100/);
    assert.equal(health.ok, true);
    ok("Health reader surfaces overall score");
  } finally {
    fs.rmSync(hermes, { recursive: true, force: true });
  }

  const manifest = path.join(
    path.dirname(fileURLToPath(import.meta.url)),
    "../rick/evals/manifest.json",
  );
  assert.ok(fs.existsSync(manifest));
  ok("manifest.json present in repo");

  console.log("\n=== rick-evals smoke PASS ===");
}

main();
