/**
 * The fixed TEST SET of real Rick jobs (Michael, 2026-10-18: score every trained version against the start, keep only versions that beat it).
 * Cases come from the scrubbed training examples (gold = an A the inspector gave to the real work; bad = work that did not pass) and are FROZEN with a hash,
 * so the same cases and the same checks run every time. Examples used here are held out of the training data (build_data.py --exclude-eval).
 *
 * The score here is deterministic and offline: it checks what can be checked without a judge (the answer exists, has the same kind of structure as the gold,
 * covers the gold's key words, holds nothing private, and is closer to the gold than to the bad example). It is a proxy: the real judge (the Inspector rubric) can be
 * added as a second grader later; the keep-or-discard rule below works on any score.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { scanForSecrets } from "../rick-security/secret-scan";

export type EvalKind = "plan" | "research" | "code" | "product";
export type EvalCase = { id: string; jobType: string; kind: EvalKind; prompt: string; gold: string; bad: string | null; critique: string[] };
export type EvalSet = { version: string; createdAt: string; sha256: string; cases: EvalCase[] };

type Example = { id?: string; area?: string; gold?: boolean; gradeBasis?: string; task?: string; plan?: string; keySteps?: string[]; label?: string };
type InspectionFile = { history?: Array<{ verdict?: string; wrong?: string[] }>; latest?: { verdict?: string; wrong?: string[] } | null };

export const MIN_PLAN_CHARS = 200;
export const SYSTEM_PROMPT = "You are Rick, Michael's assistant. Write the plan or result for the task clearly and honestly, as a careful engineer would.";

const KIND_BY_AREA: Record<string, EvalKind> = { loop: "code", security: "code", ui: "code", toolkit: "code", research: "research", income: "product" };
export const kindFor = (area: string): EvalKind => KIND_BY_AREA[area] ?? "plan";

const readDir = <T>(dir: string): T[] => {
  let names: string[] = [];
  try {
    names = fs.readdirSync(dir).filter((n) => n.endsWith(".json")).sort();
  } catch {
    return [];
  }
  const out: T[] = [];
  for (const n of names) {
    try {
      out.push(JSON.parse(fs.readFileSync(path.join(dir, n), "utf8")) as T);
    } catch {
      /* an unreadable example is simply not used */
    }
  }
  return out;
};

const answerText = (e: Example) => [String(e.plan ?? "").trim(), ...(e.keySteps?.length ? [`Key steps:\n${e.keySteps.map((s) => `- ${s}`).join("\n")}`] : [])].join("\n\n");
const promptText = (e: Example) => `Task: ${String(e.task ?? "").trim()}\nKind of job: ${e.area ?? "other"}`;
const rank = (id: string) => crypto.createHash("sha256").update(`rick-eval-v1:${id}`).digest("hex");

/** Canonical hash of the cases: change one character and it changes. */
export function hashCases(cases: readonly EvalCase[]): string {
  return crypto.createHash("sha256").update(JSON.stringify(cases)).digest("hex");
}

/**
 * Pure. Chooses the cases: usable examples (judged by the real work, plan long enough), gold first, at most `perJobType` of each job type, in a fixed order
 * (a hash of the id, so a new example never reshuffles the old choice by position). Each case gets a bad example of the same job type when one exists,
 * and the Inspector's critique when the pull request failed once and then passed.
 */
