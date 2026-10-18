/**
 * Glue between the job (job-main.ts) and the choice (openai-select.ts): pick the brain for this pull request, log which one and why,
 * record what an OpenAI inspection cost, and, when the test cap is reached, fall back to Claude, cut the test to one worker and tell Michael.
 * An OpenAI inspection that cannot run (no key, limit, error) falls back to Claude for that pull request: nothing waits on the test.
 */
import fs from "node:fs";
import path from "node:path";
import { applyAppAlerts, readAppAlertInbox, writeAppAlertInbox } from "../../../scripts/rick-app-alerts.mjs";
import { evaluateTestMode } from "../rick-test-mode/test-mode";
import { openaiInspectorRunner } from "./openai-runner";
import { chooseInspector, openaiSpentUsd, readCalibration, readOpenAiInspectorConfig, recordOpenAiUsage } from "./openai-select";
import { inspectorDir } from "./store";
import type { InspectorRunner, RunnerResult } from "./types";

const logLine = (hermesHome: string, line: string) => {
  try {
    fs.mkdirSync(inspectorDir(hermesHome), { recursive: true });
    fs.appendFileSync(path.join(inspectorDir(hermesHome), "brain.log"), `${new Date().toISOString()} ${line}\n`, "utf8");
  } catch {
    /* a log line is never a reason to fail */
  }
};

/** The OpenAI cap was reached: Claude takes over, the test drops to one worker, and the Alerts list says so (once). */
export function noteCapReached(hermesHome: string, spentUsd: number, capUsd: number, env: NodeJS.ProcessEnv = process.env): void {
  try {
    // The same file the no-limit test reads (rick-test/BACKSTOP.json): it cuts the test to one worker.
    const file = path.join(hermesHome, "rick-test", "BACKSTOP.json");
    if (!fs.existsSync(file)) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, `${JSON.stringify({ workers_cap: 1, reason: `the OpenAI Inspector test reached its cap (about $${spentUsd.toFixed(2)} of $${capUsd})`, at: new Date().toISOString() })}\n`, "utf8");
      writeAppAlertInbox(hermesHome, applyAppAlerts(readAppAlertInbox(hermesHome, env), [{ kind: "alert", key: "openai-inspector-cap", title: "Rick", message: `The OpenAI Inspector reached its test cap (about $${spentUsd.toFixed(2)} of $${capUsd}). Claude is the Inspector again and the test runs on one worker.` }]), env);
    }
  } catch {
    /* best effort */
  }
}

export function chooseAndWrap(hermesHome: string, job: { roadmapItem: string; changedFiles: readonly string[]; pr: number }, claude: InspectorRunner, openaiFactory = openaiInspectorRunner): InspectorRunner {
  const config = readOpenAiInspectorConfig(hermesHome);
  const spent = openaiSpentUsd(hermesHome);
  let testActive = false;
  try { testActive = evaluateTestMode(JSON.parse(fs.readFileSync(path.join(hermesHome, "RICK_TEST_MODE.json"), "utf8").replace(/^\uFEFF/, "")), null, new Date()).active; } catch { testActive = false; }
  const choice = chooseInspector({ config, calibration: readCalibration(hermesHome), spentUsd: spent, roadmapItem: job.roadmapItem, changedFiles: job.changedFiles, testActive });
  logLine(hermesHome, `pr=${job.pr} item=${job.roadmapItem} brain=${choice.brain} why=${choice.why}`);
  if (choice.capHit) noteCapReached(hermesHome, spent, config.spendCapUsd);
  if (choice.brain === "claude") return claude;
  const openai = openaiFactory({ model: config.model, hermesHome, maxCostUsd: Math.max(0, config.spendCapUsd - spent) });
  return {
    id: openai.id,
    run: async (opts): Promise<RunnerResult> => {
      const r = await openai.run(opts);
      if (r.kind === "ok") {
        recordOpenAiUsage(hermesHome, { at: new Date().toISOString(), purpose: "inspection", pr: job.pr, model: r.model, tokensIn: r.tokensIn, tokensOut: r.tokensOut, costUsd: r.costUsd ?? 0 });
        return r;
      }
      if (r.spentUsd) recordOpenAiUsage(hermesHome, { at: new Date().toISOString(), purpose: "inspection", pr: job.pr, model: openai.id, tokensIn: 0, tokensOut: 0, costUsd: r.spentUsd });
      logLine(hermesHome, `pr=${job.pr} openai could not inspect (${r.reason}: ${r.detail.slice(0, 120)}); Claude takes it`);
      return claude.run(opts);
    },
  };
}
