/**
 * Bounded review budget / usage tracking for OpenAI Review Bridge.
 * Never stores secrets. Caps review call volume per process+persisted day.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { DEV_ROOT } from "@/lib/rick-dev-orchestrator/persistence";

export const REVIEW_BUDGET_PATH = path.join(
  DEV_ROOT,
  "reviews",
  "review-budget.json",
);

/** Soft daily cap for live provider calls (idempotent cache does not count). */
export const DEFAULT_MAX_REVIEW_CALLS_PER_DAY = 40;

export type ReviewUsageEvent = {
  at: string;
  provider: string;
  model?: string;
  status: string;
  stageId?: string;
  inputHash?: string;
  cached: boolean;
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
};

type BudgetStore = {
  version: 1;
  day: string; // YYYY-MM-DD UTC
  liveCalls: number;
  cachedReplays: number;
  totalPromptTokens: number;
  totalCompletionTokens: number;
  events: ReviewUsageEvent[];
};

function dayKey(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}

async function load(): Promise<BudgetStore> {
  try {
    const raw = await fs.readFile(REVIEW_BUDGET_PATH, "utf8");
    const parsed = JSON.parse(raw) as BudgetStore;
    if (parsed.day !== dayKey()) {
      return emptyStore();
    }
    return {
      version: 1,
      day: parsed.day,
      liveCalls: parsed.liveCalls || 0,
      cachedReplays: parsed.cachedReplays || 0,
      totalPromptTokens: parsed.totalPromptTokens || 0,
      totalCompletionTokens: parsed.totalCompletionTokens || 0,
      events: Array.isArray(parsed.events) ? parsed.events : [],
    };
  } catch {
    return emptyStore();
  }
}

function emptyStore(): BudgetStore {
  return {
    version: 1,
    day: dayKey(),
    liveCalls: 0,
    cachedReplays: 0,
    totalPromptTokens: 0,
    totalCompletionTokens: 0,
    events: [],
  };
}

async function save(store: BudgetStore): Promise<void> {
  await fs.mkdir(path.dirname(REVIEW_BUDGET_PATH), { recursive: true });
  await fs.writeFile(
    REVIEW_BUDGET_PATH,
    `${JSON.stringify(store, null, 2)}\n`,
    "utf8",
  );
}

export function maxReviewCallsPerDay(): number {
  const n = Number(process.env.RICK_REVIEW_MAX_CALLS_PER_DAY || "");
  if (Number.isFinite(n) && n > 0) return Math.min(Math.floor(n), 200);
  return DEFAULT_MAX_REVIEW_CALLS_PER_DAY;
}

export async function canSpendReviewCall(): Promise<{
  ok: boolean;
  remaining: number;
  detail: string;
}> {
  const store = await load();
  const max = maxReviewCallsPerDay();
  const remaining = Math.max(0, max - store.liveCalls);
  if (remaining <= 0) {
    return {
      ok: false,
      remaining: 0,
      detail: `Review budget exhausted for ${store.day} (max ${max})`,
    };
  }
  return {
    ok: true,
    remaining,
    detail: `${remaining} live review calls remaining today`,
  };
}

export async function recordReviewUsage(opts: {
  provider: string;
  model?: string;
  status: string;
  usage?: {
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
  };
  inputHash?: string;
  stageId?: string;
  cached: boolean;
}): Promise<BudgetStore> {
  const store = await load();
  const event: ReviewUsageEvent = {
    at: new Date().toISOString(),
    provider: opts.provider,
    model: opts.model,
    status: opts.status,
    stageId: opts.stageId,
    inputHash: opts.inputHash?.slice(0, 24),
    cached: opts.cached,
    promptTokens: opts.usage?.promptTokens,
    completionTokens: opts.usage?.completionTokens,
    totalTokens: opts.usage?.totalTokens,
  };
  if (opts.cached) {
    store.cachedReplays += 1;
  } else {
    store.liveCalls += 1;
  }
  store.totalPromptTokens += opts.usage?.promptTokens || 0;
  store.totalCompletionTokens += opts.usage?.completionTokens || 0;
  store.events.unshift(event);
  store.events = store.events.slice(0, 100);
  await save(store);
  return store;
}

export async function getReviewBudgetSnapshot(): Promise<{
  day: string;
  liveCalls: number;
  cachedReplays: number;
  maxLiveCalls: number;
  totalPromptTokens: number;
  totalCompletionTokens: number;
}> {
  const store = await load();
  return {
    day: store.day,
    liveCalls: store.liveCalls,
    cachedReplays: store.cachedReplays,
    maxLiveCalls: maxReviewCallsPerDay(),
    totalPromptTokens: store.totalPromptTokens,
    totalCompletionTokens: store.totalCompletionTokens,
  };
}
