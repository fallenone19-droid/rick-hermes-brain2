import fsp from "node:fs/promises";
import path from "node:path";

async function pathExists(p: string): Promise<boolean> {
  try {
    await fsp.access(p);
    return true;
  } catch {
    return false;
  }
}

/** Nightly stamp directories look like 2026-10-10T20-00-00Z */
export function isStampDirName(name: string): boolean {
  return /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z$/.test(name);
}

export async function listNightlyStamps(primaryRoot: string): Promise<string[]> {
  if (!(await pathExists(primaryRoot))) return [];
  const names = await fsp.readdir(primaryRoot);
  const stamps: string[] = [];
  for (const name of names) {
    if (!isStampDirName(name)) continue;
    const full = path.join(primaryRoot, name);
    try {
      const st = await fsp.stat(full);
      if (st.isDirectory()) stamps.push(name);
    } catch {
      continue;
    }
  }
  return stamps.sort();
}

export async function resolveNightlyStampDir(
  primaryRoot: string,
  nightlyStamp?: string,
): Promise<{ stamp: string; dir: string }> {
  if (nightlyStamp) {
    const dir = path.join(primaryRoot, nightlyStamp);
    if (!(await pathExists(dir))) {
      throw new Error(`NIGHTLY_STAMP_MISSING: ${nightlyStamp}`);
    }
    return { stamp: nightlyStamp, dir };
  }
  const stamps = await listNightlyStamps(primaryRoot);
  if (!stamps.length) {
    throw new Error("NIGHTLY_STAMP_NONE: run rick-nightly-backup first");
  }
  const stamp = stamps[stamps.length - 1]!;
  return { stamp, dir: path.join(primaryRoot, stamp) };
}
