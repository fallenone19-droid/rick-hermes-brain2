/**
 * Absolute repo root for Rick's runtime paths (.hermes/development, scripts).
 * Scheduled passes start in C:\Windows\System32, so never trust the cwd when
 * RICK_REPO_ROOT is set. The loop doctor sets it from its own file location.
 */
import path from "node:path";

export function rickRepoRoot(): string {
  const pinned = (process.env.RICK_REPO_ROOT || "").trim();
  return pinned ? path.resolve(pinned) : process.cwd();
}
