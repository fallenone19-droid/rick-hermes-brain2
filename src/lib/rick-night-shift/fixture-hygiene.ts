/**
 * Ordinary Night Shift fixture hygiene (Phase 7).
 * Removes leftover fixture audit dirs without touching durable stage audits.
 */
import fs from "node:fs";
import path from "node:path";

export const LEFTOVER_FIXTURE_DIR_NAMES = [
  "fixture-audit-stage",
  "fixture-pass-stage",
] as const;

export function listLeftoverFixtureDirs(auditsRoot: string): string[] {
  if (!fs.existsSync(auditsRoot)) return [];
  return fs
    .readdirSync(auditsRoot)
    .filter((n) =>
      (LEFTOVER_FIXTURE_DIR_NAMES as readonly string[]).includes(n),
    )
    .map((n) => path.join(auditsRoot, n));
}

/**
 * Safe cleanup: only deletes known leftover fixture dir names.
 * Never deletes rick-tenant-* or other durable stage audits.
 */
export function cleanupLeftoverFixtureDirs(opts: {
  auditsRoot: string;
  dryRun?: boolean;
}): {
  found: string[];
  removed: string[];
  dryRun: boolean;
} {
  const found = listLeftoverFixtureDirs(opts.auditsRoot);
  const removed: string[] = [];
  if (opts.dryRun) {
    return { found, removed, dryRun: true };
  }
  for (const dir of found) {
    const base = path.basename(dir);
    if (!(LEFTOVER_FIXTURE_DIR_NAMES as readonly string[]).includes(base as typeof LEFTOVER_FIXTURE_DIR_NAMES[number])) {
      continue;
    }
    fs.rmSync(dir, { recursive: true, force: true });
    removed.push(dir);
  }
  return { found, removed, dryRun: false };
}
