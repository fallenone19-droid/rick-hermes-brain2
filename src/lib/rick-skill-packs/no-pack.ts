import { resolveHermesHome } from "../rick-worker-orchestrator/hermes-fac-paths";
import { rickRepoRoot } from "../rick-repo-root";
import { loadPackIndex, packForTask, readPackConfig, type PackIndex } from "./packs";

/** Pure. NO PACK, NO JOB: with packs on, a task is launchable only if its type has a pack with files; with packs off everything is launchable as before. */
export function hasPackOrPacksOff(task: { roadmap_item: string; title?: string }, opts: { enabled: boolean; index: PackIndex | null; hasFiles: (type: string) => boolean }): boolean {
  if (!opts.enabled) return true;
  const match = packForTask(task, opts.index);
  return Boolean(match && match.meta.route !== "claude" && opts.hasFiles(match.type));
}

/** Reads the switch and the index live (so a flipped switch or a new pack applies on the next pass). Never throws: unreadable means packs are OFF. */
export function taskHasPackOrPacksOff(task: { roadmap_item: string; title?: string }): boolean {
  try {
    const home = resolveHermesHome() || process.env.HERMES_HOME || "";
    if (!home || !readPackConfig(home).enabled) return true;
    const repo = rickRepoRoot();
    const index = loadPackIndex(repo);
    return hasPackOrPacksOff(task, { enabled: true, index, hasFiles: (type) => Boolean(index?.types[type]?.files?.length) });
  } catch {
    return true;
  }
}

/** Pure. The ready tasks a Cursor worker would take that have no pack (they wait for a rubric: Michael or Claude Code writes it). Claude-routed tasks are not listed: they are Claude's. */
export function tasksMissingPack<T extends { roadmap_item: string; title?: string; state: string }>(tasks: readonly T[], index: PackIndex | null, routesToClaude: (t: T) => boolean): T[] {
  return tasks.filter((t) => (t.state === "READY" || t.state === "FAILED_RETRYABLE") && !routesToClaude(t) && !hasPackOrPacksOff(t, { enabled: true, index, hasFiles: (type) => Boolean(index?.types[type]?.files?.length) }));
}
