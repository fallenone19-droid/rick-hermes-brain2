#!/usr/bin/env npx tsx
/**
 * Gate: run fixed evals (or verify a fresh pass) before changing Rick's active model.
 *
 * Usage:
 *   npx tsx scripts/rick-evals-before-model-switch.mts --model glm-5.3
 *   npx tsx scripts/rick-evals-before-model-switch.mts --model kimi-k2.7-code --apply
 *
 * Without --apply, only checks freshness. With --apply, records active-model.json after a passing eval.
 */
import path from "node:path";
import { runRickEvals } from "../src/lib/rick-evals/run";
import {
  assertModelSwitchAllowed,
  writeActiveModel,
  writeRickEvalReport,
} from "../src/lib/rick-evals/persist";

function arg(name: string): string | null {
  const i = process.argv.indexOf(name);
  if (i < 0 || !process.argv[i + 1]) return null;
  return process.argv[i + 1];
}

function defaultHermesHome(): string {
  if (process.env.HERMES_HOME?.trim()) return path.resolve(process.env.HERMES_HOME.trim());
  if (process.env.LOCALAPPDATA?.trim()) {
    return path.join(process.env.LOCALAPPDATA.trim(), "hermes");
  }
  return "/mnt/c/Users/falle/AppData/Local/hermes";
}

const model = (arg("--model") || "").trim();
if (!model) {
  console.error("FAIL: pass --model <id> (see rick/FREE-TIER.md)");
  process.exit(1);
}

const hermes = path.resolve(arg("--hermes") || defaultHermesHome());
const apply = process.argv.includes("--apply");
const runNow = process.argv.includes("--run");

let gate = assertModelSwitchAllowed(hermes, model);
if (!gate.allowed && (runNow || gate.reason === "NO_EVAL_RUN" || gate.reason === "LAST_EVAL_FAILED")) {
  const report = runRickEvals();
  writeRickEvalReport(hermes, report);
  gate = assertModelSwitchAllowed(hermes, model);
  if (!report.ok) {
    console.error(`FAIL: eval run did not pass (overall=${report.overallScore})`);
    process.exit(1);
  }
}

if (!gate.allowed) {
  console.error(`FAIL: model switch blocked (${gate.reason}). Run: npx tsx scripts/rick-evals-run.mts`);
  process.exit(1);
}

if (apply) {
  writeActiveModel(hermes, model);
  console.log(`RICK_MODEL_ACTIVE=${model}`);
}

console.log(`RICK_MODEL_SWITCH_OK=YES reason=${gate.reason}`);
