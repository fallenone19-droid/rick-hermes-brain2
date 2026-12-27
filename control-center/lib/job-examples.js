/**
 * "Put it in the example folder" (Michael, 2026-12-27): a job Michael checked and found correct is copied into the
 * library's examples folder, with a note beside it, so the next similar build can look at a finished one.
 *   - the files come through collectSourceEntries (deliver.js): no node_modules, .git, build folders or secrets files;
 *     a file over EXAMPLE_FILE_CAP (big pictures, videos) is left out and the note says so;
 *   - the note follows library/examples/<name>.md: what it was, who built it, its grade, what is good / weak (Michael's
 *     own words when he gave any), and the standing rule that an example is for looking at, never for copying;
 *   - the same job goes on the shared examples.jsonl (job-lessons.js) so both assistants see it as a nearby example.
 * Nothing here runs by itself: only the button on the Jobs page calls saveJobExample.
 */
import fs from "node:fs";
import path from "node:path";
import { dataDir } from "./env.js";
import { collectSourceEntries } from "./deliver.js";
import { recordExample } from "./job-lessons.js";

export const EXAMPLE_FILE_CAP = 1_500_000;

/** The library folder: MORTY_LIBRARY_DIR / LIBRARY_DIR, else the `library` folder beside the data folder, else <data>/library. */
export function libraryDir(env = process.env) {
  if (env.MORTY_LIBRARY_DIR) return path.resolve(env.MORTY_LIBRARY_DIR);
  if (env.LIBRARY_DIR) return path.resolve(env.LIBRARY_DIR);
  const beside = path.resolve(dataDir(), "..", "library");
  return fs.existsSync(beside) ? beside : path.join(dataDir(), "library");
}

export function exampleSlug(name) {
  const s = String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48);
  return s || "example";
}

const clean = (s, n) => String(s || "").replace(/\s+/g, " ").trim().slice(0, n);
const bullets = (text, fallback) => {
  const lines = String(text || "").split(/\r?\n|;/).map((l) => l.replace(/^[-*•\s]+/, "").trim()).filter(Boolean);
  return (lines.length ? lines : [fallback]).map((l) => `- ${l.slice(0, 300)}`).join("\n");
};

/**
 * Copies the job's folder into <library>/examples/<slug>/ and writes <library>/examples/<slug>.md. Never throws.
 * `receipt` is the shared-board receipt; `job` (optional) is this server's own job record; `note` is Michael's text.
 */
export function saveJobExample({ receipt, job = null, note = "", who = "" } = {}, { dir = libraryDir(), now = new Date(), lessonsOpts = {} } = {}) {
  const name = clean(receipt?.name || job?.name, 120);
  const folder = receipt?.repoPath || job?.repoPath || "";
  if (!name) return { ok: false, reason: "this job has no name" };
  if (!folder || !fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) return { ok: false, reason: `the job's folder is missing (${folder || "no folder recorded"}), so there is nothing to copy` };
  let entries;
  try { entries = collectSourceEntries(folder); } catch (e) { return { ok: false, reason: String(e?.message || e) }; }
  const leftOut = entries.filter((e) => e.data.length > EXAMPLE_FILE_CAP).map((e) => e.path);
  entries = entries.filter((e) => e.data.length <= EXAMPLE_FILE_CAP);
  if (!entries.length) return { ok: false, reason: "the job's folder has no files to copy (only build folders, secrets or very large files)" };

  const examples = path.join(dir, "examples");
  fs.mkdirSync(examples, { recursive: true });
  const base = exampleSlug(name);
  let slug = base;
  for (let i = 2; fs.existsSync(path.join(examples, slug)) || fs.existsSync(path.join(examples, `${slug}.md`)); i += 1) slug = `${base}-${i}`;
  const dest = path.join(examples, slug);
  for (const e of entries) {
    const file = path.join(dest, e.path);
    if (!path.resolve(file).startsWith(path.resolve(dest) + path.sep)) continue;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, e.data);
  }
  const date = now.toISOString().slice(0, 10);
  const grade = receipt?.grade ? `Inspector grade ${receipt.grade}` : "not graded by the Inspector";
  const shown = entries.slice(0, 12).map((e) => e.path).join(", ") + (entries.length > 12 ? `, … ${entries.length} files in all` : "");
  const md = `# Example: ${name} (${who || "built here"}, ${grade}; Michael checked it and marked it correct on ${date})
Files to look at: examples/${slug}/ (${shown}${leftOut.length ? `; ${leftOut.length} large file${leftOut.length === 1 ? "" : "s"} left out: ${leftOut.slice(0, 6).join(", ")}` : ""}).
Michael looked at this one and said it is correct. Use it to see the level of finish, NOT as a template: a different job needs its own words, its own layout and its own look.
What is good:
${bullets(note, "Michael marked it correct; add what stood out here.")}
What is weak (do better):
- (nothing noted yet)
`;
  fs.writeFileSync(path.join(examples, `${slug}.md`), md, "utf8");
  try {
    recordExample({ name, repoPath: folder }, { request: name, summary: clean(note, 800) || clean(receipt?.line, 800), files: entries.map((e) => e.path), grade: receipt?.grade || null, rounds: receipt?.round || 1 }, { now, ...lessonsOpts });
  } catch { /* the library copy is what Michael asked for; the shared list is a bonus */ }
  return { ok: true, slug, folder: dest, note: path.join(examples, `${slug}.md`), files: entries.length, leftOut };
}