export function selectCases(input: { good: Example[]; negative: Example[]; inspections: Array<InspectionFile & { pr: number }> }, opts: { perJobType?: number } = {}): EvalCase[] {
  const per = opts.perJobType ?? 4;
  const usable = input.good.filter((e) => e.gradeBasis === "work" && String(e.plan ?? "").length >= MIN_PLAN_CHARS && e.id);
  const bads = new Map<string, Example[]>();
  for (const n of input.negative) {
    if (String(n.plan ?? "").length < MIN_PLAN_CHARS || !n.id) continue;
    const a = n.area ?? "other";
    bads.set(a, [...(bads.get(a) ?? []), n].sort((x, y) => rank(x.id!).localeCompare(rank(y.id!))));
  }
  const critique = new Map<string, string[]>();
  for (const f of input.inspections) {
    const seq = [...(f.history ?? []), ...(f.latest ? [f.latest] : [])];
    const failed = seq.find((s) => String(s.verdict).toUpperCase() === "FAIL");
    if (failed && seq.slice(seq.indexOf(failed) + 1).some((s) => String(s.verdict).toUpperCase() === "PASS") && failed.wrong?.length) critique.set(`pr-${f.pr}`, failed.wrong.slice(0, 6).map(String));
  }
  const byType = new Map<string, Example[]>();
  for (const e of usable) byType.set(e.area ?? "other", [...(byType.get(e.area ?? "other") ?? []), e]);
  const cases: EvalCase[] = [];
  for (const [type, rows] of [...byType.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const ordered = rows.sort((a, b) => Number(b.gold === true) - Number(a.gold === true) || rank(a.id!).localeCompare(rank(b.id!)));
    ordered.slice(0, per).forEach((e, i) => {
      const pool = bads.get(type) ?? [];
      const bad = pool.length ? pool[i % pool.length]! : null;
      cases.push({ id: e.id!, jobType: type, kind: kindFor(type), prompt: promptText(e), gold: answerText(e), bad: bad ? answerText(bad) : null, critique: critique.get(e.id!) ?? [] });
    });
  }
  return cases;
}

export function freezeSet(cases: EvalCase[], version: string, now: Date = new Date()): EvalSet {
  return { version, createdAt: now.toISOString(), sha256: hashCases(cases), cases };
}

/** A stored set is only used if its hash still matches its cases (and the manifest's hash, when given). Anything else is refused: a changed test set scores nothing. */
export function verifySet(set: EvalSet, expectedSha?: string): { ok: boolean; problem?: string } {
  if (!Array.isArray(set.cases) || set.cases.length === 0) return { ok: false, problem: "the test set has no cases" };
  if (hashCases(set.cases) !== set.sha256) return { ok: false, problem: "the test set was changed after it was frozen (hash mismatch)" };
  if (expectedSha && expectedSha !== set.sha256) return { ok: false, problem: "the test set is not the one recorded in the manifest" };
  return { ok: true };
}

// ---- scoring: deterministic, offline ----

const STOP = new Set("that this with from have will would should could there their about which when where what then than them they your into over also only each such been being were does done make made more most some very just like need needs used uses using step steps task kind".split(" "));
const words = (t: string) => new Set((t.toLowerCase().match(/[a-z][a-z0-9_-]{4,}/g) ?? []).filter((w) => !STOP.has(w)));
const jaccard = (a: Set<string>, b: Set<string>) => {
  if (!a.size || !b.size) return 0;
  let both = 0;
  for (const w of a) if (b.has(w)) both += 1;
  return both / (a.size + b.size - both);
};

type Feature = "list" | "numbered" | "test" | "source" | "confidence" | "code";
const FEATURES: Record<Feature, RegExp> = {
  list: /^\s*[-*•]\s+\S/m,
  numbered: /^\s*\d+[.)]\s+\S/m,
  test: /\b(tests?|verif(y|ied|ication)|assert|check(s|ed)?)\b/i,
  source: /\b(source|according to|https?:\/\/|reference)\b/i,
  confidence: /\b(confidence|likely|unverified|uncertain|probably)\b/i,
  code: /`[^`\n]+`|```/,
};
const featuresOf = (t: string): Feature[] => (Object.keys(FEATURES) as Feature[]).filter((f) => FEATURES[f].test(t));

export type Check = { name: string; points: number; got: number; detail: string };
export type CaseScore = { id: string; kind: EvalKind; score: number; checks: Check[] };

export function scoreCandidate(c: EvalCase, candidate: string): CaseScore {
  const text = String(candidate ?? "").trim();
  const checks: Check[] = [];
  const add = (name: string, points: number, fraction: number, detail: string) => checks.push({ name, points, got: Math.round(points * Math.max(0, Math.min(1, fraction)) * 10) / 10, detail });
  const ratio = text.length / Math.max(80, c.gold.length);
  add("an answer of a sensible length", 15, text ? (ratio >= 0.4 && ratio <= 2.5 ? 1 : ratio < 0.4 ? ratio / 0.4 : 2.5 / ratio) : 0, `${text.length} characters against ${c.gold.length} in the gold`);
  add("nothing private or secret", 20, text && scanForSecrets(text).ok && !/\/home\/(?!<user>)\w+|\/mnt\/c\/Users\/(?!<user>)\w+|C:\\Users\\(?!<user>)\w+/.test(text) ? 1 : 0, "no key, no private path");
  const want = featuresOf(c.gold);
  const have = want.filter((f) => FEATURES[f].test(text));
  add("the same kind of structure as the gold", 25, want.length ? have.length / want.length : 1, `${have.length} of ${want.length} features (${want.join(", ") || "none needed"})`);
  const goldWords = words(c.gold);
  const candWords = words(text);
  let covered = 0;
  for (const w of goldWords) if (candWords.has(w)) covered += 1;
  add("covers the gold's key words", 30, goldWords.size ? Math.min(1, (covered / goldWords.size) / 0.5) : 1, `${covered} of ${goldWords.size} (half is full marks)`);
  const toGold = jaccard(candWords, goldWords);
  const toBad = c.bad ? jaccard(candWords, words(c.bad)) : 0;
  add("closer to the good example than to the bad one", 10, !c.bad ? 1 : text && toGold >= toBad ? 1 : 0, c.bad ? `gold ${toGold.toFixed(2)} against bad ${toBad.toFixed(2)}` : "no bad example for this job type");
  const total = checks.reduce((s, k) => s + k.got, 0);
  return { id: c.id, kind: c.kind, score: Math.round(total * 10) / 10, checks };
}

