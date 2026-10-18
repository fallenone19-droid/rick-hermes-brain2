/**
 * Which brain inspects a pull request (Michael 2026-10-18, a test):
 *  - Claude stays the Inspector for CORE work: security, loop, approvals, the merger, spending and notification pull requests (few a day).
 *  - The OpenAI Inspector takes the rest, but ONLY after it was calibrated against the Claude Inspector (8 of 10 of the last graded
 *    pull requests agree: same pass or fail, grade within one letter) and only while the test's OpenAI spend is under its cap.
 *  - At the cap ($60 estimated) it stops, Claude takes over again, the test drops to one worker, and Michael is told.
 * The pass mark stays B for both. Michael may override the core list with `openai_for_core` and the two lists in the config file.
 *
 *   RICK_OPENAI_INSPECTOR.json   { "enabled": true, "model": "gpt-6.1-sol", "spend_cap_usd": 60, "during_test": true, "openai_for_core": false, "claude_only": [], "openai_only": [] }
 *   rick-inspections/openai-calibration.json   written by scripts/rick-inspector-calibrate.mts
 *   rick-inspections/openai-usage.jsonl        one line per OpenAI inspection or calibration run (what it cost)
 */
import fs from "node:fs";
import path from "node:path";
import { inspectorDir } from "./store";
import { OPENAI_INSPECTOR_MODEL } from "./openai-runner";

export const CALIBRATION_NEEDED_AGREEMENT = 8;
export const DEFAULT_OPENAI_SPEND_CAP_USD = 60;

export type OpenAiInspectorConfig = { enabled: boolean; model: string; spendCapUsd: number; openaiForCore: boolean; claudeOnly: string[]; openaiOnly: string[]; /** Michael 2026-10-18 12:01 PM ET: while the 24-hour test runs, the OpenAI Inspector judges EVERY pull request (calibration result overridden by him). Off the moment the test ends. */ duringTest: boolean };

const CORE_ITEM = /^(loop-|loop-repair-|rick-sec-|security|rick-cyber|rick-approv|rick-merg|rick-spend|rick-notif|rick-inspector|rick-trust|rick-test)/i;
const CORE_FILE = [
  /^src\/lib\/rick-loop-doctor\//,
  /^scripts\/rick-(loop-doctor|watchdog|permanent-watchdog|canonical-sync|guard)/,
  /^src\/lib\/rick-inspector\//,
  /^src\/lib\/rick-(cyber|sec|security)/,
  /^src\/lib\/rick-(discord-human-gate|human-gate-policy|development-supervisor)\//,
  /^src\/lib\/rick-(freeze|test-mode)\//,
  /^src\/lib\/rick-worker-orchestrator\/(income-manager-launcher|scheduler|task-state|model-routing|cursor-model)/,
  /^control-center\/lib\/(approvals|bound-approvals|auth|kill-switch|rick-pause|app-alerts|phone-push|app-api|gates|c[0-9]-)/,
  /^control-center\/lib\/.*(approval|merge|spend|notif|alert)/,
  /^scripts\/(ntfy-push|rick-app-alerts|rick-phone-alert|rick-morning-summary|rick-merge)/,
  /^android\//,
  /(^|\/)\.github\//,
  /^RickVault\/07 Knowledge\/Skills\/inspection-rubric\.md$/,
];

export function readOpenAiInspectorConfig(hermesHome: string): OpenAiInspectorConfig {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(hermesHome, "RICK_OPENAI_INSPECTOR.json"), "utf8").replace(/^﻿/, "")) as Record<string, unknown>;
    const cap = Number(raw.spend_cap_usd);
    const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);
    return { enabled: raw.enabled === true, model: typeof raw.model === "string" && raw.model ? raw.model : OPENAI_INSPECTOR_MODEL, spendCapUsd: Number.isFinite(cap) && cap > 0 ? cap : DEFAULT_OPENAI_SPEND_CAP_USD, openaiForCore: raw.openai_for_core === true, claudeOnly: list(raw.claude_only), openaiOnly: list(raw.openai_only), duringTest: raw.during_test === true };
  } catch {
    return { enabled: false, model: OPENAI_INSPECTOR_MODEL, spendCapUsd: DEFAULT_OPENAI_SPEND_CAP_USD, openaiForCore: false, claudeOnly: [], openaiOnly: [], duringTest: false };
  }
}

