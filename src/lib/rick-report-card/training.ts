import fs from "node:fs";
import path from "node:path";
import { QUALITY_KINDS, type ReportCard } from "./grade";

/**
 * Rick's training data: one scrubbed example per graded task, saved outside the repo (the Hermes folder) for the model
 * Michael will train on the 3090 PC. good/ holds work that passed; negative/ holds work that did not (never used as a good
 * example). The scrub fails closed: if anything that looks like a secret survives it, the example is NOT saved.
 */
export type TrainingExample = {
  id: string;
  savedAt: string;
  label: "good" | "negative";
  task: string;
  area: string;
  plan: string;
  keySteps: string[];
  diffSummary: { files: string[]; fileCount: number };
  testResults: string[];
  supervisorVerdict: string;
  outcome: "landed";
  grade: string;
  score: number;
  qualityGrade: string;
  whatWentWrong: string[];
  learned: string;
  didWell: string;
};

const SECRET_PATTERNS: RegExp[] = [
  /\bsk-[A-Za-z0-9_-]{8,}/g,
  /\bghp_[A-Za-z0-9]{20,}/g,
  /\bxox[abp]-[A-Za-z0-9-]{10,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /bearer\s+[A-Za-z0-9._-]{12,}/gi,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\b(?:api[_-]?key|secret|token|password|passwd|authorization)\s*[:=]\s*["']?[^\s"',;]{6,}/gi,
];
const PERSONAL: Array<[RegExp, string]> = [
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "<email>"],
  [/\b(?:\+?\d{1,2}[ -.])?\(?\d{3}\)?[ -.]\d{3}[ -.]\d{4}\b/g, "<phone>"],
  [/C:\\Users\\[^\\\s"']+/gi, "C:\\Users\\<user>"],
  [/\/mnt\/c\/Users\/[^/\s"']+/g, "/mnt/c/Users/<user>"],
  [/\/home\/[^/\s"']+/g, "/home/<user>"],
  [/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/g, "<ip>"],
];

export function scrub(text: string): string {
  let t = String(text ?? "");
  for (const re of SECRET_PATTERNS) t = t.replace(re, "<redacted>");
  for (const [re, rep] of PERSONAL) t = t.replace(re, rep);
  return t;
}

/** Still looks like a secret after the scrub (a long unbroken token, a key header): then nothing is saved. */
export function looksUnsafe(text: string): boolean {
  return /-----BEGIN [A-Z ]*PRIVATE KEY/.test(text) || /\b[A-Za-z0-9+/_-]{40,}={0,2}\b/.test(text.replace(/[./\\][A-Za-z0-9_.-]+/g, " "));
}

function section(body: string, heading: string): string {
  const m = new RegExp(`^##\\s+${heading}[^\\n]*\\n([\\s\\S]*?)(?=^##\\s|$(?![\\s\\S]))`, "mi").exec(body);
  return (m?.[1] ?? "").trim();
}

export function buildExample(opts: {
  card: ReportCard;
  title: string;
  prDescription: string;
  changedFiles: readonly string[];
  supervisorVerdict: string;
  plainSummary?: string;
  now?: Date;
}): { ok: true; example: TrainingExample } | { ok: false; reason: string } {
  const c = opts.card;
  const summary = section(opts.prDescription, "Summary") || opts.plainSummary || "";
  const tests = section(opts.prDescription, "Test plan").split("\n").map((l) => l.trim()).filter((l) => l.startsWith("- ["));
  const steps = tests.map((l) => l.replace(/^- \[[ x]\]\s*/, "")).filter((l) => /`/.test(l)).slice(0, 8);
  const wrong = c.deductions.map((d) => d.why);
  const negative = c.deductions.some((d) => QUALITY_KINDS.includes(d.kind)) && (c.qualityScore ?? c.score) < 85;
  const ex: TrainingExample = {
    id: `pr-${c.pr}`,
    savedAt: (opts.now ?? new Date()).toISOString(),
    label: negative ? "negative" : "good",
    task: scrub(`${c.roadmapItem}: ${opts.title}`).slice(0, 1500),
    area: c.area,
    plan: scrub(summary).slice(0, 2500),
    keySteps: steps.map((s) => scrub(s).slice(0, 300)),
    diffSummary: { files: opts.changedFiles.slice(0, 60).map((f) => scrub(f)), fileCount: opts.changedFiles.length },
    testResults: tests.map((l) => scrub(l).slice(0, 300)).slice(0, 12),
    supervisorVerdict: opts.supervisorVerdict,
    outcome: "landed",
    grade: c.grade,
    score: c.score,
    qualityGrade: c.qualityGrade ?? c.grade,
    whatWentWrong: wrong.map((w) => scrub(w)),
    learned: scrub(c.improve),
    didWell: scrub(c.didWell),
  };
  const blob = JSON.stringify(ex);
  if (looksUnsafe(blob)) return { ok: false, reason: "the scrub was not sure it removed everything sensitive, so nothing was saved" };
  return { ok: true, example: ex };
}

export function datasetDir(hermesHome: string): string {
  return path.join(hermesHome, "rick-training-dataset");
}

/** Save (or move to the right folder) one example. Never deletes: a changed label moves the old file to _replaced/. */
export function saveExample(hermesHome: string, ex: TrainingExample): string {
  const root = datasetDir(hermesHome);
  const file = `${ex.id}.json`;
  const other = path.join(root, ex.label === "good" ? "negative" : "good", file);
  if (fs.existsSync(other)) {
    fs.mkdirSync(path.join(root, "_replaced"), { recursive: true });
    fs.renameSync(other, path.join(root, "_replaced", `${ex.id}.${Date.now()}.json`));
  }
  const dir = path.join(root, ex.label);
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, file);
  const tmp = `${target}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(ex, null, 1)}\n`, "utf8");
  fs.renameSync(tmp, target);
  return target;
}

export function datasetSize(hermesHome: string): { good: number; negative: number; bytes: number } {
  const root = datasetDir(hermesHome);
  const count = (d: string) => {
    try {
      return fs.readdirSync(path.join(root, d)).filter((n) => n.endsWith(".json"));
    } catch {
      return [];
    }
  };
  const bytes = (d: string) => count(d).reduce((n, f) => n + fs.statSync(path.join(root, d, f)).size, 0);
  return { good: count("good").length, negative: count("negative").length, bytes: bytes("good") + bytes("negative") };
}
