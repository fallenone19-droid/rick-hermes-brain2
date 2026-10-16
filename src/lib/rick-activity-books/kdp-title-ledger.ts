/**
 * KDP allows only a few NEW titles per day. This keeps a small ledger next to the drafts so the daily cap is counted from what was
 * really produced (earlier runs the same day included), not from the position inside one batch.
 */
import fs from "node:fs";
import path from "node:path";

type Entry = { draftId: string; at: string };

const file = (outputRoot: string) => path.join(outputRoot, "kdp-title-ledger.json");

function read(outputRoot: string): Entry[] {
  try {
    const v = JSON.parse(fs.readFileSync(file(outputRoot), "utf8")) as Entry[];
    return Array.isArray(v) ? v.filter((e) => e && typeof e.at === "string") : [];
  } catch {
    return [];
  }
}

/** Titles written to this folder in the 24 hours up to `now`. */
export function titlesInLast24h(outputRoot: string, now: Date): number {
  const from = now.getTime() - 24 * 3_600_000;
  return read(outputRoot).filter((e) => Date.parse(e.at) > from && Date.parse(e.at) <= now.getTime()).length;
}

export function recordTitle(outputRoot: string, draftId: string, now: Date): void {
  fs.mkdirSync(outputRoot, { recursive: true });
  fs.writeFileSync(file(outputRoot), `${JSON.stringify([...read(outputRoot), { draftId, at: now.toISOString() }], null, 1)}\n`, "utf8");
}
