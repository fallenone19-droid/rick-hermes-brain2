import fs from "node:fs";
import path from "node:path";
import { AREAS, GRADE_POINTS, rollupByArea, weeklyChange, type AreaRollup, type ReportCard } from "./grade";

export function cardsDir(hermesHome: string): string {
  return path.join(hermesHome, "rick-report-cards");
}

export function readCards(hermesHome: string): ReportCard[] {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(cardsDir(hermesHome), "cards.json"), "utf8")) as { cards?: ReportCard[] };
    return Array.isArray(raw.cards) ? raw.cards : [];
  } catch {
    return [];
  }
}

/** Merge new cards into the stored set (one per PR, newest wins). */
export function mergeCards(existing: readonly ReportCard[], fresh: readonly ReportCard[]): ReportCard[] {
  const byPr = new Map(existing.map((c) => [c.pr, c]));
  for (const c of fresh) byPr.set(c.pr, c);
  return [...byPr.values()].sort((a, b) => a.pr - b.pr);
}

export function writeCards(hermesHome: string, cards: readonly ReportCard[], now = new Date()): AreaRollup[] {
  const dir = cardsDir(hermesHome);
  fs.mkdirSync(dir, { recursive: true });
  const rollup = rollupByArea(cards);
  const tmp = path.join(dir, `cards.json.${process.pid}.tmp`);
  fs.writeFileSync(tmp, `${JSON.stringify({ updatedAt: now.toISOString(), cards, rollup, weekly: weeklyChange(cards, now) }, null, 1)}\n`, "utf8");
  fs.renameSync(tmp, path.join(dir, "cards.json"));
  return rollup;
}

const TREND: Record<AreaRollup["trend"], string> = { up: "getting better", down: "getting worse", flat: "steady", new: "too new to tell" };

/** The one-line-per-area text for Health and the morning summary. */
export function rollupLines(rollup: readonly AreaRollup[]): string[] {
  return rollup.map((r) => `${r.area}: ${r.grade} (${r.average}/100 over ${r.count} tasks, ${r.inspected} inspected on the work, ${TREND[r.trend]})${r.topProblems.length ? `. Top problems: ${r.topProblems.map((p) => `${p.why} (${p.count}x)`).join("; ")}` : ""}`);
}

/** Human page for RickVault/03 Lessons/report-cards/<yyyy-mm>.md */
export function monthMarkdown(month: string, cards: readonly ReportCard[], rollup: readonly AreaRollup[]): string {
  const mine = cards.filter((c) => c.landedAt.startsWith(month)).sort((a, b) => a.pr - b.pr);
  const gpa = mine.length ? (mine.reduce((s, c) => s + GRADE_POINTS[c.grade], 0) / mine.length).toFixed(2) : "n/a";
  const lines = [
    `# Rick's report card, ${month}`,
    "",
    `The grade is the grade of the WORK: an inspector ran or opened it and compared it with the task (see 07 Knowledge/Skills/inspection-rubric.md). A card marked provisional has not been inspected; it only reflects how smoothly the paperwork went (approval gates, doctor log, job records, landed commits) and never sends work back. A fact that was not recorded is left out, not guessed. ${mine.length} landed pull requests, grade point average ${gpa} of 4.`,
    "",
    "## By area",
    "",
    ...rollupLines(rollup).map((l) => `- ${l}`),
    "",
    "## Every landed pull request",
    "",
    "| PR | Area | Grade | Task | Did well / improve |",
    "|---|---|---|---|---|",
    ...mine.map((c) => `| ${c.pr} | ${c.area} | ${c.grade}${c.basis === "work" ? "" : " (provisional)"} | ${c.roadmapItem} | ${c.didWell} ${c.improve} |`),
    "",
  ];
  return lines.join("\n");
}

export function writeMonthPages(vaultDir: string, cards: readonly ReportCard[], rollup: readonly AreaRollup[]): string[] {
  fs.mkdirSync(vaultDir, { recursive: true });
  const months = [...new Set(cards.map((c) => c.landedAt.slice(0, 7)).filter((m) => /^\d{4}-\d{2}$/.test(m)))];
  return months.map((m) => {
    const file = path.join(vaultDir, `${m}.md`);
    fs.writeFileSync(file, monthMarkdown(m, cards, rollup), "utf8");
    return file;
  });
}

export { AREAS };
