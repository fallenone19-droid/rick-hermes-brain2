/**
 * Research + marketing excellence summary for Health (read-only).
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { hermesHome } from "./poll-status.js";

function readJson(file) {
  try {
    if (!existsSync(file)) return null;
    return JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  } catch {
    return null;
  }
}

function latestInDir(dir, suffix) {
  if (!existsSync(dir)) return null;
  const names = readdirSync(dir)
    .filter((f) => f.endsWith(suffix))
    .sort();
  const last = names[names.length - 1];
  return last ? path.join(dir, last) : null;
}

export function readRickResearchMarketingHealth(env = process.env, now = new Date()) {
  const home = hermesHome(env);
  const root = path.join(home, "rick-research-marketing-excellence");
  const radarDir = path.join(root, "trend-radar");
  const scoreDir = path.join(root, "scorecards");

  const radarPath = latestInDir(radarDir, ".json");
  const scorePath = latestInDir(scoreDir, ".json");
  const radar = radarPath ? readJson(radarPath) : null;
  const score = scorePath ? readJson(scorePath) : null;

  const radarGenerated = radar ? Date.parse(radar.generatedAt || "") : NaN;
  const scoreGenerated = score ? Date.parse(score.generatedAt || "") : NaN;
  const radarStale =
    !Number.isFinite(radarGenerated) || now.getTime() - radarGenerated > 10 * 24 * 60 * 60 * 1000;
  const scoreStale =
    !Number.isFinite(scoreGenerated) || now.getTime() - scoreGenerated > 10 * 24 * 60 * 60 * 1000;

  const trendRadarWeek = radar?.weekId || null;
  const scorecardWeek = score?.weekId || null;
  const beat = score?.beatPreviousMonthMedian;

  let label = "No marketing excellence artifacts yet — run teardown init and (when enabled) weekly trend radar.";
  if (radar || score) {
    label = `Trend radar: ${trendRadarWeek || "—"}${radarStale ? " (STALE)" : ""}; scorecard: ${scorecardWeek || "—"}${scoreStale ? " (STALE)" : ""}; beat prior month median=${beat ?? "n/a"}`;
  }

  const ok = Boolean(radar && score && !radarStale && !scoreStale);

  return {
    ok,
    trendRadarWeek,
    scorecardWeek,
    beatPreviousMonthMedian: beat ?? null,
    radarStale,
    scoreStale,
    label,
    radarPath,
    scorePath,
  };
}

export function renderRickResearchMarketingHealthHtml(block) {
  return `<h2>Research &amp; marketing excellence</h2>
    <p data-health-rick-research-marketing="1">${block.label || "No data"}</p>
    <p class="note">Teardowns: <code>scripts/rick-research-marketing-teardown-init.mts</code>. Weekly radar ships switched OFF until <code>RICK_RESEARCH_MARKETING_TREND_RADAR_ENABLED=1</code>. Record posts with <code>scripts/rick-research-marketing-record-post.mts</code>; scorecard: <code>scripts/rick-research-marketing-scorecard.mts</code>. Playbooks live under <code>%LOCALAPPDATA%\\hermes\\rick-research-marketing-excellence\\playbooks</code>.</p>`;
}
