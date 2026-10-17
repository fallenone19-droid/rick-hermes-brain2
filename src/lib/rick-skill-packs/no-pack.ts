import { resolveHermesHome } from "../rick-worker-orchestrator/hermes-fac-paths";
import { rickRepoRoot } from "../rick-repo-root";
import fs from "node:fs";
import path from "node:path";
import { loadPackIndex, packForTask, readPackConfig, type PackIndex } from "./packs";

/** Pure. NO PACK, NO JOB: with packs on, a task is launchable only if its type has a pack with files; with packs off everything is launchable as before. */
export function hasPackOrPacksOff(task: { roadmap_item: string; title?: string }, opts: { enabled: boolean; index: PackIndex | null; hasFiles: (type: string) => boolean }): boolean {
  if (!opts.enabled) return true;
  // An unreadable or missing skills/index.json means packs are OFF (never "nothing may launch"): a broken index must not stop Rick.
  if (!opts.index) return true;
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
  if (!index) return [];
  return tasks.filter((t) => (t.state === "READY" || t.state === "FAILED_RETRYABLE") && !routesToClaude(t) && !hasPackOrPacksOff(t, { enabled: true, index, hasFiles: (type) => Boolean(index?.types[type]?.files?.length) }));
}

/**
 * Pure: what the doctor does about tasks that wait for a pack: the list for needs-pack.json, one plain log line, and the tasks Michael has NOT yet been told
 * about (`alerted` = roadmap items already told). Told once per task.
 */
export function planNeedsPack(missing: ReadonlyArray<{ roadmap_item: string }>, alerted: Readonly<Record<string, boolean>>): { items: string[]; line: string | null; fresh: string[]; alert: string | null } {
  const items = missing.map((t) => t.roadmap_item);
  const fresh = items.filter((i) => !alerted[`needs-pack:${i}`]);
  return {
    items,
    line: items.length ? `${items.length} ready task(s) wait for a skill pack (no pack, no job): ${items.slice(0, 4).join(", ")}${items.length > 4 ? ", ..." : ""}.` : null,
    fresh,
    alert: fresh.length ? `Rick: ${fresh.length} task(s) wait for a skill pack before a worker may start them (${fresh.slice(0, 3).join(", ")}). Claude Code writes the pack.` : null,
  };
}

/** Writes rick-loop-doctor/needs-pack.json (Health reads it). Returns the file path. */
export function writeNeedsPack(logDir: string, items: readonly string[], now: Date): string {
  const file = path.join(logDir, "needs-pack.json");
  fs.mkdirSync(logDir, { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify({ at: now.toISOString(), count: items.length, items }, null, 1)}\n`, "utf8");
  return file;
}
