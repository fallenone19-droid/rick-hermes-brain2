import fs from "node:fs";
import path from "node:path";
import { ROADMAP_ITEM, TREND_RADAR_KIND } from "./contracts";
import { validateEvidenceRef, validateMoneyDependentEvidence } from "./evidence";
import { trendRadarDir } from "./paths";
import type { TrendRadarItem, TrendRadarReport } from "./types";

export function weekIdFromDate(d = new Date()): string {
  const y = d.getUTCFullYear();
  const start = new Date(Date.UTC(y, 0, 1));
  const day = Math.floor((d.getTime() - start.getTime()) / (24 * 60 * 60 * 1000));
  const week = Math.floor((day + start.getUTCDay()) / 7) + 1;
  return `${y}-W${String(week).padStart(2, "0")}`;
}

/** Fixture items for smoke/CI — real weekly runs replace evidence via research workflow. */
export function fixtureTrendRadarItems(now = new Date()): TrendRadarItem[] {
  const checked = now.toISOString().slice(0, 10);
  return [
    {
      id: "short-form-hook-density",
      platform: "cross_platform",
      headline: "Short-form winners front-load the payoff in the first 1–2 seconds",
      whyItMatters: "Distribution algorithms reward early retention; hooks must earn the swipe-stop.",
      cheapTry: "Film three 8s openings for the same clip; post only after Michael's publish gate.",
      evidence: [
        {
          source: "research-method.md §4 teardown fields",
          checked,
          kind: "fact",
        },
        {
          source: "RickVault/07 Knowledge/Skills/video-editing.md (public playbook)",
          checked,
          kind: "fact",
        },
      ],
    },
    {
      id: "etsy-niche-titles",
      platform: "etsy",
      headline: "Etsy digital winners repeat niche phrase + format + Instant Download",
      whyItMatters: "Search intent matches long-tail phrases; generic titles underperform in visible comps.",
      cheapTry: "Draft one title using the etsy-digital.md teardown template; run rick-evals listings area.",
      evidence: [
        {
          source: "RickVault/07 Knowledge/Skills/etsy-digital.md §8",
          checked,
          kind: "fact",
        },
        {
          source: "research-method.md competitor teardown procedure",
          checked,
          kind: "fact",
        },
      ],
    },
  ];
}

export function validateTrendRadarReport(report: TrendRadarReport, now = new Date()): string[] {
  const errors: string[] = [];
  if (report.kind !== TREND_RADAR_KIND) errors.push("invalid kind");
  if (!report.weekId) errors.push("missing weekId");
  for (const item of report.items) {
    if (!item.headline?.trim()) errors.push(`item ${item.id}: missing headline`);
    errors.push(...validateMoneyDependentEvidence(item.evidence).map((e) => `${item.id}: ${e}`));
    for (const ev of item.evidence) {
      errors.push(...validateEvidenceRef(ev, { now }).map((e) => `${item.id}: ${e}`));
    }
  }
  return errors;
}

export function buildTrendRadarReport(opts: {
  weekId?: string;
  now?: Date;
  items?: TrendRadarItem[];
  note?: string;
}): TrendRadarReport {
  const now = opts.now ?? new Date();
  return {
    kind: TREND_RADAR_KIND,
    roadmap_item: ROADMAP_ITEM,
    weekId: opts.weekId ?? weekIdFromDate(now),
    generatedAt: now.toISOString(),
    items: opts.items ?? fixtureTrendRadarItems(now),
    note:
      opts.note ??
      "Weekly trend radar (fixture). Replace items with sourced research before relying on spend/publish decisions.",
  };
}

export function renderTrendRadarMarkdown(report: TrendRadarReport): string {
  const lines: string[] = [
    `# Trend radar — ${report.weekId}`,
    "",
    `Generated: ${report.generatedAt.slice(0, 10)} · roadmap_item=${report.roadmap_item}`,
    "",
    report.note,
    "",
  ];
  for (const item of report.items) {
    lines.push(`## ${item.headline}`);
    lines.push(`- Platform: ${item.platform}`);
    lines.push(`- **Why it matters:** ${item.whyItMatters}`);
    lines.push(`- **One cheap thing to try:** ${item.cheapTry}`);
    lines.push("- **Evidence:**");
    for (const ev of item.evidence) {
      lines.push(
        `  - (${ev.kind}) (source: ${ev.source}, checked ${ev.checked})`,
      );
    }
    lines.push("");
  }
  return lines.join("\n");
}

export function writeTrendRadarReport(
  hermesHome: string,
  report: TrendRadarReport,
): { jsonPath: string; mdPath: string } {
  const errors = validateTrendRadarReport(report);
  if (errors.length) {
    throw new Error(`Trend radar validation failed: ${errors.join("; ")}`);
  }
  const dir = trendRadarDir(hermesHome);
  fs.mkdirSync(dir, { recursive: true });
  const base = path.join(dir, `${report.weekId}`);
  const jsonPath = `${base}.json`;
  const mdPath = `${base}.md`;
  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2));
  fs.writeFileSync(mdPath, renderTrendRadarMarkdown(report));
  return { jsonPath, mdPath };
}
