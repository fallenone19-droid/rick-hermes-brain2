import fs from "node:fs/promises";
import path from "node:path";
import type {
  CommandBrief,
  CommandProject,
  CommandRecommendation,
  MarketIntelItem,
} from "@/lib/rick-command/types";
import { seedCommandStore } from "@/lib/rick-command/workflow";

const STORE_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-command.json",
);

type Store = {
  version: 1;
  projects: CommandProject[];
  intel: MarketIntelItem[];
  recommendations: CommandRecommendation[];
  briefs: CommandBrief[];
};

async function load(): Promise<Store> {
  try {
    const raw = await fs.readFile(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw) as Partial<Store>;
    const store: Store = {
      version: 1,
      projects: Array.isArray(parsed.projects) ? parsed.projects : [],
      intel: Array.isArray(parsed.intel) ? parsed.intel : [],
      recommendations: Array.isArray(parsed.recommendations)
        ? parsed.recommendations
        : [],
      briefs: Array.isArray(parsed.briefs) ? parsed.briefs : [],
    };
    if (
      store.projects.length === 0 &&
      store.intel.length === 0 &&
      store.recommendations.length === 0
    ) {
      const seeded = seedCommandStore();
      await save(seeded);
      return seeded;
    }
    return store;
  } catch {
    const seeded = seedCommandStore();
    await save(seeded);
    return seeded;
  }
}

async function save(store: Store): Promise<void> {
  await fs.mkdir(path.dirname(STORE_PATH), { recursive: true });
  await fs.writeFile(STORE_PATH, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

export async function getCommandStore(): Promise<Store> {
  return load();
}

export async function listProjects(): Promise<CommandProject[]> {
  return (await load()).projects;
}

export async function upsertProject(
  project: CommandProject,
): Promise<CommandProject> {
  const store = await load();
  store.projects = [
    project,
    ...store.projects.filter((p) => p.id !== project.id),
  ].slice(0, 80);
  await save(store);
  return project;
}

export async function listIntel(): Promise<MarketIntelItem[]> {
  return (await load()).intel;
}

export async function appendIntel(
  item: MarketIntelItem,
): Promise<MarketIntelItem> {
  const store = await load();
  store.intel = [item, ...store.intel].slice(0, 80);
  await save(store);
  return item;
}

export async function listRecommendations(): Promise<CommandRecommendation[]> {
  return (await load()).recommendations;
}

export async function replaceRecommendations(
  items: CommandRecommendation[],
): Promise<CommandRecommendation[]> {
  const store = await load();
  store.recommendations = items.slice(0, 40);
  await save(store);
  return store.recommendations;
}

export async function listBriefs(): Promise<CommandBrief[]> {
  return (await load()).briefs;
}

export async function appendBrief(brief: CommandBrief): Promise<CommandBrief> {
  const store = await load();
  store.briefs = [brief, ...store.briefs].slice(0, 40);
  await save(store);
  return brief;
}
