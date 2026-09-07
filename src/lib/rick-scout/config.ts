/**
 * Scout config — conservative production defaults; tests may override.
 */
import fs from "node:fs/promises";
import path from "node:path";
import type { OpportunityScoutConfig, ScoutBudget } from "./types";

const CONFIG_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-scout-config.json",
);

export const DEFAULT_SCOUT_CONFIG: OpportunityScoutConfig = {
  enabled: true,
  cadence: "daily",
  maxCandidatesPerRun: 12,
  maxLiveQueries: 6,
  maxPageFetches: 4,
  maxResearchRuns: 3,
  maxDeepResearchCandidates: 3,
  maxChildTasksPerParent: 8,
  maxTaskDepth: 3,
  maxScoutRunsPerDay: 4,
  schedulerTickMs: 60_000,
  significanceMinRankScore: 55,
};

export function budgetFromConfig(cfg: OpportunityScoutConfig): ScoutBudget {
  return {
    maxSearchRequests: cfg.maxLiveQueries,
    maxPageFetches: cfg.maxPageFetches,
    maxCandidates: cfg.maxCandidatesPerRun,
    maxDeepResearchCandidates: cfg.maxDeepResearchCandidates,
    maxResearchRuns: cfg.maxResearchRuns,
  };
}

export async function loadScoutConfig(): Promise<OpportunityScoutConfig> {
  try {
    const raw = await fs.readFile(CONFIG_PATH, "utf8");
    const parsed = JSON.parse(raw) as Partial<OpportunityScoutConfig>;
    return { ...DEFAULT_SCOUT_CONFIG, ...parsed };
  } catch {
    return { ...DEFAULT_SCOUT_CONFIG };
  }
}

export async function saveScoutConfig(
  patch: Partial<OpportunityScoutConfig>,
): Promise<OpportunityScoutConfig> {
  const current = await loadScoutConfig();
  const next = { ...current, ...patch };
  await fs.mkdir(path.dirname(CONFIG_PATH), { recursive: true });
  await fs.writeFile(CONFIG_PATH, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  return next;
}

export function cadenceToMs(cadence: OpportunityScoutConfig["cadence"]): number | null {
  switch (cadence) {
    case "manual_only":
      return null;
    case "test_short":
      return 50;
    case "every_hour":
      return 60 * 60 * 1000;
    case "every_6_hours":
      return 6 * 60 * 60 * 1000;
    case "daily":
      return 24 * 60 * 60 * 1000;
    case "weekly":
      return 7 * 24 * 60 * 60 * 1000;
    default:
      return null;
  }
}
