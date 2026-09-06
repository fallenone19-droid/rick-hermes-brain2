import fs from "node:fs/promises";
import path from "node:path";
import type { ProgressEvent } from "@/lib/rick-core/types";

const PROGRESS_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-progress.jsonl",
);

export async function reportProgress(
  message: string,
  opts?: { phase?: string; percent?: number },
): Promise<ProgressEvent> {
  const event: ProgressEvent = {
    at: new Date().toISOString(),
    phase: opts?.phase ?? "PHASE 0",
    message,
    percent: opts?.percent,
  };
  await fs.mkdir(path.dirname(PROGRESS_PATH), { recursive: true });
  await fs.appendFile(PROGRESS_PATH, `${JSON.stringify(event)}\n`, "utf8");
  return event;
}

export async function recentProgress(limit = 20): Promise<ProgressEvent[]> {
  try {
    const raw = await fs.readFile(PROGRESS_PATH, "utf8");
    return raw
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(-limit)
      .map((l) => JSON.parse(l) as ProgressEvent);
  } catch {
    return [];
  }
}