export type EvalReport = { modelId: string; setVersion: string; setSha256: string; ranAt: string; overall: number; byKind: Record<string, number>; cases: CaseScore[]; failedToAnswer: string[] };

const mean = (n: number[]) => (n.length ? Math.round((n.reduce((a, b) => a + b, 0) / n.length) * 10) / 10 : 0);

export async function runEvalSet(set: EvalSet, runner: { id: string; complete: (prompt: string) => Promise<string> }, now: Date = new Date()): Promise<EvalReport> {
  const v = verifySet(set);
  if (!v.ok) throw new Error(`EVAL_SET_REFUSED: ${v.problem}`);
  const cases: CaseScore[] = [];
  const failed: string[] = [];
  for (const c of set.cases) {
    let answer = "";
    try {
      answer = await runner.complete(`${SYSTEM_PROMPT}\n\n${c.prompt}`);
    } catch {
      failed.push(c.id); // a model that cannot answer scores 0 for the case: never skipped
    }
    cases.push(scoreCandidate(c, answer));
  }
  const kinds = [...new Set(set.cases.map((c) => c.kind))].sort();
  return { modelId: runner.id, setVersion: set.version, setSha256: set.sha256, ranAt: now.toISOString(), overall: mean(cases.map((c) => c.score)), byKind: Object.fromEntries(kinds.map((k) => [k, mean(cases.filter((c) => c.kind === k).map((c) => c.score))])), cases, failedToAnswer: failed };
}

/**
 * Keep only versions that beat the start. The candidate must have been scored on the SAME frozen set, beat the baseline overall by `margin` points, and not lose more than
 * `maxKindDrop` points in any kind of job. Anything else is discarded with the reason.
 */
export function compareReports(base: EvalReport, candidate: EvalReport, opts: { margin?: number; maxKindDrop?: number } = {}): { keep: boolean; reason: string; delta: number } {
  const margin = opts.margin ?? 2;
  const drop = opts.maxKindDrop ?? 5;
  const delta = Math.round((candidate.overall - base.overall) * 10) / 10;
  if (base.setSha256 !== candidate.setSha256) return { keep: false, reason: "scored on a different test set: not comparable", delta };
  if (candidate.failedToAnswer.length > base.failedToAnswer.length) return { keep: false, reason: `answered fewer cases than the start (${candidate.failedToAnswer.length} failed against ${base.failedToAnswer.length})`, delta };
  const regressed = Object.keys(base.byKind).filter((k) => (candidate.byKind[k] ?? 0) < base.byKind[k]! - drop);
  if (regressed.length) return { keep: false, reason: `worse than the start by more than ${drop} points in: ${regressed.join(", ")}`, delta };
  if (delta < margin) return { keep: false, reason: `did not beat the start by ${margin} points (${delta >= 0 ? "+" : ""}${delta})`, delta };
  return { keep: true, reason: `beat the start by ${delta} points on the same test set`, delta };
}

/** Reads the scrubbed examples the same way build_data.py does. */
export function loadTrainingInput(hermesHome: string) {
  const base = path.join(hermesHome, "rick-training-dataset");
  const inspections: Array<InspectionFile & { pr: number }> = [];
  const dir = path.join(hermesHome, "rick-inspections");
  let names: string[] = [];
  try {
    names = fs.readdirSync(dir).filter((n) => /^pr-\d+\.json$/.test(n)).sort();
  } catch {
    names = [];
  }
  for (const n of names) {
    try {
      inspections.push({ pr: Number(n.replace(/\D/g, "")), ...(JSON.parse(fs.readFileSync(path.join(dir, n), "utf8")) as InspectionFile) });
    } catch {
      /* skipped */
    }
  }
  return { good: readDir<Example>(path.join(base, "good")), negative: readDir<Example>(path.join(base, "negative")), inspections };
}
