import fs from "node:fs";
import path from "node:path";
import { postMetricsLedger } from "./paths";
import type { PostMetricLine } from "./types";

export function appendPostMetric(hermesHome: string, line: PostMetricLine): void {
  const file = postMetricsLedger(hermesHome);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, JSON.stringify(line) + "\n");
}

export function readPostMetrics(hermesHome: string): PostMetricLine[] {
  const file = postMetricsLedger(hermesHome);
  if (!fs.existsSync(file)) return [];
  const out: PostMetricLine[] = [];
  for (const row of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const t = row.trim();
    if (!t) continue;
    try {
      out.push(JSON.parse(t) as PostMetricLine);
    } catch {
      // skip corrupt lines
    }
  }
  return out;
}

export function median(nums: number[]): number | null {
  const sorted = nums.filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