/** Pure: core / security / loop / approvals / merger / spending / notification work. */
export function isCorePr(item: { roadmapItem: string; changedFiles: readonly string[] }): boolean {
  return CORE_ITEM.test(item.roadmapItem) || item.changedFiles.some((f) => CORE_FILE.some((re) => re.test(f)));
}

export type Calibration = { at: string; agreed: number; of: number; passed: boolean; model: string; costUsd: number; rows: Array<{ pr: number; claude: string; openai: string; match: boolean }> };

export const calibrationPath = (hermesHome: string) => path.join(inspectorDir(hermesHome), "openai-calibration.json");
export const openaiUsagePath = (hermesHome: string) => path.join(inspectorDir(hermesHome), "openai-usage.jsonl");

export function readCalibration(hermesHome: string): Calibration | null {
  try {
    return JSON.parse(fs.readFileSync(calibrationPath(hermesHome), "utf8")) as Calibration;
  } catch {
    return null;
  }
}

/** Pure: two verdicts agree when they pass or fail together and the grades are within one letter. */
export function verdictsAgree(a: string, b: string): boolean {
  const order = "ABCDF";
  const ia = order.indexOf(a), ib = order.indexOf(b);
  if (ia < 0 || ib < 0) return false;
  const pa = ia <= 1, pb = ib <= 1;
  return pa === pb && Math.abs(ia - ib) <= 1;
}

export function recordOpenAiUsage(hermesHome: string, row: { at: string; purpose: "inspection" | "calibration"; pr: number | null; model: string; tokensIn: number; tokensOut: number; costUsd: number }): void {
  fs.mkdirSync(path.dirname(openaiUsagePath(hermesHome)), { recursive: true });
  fs.appendFileSync(openaiUsagePath(hermesHome), `${JSON.stringify(row)}\n`, "utf8");
}

export function openaiSpentUsd(hermesHome: string): number {
  try {
    // Line by line: one damaged line must never reset the total to zero (the cap would start over). An unreadable line counts as $1.
    let total = 0;
    for (const line of fs.readFileSync(openaiUsagePath(hermesHome), "utf8").split("\n").filter(Boolean)) {
      try {
        total += Number(JSON.parse(line).costUsd) || 0;
      } catch {
        total += 1;
      }
    }
    return Math.round(total * 100) / 100;
  } catch {
    return 0;
  }
}

export type InspectorChoice = { brain: "claude" | "openai"; why: string; capHit?: boolean };

/** Pure on its inputs: the brain for one pull request. */
export function chooseInspector(opts: { config: OpenAiInspectorConfig; calibration: Calibration | null; spentUsd: number; roadmapItem: string; changedFiles: readonly string[]; /** The 24-hour test is running right now (RICK_TEST_MODE.json). */ testActive?: boolean }): InspectorChoice {
  const { config, calibration, spentUsd } = opts;
  if (!config.enabled && !(config.duringTest && opts.testActive)) return { brain: "claude", why: "the OpenAI Inspector is off" };
  if (spentUsd >= config.spendCapUsd) return { brain: "claude", why: `the OpenAI test cap is reached (about $${spentUsd.toFixed(2)} of $${config.spendCapUsd})`, capHit: true };
  // Michael's override for the test: OpenAI judges everything while the test runs, whatever the calibration said, and Claude is back the moment it ends.
  if (config.duringTest && opts.testActive) return { brain: "openai", why: "the 24-hour test: the OpenAI Inspector judges every pull request (Michael, 12:01 PM ET)" };
  if (config.duringTest && !opts.testActive && !config.enabled) return { brain: "claude", why: "the test is not running" };
  if (!calibration || !calibration.passed || calibration.agreed < CALIBRATION_NEEDED_AGREEMENT) return { brain: "claude", why: calibration ? `calibration did not pass (${calibration.agreed} of ${calibration.of} agree, 8 needed)` : "not calibrated yet" };
  if (config.claudeOnly.includes(opts.roadmapItem)) return { brain: "claude", why: "Michael set this item to Claude only" };
  if (config.openaiOnly.includes(opts.roadmapItem)) return { brain: "openai", why: "Michael set this item to OpenAI" };
  if (!config.openaiForCore && isCorePr(opts)) return { brain: "claude", why: "core work (security, loop, approvals, merger, spending, notifications) keeps the Claude Inspector" };
  return { brain: "openai", why: "non-core work, calibrated" };
}
