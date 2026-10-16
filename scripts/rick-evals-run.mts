#!/usr/bin/env npx tsx
/**
 * Give the fixed eval tasks (code, books, listings, video scripts, research) to a REAL model and grade what it
 * wrote. Writes %HERMES_HOME%/rick-evals/latest.json (and history/) for Health and the model-switch gate.
 *
 * Usage:
 *   npx tsx scripts/rick-evals-run.mts --model qwen3:8b            (Ollama on this PC, or OLLAMA_HOST)
 *   npx tsx scripts/rick-evals-run.mts --model glm-5.3 --host https://ollama.com   (key from OLLAMA_API_KEY)
 *   npx tsx scripts/rick-evals-run.mts --model glm-5.3 --via-hermes   (through Hermes, which already holds the Ollama Cloud login)
 *   npx tsx scripts/rick-evals-run.mts --self-test                 (only proves the graders can tell good from bad)
 */
import path from "node:path";
import { graderSelfTest, runModelEvals } from "../src/lib/rick-evals/model-run";
import { writeRickEvalReport } from "../src/lib/rick-evals/persist";
import { hermesCliRunner, ollamaRunner } from "../src/lib/rick-evals/runners";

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

if (process.argv.includes("--self-test")) {
  const t = graderSelfTest();
  console.log(`RICK_EVALS_GRADER_SELF_TEST=${t.ok ? "PASS" : "FAIL"}`);
  for (const p of t.problems) console.log(`  ${p}`);
  process.exit(t.ok ? 0 : 1);
}

const model = (arg("--model") || "").trim();
if (!model) {
  console.error("FAIL: pass --model <id>. The evals grade what a real model writes; there is no score without one.");
  process.exit(1);
}
const hermes = path.resolve(arg("--hermes") || defaultHermesHome());
const hermesBin = process.env.RICK_HERMES_BIN || "/mnt/c/Users/falle/AppData/Local/hermes/bin/hermes.exe";
const runner = process.argv.includes("--via-hermes") ? hermesCliRunner({ model, bin: hermesBin, provider: arg("--provider") || undefined }) : ollamaRunner({ model, host: arg("--host") || undefined });
const report = await runModelEvals(runner);
const latestPath = writeRickEvalReport(hermes, report);

console.log(`RICK_EVALS_MODEL=${report.modelId}`);
console.log(`RICK_EVALS_OK=${report.ok ? "YES" : "NO"}`);
console.log(`RICK_EVALS_OVERALL=${report.overallScore}`);
console.log(`RICK_EVALS_LATEST=${latestPath}`);
for (const area of report.areas) {
  console.log(`RICK_EVALS_AREA ${area.area} score=${area.score} pass=${area.passed ? "YES" : "NO"}`);
  for (const c of area.cases) for (const k of c.checks.filter((x) => !x.pass)) console.log(`  FAILED ${c.id}: ${k.detail}`);
}
if (!report.ok) process.exit(1);
