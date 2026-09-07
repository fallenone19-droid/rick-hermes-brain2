/**
 * Analytics persistence.
 */
import fs from "node:fs/promises";
import path from "node:path";
import type {
  AnalyticsAnomaly,
  AnalyticsGoal,
  AnalyticsSnapshot,
  MetricObservation,
} from "./types";

const DIR = path.join(process.cwd(), ".hermes", "memory", "analytics");

type Store = {
  version: 1;
  observations: MetricObservation[];
  snapshots: AnalyticsSnapshot[];
  goals: AnalyticsGoal[];
  anomalies: AnalyticsAnomaly[];
  processedKeys: string[];
  outcomeKeys: string[];
};

function storePath() {
  return path.join(DIR, "store.json");
}

async function load(): Promise<Store> {
  try {
    const raw = await fs.readFile(storePath(), "utf8");
    const p = JSON.parse(raw) as Store;
    return {
      version: 1,
      observations: p.observations ?? [],
      snapshots: p.snapshots ?? [],
      goals: p.goals ?? [],
      anomalies: p.anomalies ?? [],
      processedKeys: p.processedKeys ?? [],
      outcomeKeys: p.outcomeKeys ?? [],
    };
  } catch {
    return {
      version: 1,
      observations: [],
      snapshots: [],
      goals: [],
      anomalies: [],
      processedKeys: [],
      outcomeKeys: [],
    };
  }
}

async function save(store: Store): Promise<void> {
  await fs.mkdir(DIR, { recursive: true });
  await fs.writeFile(storePath(), `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

export async function saveObservation(
  obs: MetricObservation,
): Promise<MetricObservation> {
  const store = await load();
  const i = store.observations.findIndex((o) => o.id === obs.id);
  if (i >= 0) store.observations[i] = obs;
  else store.observations.push(obs);
  await save(store);
  return obs;
}

export async function listObservations(filter?: {
  entityId?: string;
  metricName?: string;
  activeOnly?: boolean;
}): Promise<MetricObservation[]> {
  return (await load()).observations.filter((o) => {
    if (filter?.entityId && o.entityId !== filter.entityId) return false;
    if (filter?.metricName && o.metricName !== filter.metricName) return false;
    if (filter?.activeOnly !== false && o.status !== "ACTIVE") {
      if (filter?.activeOnly) return false;
    }
    if (filter?.activeOnly && o.status !== "ACTIVE") return false;
    return true;
  });
}

export async function getObservation(
  id: string,
): Promise<MetricObservation | null> {
  return (await load()).observations.find((o) => o.id === id) ?? null;
}

export async function saveSnapshot(
  snap: AnalyticsSnapshot,
): Promise<AnalyticsSnapshot> {
  const store = await load();
  store.snapshots.push(snap);
  await save(store);
  return snap;
}

export async function listSnapshots(
  entityId?: string,
): Promise<AnalyticsSnapshot[]> {
  return (await load()).snapshots.filter((s) =>
    entityId ? s.entityId === entityId : true,
  );
}

export async function saveGoal(goal: AnalyticsGoal): Promise<AnalyticsGoal> {
  const store = await load();
  const i = store.goals.findIndex((g) => g.id === goal.id);
  if (i >= 0) store.goals[i] = goal;
  else store.goals.push(goal);
  await save(store);
  return goal;
}

export async function listGoals(entityId?: string): Promise<AnalyticsGoal[]> {
  return (await load()).goals.filter((g) =>
    entityId ? g.entityId === entityId : true,
  );
}

export async function getGoal(id: string): Promise<AnalyticsGoal | null> {
  return (await load()).goals.find((g) => g.id === id) ?? null;
}

export async function saveAnomaly(
  a: AnalyticsAnomaly,
): Promise<AnalyticsAnomaly> {
  const store = await load();
  store.anomalies.push(a);
  await save(store);
  return a;
}

export async function listAnomalies(
  entityId?: string,
): Promise<AnalyticsAnomaly[]> {
  return (await load()).anomalies.filter((a) =>
    entityId ? a.entityId === entityId : true,
  );
}

export async function wasProcessed(key: string): Promise<boolean> {
  return (await load()).processedKeys.includes(key);
}

export async function markProcessed(key: string): Promise<void> {
  const store = await load();
  if (!store.processedKeys.includes(key)) {
    store.processedKeys.push(key);
    await save(store);
  }
}

export async function wasOutcomeEmitted(key: string): Promise<boolean> {
  return (await load()).outcomeKeys.includes(key);
}

export async function markOutcomeEmitted(key: string): Promise<void> {
  const store = await load();
  if (!store.outcomeKeys.includes(key)) {
    store.outcomeKeys.push(key);
    await save(store);
  }
}

export async function __resetAnalyticsStore(): Promise<void> {
  await save({
    version: 1,
    observations: [],
    snapshots: [],
    goals: [],
    anomalies: [],
    processedKeys: [],
    outcomeKeys: [],
  });
}
