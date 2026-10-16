import fs from "node:fs";
import path from "node:path";
import { ROADMAP_ITEM, SCORECARD_KIND } from "./contracts";
import { median, readPostMetrics } from "./post-metrics";
import { scorecardDir } from "./paths";
import type { WeeklyMarketingScorecard } from "./types";
import { weekIdFromDate } from "./trend-radar";

function monthKey(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "unknown";
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function previousMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function buildWeeklyScorecard(opts: {
  hermesHome: string;
  weekId?: string;
  now?: Date;
}): WeeklyMarketingScorecard {
  const now = opts.now ?? new Date();
  const weekId = opts.weekId ?? weekIdFromDate(now);
  const lines = readPostMetrics(opts.hermesHome);
  const thisMonth = monthKey(now.toISOString());
  const prevMonth = previousMonth(thisMonth);

  const viewsThisMonth = lines
    .filter((l) => monthKey(l.recordedAt) === thisMonth && l.views != null)
    .map((l) => l.views as number);
  const viewsPrevMonth = lines
    .filter((l) => monthKey(l.recordedAt) === prevMonth && l.views != null)
    .map((l) => l.views as number);

  const medianViews = median(viewsThisMonth);
  const previousMonthMedianViews = median(viewsPrevMonth);
  let beatPreviousMonthMedian: boolean | null = null;
  if (medianViews != null && previousMonthMedianViews != null) {
    beatPreviousMonthMedian = medianViews > previousMonthMedianViews;
  }

  const wins: string[] = [];
  const flops: string[] = [];
  const rulesLearned: string[] = [];
  for (const l of lines) {
    if (l.lesson?.trim()) {
      rulesLearned.push(`[RESULT] ${l.lesson} (${l.postId}, ${l.recordedAt.slice(0, 10)})`);
    }
    if (l.views != null && medianViews != null) {
      if (l.views >= medianViews * 1.25) wins.push(`${l.title} (${l.views} views)`);
      if (l.views <= medianViews * 0.5) flops.push(`${l.title} (${l.views} views)`);
    }
  }

  const label =
    lines.length === 0
      ? "No post metrics yet — record lines after first real posts/listings (publish gate)."
      : `Week ${weekId}: ${lines.length} posts tracked; median views this month=${medianViews ?? "n/a"}; beat last month=${beatPreviousMonthMedian ?? "n/a"}`;

  return {
    kind: SCORECARD_KIND,
    roadmap_item: ROADMAP_ITEM,
    weekId,
    generatedAt: now.toISOString(),
    postsTracked: lines.length,
    medianViews,
    previousMonthMedianViews,
    beatPreviousMonthMedian,
    wins: wins.slice(0, 5),
    flops: flops.slice(0, 5),
    rulesLearned: rulesLearned.slice(0, 10),
    label,
  };
}

export function writeWeeklyScorecard(
  hermesHome: string,
  card: WeeklyMarketingScorecard,
): string {
  const dir = scorecardDir(hermesHome);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${card.weekId}.json`);
  fs.writeFileSync(file, JSON.stringify(card, null, 2));
  return file;
}
