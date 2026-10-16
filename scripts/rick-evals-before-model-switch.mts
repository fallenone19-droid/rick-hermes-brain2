#!/usr/bin/env npx tsx
/**
 * Gate before changing Rick's active model. The TARGET model must have its own fresh, passing eval run (made
 * with scripts/rick-evals-run.mts --model <id>), no area under 60, and not be worse than the active model by
 * more than 5 points. A run of a different model never counts.
 *
 * Usage:
 *   npx tsx scripts/rick-evals-before-model-switch.mts --model glm-5.3
 *   npx tsx scripts/rick-evals-before-model-switch.mts --model qwen3:8b --apply     (records the active model on success)
 *
 * NOTE: this records and checks the decision. Nothing else in Rick blocks a model change in config.yaml yet; that
 * wiring is a separate loop task.
 */
import path from "node:path";
import { assertModelSwitchAllowed, writeActiveModel } from "../src/lib/rick-evals/persist";

function arg(name: string): string | null {
  const i = process.argv.indexOf(name);
  if (i < 0 || !process.argv[i + 1]) return null;
  return process.argv[i + 1];
}

function defaultHermesHome(): string {
  if (process.env.HERMES_HOME?.trim()) return path.resolve(process.env.HERMES_HOME.trim());
  if (process.env.LOCALAPPDATA?.trim()) return path.join(process.env.LOCALAPPDATA.trim(), "hermes");
  return "/mnt/c/Users/falle/AppData/Local/hermes";
}

const model = (arg("--model") || "").trim();
if (!model) {
  console.error("FAIL: pass --model <id>");
  process.exit(1);
}
const hermes = path.resolve(arg("--hermes") || defaultHermesHome());
const gate = assertModelSwitchAllowed(hermes, model);
if (!gate.allowed) {
  console.error(`FAIL: model switch blocked (${gate.reason}). Run: npx tsx scripts/rick-evals-run.mts --model ${model}`);
  process.exit(1);
}
if (process.argv.includes("--apply")) {
  writeActiveModel(hermes, model);
  console.log(`RICK_MODEL_ACTIVE=${model}`);
}
console.log(`RICK_MODEL_SWITCH_OK=YES reason=${gate.reason}`);
