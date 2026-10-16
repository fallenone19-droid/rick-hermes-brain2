import fs from "node:fs";
import path from "node:path";
import { loadLessons, type Lesson, type LessonHits } from "../rick-lessons/lessons";
import { areaFor, type Area, type ReportCard } from "./grade";
import { readCards } from "./store";

/** Words in a task that point at a lesson or a skill note. */
export function words(text: string): string[] {
  return [...new Set(text.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !STOP.has(w)))];
}
const STOP = new Set(["with", "that", "this", "from", "into", "rick", "task", "michael", "work", "the", "and", "for", "make", "when", "every", "new", "item", "roadmap"]);

const AREA_WORDS: Record<Area, string[]> = {
  loop: ["loop", "doctor", "gate", "gates", "sync", "watchdog", "merge", "rebase", "conflict", "stale", "install", "script", "tree", "night"],
  income: ["product", "listing", "etsy", "kdp", "book", "pdf", "price", "income", "printable"],
  security: ["secret", "security", "approval", "token", "key", "permission", "scan"],
  ui: ["page", "health", "phone", "app", "alert", "control", "center", "screen", "button"],
  toolkit: ["toolkit", "install", "license", "model", "engine", "venv"],
  research: ["research", "skill", "playbook", "note", "eval", "source"],
  other: [],
};

/** The lessons most useful for a task: its area's words and the task's own words, weighted by how often the lesson repeated. */
export function pickLessons(opts: { roadmapItem: string; title: string; lessons: readonly Lesson[]; hits: LessonHits; max?: number }): Lesson[] {
  const area = areaFor(opts.roadmapItem);
  const mine = new Set([...words(`${opts.roadmapItem} ${opts.title}`), ...AREA_WORDS[area]]);
  const scored = opts.lessons
    .filter((l) => l.worker_prompt)
    .map((l) => {
      const hay = words(`${l.title} ${l.area} ${l.rule} ${l.root_cause}`);
      const overlap = hay.filter((w) => mine.has(w)).length;
      const repeats = opts.hits[l.id]?.repeats ?? 0;
      return { l, score: overlap * 3 + Math.min(repeats, 20) };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.l.id.localeCompare(b.l.id));
  return scored.slice(0, opts.max ?? 3).map((x) => x.l);
}

/** The last two "improve" lines from this area's report cards (skipping clean ones). */
export function improveLines(cards: readonly ReportCard[], area: Area, max = 2): string[] {
  return cards
    .filter((c) => c.area === area && c.deductions.length)
    .sort((a, b) => b.landedAt.localeCompare(a.landedAt))
    .slice(0, max)
    .map((c) => `PR ${c.pr} (${c.grade}): ${c.improve.replace(/^Improve:\s*/, "")}`);
}

/** Skill notes in the Skills folder whose file name shares a word with the task. */
export function relevantSkillNotes(opts: { roadmapItem: string; title: string; files: readonly string[]; max?: number }): string[] {
  const mine = new Set(words(`${opts.roadmapItem} ${opts.title}`));
  return opts.files
    .filter((f) => f.endsWith(".md") && !f.startsWith("_") && !/^(README|research-method)/i.test(f))
    .map((f) => ({ f, hit: words(f.replace(/\.md$/, "")).filter((w) => mine.has(w)).length }))
    .filter((x) => x.hit > 0)
    .sort((a, b) => b.hit - a.hit || a.f.localeCompare(b.f))
    .slice(0, opts.max ?? 2)
    .map((x) => x.f);
}

export function feedbackText(opts: { lessons: readonly Lesson[]; improve: readonly string[]; skillNotes: readonly string[]; skillsFolder: string }): string {
  const parts: string[] = [];
  if (opts.lessons.length) parts.push(["Lessons most likely to bite this task (Rick repeated these before):", ...opts.lessons.map((l) => `- ${l.id} ${l.title}: ${l.rule}`)].join("\n"));
  if (opts.improve.length) parts.push(["From Rick's report card for this area (what to do better):", ...opts.improve.map((x) => `- ${x}`)].join("\n"));
  if (opts.skillNotes.length) parts.push(`Skill notes to read first: ${opts.skillNotes.map((f) => `${opts.skillsFolder}/${f}`).join(", ")}.`);
  return parts.join("\n\n").slice(0, 2400);
}

function readHits(hermesHome: string): LessonHits {
  try {
    return JSON.parse(fs.readFileSync(path.join(hermesHome, "rick-loop-doctor", "lessons-hits.json"), "utf8")) as LessonHits;
  } catch {
    return {};
  }
}

/** The block added to a worker's launch prompt. Empty (never an error) when anything it reads is missing. */
export function loadFeedbackSection(task: { roadmap_item: string; title: string }, opts: { hermesHome?: string; repoRoot?: string; skillsFolder?: string } = {}): string {
  try {
    const hermesHome = opts.hermesHome ?? process.env.HERMES_HOME ?? "/mnt/c/Users/falle/AppData/Local/hermes";
    const repoRoot = opts.repoRoot ?? process.env.RICK_REPO_ROOT ?? process.cwd();
    const skillsFolder = opts.skillsFolder ?? "RickVault/07 Knowledge/Skills";
    const area = areaFor(task.roadmap_item);
    const lessons = pickLessons({ roadmapItem: task.roadmap_item, title: task.title, lessons: loadLessons(), hits: readHits(hermesHome) });
    const improve = improveLines(readCards(hermesHome), area);
    let files: string[] = [];
    try {
      files = fs.readdirSync(path.join(repoRoot, skillsFolder));
    } catch {
      /* no skills folder in this tree */
    }
    const skillNotes = relevantSkillNotes({ roadmapItem: task.roadmap_item, title: task.title, files });
    const text = feedbackText({ lessons, improve, skillNotes, skillsFolder });
    return text ? `\n\n${text}` : "";
  } catch {
    return "";
  }
}
