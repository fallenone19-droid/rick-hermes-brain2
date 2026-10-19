/**
 * Training data health (Michael, 2026-10-18/19: prepare for the 3090s). A plain-English report on what Rick has to train on:
 * how many scrubbed examples, how many are usable, how many the scrub refused, how many real fail-then-pass pairs the Inspector's history holds, by job type,
 * and an honest "enough to start a first small fine-tune?" answer. Read-only: it never writes training data and never prints example text.
 */
import fs from "node:fs";
import path from "node:path";
import { datasetDir, type TrainingExample } from "../rick-report-card/training";

export type Inspection = {
  pr?: number;
  roadmapItem?: string;
  verdict?: string;
  grade?: string;
  packType?: string;
  wrong?: string[];
  fix?: string[];
};
export type InspectionFile = { pr: number; history: Inspection[]; latest: Inspection | null };
export type Refusal = { pr: number; reason: string; savedAt?: string };

export type HealthInput = {
  good: Array<Partial<TrainingExample>>;
  negative: Array<Partial<TrainingExample>>;
  refusals: Refusal[];
  inspections: InspectionFile[];
  unreadable: string[];
};

/** A good example needs at least this much plan text to teach anything. */
export const MIN_PLAN_CHARS = 200;
/** What a first small fine-tune should have before it is worth a night of GPU time. */
export const FIRST_TRAIN_MIN_USABLE = 300;
export const FIRST_TRAIN_MIN_PAIRS = 100;
export const MIN_USABLE_PER_JOB_TYPE = 50;

export type JobTypeRow = { jobType: string; good: number; usable: number; gold: number; negative: number };

export type HealthReport = {
  generatedAt: string;
  totals: { examples: number; good: number; negative: number; gold: number; usable: number; tooShort: number; unjudged: number };
  byJobType: JobTypeRow[];
  refused: { total: number; reasons: Array<{ reason: string; count: number }> };
  pairs: { prsWithFailThenPass: number; withCritique: number; failedNeverPassed: number; byPackType: Array<{ packType: string; count: number }> };
  unreadable: string[];
  ready: { enough: boolean; missing: string[] };
};

function readJsonDir<T>(dir: string, unreadable: string[]): T[] {
  let names: string[] = [];
  try {
    names = fs.readdirSync(dir).filter((n) => n.endsWith(".json")).sort();
  } catch {
    return [];
  }
  const out: T[] = [];
  for (const name of names) {
    try {
      out.push(JSON.parse(fs.readFileSync(path.join(dir, name), "utf8")) as T);
    } catch {
      unreadable.push(path.join(path.basename(dir), name));
    }
  }
  return out;
}

export function loadHealthInput(hermesHome: string): HealthInput {
  const unreadable: string[] = [];
  const base = datasetDir(hermesHome);
  const good = readJsonDir<Partial<TrainingExample>>(path.join(base, "good"), unreadable);
  const negative = readJsonDir<Partial<TrainingExample>>(path.join(base, "negative"), unreadable);
  let refusals: Refusal[] = [];
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(base, "refused.json"), "utf8")) as { refusals?: Refusal[] };
    refusals = Array.isArray(raw.refusals) ? raw.refusals : [];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") unreadable.push("refused.json");
  }
  const inspections: InspectionFile[] = [];
  const dir = path.join(hermesHome, "rick-inspections");
  let names: string[] = [];
  try {
    names = fs.readdirSync(dir).filter((n) => /^pr-\d+\.json$/.test(n)).sort();
  } catch {
    names = [];
  }
  for (const name of names) {
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(dir, name), "utf8")) as { history?: Inspection[]; latest?: Inspection | null };
      inspections.push({ pr: Number(name.replace(/\D/g, "")), history: Array.isArray(raw.history) ? raw.history : [], latest: raw.latest ?? null });
    } catch {
      unreadable.push(path.join("rick-inspections", name));
    }
  }
  return { good, negative, refusals, inspections, unreadable };
}

const usable = (e: Partial<TrainingExample>) => e.gradeBasis === "work" && String(e.plan ?? "").length >= MIN_PLAN_CHARS;

