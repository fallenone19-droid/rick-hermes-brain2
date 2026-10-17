/**
 * The "Files in this PR" table every worker writes in its pull request description (path -> why), and the rule that
 * lets the Supervisor's deterministic scope check trust it.
 *
 * Why: the scope check flags NEW files whose names share no word with the task or the other files. A Cursor worker
 * that adds its own README and src/lib/<feature>/ files for a one-sentence task was escalated as "unrelated" three
 * times (PRs 584, 591, 592) although every file was the task's deliverable.
 *
 * The trust is narrow on purpose: a new file is in scope only if the description LISTS it (or a folder that contains it)
 * AND a folder on its path is named after the task. A stray file that is not listed, or is listed but sits in a folder
 * that has nothing to do with the task, is still flagged.
 */

export const FILES_TABLE_HEADING = "Files in this PR";

/** Words that name a place or a team, not a feature. A folder matching only these proves nothing about the task. */
const GENERIC_WORDS = new Set([
  "index", "test", "tests", "spec", "main", "util", "utils", "lib", "src", "scripts", "script", "control", "center",
  "rick", "type", "types", "page", "data", "core", "income", "michael", "skills", "skill", "notes", "vault", "research",
  "pipeline", "build", "builds", "docs", "doc", "public", "generated", "fixture", "fixtures", "demo",
]);

const stem = (word: string): string => word.replace(/(ies)$/, "y").replace(/s$/, "");

export function taskWords(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .map(stem)
      .filter((w) => w.length >= 4 && !GENERIC_WORDS.has(w) && !/^[a-f0-9]{5,8}$/.test(w) && !/\d/.test(w)),
  );
}

/** Text to give the worker so its description carries the table. Used in every worker prompt. */
export const WORKER_PR_FILES_RULE = [
  `Pull request description rule: end your description with a section headed "## ${FILES_TABLE_HEADING}" containing a table`,
  "with one row per file you add or change: the path in backticks, then one plain sentence saying why it is part of this task.",
  "A whole new folder can be one row with a trailing slash (for example `src/lib/rick-your-feature/`). Do not list files you did not change.",
  "The Supervisor reads this table: a new file that is missing from it, or that has nothing to do with the task, is escalated as unrelated.",
  `Example:\n## ${FILES_TABLE_HEADING}\n| Path | Why it is part of the task |\n|---|---|\n| \`src/lib/rick-example-feature/\` | the feature's code and tests |\n| \`rick/income/example-feature/README.md\` | how to run it |`,
].join("\n");

function normalizePath(raw: string): string {
  let p = raw.trim().replace(/\\/g, "/").replace(/^\.\//, "").replace(/^`+|`+$/g, "");
  p = p.replace(/\/\*\*?$/, "/").replace(/\/\*\*\/\*$/, "/");
  return p;
}

/** Paths listed in the "Files in this PR" table of a PR description. Directories end with "/". Empty when there is no table. */
export function parseFilesInPr(body: string): string[] {
  const lines = String(body || "").split(/\r?\n/);
  const start = lines.findIndex((l) => new RegExp(`^#{1,6}\\s*${FILES_TABLE_HEADING}\\b`, "i").test(l.trim()));
  if (start < 0) return [];
  const out: string[] = [];
  for (let i = start + 1; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (/^#{1,6}\s/.test(line)) break;
    if (!line.startsWith("|")) continue;
    const cells = line.split("|").slice(1, -1).map((c) => c.trim());
    if (!cells.length || /^:?-{2,}:?$/.test(cells[0].replace(/\s/g, "")) || /^path$/i.test(cells[0].replace(/`/g, ""))) continue;
    const ticks = [...cells[0].matchAll(/`([^`]+)`/g)].map((m) => m[1]);
    const candidates = ticks.length ? ticks : /[/.]/.test(cells[0]) && !/\s/.test(cells[0]) ? [cells[0]] : [];
    for (const c of candidates) {
      const p = normalizePath(c);
      if (p) out.push(p);
    }
  }
  return out;
}

/**
 * The description without its "Files in this PR" section. The table lists file names, so counting its words as task
 * words would let ANY listed file satisfy the word match and the table could rescue anything (the 566 stray adapter).
 */
export function withoutFilesTable(body: string): string {
  const lines = String(body || "").split(/\r?\n/);
  const start = lines.findIndex((l) => new RegExp(`^#{1,6}\\s*${FILES_TABLE_HEADING}\\b`, "i").test(l.trim()));
  if (start < 0) return String(body || "");
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^#{1,6}\s/.test(lines[i].trim())) {
      end = i;
      break;
    }
  }
  return [...lines.slice(0, start), ...lines.slice(end)].join("\n");
}

export function isListed(file: string, listed: string[]): boolean {
  const f = normalizePath(file);
  return listed.some((entry) => (entry.endsWith("/") ? f.startsWith(entry) : f === entry));
}

/** Changed paths the PR description's table does not name (lesson L-026). No table means every path is unlisted. */
export function findChangedFilesNotNamedInDescription(changedFiles: readonly string[], description: string): string[] {
  const listed = parseFilesInPr(description);
  if (!listed.length) return [...changedFiles].filter(Boolean).sort();
  return changedFiles.filter((file) => file && !isListed(file, listed)).sort();
}

/** True when a folder on the file's path (not its file name) is named after the task. */
export function folderNamedAfterTask(file: string, task: Set<string>): boolean {
  const parts = normalizePath(file).split("/").slice(0, -1);
  for (const part of parts) {
    for (const word of part.toLowerCase().split(/[^a-z0-9]+/).map(stem)) {
      if (word.length >= 4 && !GENERIC_WORDS.has(word) && task.has(word)) return true;
    }
  }
  return false;
}

/** The rule used by the scope check: listed in the table AND under a folder named after the task. */
export function inScopeByFilesTable(file: string, description: string, taskText: string): boolean {
  const listed = parseFilesInPr(description);
  if (!listed.length) return false;
  return isListed(file, listed) && folderNamedAfterTask(file, taskWords(taskText));
}
