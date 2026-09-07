/**
 * Feedback persistence — expectations, outcomes, history. Survives restart.
 */
import fs from "node:fs/promises";
import path from "node:path";
import type {
  ConfidenceChangeRecord,
  DecisionHistoryEntry,
  EvaluationRecord,
  FeedbackLesson,
  OpportunityFeedbackProfile,
  RickExpectation,
  RickOutcome,
} from "./types";

const DIR = path.join(process.cwd(), ".hermes", "memory", "feedback");

type Store = {
  version: 1;
  expectations: RickExpectation[];
  outcomes: RickOutcome[];
  evaluations: EvaluationRecord[];
  confidenceChanges: ConfidenceChangeRecord[];
  decisions: DecisionHistoryEntry[];
  lessons: FeedbackLesson[];
  profiles: Record<string, OpportunityFeedbackProfile>;
  processedKeys: string[];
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
      expectations: p.expectations ?? [],
      outcomes: p.outcomes ?? [],
      evaluations: p.evaluations ?? [],
      confidenceChanges: p.confidenceChanges ?? [],
      decisions: p.decisions ?? [],
      lessons: p.lessons ?? [],
      profiles: p.profiles ?? {},
      processedKeys: p.processedKeys ?? [],
    };
  } catch {
    return {
      version: 1,
      expectations: [],
      outcomes: [],
      evaluations: [],
      confidenceChanges: [],
      decisions: [],
      lessons: [],
      profiles: {},
      processedKeys: [],
    };
  }
}

async function save(store: Store): Promise<void> {
  await fs.mkdir(DIR, { recursive: true });
  await fs.writeFile(storePath(), `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

export function newFeedbackId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export async function createExpectation(
  input: Omit<RickExpectation, "id" | "createdAt" | "status" | "frozen"> & {
    id?: string;
  },
): Promise<RickExpectation> {
  const store = await load();
  const exp: RickExpectation = {
    ...input,
    id: input.id ?? newFeedbackId("exp"),
    createdAt: new Date().toISOString(),
    evidenceRefs: input.evidenceRefs ?? [],
    status: "OPEN",
    frozen: true,
  };
  store.expectations.push(exp);
  await save(store);
  return exp;
}

/** Anti-hindsight: reject mutation of expectation core fields. */
export async function getExpectation(
  id: string,
): Promise<RickExpectation | null> {
  return (await load()).expectations.find((e) => e.id === id) ?? null;
}

export async function listExpectations(filter?: {
  opportunityId?: string;
  status?: RickExpectation["status"];
}): Promise<RickExpectation[]> {
  return (await load()).expectations.filter((e) => {
    if (filter?.opportunityId && e.opportunityId !== filter.opportunityId)
      return false;
    if (filter?.status && e.status !== filter.status) return false;
    return true;
  });
}

export async function markExpectationEvaluated(
  id: string,
): Promise<RickExpectation | null> {
  const store = await load();
  const e = store.expectations.find((x) => x.id === id);
  if (!e) return null;
  e.status = "EVALUATED";
  await save(store);
  return e;
}

export async function recordOutcome(
  input: Omit<RickOutcome, "id" | "observedAt" | "status"> & {
    id?: string;
    observedAt?: string;
    idempotencyKey?: string;
  },
): Promise<{ outcome: RickOutcome; duplicate: boolean }> {
  const store = await load();
  if (input.idempotencyKey) {
    const existing = store.outcomes.find(
      (o) => o.idempotencyKey === input.idempotencyKey,
    );
    if (existing) return { outcome: existing, duplicate: true };
  }
  const profit: RickOutcome["profit"] =
    input.profit !== undefined
      ? input.profit
      : input.revenue != null && input.cost == null
        ? "UNKNOWN"
        : input.revenue != null && input.cost != null
          ? input.revenue - input.cost
          : input.profit;

  const outcome: RickOutcome = {
    ...input,
    id: input.id ?? newFeedbackId("out"),
    observedAt: input.observedAt ?? new Date().toISOString(),
    sourceRefs: input.sourceRefs ?? [],
    limitations: input.limitations ?? [],
    status: "RECORDED",
    profit,
  };
  store.outcomes.push(outcome);
  await save(store);
  return { outcome, duplicate: false };
}

export async function getOutcome(id: string): Promise<RickOutcome | null> {
  return (await load()).outcomes.find((o) => o.id === id) ?? null;
}

export async function listOutcomes(filter?: {
  expectationId?: string;
  opportunityId?: string;
}): Promise<RickOutcome[]> {
  return (await load()).outcomes.filter((o) => {
    if (filter?.expectationId && o.expectationId !== filter.expectationId)
      return false;
    if (filter?.opportunityId && o.opportunityId !== filter.opportunityId)
      return false;
    return true;
  });
}

export async function saveEvaluation(
  ev: EvaluationRecord,
): Promise<{ record: EvaluationRecord; duplicate: boolean }> {
  const store = await load();
  if (store.evaluations.some((e) => e.idempotencyKey === ev.idempotencyKey)) {
    const existing = store.evaluations.find(
      (e) => e.idempotencyKey === ev.idempotencyKey,
    )!;
    return { record: existing, duplicate: true };
  }
  store.evaluations.push(ev);
  store.processedKeys.push(ev.idempotencyKey);
  await save(store);
  return { record: ev, duplicate: false };
}

export async function appendConfidenceChange(
  rec: ConfidenceChangeRecord,
): Promise<void> {
  const store = await load();
  store.confidenceChanges.push(rec);
  await save(store);
}

export async function appendDecision(
  rec: DecisionHistoryEntry,
): Promise<void> {
  const store = await load();
  store.decisions.push(rec);
  await save(store);
}

export async function appendLesson(lesson: FeedbackLesson): Promise<void> {
  const store = await load();
  store.lessons.push(lesson);
  await save(store);
}

export async function getProfile(
  opportunityId: string,
): Promise<OpportunityFeedbackProfile | null> {
  return (await load()).profiles[opportunityId] ?? null;
}

export async function saveProfile(
  profile: OpportunityFeedbackProfile,
): Promise<OpportunityFeedbackProfile> {
  const store = await load();
  store.profiles[profile.opportunityId] = profile;
  await save(store);
  return profile;
}

export async function listProfiles(): Promise<OpportunityFeedbackProfile[]> {
  return Object.values((await load()).profiles);
}

export async function listConfidenceChanges(filter?: {
  opportunityId?: string;
}): Promise<ConfidenceChangeRecord[]> {
  return (await load()).confidenceChanges.filter((c) =>
    filter?.opportunityId ? c.opportunityId === filter.opportunityId : true,
  );
}

export async function listDecisions(filter?: {
  opportunityId?: string;
}): Promise<DecisionHistoryEntry[]> {
  return (await load()).decisions.filter((d) =>
    filter?.opportunityId ? d.opportunityId === filter.opportunityId : true,
  );
}

export async function listEvaluations(): Promise<EvaluationRecord[]> {
  return (await load()).evaluations;
}

export async function listLessons(): Promise<FeedbackLesson[]> {
  return (await load()).lessons;
}

export async function wasProcessed(key: string): Promise<boolean> {
  return (await load()).processedKeys.includes(key);
}

/** Test helper */
export async function __resetFeedbackStore(): Promise<void> {
  await save({
    version: 1,
    expectations: [],
    outcomes: [],
    evaluations: [],
    confidenceChanges: [],
    decisions: [],
    lessons: [],
    profiles: {},
    processedKeys: [],
  });
}
