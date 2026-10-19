/**
 * Files every income worker pull request used to touch, which made each landing conflict with the rest (PRs 592, 593 and
 * 597 after 591 landed; lesson L-002 repeated). Workers are told to leave the handoff alone and to add npm scripts as
 * single lines; the doctor merges the package.json scripts itself when two pull requests both added some.
 */
export const SHARED_HANDOFF_PATH = "rick/reviews/control-center/RICK_HANDOFF__CURRENT.md";

export const WORKER_SHARED_FILES_RULE = [
  `Shared files rule: do NOT edit ${SHARED_HANDOFF_PATH} in your pull request. Rick writes the handoff; the handoff instructions in AGENTS.md are for people, not for worker jobs.`,
  'Add each new npm script as its own single line inside the "scripts" block of package.json and change nothing else in that file (no reordering, no reformatting). Rick merges those lines automatically when another pull request lands first.',
].join("\n");

export const WORKER_SHARED_HANDOFF_EDIT = "WORKER_SHARED_HANDOFF_EDIT";
export const WORKER_SHARED_LESSONS_EDIT = "WORKER_SHARED_LESSONS_EDIT";
export const WORKER_SHARED_PACKAGE_EDIT = "WORKER_SHARED_PACKAGE_EDIT";
export type SharedRefusal = typeof WORKER_SHARED_HANDOFF_EDIT | typeof WORKER_SHARED_LESSONS_EDIT | typeof WORKER_SHARED_PACKAGE_EDIT;
export const SHARED_LESSONS_PATHS = ["lessons/LESSONS.json", "lessons/LESSONS.md"] as const;

/**
 * Pure. Is this branch a worker's? A cursor/ branch always is; in the automatic doctor pass (not a hand-run --gate-pr) every branch that is not claude/ is a worker's, as in
 * countWorkerGatesWaiting. A person's or Claude Code's branch is never a worker's, so they may maintain these files.
 */
export function isWorkerBranch(branch: string, manual: boolean): boolean {
  const b = String(branch || "");
  if (/^cursor\//.test(b)) return true;
  return !manual && b.length > 0 && !/^claude\//.test(b);
}

/**
 * Pure. True when `package.json` changed in anything but its "scripts" block (a worker may add scripts: the doctor merges those; any other change, including reordering the other keys, is not its to make).
 * A file that cannot be read as JSON counts as changed: fail closed.
 */
export function packageJsonChangedOutsideScripts(baseText: string | null, headText: string | null): boolean {
  const canon = (v: unknown): unknown => (Array.isArray(v) ? v.map(canon) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, canon((v as Record<string, unknown>)[k])])) : v);
  const strip = (t: string | null): { body: string; order: string } | "UNREADABLE" | null => {
    if (t === null) return null;
    try {
      const j = JSON.parse(t) as Record<string, unknown>;
      delete j.scripts;
      return { body: JSON.stringify(canon(j)), order: Object.keys(j).join(",") };
    } catch {
      return "UNREADABLE";
    }
  };
  const a = strip(baseText);
  const b = strip(headText);
  if (a === "UNREADABLE" || b === "UNREADABLE") return true;
  if (a === null || b === null) return a !== b;
  // a reordered or reformatted file counts too ("change nothing else in that file"): it makes the line conflicts this rule exists to avoid
  return a.body !== b.body || a.order !== b.order;
}

/**
 * Pure. The gate boundary's refusal (L-031): a worker pull request that changes a shared file is refused BEFORE any rebase, Inspector, Supervisor or gate.
 * Shared files: the handoff, the lessons files, and package.json outside its scripts block (`packageOutsideScripts`, decided by the caller from the real diff).
 */
export function workerSharedFileRefusal(branch: string, changedFiles: readonly string[], opts: { manual?: boolean; packageOutsideScripts?: boolean } = {}): SharedRefusal | null {
  if (!isWorkerBranch(branch, Boolean(opts.manual))) return null;
  if (changedFiles.includes(SHARED_HANDOFF_PATH)) return WORKER_SHARED_HANDOFF_EDIT;
  if (changedFiles.some((f) => (SHARED_LESSONS_PATHS as readonly string[]).includes(f))) return WORKER_SHARED_LESSONS_EDIT;
  if (changedFiles.includes("package.json") && opts.packageOutsideScripts) return WORKER_SHARED_PACKAGE_EDIT;
  return null;
}
