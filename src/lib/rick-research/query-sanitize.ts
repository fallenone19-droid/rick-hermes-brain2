/**
 * Query sanitization before external provider egress (Brave Stage 1).
 * Rejects/redacts secrets and vault-like private material from search queries.
 */
import { SearchProviderError } from "@/lib/rick-research/adapters/types";

const SECRET_PATTERNS: Array<{ name: string; re: RegExp }> = [
  { name: "brave_env", re: /\bBRAVE_SEARCH_API_KEY\b/i },
  { name: "brave_test_secret", re: /\bBRAVE_QUERY_SECRET_TEST\b/ },
  { name: "brave_log_secret", re: /\bBRAVE_LOG_SECRET_TEST\b/ },
  {
    name: "api_key_assign",
    re: /\b(?:api[_-]?key|token|password|secret)\s*[=:]\s*\S+/i,
  },
  { name: "bearer", re: /\bBearer\s+[A-Za-z0-9\-._~+/]+=*/i },
  { name: "sk_live", re: /\bsk-[A-Za-z0-9]{10,}\b/ },
  { name: "openai_key", re: /\bOPENAI_API_KEY\b/i },
  { name: "ollama_key", re: /\bOLLAMA_API_KEY\b/i },
];

export type QuerySanitizeResult =
  | { ok: true; query: string; redacted: string[] }
  | { ok: false; reason: string; code: "QUERY_REJECTED" };

/**
 * Sanitize a public research query. Fail closed on clear secret markers.
 * Callers must only pass necessary non-secret terms (no vault body dump).
 */
export function sanitizeExternalSearchQuery(raw: string): QuerySanitizeResult {
  const query = raw.trim();
  if (!query) {
    return { ok: false, reason: "Empty query", code: "QUERY_REJECTED" };
  }
  for (const p of SECRET_PATTERNS) {
    if (p.re.test(query)) {
      return {
        ok: false,
        reason: `Query rejected — potential secret/credential pattern (${p.name})`,
        code: "QUERY_REJECTED",
      };
    }
  }
  return { ok: true, query, redacted: [] };
}

/** Throw SearchProviderError if query fails sanitization. */
export function assertSanitizedSearchQuery(raw: string): string {
  const r = sanitizeExternalSearchQuery(raw);
  if (!r.ok) {
    throw new SearchProviderError({
      code: "INVALID_QUERY",
      provider: "brave",
      message: r.reason,
    });
  }
  return r.query;
}

/**
 * Extract only safe public terms from optional vault context.
 * Never forwards full vault notes to Brave.
 */
export function extractSafePublicSearchTerms(
  vaultSnippet: string | undefined,
  maxTerms = 8,
): string[] {
  if (!vaultSnippet?.trim()) return [];
  const sanitized = sanitizeExternalSearchQuery(vaultSnippet);
  if (!sanitized.ok) return [];
  const words = sanitized.query
    .replace(/[^a-zA-Z0-9\s\-]/g, " ")
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && w.length <= 40);
  const stop = new Set([
    "the",
    "and",
    "for",
    "with",
    "that",
    "this",
    "from",
    "have",
    "vault",
    "obsidian",
    "secret",
    "password",
    "token",
  ]);
  const out: string[] = [];
  for (const w of words) {
    if (stop.has(w.toLowerCase())) continue;
    if (!out.includes(w)) out.push(w);
    if (out.length >= maxTerms) break;
  }
  return out;
}
