import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { LearningStore } from "@/lib/rick-learning-system/types";

export const DEFAULT_STORE_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-learning-system.json",
);

export function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

export function shortId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${randomBytes(3).toString("hex")}`;
}

export function fingerprint(input: string, output: string): string {
  return sha256(`${input.trim()}\n---\n${output.trim()}`);
}

export function nearDupScore(a: string, b: string): number {
  const tok = (s: string) =>
    new Set(
      s
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter(Boolean),
    );
  const ta = tok(a);
  const tb = tok(b);
  if (!ta.size || !tb.size) return 0;
  let inter = 0;
  for (const t of ta) if (tb.has(t)) inter += 1;
  return inter / (ta.size + tb.size - inter);
}

export function emptyStore(): LearningStore {
  return {
    version: 1,
    experiences: [],
    trainingExamples: [],
    datasets: [],
    evaluations: [],
    registry: [],
    comparisons: [],
    promotions: [],
    trainingJobs: [],
    currentPromotedId: null,
  };
}

export async function loadStore(
  storePath = DEFAULT_STORE_PATH,
): Promise<LearningStore> {
  try {
    const raw = await fs.readFile(storePath, "utf8");
    const parsed = JSON.parse(raw) as Partial<LearningStore>;
    return { ...emptyStore(), ...parsed, version: 1 };
  } catch {
    return emptyStore();
  }
}

export async function saveStore(
  store: LearningStore,
  storePath = DEFAULT_STORE_PATH,
): Promise<void> {
  await fs.mkdir(path.dirname(storePath), { recursive: true });
  await fs.writeFile(storePath, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

export async function resetStore(
  storePath = DEFAULT_STORE_PATH,
): Promise<LearningStore> {
  const store = emptyStore();
  await saveStore(store, storePath);
  return store;
}
