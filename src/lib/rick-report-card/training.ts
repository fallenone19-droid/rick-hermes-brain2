import fs from "node:fs";
import path from "node:path";
import { scanForSecrets } from "@/lib/rick-security/secret-scan";
import type { ReportCard } from "./grade";

/**
 * Rick's training data: one scrubbed example per graded task, saved outside the repo (the Hermes folder) for the model
 * Michael will train on the 3090 PC. good/ holds work that passed; negative/ holds work that did not (never used as a good
 * example). The scrub fails closed: if anything that looks like a secret survives it, the example is NOT saved.
 */
export type TrainingExample = {
  id: string;
  savedAt: string;
  label: "good" | "negative";
  /** An A from an inspector that ran the work: the best examples, for training first. */
  gold: boolean;
  /** "work" = graded by an inspection of the real work; "process_only" = nobody has inspected it yet. Unjudged work is never saved as good. */
  gradeBasis: "work" | "process_only";
  workPattern: string;
  task: string;
  area: string;
  plan: string;
  keySteps: string[];
  diffSummary: { files: string[]; fileCount: number };
  testResults: string[];
  supervisorVerdict: string;
  outcome: "landed" | "failed";
  grade: string;
  score: number;
  qualityGrade: string;
  whatWentWrong: string[];
  learned: string;
  didWell: string;
};

const SECRET_PATTERNS: RegExp[] = [
  /\bsk-[A-Za-z0-9_-]{8,}/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}/g,
  /https?:\/\/(?:[a-z0-9-]+\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/\S+/gi,
  /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g,
  /\b[rs]k_live_[A-Za-z0-9]{16,}/g,
  /\bhf_[A-Za-z0-9]{30,}/g,
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
  /\b[A-Za-z0-9_]*(?:secret|token|password|passwd|api_?key|access_?key)[A-Za-z0-9_]*\s*[:=]\s*["']?[^\s"',;]{6,}/gi,
  /\b(?:the\s+)?password\s+(?:is|was)\s+\S{4,}/gi,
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
  [/\b(?:[0-9a-f]{1,4}:){3,7}[0-9a-f]{1,4}\b/gi, "<ip>"],
  [/\b[0-9a-f]{40}\b/g, "<sha>"],
];

export function scrub(text: string): string {
  let t = String(text ?? "");
  for (const re of SECRET_PATTERNS) t = t.replace(re, "<redacted>");
  for (const [re, rep] of PERSONAL) t = t.replace(re, rep);
  return t;
}

/**
 * Still looks like a secret after the scrub: nothing is saved. Any known key shape (the same scanner the gate uses), a key
 * header, or ANY long unbroken mixed-character token (letters and digits, 24+ characters) that is not a plain word or path.
 */
export function looksUnsafe(text: string): boolean {
  if (/-----BEGIN [A-Z ]*PRIVATE KEY/.test(text)) return true;
  if (!scanForSecrets(text).ok) return true;
  const stripped = text.replace(/[./\\][A-Za-z0-9_.-]+/g, " ");
  for (const m of stripped.matchAll(/[A-Za-z0-9+/_-]{24,}={0,2}/g)) {
    const t = m[0];
    if (/[A-Za-z]/.test(t) && /\d/.test(t) && !/^<[a-z]+>$/.test(t)) return true;
    if (t.length >= 40) return true;
  }
  return false;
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
  outcome?: "landed" | "failed";
  now?: Date;
}): { ok: true; example: TrainingExample } | { ok: false; reason: string } {
  const c = opts.card;
  const summary = section(opts.prDescription, "Summary") || opts.plainSummary || "";
  const tests = section(opts.prDescription, "Test plan").split("\n").map((l) => l.trim()).filter((l) => l.startsWith("- ["));
  const steps = tests.map((l) => l.replace(/^- \[[ x]\]\s*/, "")).filter((l) => /`/.test(l)).slice(0, 8);
  const wrong = c.deductions.map((d) => d.why);
  // Judged by the WORK. Work nobody has inspected is never good: it goes to negative/ until an inspection says otherwise.
  const taskFailed = opts.outcome === "failed";
  const inspected = c.basis === "work" && Boolean(c.workGrade);
  const negative = taskFailed || (inspected ? !(c.workGrade === "A" || c.workGrade === "B") : true);
  const ex: TrainingExample = {
    id: `pr-${c.pr}`,
    savedAt: (opts.now ?? new Date()).toISOString(),
    label: negative ? "negative" : "good",
    gold: inspected && c.workGrade === "A",
    gradeBasis: inspected ? "work" : "process_only",
    workPattern: scrub(c.workPattern ?? ""),
    task: scrub(`${c.roadmapItem}: ${opts.title}`).slice(0, 1500),
    area: c.area,
    plan: scrub(summary).slice(0, 2500),
    keySteps: steps.map((s) => scrub(s).slice(0, 300)),
    diffSummary: { files: opts.changedFiles.slice(0, 60).map((f) => scrub(f)), fileCount: opts.changedFiles.length },
    testResults: tests.map((l) => scrub(l).slice(0, 300)).slice(0, 12),
    supervisorVerdict: opts.supervisorVerdict,
    outcome: opts.outcome ?? "landed",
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

export type RefusedCapture = { pr: number; reason: string; savedAt: string };

function prFromExampleFile(name: string): number | null {
  const m = /^pr-(\d+)\.json$/.exec(name);
  return m ? Number(m[1]) : null;
}

/** PRs that already have a saved example or a recorded scrub refusal (do not fetch again). */
export function readCapturedPrs(hermesHome: string): Set<number> {
  const prs = new Set<number>();
  const root = datasetDir(hermesHome);
  for (const sub of ["good", "negative"] as const) {
    try {
      for (const name of fs.readdirSync(path.join(root, sub))) {
        const pr = prFromExampleFile(name);
        if (pr !== null) prs.add(pr);
      }
    } catch {
      /* empty */
    }
  }
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(root, "refused.json"), "utf8")) as { refusals?: RefusedCapture[] };
    for (const r of raw.refusals ?? []) {
      if (Number.isInteger(r.pr)) prs.add(r.pr);
    }
  } catch {
    /* no refusals file yet */
  }
  return prs;
}

/** Remember a PR whose scrub failed so the doctor does not call describe() on it every pass. */
export function recordRefusal(hermesHome: string, pr: number, reason: string, now = new Date()): void {
  const root = datasetDir(hermesHome);
  fs.mkdirSync(root, { recursive: true });
  const file = path.join(root, "refused.json");
  let refusals: RefusedCapture[] = [];
  try {
    const raw = JSON.parse(fs.readFileSync(file, "utf8")) as { refusals?: RefusedCapture[] };
    refusals = raw.refusals ?? [];
  } catch {
    /* start fresh */
  }
  if (refusals.some((r) => r.pr === pr)) return;
  refusals.push({ pr, reason, savedAt: now.toISOString() });
  refusals.sort((a, b) => a.pr - b.pr);
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify({ refusals }, null, 1)}\n`, "utf8");
  fs.renameSync(tmp, file);
}

/** Drop a premature negative example when the PR later lands or gets a fresh gate. */
export function dropNegativeCapture(hermesHome: string, pr: number): void {
  const file = path.join(datasetDir(hermesHome), "negative", `pr-${pr}.json`);
  if (fs.existsSync(file)) fs.unlinkSync(file);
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
