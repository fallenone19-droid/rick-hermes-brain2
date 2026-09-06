import fs from "node:fs/promises";
import path from "node:path";
import type {
  AutonomyDecision,
  AutonomyEscalation,
  AutonomyLevelId,
} from "@/lib/rick-autonomy/types";

const STORE_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-autonomy.json",
);

type Store = {
  version: 1;
  currentLevel: AutonomyLevelId;
  decisions: AutonomyDecision[];
  escalations: AutonomyEscalation[];
};

async function load(): Promise<Store> {
  try {
    const raw = await fs.readFile(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw) as Partial<Store>;
    const level = Number(parsed.currentLevel);
    return {
      version: 1,
      currentLevel:
        level >= 0 && level <= 5 ? (level as AutonomyLevelId) : 0,
      decisions: Array.isArray(parsed.decisions) ? parsed.decisions : [],
      escalations: Array.isArray(parsed.escalations) ? parsed.escalations : [],
    };
  } catch {
    return { version: 1, currentLevel: 0, decisions: [], escalations: [] };
  }
}

async function save(store: Store): Promise<void> {
  await fs.mkdir(path.dirname(STORE_PATH), { recursive: true });
  await fs.writeFile(STORE_PATH, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

export async function getAutonomyStore(): Promise<Store> {
  return load();
}

export async function getCurrentLevel(): Promise<AutonomyLevelId> {
  return (await load()).currentLevel;
}

export async function setCurrentLevel(
  level: AutonomyLevelId,
): Promise<AutonomyLevelId> {
  const store = await load();
  store.currentLevel = level;
  await save(store);
  return level;
}

export async function listDecisions(): Promise<AutonomyDecision[]> {
  return (await load()).decisions;
}

export async function appendDecision(
  decision: AutonomyDecision,
): Promise<AutonomyDecision> {
  const store = await load();
  store.decisions = [decision, ...store.decisions].slice(0, 80);
  await save(store);
  return decision;
}

export async function listEscalations(): Promise<AutonomyEscalation[]> {
  return (await load()).escalations;
}

export async function appendEscalation(
  escalation: AutonomyEscalation,
): Promise<AutonomyEscalation> {
  const store = await load();
  store.escalations = [escalation, ...store.escalations].slice(0, 80);
  await save(store);
  return escalation;
}

export async function resolveEscalation(
  id: string,
): Promise<AutonomyEscalation | undefined> {
  const store = await load();
  const found = store.escalations.find((e) => e.id === id);
  if (!found) return undefined;
  found.status = "resolved";
  await save(store);
  return found;
}
