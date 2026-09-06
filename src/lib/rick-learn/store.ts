import fs from "node:fs/promises";
import path from "node:path";
import type {
  LearnLesson,
  LearnMeasurement,
  LearnRecord,
  LearnStrategy,
} from "@/lib/rick-learn/types";

const STORE_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-learn.json",
);

type Store = {
  version: 1;
  records: LearnRecord[];
  measurements: LearnMeasurement[];
  lessons: LearnLesson[];
  strategies: LearnStrategy[];
};

async function load(): Promise<Store> {
  try {
    const raw = await fs.readFile(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw) as Partial<Store>;
    return {
      version: 1,
      records: Array.isArray(parsed.records) ? parsed.records : [],
      measurements: Array.isArray(parsed.measurements)
        ? parsed.measurements
        : [],
      lessons: Array.isArray(parsed.lessons) ? parsed.lessons : [],
      strategies: Array.isArray(parsed.strategies) ? parsed.strategies : [],
    };
  } catch {
    return {
      version: 1,
      records: [],
      measurements: [],
      lessons: [],
      strategies: [],
    };
  }
}

async function save(store: Store): Promise<void> {
  await fs.mkdir(path.dirname(STORE_PATH), { recursive: true });
  await fs.writeFile(STORE_PATH, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

export async function getLearnStore(): Promise<Store> {
  return load();
}

export async function listRecords(): Promise<LearnRecord[]> {
  return (await load()).records;
}

export async function appendRecord(record: LearnRecord): Promise<LearnRecord> {
  const store = await load();
  store.records = [record, ...store.records].slice(0, 120);
  await save(store);
  return record;
}

export async function listMeasurements(): Promise<LearnMeasurement[]> {
  return (await load()).measurements;
}

export async function appendMeasurement(
  measurement: LearnMeasurement,
): Promise<LearnMeasurement> {
  const store = await load();
  store.measurements = [measurement, ...store.measurements].slice(0, 120);
  await save(store);
  return measurement;
}

export async function listLessons(): Promise<LearnLesson[]> {
  return (await load()).lessons;
}

export async function appendLesson(lesson: LearnLesson): Promise<LearnLesson> {
  const store = await load();
  store.lessons = [lesson, ...store.lessons].slice(0, 120);
  await save(store);
  return lesson;
}

export async function listStrategies(): Promise<LearnStrategy[]> {
  return (await load()).strategies;
}

export async function upsertStrategy(
  strategy: LearnStrategy,
): Promise<LearnStrategy> {
  const store = await load();
  store.strategies = [
    strategy,
    ...store.strategies.filter((s) => s.domain !== strategy.domain),
  ];
  await save(store);
  return strategy;
}

export async function getStrategy(
  domain: LearnStrategy["domain"],
): Promise<LearnStrategy | undefined> {
  return (await load()).strategies.find((s) => s.domain === domain);
}
