/**
 * Persistent opportunity memory registry for Scout.
 */
import fs from "node:fs/promises";
import path from "node:path";
import type {
  OpportunityMemoryRecord,
  ScoutCandidate,
  ScoutCategory,
} from "./types";
import { normalizeOpportunityKey } from "./dedupe";

const STORE_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-scout-memory.json",
);

type Store = { version: 1; records: OpportunityMemoryRecord[] };

async function load(): Promise<Store> {
  try {
    const raw = await fs.readFile(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw) as Store;
    return { version: 1, records: parsed.records ?? [] };
  } catch {
    return { version: 1, records: [] };
  }
}

async function save(store: Store): Promise<void> {
  await fs.mkdir(path.dirname(STORE_PATH), { recursive: true });
  await fs.writeFile(STORE_PATH, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

export async function listOpportunityMemory(): Promise<OpportunityMemoryRecord[]> {
  return (await load()).records;
}

export async function getOpportunityMemory(
  id: string,
): Promise<OpportunityMemoryRecord | null> {
  return (await load()).records.find((r) => r.id === id) ?? null;
}

export async function upsertOpportunityMemory(input: {
  identity: string;
  category: ScoutCategory;
  aliases?: string[];
  status?: OpportunityMemoryRecord["status"];
  rejectionReason?: string;
  killCriteria?: string[];
  revisitConditions?: string[];
  validationStatus?: string;
  researchRunId?: string;
  trendProfileId?: string;
  lastTrendDirection?: string;
  lastRankScore?: number;
  existingId?: string;
}): Promise<OpportunityMemoryRecord> {
  const store = await load();
  const now = new Date().toISOString();
  const key = normalizeOpportunityKey(input.identity);
  let rec =
    (input.existingId
      ? store.records.find((r) => r.id === input.existingId)
      : undefined) ?? store.records.find((r) => r.normalizedKey === key);

  if (!rec) {
    rec = {
      id: `omem_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      identity: input.identity,
      normalizedKey: key,
      aliases: [input.identity, ...(input.aliases ?? [])],
      category: input.category,
      firstSeen: now,
      lastSeen: now,
      researchRunIds: [],
      trendProfileIds: [],
      status: input.status ?? "ACTIVE",
      rejectionReason: input.rejectionReason,
      killCriteria: input.killCriteria ?? [],
      revisitConditions: input.revisitConditions ?? [
        "Trend reversal with independent evidence",
        "New enabling technology materially changes feasibility",
        "Competition decreases meaningfully",
        "Platform policy change opens distribution",
        "Major pricing shift in market",
        "New unmet customer pain evidence",
      ],
      validationStatus: input.validationStatus ?? "NONE",
      lastTrendDirection: input.lastTrendDirection,
      lastRankScore: input.lastRankScore,
    };
    store.records.push(rec);
  } else {
    rec.lastSeen = now;
    rec.identity = input.identity || rec.identity;
    for (const a of input.aliases ?? []) {
      if (!rec.aliases.includes(a)) rec.aliases.push(a);
    }
    if (input.status) rec.status = input.status;
    if (input.rejectionReason) rec.rejectionReason = input.rejectionReason;
    if (input.killCriteria) rec.killCriteria = input.killCriteria;
    if (input.revisitConditions) rec.revisitConditions = input.revisitConditions;
    if (input.validationStatus) rec.validationStatus = input.validationStatus;
    if (input.lastTrendDirection) rec.lastTrendDirection = input.lastTrendDirection;
    if (input.lastRankScore != null) rec.lastRankScore = input.lastRankScore;
  }
  if (input.researchRunId && !rec.researchRunIds.includes(input.researchRunId)) {
    rec.researchRunIds.push(input.researchRunId);
  }
  if (input.trendProfileId && !rec.trendProfileIds.includes(input.trendProfileId)) {
    rec.trendProfileIds.push(input.trendProfileId);
  }
  await save(store);
  return rec;
}

export async function markKilled(
  id: string,
  reason: string,
  revisitConditions?: string[],
): Promise<OpportunityMemoryRecord | null> {
  const store = await load();
  const rec = store.records.find((r) => r.id === id);
  if (!rec) return null;
  rec.status = "KILLED";
  rec.rejectionReason = reason;
  if (revisitConditions) rec.revisitConditions = revisitConditions;
  rec.lastSeen = new Date().toISOString();
  await save(store);
  return rec;
}

export async function touchFromCandidate(
  c: ScoutCandidate,
  extras?: Partial<{
    status: OpportunityMemoryRecord["status"];
    rejectionReason: string;
    researchRunId: string;
    trendProfileId: string;
    lastTrendDirection: string;
    lastRankScore: number;
  }>,
): Promise<OpportunityMemoryRecord> {
  return upsertOpportunityMemory({
    existingId: c.memoryId,
    identity: c.title,
    category: c.category,
    aliases: c.aliases,
    status: extras?.status,
    rejectionReason: extras?.rejectionReason ?? c.rejectionReason,
    researchRunId: extras?.researchRunId,
    trendProfileId: extras?.trendProfileId,
    lastTrendDirection: extras?.lastTrendDirection,
    lastRankScore: extras?.lastRankScore,
  });
}

/** Test helper */
export async function __replaceMemoryStore(
  records: OpportunityMemoryRecord[],
): Promise<void> {
  await save({ version: 1, records });
}
