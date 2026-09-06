import fs from "node:fs/promises";
import path from "node:path";
import type {
  CatalogModel,
  ManagerRoute,
  ModelPreference,
} from "@/lib/rick-models/types";
import { DEFAULT_CATALOG } from "@/lib/rick-models/workflow";

const STORE_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-models.json",
);

type Store = {
  version: 1;
  catalog: CatalogModel[];
  preferences: ModelPreference[];
  recentRoutes: ManagerRoute[];
  lastHealthAt?: string;
};

async function load(): Promise<Store> {
  try {
    const raw = await fs.readFile(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw) as Partial<Store>;
    return {
      version: 1,
      catalog:
        Array.isArray(parsed.catalog) && parsed.catalog.length > 0
          ? parsed.catalog
          : DEFAULT_CATALOG.map((m) => ({ ...m })),
      preferences: Array.isArray(parsed.preferences) ? parsed.preferences : [],
      recentRoutes: Array.isArray(parsed.recentRoutes)
        ? parsed.recentRoutes
        : [],
      lastHealthAt: parsed.lastHealthAt,
    };
  } catch {
    return {
      version: 1,
      catalog: DEFAULT_CATALOG.map((m) => ({ ...m })),
      preferences: [],
      recentRoutes: [],
    };
  }
}

async function save(store: Store): Promise<void> {
  await fs.mkdir(path.dirname(STORE_PATH), { recursive: true });
  await fs.writeFile(STORE_PATH, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

export async function getModelStore(): Promise<Store> {
  return load();
}

export async function listCatalog(): Promise<CatalogModel[]> {
  return (await load()).catalog;
}

export async function saveCatalog(
  catalog: CatalogModel[],
): Promise<CatalogModel[]> {
  const store = await load();
  store.catalog = catalog;
  await save(store);
  return catalog;
}

export async function listPreferences(): Promise<ModelPreference[]> {
  return (await load()).preferences;
}

export async function savePreferences(
  preferences: ModelPreference[],
): Promise<ModelPreference[]> {
  const store = await load();
  store.preferences = preferences;
  await save(store);
  return preferences;
}

export async function appendRoute(route: ManagerRoute): Promise<ManagerRoute> {
  const store = await load();
  store.recentRoutes = [route, ...store.recentRoutes].slice(0, 40);
  await save(store);
  return route;
}

export async function setLastHealthAt(iso: string): Promise<void> {
  const store = await load();
  store.lastHealthAt = iso;
  await save(store);
}

export async function getLastHealthAt(): Promise<string | undefined> {
  return (await load()).lastHealthAt;
}
