/**
 * Deterministic chunking + cheap local relevance ranking (no paid provider).
 */
import type { TextChunk, ModelFacingBundle } from "./types";
import { DEFAULT_CHUNK_LIMITS, estimateTokensFromChars } from "./types";
import { newResearchId } from "@/lib/rick-research/ids";

function tokenize(s: string): string[] {
  return s
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 2);
}

/** Simple BM25-ish / TF overlap score (HEURISTIC, local). */
export function scoreChunkRelevance(query: string, text: string): number {
  const q = tokenize(query);
  if (!q.length) return 0;
  const tokens = tokenize(text);
  if (!tokens.length) return 0;
  const tf = new Map<string, number>();
  for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
  const dl = tokens.length;
  const avgdl = 200;
  const k1 = 1.2;
  const b = 0.75;
  let score = 0;
  for (const term of q) {
    const f = tf.get(term) ?? 0;
    if (!f) continue;
    const idf = 1.5; // flat IDF for single-doc ranking
    score += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + b * (dl / avgdl))));
  }
  // bonus for exact phrase fragments
  const lower = text.toLowerCase();
  for (const term of q) {
    if (lower.includes(term)) score += 0.15;
  }
  return score;
}

export function chunkCleanText(opts: {
  text: string;
  sourceUrl: string;
  sourceId: string;
  evidenceId?: string;
  publishedAt?: string;
  runId?: string;
  maxChunkChars?: number;
}): TextChunk[] {
  const maxChunk = opts.maxChunkChars ?? 900;
  const text = opts.text.trim();
  if (!text) return [];

  // Split on headings / blank lines
  const blocks = text
    .split(/\n(?=#{1,3}\s)|(?:\n{2,})/)
    .map((b) => b.trim())
    .filter(Boolean);

  const chunks: TextChunk[] = [];
  let buf = "";
  let heading: string | undefined;
  let index = 0;

  const flush = () => {
    const t = buf.trim();
    if (!t) return;
    // further split oversized
    for (let i = 0; i < t.length; i += maxChunk) {
      const slice = t.slice(i, i + maxChunk);
      chunks.push({
        id: newResearchId("chk"),
        sourceUrl: opts.sourceUrl,
        sourceId: opts.sourceId,
        evidenceId: opts.evidenceId,
        heading,
        index: index++,
        text: slice,
        publishedAt: opts.publishedAt,
        runId: opts.runId,
      });
    }
    buf = "";
  };

  for (const block of blocks.length ? blocks : [text]) {
    const h = block.match(/^#{1,3}\s+(.+)$/m)?.[1]?.trim();
    if (h) heading = h;
    if (buf.length + block.length + 2 > maxChunk * 1.5) {
      flush();
    }
    buf = buf ? `${buf}\n\n${block}` : block;
  }
  flush();
  return chunks;
}

export function selectRelevantChunks(opts: {
  query: string;
  chunks: TextChunk[];
  maxRelevantChunks?: number;
  maxCharacters?: number;
}): ModelFacingBundle {
  const maxChunks = opts.maxRelevantChunks ?? DEFAULT_CHUNK_LIMITS.maxRelevantChunks;
  const maxChars = opts.maxCharacters ?? DEFAULT_CHUNK_LIMITS.maxCharacters;
  const scored = opts.chunks
    .map((c) => ({
      ...c,
      score: scoreChunkRelevance(opts.query, `${c.heading ?? ""} ${c.text}`),
    }))
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));

  const selected: TextChunk[] = [];
  let chars = 0;
  for (const c of scored) {
    if (selected.length >= maxChunks) break;
    if ((c.score ?? 0) <= 0 && selected.length >= 2) continue;
    if (chars + c.text.length > maxChars && selected.length >= 1) break;
    selected.push(c);
    chars += c.text.length;
  }

  // Always keep at least top chunk if any exist
  if (!selected.length && scored[0]) {
    selected.push(scored[0]);
    chars = scored[0].text.length;
  }

  const totalClean = opts.chunks.reduce((a, c) => a + c.text.length, 0);
  return {
    chunks: selected,
    totalCleanChars: totalClean,
    selectedChars: chars,
    truncated: selected.length < opts.chunks.length,
    methodology:
      "Local BM25-like term overlap ranking; maxRelevantChunks/maxCharacters caps. Original clean text retained in source cache/evidence.",
  };
}

export function tokensSavedEstimate(
  cleanChars: number,
  selectedChars: number,
): { saved: number; methodology: string } {
  const rawTokens = estimateTokensFromChars(cleanChars);
  const sent = estimateTokensFromChars(selectedChars);
  return {
    saved: Math.max(0, rawTokens - sent),
    methodology:
      "estimatedTokens ≈ ceil(chars/4); saved = cleanTextTokens - modelFacingTokens. Not dollar savings.",
  };
}

/** Detect JS shell / empty article indicators. */
export function detectJsRequired(opts: {
  cleanText: string;
  html?: string;
  httpStatus?: number;
}): { jsRequired: boolean; reason?: string } {
  const t = opts.cleanText.trim();
  if (opts.httpStatus === 403 || opts.httpStatus === 401) {
    return { jsRequired: false, reason: "auth/blocked" };
  }
  if (t.length < 80) {
    const html = opts.html ?? "";
    if (
      /<div[^>]+id=["']?(root|app|__next)["']?/i.test(html) ||
      /enable javascript|you need to enable javascript|client-side rendering/i.test(
        html,
      ) ||
      /noscript/i.test(html)
    ) {
      return { jsRequired: true, reason: "JS_REQUIRED — empty/shell page" };
    }
    if (t.length === 0) {
      return { jsRequired: true, reason: "FETCH_EMPTY — no useful text" };
    }
  }
  return { jsRequired: false };
}
