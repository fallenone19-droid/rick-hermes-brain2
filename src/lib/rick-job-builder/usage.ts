/**
 * Token usage log: one JSON line per model call, so "how much Ollama does a build use, and where" is a measurement, not a guess.
 * Written to <Hermes folder>/rick-token-usage/YYYY-MM-DD.jsonl. Never throws and never blocks a build; no prompts or answers are
 * stored, only counts.
 */
import fs from "node:fs";
import path from "node:path";
import { costOf, hermesHomeDir, type Price } from "./routing";

export type UsageRecord = {
  at: string;
  /** clarify, plan, review, build, repair, review-fix */
  stage: string;
  backend: "cloud" | "local";
  model: string;
  promptTokens: number;
  completionTokens: number;
  /** true when the server sent no counts and the numbers are characters / 4 */
  estimated?: boolean;
  /** Of the prompt tokens, how many the server says it served from its cache (cheaper), when it says. */
  cachedTokens?: number;
  /** A short label for the job (its folder name), when known. */
  job?: string;
};

export const usageDir = (env: NodeJS.ProcessEnv = process.env): string => (hermesHomeDir(env) ? path.join(hermesHomeDir(env), "rick-token-usage") : "");

export function logUsage(rec: Omit<UsageRecord, "at"> & { at?: string }, env: NodeJS.ProcessEnv = process.env): void {
  try {
    if (process.env.NODE_TEST_CONTEXT && !env.RICK_TOKEN_USAGE_DIR) return; // a test run never writes into the real Hermes logs
    const dir = env.RICK_TOKEN_USAGE_DIR || usageDir(env);
    if (!dir) return;
    const at = rec.at ?? new Date().toISOString();
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, `${at.slice(0, 10)}.jsonl`), `${JSON.stringify({ ...rec, at })}\n`, "utf8");
  } catch {
    /* logging must never break a build */
  }
}

/** Pulls the token counts out of an OpenAI-style response body. Null when the body has none. */
export function usageFromBody(text: string): { promptTokens: number; completionTokens: number; cachedTokens?: number } | null {
  try {
    const u = (JSON.parse(text) as { usage?: { prompt_tokens?: unknown; completion_tokens?: unknown; prompt_tokens_details?: { cached_tokens?: unknown }; prompt_cache_hit_tokens?: unknown } }).usage;
    const cached = u?.prompt_tokens_details?.cached_tokens ?? u?.prompt_cache_hit_tokens;
    if (typeof u?.prompt_tokens === "number" && typeof u?.completion_tokens === "number") return { promptTokens: u.prompt_tokens, completionTokens: u.completion_tokens, ...(typeof cached === "number" ? { cachedTokens: cached } : {}) };
  } catch {
    /* not JSON */
  }
  return null;
}

export type UsageRow = { stage: string; model: string; backend: string; calls: number; promptTokens: number; completionTokens: number; cachedTokens: number; dollars: number | null };

/** Adds up records by stage and model. Pure. */
export function summarizeUsage(records: UsageRecord[], prices: Record<string, Price>): { rows: UsageRow[]; totalDollars: number | null; unpriced: string[] } {
  const by = new Map<string, UsageRow>();
  for (const r of records) {
    const key = `${r.stage}|${r.model}|${r.backend}`;
    const row = by.get(key) ?? { stage: r.stage, model: r.model, backend: r.backend, calls: 0, promptTokens: 0, completionTokens: 0, cachedTokens: 0, dollars: 0 };
    row.calls += 1;
    row.promptTokens += r.promptTokens;
    row.completionTokens += r.completionTokens;
    row.cachedTokens += r.cachedTokens ?? 0;
    const c = r.backend === "local" ? 0 : costOf(prices, r.model, r.promptTokens, r.completionTokens, r.cachedTokens ?? 0);
    row.dollars = row.dollars === null || c === null ? null : row.dollars + c;
    by.set(key, row);
  }
  const rows = [...by.values()].sort((a, b) => a.stage.localeCompare(b.stage));
  const unpriced = [...new Set(rows.filter((r) => r.dollars === null).map((r) => r.model))];
  const priced = rows.filter((r) => r.dollars !== null);
  return { rows, totalDollars: priced.length ? priced.reduce((n, r) => n + (r.dollars ?? 0), 0) : null, unpriced };
}

/** Reads every record in the usage folder from `sinceIso` on. Never throws. */
export function readUsage(sinceIso: string, env: NodeJS.ProcessEnv = process.env): UsageRecord[] {
  const dir = env.RICK_TOKEN_USAGE_DIR || usageDir(env);
  const out: UsageRecord[] = [];
  try {
    for (const f of fs.readdirSync(dir).filter((n) => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(n)).sort()) {
      for (const line of fs.readFileSync(path.join(dir, f), "utf8").split("\n")) {
        if (!line.trim()) continue;
        try {
          const r = JSON.parse(line) as UsageRecord;
          if (r.at >= sinceIso) out.push(r);
        } catch {
          /* skip a torn line */
        }
      }
    }
  } catch {
    /* no folder yet */
  }
  return out;
}

/** The first line of a failing build or test output that looks like the actual error (not a banner), shortened to a stable label. Pure. */
export function repairCauseLabel(tail: string | null | undefined): string {
  const lines = String(tail ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
  const hit = lines.find((l) => /^e: |error:|Error:|Unresolved reference|Type mismatch|Cannot find|expected .* but saw|AssertionError|SyntaxError|ReferenceError|TypeError/.test(l)) ?? lines.find((l) => /FAILED|not ok|fail/i.test(l)) ?? lines[0] ?? "no output";
  return hit
    .replace(/file:\/\/\S+\/(\S+?\.kt)/g, "$1") // drop the machine path
    .replace(/[:(]\d+(:\d+)?\)?/g, "") // drop line and column numbers
    .replace(/'[^']{0,60}'/g, "'…'")
    .slice(0, 140);
}

/** One line per repair turn: which kind of mistake sent the build back to the model. Three or more of the same label = a rule to add. Never throws. */
export function logRepairCause(rec: { kind: string; label: string; job?: string }, env: NodeJS.ProcessEnv = process.env): void {
  try {
    if (process.env.NODE_TEST_CONTEXT && !env.RICK_TOKEN_USAGE_DIR) return; // a test run never writes into the real Hermes logs
    const dir = env.RICK_TOKEN_USAGE_DIR || usageDir(env);
    if (!dir) return;
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, "repair-causes.jsonl"), `${JSON.stringify({ at: new Date().toISOString(), ...rec })}\n`, "utf8");
  } catch {
    /* never breaks a build */
  }
}

/** Counts repair causes, most common first. Pure. */
export function topRepairCauses(lines: string[], n = 10): Array<{ label: string; count: number }> {
  const by = new Map<string, number>();
  for (const l of lines) {
    try {
      const r = JSON.parse(l) as { label?: string };
      if (r.label) by.set(r.label, (by.get(r.label) ?? 0) + 1);
    } catch {
      /* skip */
    }
  }
  return [...by.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count).slice(0, n);
}
