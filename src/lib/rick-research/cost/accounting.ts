/**
 * Research cost accounting + Control Deck read model.
 */
import fs from "node:fs/promises";
import path from "node:path";
import type {
  CostDashboardSnapshot,
  ResearchCostAccounting,
  RouteDecision,
} from "./types";
import { estimateTokensFromChars } from "./types";

const LEDGER_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-research-cost-ledger.jsonl",
);

export function emptyAccounting(
  attribution?: ResearchCostAccounting["attributedTo"],
): ResearchCostAccounting {
  return {
    cacheHits: 0,
    knownUrlFetches: 0,
    braveRequests: 0,
    pageFetches: 0,
    browserRenders: 0,
    bytesDownloaded: 0,
    rawTextCharacters: 0,
    cleanTextCharacters: 0,
    chunksCreated: 0,
    chunksSentToModel: 0,
    braveRequestsAvoided: 0,
    unchangedSourceSkips: 0,
    attributedTo: attribution,
  };
}

export async function appendCostLedger(entry: {
  at?: string;
  researchRunId?: string;
  accounting: ResearchCostAccounting;
  decisions?: RouteDecision[];
}): Promise<void> {
  await fs.mkdir(path.dirname(LEDGER_PATH), { recursive: true });
  const line = JSON.stringify({
    at: entry.at ?? new Date().toISOString(),
    researchRunId: entry.researchRunId,
    accounting: entry.accounting,
    decisions: entry.decisions?.map((d) => ({
      selectedTier: d.selectedTier,
      reason: d.reason,
      braveUsed: d.braveUsed,
      cacheHit: d.cacheHit,
    })),
  });
  await fs.appendFile(LEDGER_PATH, `${line}\n`, "utf8");
}

export async function readCostLedger(limit = 200): Promise<
  Array<{
    at: string;
    researchRunId?: string;
    accounting: ResearchCostAccounting;
  }>
> {
  try {
    const raw = await fs.readFile(LEDGER_PATH, "utf8");
    return raw
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(-limit)
      .map((l) => JSON.parse(l));
  } catch {
    return [];
  }
}

export async function getCostDashboardSnapshot(): Promise<CostDashboardSnapshot> {
  const rows = await readCostLedger(500);
  const day = new Date().toISOString().slice(0, 10);
  const today = rows.filter((r) => r.at.startsWith(day));
  const sum = (fn: (a: ResearchCostAccounting) => number) =>
    today.reduce((n, r) => n + fn(r.accounting), 0);
  const cacheHits = sum((a) => a.cacheHits);
  const brave = sum((a) => a.braveRequests);
  const known = sum((a) => a.knownUrlFetches);
  const pages = sum((a) => a.pageFetches);
  const avoided = sum((a) => a.braveRequestsAvoided);
  const clean = sum((a) => a.cleanTextCharacters);
  const sent = sum((a) => a.chunksSentToModel); // approx chars not chunks — use clean-selected via estimated
  const modelFacingChars = sum((a) =>
    a.estimatedTokensSaved != null
      ? Math.max(0, a.cleanTextCharacters - a.estimatedTokensSaved * 4)
      : a.cleanTextCharacters * 0, // if unknown, don't invent
  );
  const reduction = Math.max(0, clean - (modelFacingChars || 0));
  const denom = cacheHits + brave + known;
  return {
    at: new Date().toISOString(),
    researchRequestsToday: today.length,
    cacheHitRate: denom ? cacheHits / denom : null,
    knownSourceFetches: known,
    braveSearches: brave,
    braveRequestsAvoided: avoided,
    pageFetches: pages,
    browserEscalations: sum((a) => a.browserRenders),
    estimatedModelTextReductionChars: reduction,
    providerFailures: 0,
    note: "No dollar savings claimed. Token estimates use chars/4 when present.",
  };
}

export function finalizeTokenSavings(
  accounting: ResearchCostAccounting,
  cleanChars: number,
  selectedChars: number,
): ResearchCostAccounting {
  const saved = Math.max(
    0,
    estimateTokensFromChars(cleanChars) - estimateTokensFromChars(selectedChars),
  );
  return {
    ...accounting,
    cleanTextCharacters: cleanChars,
    chunksSentToModel: accounting.chunksSentToModel,
    estimatedTokensSaved: saved,
    tokenEstimateMethodology:
      "ceil(chars/4); saved = cleanTokens - selectedTokens. Not USD.",
  };
}