export function dataHealth(input: HealthInput, now: Date = new Date()): HealthReport {
  const types = new Map<string, JobTypeRow>();
  const row = (t: string) => {
    const k = t || "unknown";
    if (!types.has(k)) types.set(k, { jobType: k, good: 0, usable: 0, gold: 0, negative: 0 });
    return types.get(k)!;
  };
  let tooShort = 0;
  let unjudged = 0;
  let gold = 0;
  let usableTotal = 0;
  for (const e of input.good) {
    const r = row(String(e.area ?? ""));
    r.good += 1;
    if (e.gold === true) {
      r.gold += 1;
      gold += 1;
    }
    if (e.gradeBasis !== "work") unjudged += 1;
    if (usable(e)) {
      r.usable += 1;
      usableTotal += 1;
    } else if (e.gradeBasis === "work") tooShort += 1;
  }
  for (const e of input.negative) row(String(e.area ?? "")).negative += 1;

  const reasons = new Map<string, number>();
  for (const r of input.refusals) reasons.set(r.reason, (reasons.get(r.reason) ?? 0) + 1);

  let pairs = 0;
  let withCritique = 0;
  let neverPassed = 0;
  const packs = new Map<string, number>();
  for (const f of input.inspections) {
    const seq = [...f.history, ...(f.latest ? [f.latest] : [])];
    let failed: Inspection | null = null;
    let paired = false;
    for (const step of seq) {
      if (String(step.verdict).toUpperCase() === "FAIL") failed ||= step;
      else if (String(step.verdict).toUpperCase() === "PASS" && failed) {
        paired = true;
        pairs += 1;
        if ((failed.wrong ?? []).length > 0) withCritique += 1;
        const pack = String(step.packType ?? failed.packType ?? "unknown");
        packs.set(pack, (packs.get(pack) ?? 0) + 1);
        break;
      }
    }
    if (!paired && failed) neverPassed += 1;
  }

  const missing: string[] = [];
  if (usableTotal < FIRST_TRAIN_MIN_USABLE) missing.push(`${FIRST_TRAIN_MIN_USABLE - usableTotal} more usable good examples (have ${usableTotal}, a first small fine-tune wants ${FIRST_TRAIN_MIN_USABLE})`);
  if (pairs < FIRST_TRAIN_MIN_PAIRS) missing.push(`${FIRST_TRAIN_MIN_PAIRS - pairs} more fail-then-pass pairs (have ${pairs}, wants ${FIRST_TRAIN_MIN_PAIRS})`);
  const thinTypes = [...types.values()].filter((t) => t.jobType !== "unknown" && t.usable < MIN_USABLE_PER_JOB_TYPE).map((t) => t.jobType);
  if (thinTypes.length) missing.push(`job types with fewer than ${MIN_USABLE_PER_JOB_TYPE} usable examples: ${thinTypes.join(", ")}`);
  if (input.unreadable.length) missing.push(`${input.unreadable.length} files could not be read: fix or remove them`);

  return {
    generatedAt: now.toISOString(),
    totals: { examples: input.good.length + input.negative.length, good: input.good.length, negative: input.negative.length, gold, usable: usableTotal, tooShort, unjudged },
    byJobType: [...types.values()].sort((a, b) => b.good + b.negative - (a.good + a.negative) || a.jobType.localeCompare(b.jobType)),
    refused: { total: input.refusals.length, reasons: [...reasons.entries()].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count) },
    pairs: { prsWithFailThenPass: pairs, withCritique, failedNeverPassed: neverPassed, byPackType: [...packs.entries()].map(([packType, count]) => ({ packType, count })).sort((a, b) => b.count - a.count) },
    unreadable: input.unreadable,
    ready: { enough: missing.length === 0, missing },
  };
}

/** Plain English for Michael. No example text, no names of people, only counts. */
export function renderHealthMarkdown(r: HealthReport): string {
  const t = r.totals;
  const lines: string[] = [];
  lines.push("# TRAINING DATA HEALTH", "", `Measured ${r.generatedAt}. Read-only: nothing here is used to train yet.`, "");
  lines.push(`**Enough to start a first small fine-tune on the 3090s? ${r.ready.enough ? "YES" : "NOT YET"}.**`);
  if (!r.ready.enough) {
    lines.push("", "What is missing:");
    for (const m of r.ready.missing) lines.push(`- ${m}`);
  }
  lines.push("", "## What Rick has saved", "");
  lines.push(`- **${t.examples} scrubbed examples** in total: ${t.good} good, ${t.negative} not good (kept only as "what not to do").`);
  lines.push(`- **${t.gold} are gold** (an inspector ran the work and gave it an A): these are the best to train on first.`);
  lines.push(`- **${t.usable} are usable for training**: judged by looking at the real work, and long enough to teach something (at least ${MIN_PLAN_CHARS} characters of plan).`);
  lines.push(`- ${t.tooShort} good examples are too short to teach anything, and ${t.unjudged} were saved before the work was inspected, so they are not trusted yet.`);
  lines.push("", "## By kind of job", "", "| Job type | Good | Usable | Gold | Not good |", "|---|---|---|---|---|");
  for (const j of r.byJobType) lines.push(`| ${j.jobType} | ${j.good} | ${j.usable} | ${j.gold} | ${j.negative} |`);
  lines.push("", "## Skipped by the scrub", "");
  if (r.refused.total === 0) lines.push("Nothing was refused: every example passed the scrub.");
  else {
    lines.push(`**${r.refused.total} examples were NOT saved** because the scrub was not sure it had removed everything private (it fails closed, on purpose):`);
    for (const x of r.refused.reasons) lines.push(`- ${x.count}x: ${x.reason}`);
  }
  lines.push("", "## Fail-then-pass pairs (what Rick learns to prefer)", "");
  lines.push(`- **${r.pairs.prsWithFailThenPass} pull requests** failed the Inspector and later passed. ${r.pairs.withCritique} of them carry the Inspector's written critique of the first try.`);
  lines.push(`- ${r.pairs.failedNeverPassed} failed and never passed (not used as pairs).`);
  if (r.pairs.byPackType.length) lines.push(`- By kind: ${r.pairs.byPackType.map((p) => `${p.packType} ${p.count}`).join(", ")}.`);
  if (r.unreadable.length) lines.push("", "## Files that could not be read", "", ...r.unreadable.map((u) => `- ${u}`));
  lines.push("", "## How to read this", "");
  lines.push("A model learns from examples of work that was really checked and was good. Too few examples, or examples from only one kind of job, make a model that copies the wrong habits. The numbers above say what to collect before training starts.");
  return `${lines.join("\n")}\n`;
}
