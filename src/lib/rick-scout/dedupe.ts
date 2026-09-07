/**
 * Candidate normalization, novelty, and deduplication.
 */
import type { CandidateNovelty, ScoutCandidate, ScoutCategory } from "./types";
import type { OpportunityMemoryRecord } from "./types";

const STOP = new Set([
  "a",
  "an",
  "the",
  "for",
  "and",
  "or",
  "of",
  "to",
  "in",
  "on",
  "with",
  "ai",
  "saas",
  "app",
  "tool",
  "service",
  "generator",
  "builder",
  "automated",
  "automation",
]);

export function normalizeOpportunityKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !STOP.has(w))
    .sort()
    .join(" ");
}

export function tokenSet(title: string): Set<string> {
  return new Set(
    title
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w && !STOP.has(w)),
  );
}

export function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size && !b.size) return 1;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter += 1;
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

/**
 * Do not collapse genuinely different business models.
 * High token overlap → DUPLICATE; medium → VARIANT; else NEW/KNOWN via memory.
 */
export function classifyNovelty(
  title: string,
  memory: OpportunityMemoryRecord[],
  opts?: { meaningfulNewEvidence?: boolean },
): {
  novelty: CandidateNovelty;
  memoryId?: string;
  matchedKey?: string;
  aliasesToAdd: string[];
} {
  const key = normalizeOpportunityKey(title);
  const tokens = tokenSet(title);

  let best: { rec: OpportunityMemoryRecord; score: number } | null = null;
  for (const rec of memory) {
    if (rec.normalizedKey === key) {
      best = { rec, score: 1 };
      break;
    }
    const aliasHit = rec.aliases.some(
      (a) => normalizeOpportunityKey(a) === key || jaccard(tokenSet(a), tokens) >= 0.85,
    );
    if (aliasHit) {
      best = { rec, score: 0.95 };
      break;
    }
    const score = Math.max(
      jaccard(tokenSet(rec.identity), tokens),
      jaccard(tokenSet(rec.normalizedKey), tokens),
    );
    if (!best || score > best.score) best = { rec, score };
  }

  if (!best || best.score < 0.45) {
    return { novelty: "NEW", aliasesToAdd: [] };
  }

  if (best.score >= 0.85) {
    if (
      (best.rec.status === "KILLED" || best.rec.status === "REJECTED") &&
      opts?.meaningfulNewEvidence
    ) {
      return {
        novelty: "REVISIT",
        memoryId: best.rec.id,
        matchedKey: best.rec.normalizedKey,
        aliasesToAdd: [title],
      };
    }
    // Exact match on an active/watched memory = KNOWN (monitor), not a discardable duplicate
    if (
      best.rec.status === "ACTIVE" ||
      best.rec.status === "WATCHING" ||
      best.rec.status === "PROMOTED" ||
      best.rec.status === "VALIDATION_PLANNED"
    ) {
      return {
        novelty: "KNOWN",
        memoryId: best.rec.id,
        matchedKey: best.rec.normalizedKey,
        aliasesToAdd: [title],
      };
    }
    return {
      novelty: "DUPLICATE",
      memoryId: best.rec.id,
      matchedKey: best.rec.normalizedKey,
      aliasesToAdd: [title],
    };
  }

  if (best.score >= 0.45) {
    if (
      (best.rec.status === "KILLED" || best.rec.status === "REJECTED") &&
      opts?.meaningfulNewEvidence
    ) {
      return {
        novelty: "REVISIT",
        memoryId: best.rec.id,
        matchedKey: best.rec.normalizedKey,
        aliasesToAdd: [title],
      };
    }
    return {
      novelty: best.score >= 0.65 ? "VARIANT" : "KNOWN",
      memoryId: best.rec.id,
      matchedKey: best.rec.normalizedKey,
      aliasesToAdd: [title],
    };
  }

  return { novelty: "NEW", aliasesToAdd: [] };
}

export function dedupeCandidateBatch(
  candidates: Array<Omit<ScoutCandidate, "novelty" | "normalizedKey" | "scoreBasis"> & {
    scoreBasis?: ScoutCandidate["scoreBasis"];
  }>,
  memory: OpportunityMemoryRecord[],
): ScoutCandidate[] {
  const out: ScoutCandidate[] = [];
  const seenKeys = new Set<string>();
  for (const c of candidates) {
    const key = normalizeOpportunityKey(c.title);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    // Also skip near-dupes within batch
    const tokens = tokenSet(c.title);
    const batchDup = out.some((o) => jaccard(tokenSet(o.title), tokens) >= 0.85);
    if (batchDup) continue;
    const nov = classifyNovelty(c.title, memory);
    out.push({
      ...c,
      aliases: c.aliases ?? [],
      normalizedKey: key,
      novelty: nov.novelty,
      memoryId: nov.memoryId,
      scoreBasis: c.scoreBasis ?? "HEURISTIC",
    });
  }
  return out;
}

export function inferCategory(title: string, thesis: string): ScoutCategory {
  const t = `${title} ${thesis}`.toLowerCase();
  if (/book|ebook|publish|kindle|novel|genre/.test(t)) return "books_publishing";
  if (/etsy|printable|digital download|planner pdf/.test(t))
    return "printable_digital_assets";
  if (/youtube|video|channel|course video/.test(t)) return "content_businesses";
  if (/saas|software|micro-?saas|api|app\b/.test(t)) return "software_micro_saas";
  if (/ai |gpt|llm|resume|assistant/.test(t)) return "ai_assisted_services";
  if (/template|notion|spreadsheet/.test(t)) return "templates";
  if (/course|edu|tutorial|teach/.test(t)) return "educational_products";
  if (/creator|newsletter|audience/.test(t)) return "creator_tools";
  if (/automat/.test(t)) return "automation_products";
  if (/license|white.?label/.test(t)) return "licensing_products";
  if (/digital product/.test(t)) return "digital_products";
  return "emerging_online_models";
}
