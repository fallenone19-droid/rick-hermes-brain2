import fs from "node:fs/promises";
import path from "node:path";
import type { HybridDecision } from "@/lib/rick-hybrid/types";

const STORE_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-hybrid.json",
);

type Store = {
  version: 1;
  decisions: HybridDecision[];
};

async function load(): Promise<Store> {
  try {
    const raw = await fs.readFile(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw) as Partial<Store>;
    return {
      version: 1,
      decisions: Array.isArray(parsed.decisions) ? parsed.decisions : [],
    };
  } catch {
    return { version: 1, decisions: [] };
  }
}

async function save(store: Store): Promise<void> {
  await fs.mkdir(path.dirname(STORE_PATH), { recursive: true });
  await fs.writeFile(STORE_PATH, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

export async function getHybridStore(): Promise<Store> {
  return load();
}

export async function listDecisions(): Promise<HybridDecision[]> {
  return (await load()).decisions;
}

export async function appendDecision(
  decision: HybridDecision,
): Promise<HybridDecision> {
  const store = await load();
  store.decisions = [decision, ...store.decisions].slice(0, 80);
  await save(store);
  return decision;
}
