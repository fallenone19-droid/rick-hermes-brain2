#!/usr/bin/env npx tsx
/**
 * Weekly trend radar note for Michael (agent_scout / marketing).
 * roadmap_item=michael-rick-research-marketing-excellence-b9cbcf
 *
 * Ships switched OFF unless RICK_RESEARCH_MARKETING_TREND_RADAR_ENABLED=1 (use --force in manual runs).
 */
import path from "node:path";
import { ROADMAP_ITEM } from "../src/lib/rick-research-marketing-excellence/contracts.ts";
import {
  buildTrendRadarReport,
  writeTrendRadarReport,
} from "../src/lib/rick-research-marketing-excellence/trend-radar.ts";
import { syncBundledPlaybooks } from "../src/lib/rick-research-marketing-excellence/playbooks.ts";

function hermesHome(): string {
  if (process.env.HERMES_HOME) return process.env.HERMES_HOME;
  const local = process.env.LOCALAPPDATA || "/mnt/c/Users/falle/AppData/Local";
  return path.join(local, "hermes");
}

function enabled(force: boolean): boolean {
  if (force) return true;
  return process.env.RICK_RESEARCH_MARKETING_TREND_RADAR_ENABLED === "1";
}

async function main() {
  const force = process.argv.includes("--force");
  if (!enabled(force)) {
    console.log("SKIP: RICK_RESEARCH_MARKETING_TREND_RADAR_ENABLED is not 1 (ships switched OFF)");
    return;
  }
  const home = hermesHome();
  syncBundledPlaybooks(home);
  const report = buildTrendRadarReport();
  const { jsonPath, mdPath } = writeTrendRadarReport(home, report);
  console.log(`roadmap_item=${ROADMAP_ITEM}`);
  console.log(`week=${report.weekId}`);
  console.log(`json=${jsonPath}`);
  console.log(`md=${mdPath}`);
  console.log("OK: trend radar written (fixture items — replace with sourced research before spend/publish)");
}

main().catch((e) => {
  console.error("FAIL:", e instanceof Error ? e.message : e);
  process.exit(1);
});
