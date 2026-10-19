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

/** Pure. The shared files a WORKER pull request (a cursor/ branch) changed although the rule says to leave them alone: today only the handoff file. */
export function workerTouchedSharedFiles(branch: string, changedFiles: readonly string[]): string[] {
  if (!/^cursor\//.test(String(branch))) return [];
  return changedFiles.filter((f) => f === SHARED_HANDOFF_PATH);
}

export const WORKER_SHARED_HANDOFF_EDIT = "WORKER_SHARED_HANDOFF_EDIT";

/**
 * Pure. The gate boundary's refusal: a worker pull request (a cursor/ branch) that changes the shared handoff file is refused BEFORE any rebase, Inspector, Supervisor or gate (L-031).
 * Claude Code and people (claude/ and other branches) may maintain the canonical handoff.
 */
export function workerSharedFileRefusal(branch: string, changedFiles: readonly string[]): typeof WORKER_SHARED_HANDOFF_EDIT | null {
  return workerTouchedSharedFiles(branch, changedFiles).length ? WORKER_SHARED_HANDOFF_EDIT : null;
}
