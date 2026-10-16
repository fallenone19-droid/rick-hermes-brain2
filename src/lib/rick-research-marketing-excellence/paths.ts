import path from "node:path";

export function marketingExcellenceRoot(hermesHome: string): string {
  return path.join(hermesHome, "rick-research-marketing-excellence");
}

export function trendRadarDir(hermesHome: string): string {
  return path.join(marketingExcellenceRoot(hermesHome), "trend-radar");
}

export function teardownDir(hermesHome: string): string {
  return path.join(marketingExcellenceRoot(hermesHome), "teardowns");
}

export function scorecardDir(hermesHome: string): string {
  return path.join(marketingExcellenceRoot(hermesHome), "scorecards");
}

export function postMetricsLedger(hermesHome: string): string {
  return path.join(marketingExcellenceRoot(hermesHome), "post-metrics.jsonl");
}

export function playbooksDir(hermesHome: string): string {
  return path.join(marketingExcellenceRoot(hermesHome), "playbooks");
}
